const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { parseGitHubUrl } = require('../src/services/githubService');

describe('githubService.parseGitHubUrl', () => {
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
