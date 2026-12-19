const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');

let mockGet = async () => ({ data: {} });
const origCreate = axios.create;
axios.create = (...args) => {
  const instance = origCreate.apply(axios, args);
  instance.get = (...getArgs) => mockGet(...getArgs);
  return instance;
};
delete require.cache[require.resolve('../src/services/githubService')];
const {
  parseGitHubUrl,
  fetchFileTree,
  fetchFileContent,
  analyzeRepo,
  mapGitHubError,
  OWNER_REGEX,
} = require('../src/services/githubService');
axios.create = origCreate;

describe('githubService.parseGitHubUrl & OWNER_REGEX', () => {
  it('accepts valid HTTPS GitHub repository URLs', () => {
    assert.deepEqual(parseGitHubUrl('https://github.com/owner/repo'), {
      owner: 'owner',
      repo: 'repo',
    });
    assert.deepEqual(parseGitHubUrl('https://github.com/owner/repo.git'), {
      owner: 'owner',
      repo: 'repo',
    });
    assert.deepEqual(parseGitHubUrl('https://github.com/owner/repo/'), {
      owner: 'owner',
      repo: 'repo',
    });
    assert.deepEqual(parseGitHubUrl('https://github.com/my-org/my_repo.js'), {
      owner: 'my-org',
      repo: 'my_repo.js',
    });
    assert.deepEqual(parseGitHubUrl('https://github.com/a/repo'), {
      owner: 'a',
      repo: 'repo',
    });
    assert.equal(OWNER_REGEX.test('a'.repeat(39)), true);
  });

  const invalidUrls = [
    ['http scheme', 'http://github.com/owner/repo'],
    ['evilgithub host', 'https://evilgithub.com/owner/repo'],
    ['subdomain spoof host', 'https://github.com.evil.com/owner/repo'],
    ['userinfo in URL', 'https://user:pass@github.com/owner/repo'],
    ['extra path segments', 'https://github.com/owner/repo/tree/main'],
    ['dot-dot traversal owner', 'https://github.com/../repo'],
    ['dot-dot traversal repo', 'https://github.com/owner/..'],
    ['invalid owner chars', 'https://github.com/bad$owner/repo'],
    ['invalid repo chars', 'https://github.com/owner/bad$repo'],
    ['leading hyphen owner', 'https://github.com/-owner/repo'],
    ['trailing hyphen owner', 'https://github.com/owner-/repo'],
    ['owner longer than 39 chars', `https://github.com/${'a'.repeat(40)}/repo`],
    ['missing repo', 'https://github.com/owner'],
    ['empty string', ''],
  ];

  for (const [label, url] of invalidUrls) {
    it(`rejects ${label} with statusCode 400`, () => {
      assert.throws(
        () => parseGitHubUrl(url),
        (err) => err instanceof Error && err.statusCode === 400
      );
    });
  }
});

describe('githubService API helpers', () => {
  afterEach(() => {
    mockGet = async () => ({ data: {} });
  });

  it('fetchFileTree propagates 401 errors with statusCode 401', async () => {
    mockGet = async () => {
      throw { response: { status: 401, headers: {} } };
    };
    await assert.rejects(
      () => fetchFileTree('owner', 'repo', 'main', 'bad-token'),
      (err) => err instanceof Error && err.statusCode === 401
    );
  });

  it('fetchFileTree propagates 403 rate-limit errors with statusCode 429', async () => {
    mockGet = async () => {
      throw { response: { status: 403, headers: { 'x-ratelimit-remaining': '0' } } };
    };
    await assert.rejects(
      () => fetchFileTree('owner', 'repo', 'main', 'token'),
      (err) => err instanceof Error && err.statusCode === 429
    );
  });

  it('fetchFileTree propagates 429 errors with statusCode 429', async () => {
    mockGet = async () => {
      throw { response: { status: 429, headers: {} } };
    };
    await assert.rejects(
      () => fetchFileTree('owner', 'repo', 'main', 'token'),
      (err) => err instanceof Error && err.statusCode === 429
    );
  });

  it('fetchFileTree returns [] for non-rate-limit 403 and 404', async () => {
    mockGet = async () => {
      throw { response: { status: 404, headers: {} } };
    };
    assert.deepEqual(await fetchFileTree('owner', 'repo', 'main', null), []);

    mockGet = async () => {
      throw { response: { status: 403, headers: { 'x-ratelimit-remaining': '42' } } };
    };
    assert.deepEqual(await fetchFileTree('owner', 'repo', 'main', null), []);
  });

  it('fetchFileContent passes ref query param when provided and omits it otherwise', async () => {
    const calls = [];
    mockGet = async (url, config) => {
      calls.push({ url, config });
      return {
        data: { encoding: 'base64', content: Buffer.from('hello').toString('base64') },
      };
    };

    const withRef = await fetchFileContent('owner', 'repo', 'README.md', 'tok', 'develop');
    const withoutRef = await fetchFileContent('owner', 'repo', 'README.md', 'tok');

    assert.equal(withRef, 'hello');
    assert.equal(withoutRef, 'hello');
    assert.deepEqual(calls[0].config.params, { ref: 'develop' });
    assert.equal(calls[1].config.params, undefined);
  });

  it('analyzeRepo passes info.defaultBranch as ref when fetching key files', async () => {
    const calls = [];
    mockGet = async (url, config) => {
      calls.push({ url, config });
      if (url === '/repos/owner/repo') {
        return {
          data: {
            name: 'repo',
            full_name: 'owner/repo',
            description: 'desc',
            language: 'JS',
            stargazers_count: 1,
            default_branch: 'develop',
            topics: [],
            private: false,
          },
        };
      }
      if (url.includes('/git/trees/')) {
        return {
          data: { tree: [{ type: 'blob', path: 'package.json' }] },
        };
      }
      if (url.includes('/contents/package.json')) {
        return {
          data: { encoding: 'base64', content: Buffer.from('{"name":"demo"}').toString('base64') },
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const result = await analyzeRepo('https://github.com/owner/repo', 'tok');
    assert.equal(result.keyFiles['package.json'], '{"name":"demo"}');
    const contentCall = calls.find((c) => c.url.includes('/contents/package.json'));
    assert.ok(contentCall);
    assert.deepEqual(contentCall.config.params, { ref: 'develop' });
  });

  it('analyzeRepo rejects private repos with 403 when rejectPrivate is true', async () => {
    const calls = [];
    mockGet = async (url) => {
      calls.push(url);
      return {
        data: {
          name: 'secret',
          full_name: 'owner/secret',
          default_branch: 'main',
          private: true,
        },
      };
    };

    await assert.rejects(
      () => analyzeRepo('https://github.com/owner/secret', 'shared-token', { rejectPrivate: true }),
      (err) => err instanceof Error && err.statusCode === 403
    );
    assert.deepEqual(calls, ['/repos/owner/secret']);
  });

  it('mapGitHubError maps HTTP and timeout errors accurately', () => {
    assert.equal(mapGitHubError({ response: { status: 401 } }).statusCode, 401);
    assert.equal(mapGitHubError({ response: { status: 403, headers: {} } }).statusCode, 403);
    assert.equal(
      mapGitHubError({ response: { status: 403, headers: { 'x-ratelimit-remaining': '0' } } }).statusCode,
      429
    );
    assert.equal(mapGitHubError({ response: { status: 404 } }).statusCode, 404);
    assert.equal(mapGitHubError({ response: { status: 429 } }).statusCode, 429);
    assert.equal(mapGitHubError({ code: 'ETIMEDOUT' }).statusCode, 503);
    assert.equal(mapGitHubError(new Error('boom')).statusCode, 502);
  });
});
