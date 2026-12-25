import type {
  ConflictStrategy,
  GitHubRepoSummary,
  GitHubUser,
  RepoImageEntry,
} from '../types/github';
import {
  appendSuffixToFileName,
  buildGitHubUrls,
  buildImagesRepoPath,
  encodeRepoPath,
  isImageFileName,
  stripBase64DataUrlPrefix,
  UPLOAD_FOLDER,
} from '../utils/path';

const GITHUB_API_BASE = 'https://api.github.com';

export class GitHubApiError extends Error {
  readonly status: number;
  readonly documentationUrl?: string;

  constructor(message: string, status: number, documentationUrl?: string) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
    this.documentationUrl = documentationUrl;
  }
}

export interface UploadImageParams {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  fileName: string;
  base64Content: string;
  commitMessage: string;
  conflictStrategy: ConflictStrategy;
  skipExistenceCheck?: boolean;
}

export interface UploadImageResult {
  skipped: boolean;
  path: string;
  sha: string;
  commitSha: string;
  htmlUrl: string;
  rawUrl: string;
  cdnUrl: string;
  markdown: string;
  relativePath: string;
  relativeMarkdown: string;
}

export interface DeleteFileParams {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  path: string;
  sha: string;
  commitMessage?: string;
}

type FetchLike = typeof fetch;

function createHeaders(token: string, hasBody = false): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (hasBody) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

async function parseErrorResponse(response: Response): Promise<GitHubApiError> {
  let apiMessage = `GitHub API error (${response.status})`;
  let documentationUrl: string | undefined;

  try {
    const data = (await response.json()) as {
      message?: string;
      documentation_url?: string;
    };
    if (data?.message) {
      apiMessage = data.message;
    }
    documentationUrl = data?.documentation_url;
  } catch {
    // Keep generic message if body is empty or non-JSON.
  }

  let friendlyMessage = apiMessage;
  if (response.status === 401) {
    friendlyMessage = 'Invalid or expired GitHub token (401). Please sign in again.';
  } else if (response.status === 403) {
    friendlyMessage = `Permission denied or rate-limited by GitHub (403): ${apiMessage}. Ensure your token has Contents read/write access.`;
  } else if (response.status === 404) {
    friendlyMessage = `Repository, branch, or path not found (404): ${apiMessage}`;
  } else if (response.status === 409) {
    friendlyMessage = `Conflict while updating file on GitHub (409): ${apiMessage}`;
  } else if (response.status === 422) {
    friendlyMessage = `GitHub rejected the request (422): ${apiMessage}`;
  }

  return new GitHubApiError(friendlyMessage, response.status, documentationUrl);
}

async function requestJson<T>(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit
): Promise<T> {
  const response = await fetchImpl(url, init);
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as T;
}

function assertImagesFolderPath(repoPath: string): string {
  const clean = repoPath.replace(/^\/+/, '');
  if (!clean.startsWith(`${UPLOAD_FOLDER}/`)) {
    throw new GitHubApiError(
      `Only the "${UPLOAD_FOLDER}/" folder can be accessed.`,
      400
    );
  }
  return clean;
}

export async function verifyGitHubToken(
  token: string,
  fetchImpl: FetchLike = fetch
): Promise<GitHubUser> {
  if (!token.trim()) {
    throw new GitHubApiError('Please enter a GitHub Personal Access Token.', 400);
  }
  const data = await requestJson<{
    login: string;
    name: string | null;
    avatar_url: string;
  }>(fetchImpl, `${GITHUB_API_BASE}/user`, {
    method: 'GET',
    headers: createHeaders(token),
  });

  return {
    login: data.login,
    name: data.name,
    avatarUrl: data.avatar_url,
  };
}

