const path = require('path');
const axios = require('axios');

const OWNER_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_REGEX = /^[A-Za-z0-9._-]{1,100}$/;

const KEY_FILE_BASENAMES = new Set([
  'package.json',
  'requirements.txt',
  'Pipfile',
  'go.mod',
  'pom.xml',
  'build.gradle',
  'Dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  'README.md',
  'readme.md',
  'server.js',
  'app.js',
  'index.js',
  'main.py',
  'app.py',
  'manage.py',
  'main.go',
]);

const KEY_EXACT_PATHS = new Set([
  'src/index.js',
  'src/app.js',
  'src/main.js',
  'src/server.js',
  'src/main.py',
  'src/main.go',
]);

const MAX_KEY_FILES = 10;

const githubClient = axios.create({
  baseURL: 'https://api.github.com',
  headers: {
    Accept: 'application/vnd.github.v3+json',
  },
  timeout: 15000,
});

const getRequestConfig = (token) =>
  token ? { headers: { Authorization: `Bearer ${token}` } } : {};

const invalidGitHubUrlError = () =>
  Object.assign(
    new Error('Invalid GitHub URL. Format: https://github.com/owner/repo'),
    { statusCode: 400 }
  );

const mapGitHubError = (err) => {
  const status = err?.response?.status;
  if (status === 401) {
    return Object.assign(
      new Error('GitHub authentication failed. Please check your token or reconnect GitHub.'),
      { statusCode: 401 }
    );
  }
  if (status === 403) {
    if (err?.response?.headers?.['x-ratelimit-remaining'] === '0') {
      return Object.assign(
        new Error('GitHub API rate limit exceeded. Please try again later.'),
        { statusCode: 429 }
      );
    }
    return Object.assign(
      new Error('Access to this GitHub repository is forbidden.'),
      { statusCode: 403 }
    );
  }
  if (status === 404) {
    return Object.assign(
      new Error('Repository not found or is private.'),
      { statusCode: 404 }
    );
  }
  if (status === 429) {
    return Object.assign(
      new Error('GitHub API rate limit exceeded. Please try again later.'),
      { statusCode: 429 }
    );
  }
  if (err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT') {
    return Object.assign(
      new Error('GitHub API request timed out. Please try again.'),
      { statusCode: 503 }
    );
  }
  return Object.assign(
    new Error('Failed to fetch data from GitHub API.'),
    { statusCode: 502 }
  );
};

const encodeFilePath = (filePath) =>
  filePath.split('/').map((segment) => encodeURIComponent(segment)).join('/');

const parseGitHubUrl = (repoUrl) => {
  if (typeof repoUrl !== 'string') throw invalidGitHubUrlError();

  const trimmed = repoUrl.trim();
  if (!trimmed || trimmed.includes('\\')) throw invalidGitHubUrlError();

  // Reject explicit ports (including :443 which URL normalizes away) and userinfo
  if (!/^https:\/\/github\.com\//i.test(trimmed)) {
    throw invalidGitHubUrlError();
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw invalidGitHubUrlError();
  }

  if (parsed.protocol !== 'https:') throw invalidGitHubUrlError();
  if (parsed.hostname.toLowerCase() !== 'github.com') throw invalidGitHubUrlError();
  if (parsed.username || parsed.password || parsed.port) throw invalidGitHubUrlError();

  let pathname = parsed.pathname;
  if (pathname.endsWith('/')) pathname = pathname.slice(0, -1);

  const segments = pathname.replace(/^\//, '').split('/');
  if (segments.length !== 2) throw invalidGitHubUrlError();

  const owner = segments[0];
  let repo = segments[1];
  if (repo.endsWith('.git')) repo = repo.slice(0, -4);

  if (!owner || !repo || repo === '.' || repo === '..') {
    throw invalidGitHubUrlError();
  }
  if (!OWNER_REGEX.test(owner) || !REPO_REGEX.test(repo)) {
    throw invalidGitHubUrlError();
  }

  return { owner, repo };
};

const fetchRepoInfo = async (owner, repo, token) => {
  try {
    const { data } = await githubClient.get(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      getRequestConfig(token)
    );
    return {
      name: data.name,
      fullName: data.full_name,
      description: data.description || '',
      language: data.language || '',
      stars: data.stargazers_count,
      defaultBranch: data.default_branch,
      topics: data.topics || [],
      private: Boolean(data.private),
    };
  } catch (err) {
    throw mapGitHubError(err);
  }
};

const fetchFileTree = async (owner, repo, branch, token) => {
  try {
    const { data } = await githubClient.get(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      getRequestConfig(token)
    );
    if (data?.truncated) {
      console.warn(`[github] File tree truncated for ${owner}/${repo}@${branch}`);
    }
    return (data?.tree || [])
      .filter((f) => f.type === 'blob')
      .map((f) => f.path)
      .slice(0, 300);
  } catch (err) {
    const status = err?.response?.status;
    const isRateLimit =
      status === 429 ||
      (status === 403 && err?.response?.headers?.['x-ratelimit-remaining'] === '0');
    if (status === 401 || isRateLimit) {
      throw mapGitHubError(err);
    }
    console.warn(`[github] Failed to fetch file tree (status=${status || err?.code || 'unknown'})`);
    return [];
  }
};

const fetchFileContent = async (owner, repo, filePath, token, ref) => {
  try {
    const config = {
      ...getRequestConfig(token),
      ...(ref ? { params: { ref } } : {}),
    };
    const { data } = await githubClient.get(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodeFilePath(filePath)}`,
      config
    );
    if (data?.encoding === 'base64' && typeof data.content === 'string') {
      const content = Buffer.from(data.content, 'base64').toString('utf-8');
      return content.slice(0, 3000);
    }
    return null;
  } catch {
    return null;
  }
};

const isWorkflowFile = (filePath) =>
  filePath.startsWith('.github/workflows/') &&
  (filePath.endsWith('.yml') || filePath.endsWith('.yaml'));

const isKeyFile = (filePath) => {
  if (KEY_EXACT_PATHS.has(filePath)) return true;
  if (isWorkflowFile(filePath)) return true;
  return KEY_FILE_BASENAMES.has(path.posix.basename(filePath));
};

const fetchKeyFiles = async (owner, repo, files, token, ref) => {
  const keyFiles = {};

  // Prefer root-level / exact matches first, then nested exact basenames
  const candidates = files.filter(isKeyFile);
  candidates.sort((a, b) => a.split('/').length - b.split('/').length);
  const filesToFetch = candidates.slice(0, MAX_KEY_FILES);

  await Promise.all(
    filesToFetch.map(async (filePath) => {
      const content = await fetchFileContent(owner, repo, filePath, token, ref);
      if (content) keyFiles[filePath] = content;
    })
  );

  return keyFiles;
};

const analyzeRepo = async (repoUrl, userToken, { rejectPrivate = false } = {}) => {
  const { owner, repo } = parseGitHubUrl(repoUrl);

  const info = await fetchRepoInfo(owner, repo, userToken);
  if (rejectPrivate && info.private) {
    throw Object.assign(
      new Error('Connect your GitHub account to import private repositories.'),
      { statusCode: 403 }
    );
  }
  const files = await fetchFileTree(owner, repo, info.defaultBranch, userToken);
  const keyFiles = await fetchKeyFiles(owner, repo, files, userToken, info.defaultBranch);

  const dirs = [...new Set(files.map((f) => f.split('/')[0]))].slice(0, 30);

  return { owner, info, files: files.slice(0, 150), dirs, keyFiles };
};

module.exports = {
  analyzeRepo,
  parseRepoUrl: parseGitHubUrl,
  parseGitHubUrl,
  mapGitHubError,
  fetchFileTree,
  fetchFileContent,
  OWNER_REGEX,
};