export async function checkRepoAccess(
  token: string,
  owner: string,
  repo: string,
  fetchImpl: FetchLike = fetch
): Promise<GitHubRepoSummary> {
  const cleanOwner = owner.trim();
  const cleanRepo = repo.trim();
  if (!cleanOwner || !cleanRepo) {
    throw new GitHubApiError('Repository owner and name are required.', 400);
  }

  const data = await requestJson<{
    full_name: string;
    name: string;
    owner: { login: string };
    default_branch: string;
    private: boolean;
    permissions?: { push?: boolean; admin?: boolean; maintain?: boolean };
  }>(
    fetchImpl,
    `${GITHUB_API_BASE}/repos/${encodeURIComponent(cleanOwner)}/${encodeURIComponent(cleanRepo)}`,
    {
      method: 'GET',
      headers: createHeaders(token),
    }
  );

  const canPush = Boolean(
    data.permissions?.push || data.permissions?.maintain || data.permissions?.admin
  );

  return {
    fullName: data.full_name,
    owner: data.owner.login,
    name: data.name,
    defaultBranch: data.default_branch,
    isPrivate: data.private,
    canPush,
  };
}

export async function listUserRepos(
  token: string,
  fetchImpl: FetchLike = fetch
): Promise<GitHubRepoSummary[]> {
  const data = await requestJson<
    Array<{
      full_name: string;
      name: string;
      owner: { login: string };
      default_branch: string;
      private: boolean;
      permissions?: { push?: boolean };
    }>
  >(
    fetchImpl,
    `${GITHUB_API_BASE}/user/repos?sort=updated&per_page=40&affiliation=owner,collaborator,organization_member`,
    {
      method: 'GET',
      headers: createHeaders(token),
    }
  );

  return data.map((item) => ({
    fullName: item.full_name,
    owner: item.owner.login,
    name: item.name,
    defaultBranch: item.default_branch,
    isPrivate: item.private,
    canPush: item.permissions?.push ?? true,
  }));
}

export async function listRepoBranches(
  token: string,
  owner: string,
  repo: string,
  fetchImpl: FetchLike = fetch
): Promise<string[]> {
  const data = await requestJson<Array<{ name: string }>>(
    fetchImpl,
    `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}/branches?per_page=50`,
    {
      method: 'GET',
      headers: createHeaders(token),
    }
  );
  return data.map((branch) => branch.name);
}

export async function listImagesFolderContents(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  fetchImpl: FetchLike = fetch
): Promise<RepoImageEntry[]> {
  const cleanOwner = owner.trim();
  const cleanRepo = repo.trim();
  const cleanBranch = branch.trim() || 'main';
  if (!token.trim() || !cleanOwner || !cleanRepo) {
    throw new GitHubApiError('Token, owner, and repository name are required.', 400);
  }

  const encodedOwner = encodeURIComponent(cleanOwner);
  const encodedRepo = encodeURIComponent(cleanRepo);
  const encodedBranch = encodeURIComponent(cleanBranch);
  const url = `${GITHUB_API_BASE}/repos/${encodedOwner}/${encodedRepo}/contents/${UPLOAD_FOLDER}?ref=${encodedBranch}`;

  const response = await fetchImpl(url, {
    method: 'GET',
    headers: createHeaders(token),
    cache: 'no-store',
  });

  if (response.status === 404) {
    return [];
  }
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const raw = (await response.json()) as unknown;
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .filter(
      (item: { type?: string; name?: string }) =>
        item.type === 'file' && Boolean(item.name) && isImageFileName(item.name ?? '')
    )
    .map(
      (item: {
        name: string;
        path: string;
        sha: string;
        size?: number;
        download_url?: string | null;
        html_url?: string;
      }) => {
        const urls = buildGitHubUrls({
          owner: cleanOwner,
          repo: cleanRepo,
          branch: cleanBranch,
          path: item.path,
          downloadUrl: item.download_url,
          altText: item.name,
        });
        return {
          name: item.name,
          path: item.path,
          sha: item.sha,
          size: item.size ?? 0,
          htmlUrl: item.html_url || urls.htmlUrl,
          rawUrl: urls.rawUrl,
          cdnUrl: urls.cdnUrl,
          markdown: urls.markdown,
          relativeMarkdown: urls.relativeMarkdown,
        };
      }
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getExistingImageSha(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  repoPath: string,
  fetchImpl: FetchLike = fetch
): Promise<string | null> {
  const safePath = assertImagesFolderPath(repoPath);
  const encodedOwner = encodeURIComponent(owner.trim());
  const encodedRepo = encodeURIComponent(repo.trim());
  const encodedPath = encodeRepoPath(safePath);
  const encodedBranch = encodeURIComponent(branch.trim());
  const url = `${GITHUB_API_BASE}/repos/${encodedOwner}/${encodedRepo}/contents/${encodedPath}?ref=${encodedBranch}`;

  const response = await fetchImpl(url, {
    method: 'GET',
    headers: createHeaders(token),
    cache: 'no-store',
  });

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const payload = (await response.json()) as { sha?: string; type?: string } | unknown[];
  if (Array.isArray(payload)) {
    throw new GitHubApiError(
      `Target path "${safePath}" is a directory in this repository.`,
      409
    );
  }
  return payload.sha ?? null;
}

export async function uploadImageToGitHub(
  params: UploadImageParams,
  fetchImpl: FetchLike = fetch
): Promise<UploadImageResult> {
  const token = params.token.trim();
  const owner = params.owner.trim();
  const repo = params.repo.trim();
  const branch = params.branch.trim() || 'main';
  const cleanContent = stripBase64DataUrlPrefix(params.base64Content);

  if (!token || !owner || !repo) {
    throw new GitHubApiError(
      'GitHub token, repository owner, and repository name are required.',
      400
    );
  }
  if (!cleanContent) {
    throw new GitHubApiError('Image data is empty.', 400);
  }

  let targetPath = buildImagesRepoPath(params.fileName);
  let existingSha = params.skipExistenceCheck
    ? null
    : await getExistingImageSha(token, owner, repo, branch, targetPath, fetchImpl);

  if (existingSha) {
    if (params.conflictStrategy === 'skip') {
      const urls = buildGitHubUrls({
        owner,
        repo,
        branch,
        path: targetPath,
        altText: targetPath.split('/').pop(),
      });
      return {
        skipped: true,
        path: targetPath,
        sha: existingSha,
        commitSha: '',
        htmlUrl: urls.htmlUrl,
        rawUrl: urls.rawUrl,
        cdnUrl: urls.cdnUrl,
        markdown: urls.markdown,
        relativePath: urls.relativePath,
        relativeMarkdown: urls.relativeMarkdown,
      };
    }

    if (params.conflictStrategy === 'fail') {
      throw new GitHubApiError(
        `A file already exists at "${targetPath}" on branch "${branch}".`,
        409
      );
    }

    if (params.conflictStrategy === 'rename') {
      const originalName = targetPath.slice(UPLOAD_FOLDER.length + 1);
      let resolved = false;

      for (let attempt = 1; attempt <= 5; attempt += 1) {
        const suffix = `${Date.now().toString().slice(-5)}${attempt > 1 ? `-${attempt}` : ''}`;
        const renamed = appendSuffixToFileName(originalName, suffix);
        const candidatePath = `${UPLOAD_FOLDER}/${renamed}`;
        const candidateSha = await getExistingImageSha(
          token,
          owner,
          repo,
          branch,
          candidatePath,
          fetchImpl
        );
        if (!candidateSha) {
          targetPath = candidatePath;
          existingSha = null;
          resolved = true;
          break;
        }
      }

      if (!resolved) {
        throw new GitHubApiError(
          `Could not find an unused filename near "${targetPath}".`,
          409
        );
      }
    }
  }

  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(repo);
  const encodedPath = encodeRepoPath(targetPath);
  const putUrl = `${GITHUB_API_BASE}/repos/${encodedOwner}/${encodedRepo}/contents/${encodedPath}`;

  const body: {
    message: string;
    content: string;
    branch: string;
    sha?: string;
  } = {
    message: params.commitMessage.trim() || `Upload ${targetPath.split('/').pop() ?? 'image'}`,
    content: cleanContent,
    branch,
  };

  if (existingSha && params.conflictStrategy === 'overwrite') {
    body.sha = existingSha;
  }

  const putResponse = await fetchImpl(putUrl, {
    method: 'PUT',
    headers: createHeaders(token, true),
    body: JSON.stringify(body),
  });

  if (!putResponse.ok) {
    if (params.skipExistenceCheck && putResponse.status === 422) {
      const raceSha = await getExistingImageSha(
        token,
        owner,
        repo,
        branch,
        targetPath,
        fetchImpl
      ).catch(() => null);
      if (raceSha) {
        const urls = buildGitHubUrls({
          owner,
          repo,
          branch,
          path: targetPath,
          altText: targetPath.split('/').pop(),
        });
        return {
          skipped: true,
          path: targetPath,
          sha: raceSha,
          commitSha: '',
          htmlUrl: urls.htmlUrl,
          rawUrl: urls.rawUrl,
          cdnUrl: urls.cdnUrl,
          markdown: urls.markdown,
          relativePath: urls.relativePath,
          relativeMarkdown: urls.relativeMarkdown,
        };
      }
    }
    throw await parseErrorResponse(putResponse);
  }

  const result = (await putResponse.json()) as {
    content: {
      path: string;
      sha: string;
      html_url: string;
      download_url: string | null;
    };
    commit: {
      sha: string;
    };
  };

  const urls = buildGitHubUrls({
    owner,
    repo,
    branch,
    path: result.content.path,
    downloadUrl: result.content.download_url,
    altText: result.content.path.split('/').pop(),
  });

  return {
    skipped: false,
    path: result.content.path,
    sha: result.content.sha,
    commitSha: result.commit.sha,
    htmlUrl: result.content.html_url || urls.htmlUrl,
    rawUrl: urls.rawUrl,
    cdnUrl: urls.cdnUrl,
    markdown: urls.markdown,
    relativePath: urls.relativePath,
    relativeMarkdown: urls.relativeMarkdown,
  };
}

async function sendDeleteRequest(
  fetchImpl: FetchLike,
  url: string,
  token: string,
  body: { message: string; sha: string; branch: string }
): Promise<Response> {
  return fetchImpl(url, {
    method: 'DELETE',
    headers: createHeaders(token, true),
    body: JSON.stringify(body),
  });
}

export async function deleteFileFromGitHub(
  params: DeleteFileParams,
  fetchImpl: FetchLike = fetch
): Promise<void> {
  const safePath = assertImagesFolderPath(params.path);
  const token = params.token.trim();
  const owner = params.owner.trim();
  const repo = params.repo.trim();
  const branch = params.branch.trim() || 'main';
  if (!token || !owner || !repo) {
    throw new GitHubApiError(
      'GitHub token, repository owner, and repository name are required.',
      400
    );
  }

  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(repo);
  const encodedPath = encodeRepoPath(safePath);
  const url = `${GITHUB_API_BASE}/repos/${encodedOwner}/${encodedRepo}/contents/${encodedPath}`;
  const message =
    params.commitMessage?.trim() || `Delete ${safePath.split('/').pop() ?? 'image'}`;

  let sha = params.sha;
  if (!sha) {
    const latestSha = await getExistingImageSha(
      token,
      owner,
      repo,
      branch,
      safePath,
      fetchImpl
    );
    if (!latestSha) {
      throw new GitHubApiError('File no longer exists on GitHub.', 404);
    }
    sha = latestSha;
  }

  let response = await sendDeleteRequest(fetchImpl, url, token, {
    message,
    sha,
    branch,
  });

  if (response.status === 409) {
    const latestSha = await getExistingImageSha(
      token,
      owner,
      repo,
      branch,
      safePath,
      fetchImpl
    );
    if (!latestSha) {
      return;
    }
    if (latestSha !== sha) {
      response = await sendDeleteRequest(fetchImpl, url, token, {
        message,
        sha: latestSha,
        branch,
      });
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
}
