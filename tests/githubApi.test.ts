import { describe, expect, it, vi } from 'vitest';
import {
  checkRepoAccess,
  deleteFileFromGitHub,
  getExistingImageSha,
  GitHubApiError,
  pollDeviceAccessToken,
  requestDeviceCode,
  uploadImageToGitHub,
  verifyGitHubToken,
} from '../src/services/githubApi';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('GitHub API client', () => {
  it('verifies a personal access token and returns user info', async () => {
    const mockFetch = vi.fn(async () =>
      jsonResponse({
        login: 'octocat',
        name: 'The Octocat',
        avatar_url: 'https://avatars.githubusercontent.com/u/583231?v=4',
      })
    ) as unknown as typeof fetch;

    const user = await verifyGitHubToken('ghp_test_token', mockFetch);
    expect(user).toEqual({
      login: 'octocat',
      name: 'The Octocat',
      avatarUrl: 'https://avatars.githubusercontent.com/u/583231?v=4',
    });
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.github.com/user',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'Bearer ghp_test_token',
        }),
      })
    );
  });

  it('throws friendly error on 401 invalid token', async () => {
    const mockFetch = vi.fn(async () =>
      jsonResponse({ message: 'Bad credentials' }, 401)
    ) as unknown as typeof fetch;

    await expect(verifyGitHubToken('bad_token', mockFetch)).rejects.toThrow(
      /Invalid or expired GitHub token/
    );
  });

  it('supports GitHub OAuth Device Flow code request and polling', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          device_code: 'dev-123',
          user_code: 'ABCD-EFGH',
          verification_uri: 'https://github.com/login/device',
          expires_in: 900,
          interval: 5,
        })
      )
      .mockResolvedValueOnce(jsonResponse({ error: 'authorization_pending' }))
      .mockResolvedValueOnce(jsonResponse({ error: 'slow_down' }))
      .mockResolvedValueOnce(jsonResponse({ access_token: 'gho_authorized_token' })) as unknown as typeof fetch;

    const session = await requestDeviceCode('client-id-1', 'repo', mockFetch);
    expect(session.userCode).toBe('ABCD-EFGH');

    const pending = await pollDeviceAccessToken('client-id-1', session.deviceCode, mockFetch);
    expect(pending).toEqual({ status: 'pending' });

    const slow = await pollDeviceAccessToken('client-id-1', session.deviceCode, mockFetch);
    expect(slow).toEqual({ status: 'pending', slowDown: true });

    const authorized = await pollDeviceAccessToken('client-id-1', session.deviceCode, mockFetch);
    expect(authorized).toEqual({
      status: 'authorized',
      accessToken: 'gho_authorized_token',
    });
  });

  it('checks repository access and permissions', async () => {
    const mockFetch = vi.fn(async () =>
      jsonResponse({
        full_name: 'octocat/images',
        name: 'images',
        owner: { login: 'octocat' },
        default_branch: 'main',
        private: false,
        permissions: { push: true },
      })
    ) as unknown as typeof fetch;

    const repo = await checkRepoAccess('token', 'octocat', 'images', mockFetch);
    expect(repo).toEqual({
      fullName: 'octocat/images',
      owner: 'octocat',
      name: 'images',
      defaultBranch: 'main',
      isPrivate: false,
      canPush: true,
    });
  });

  it('blocks access to paths outside the images/ folder', async () => {
    const mockFetch = vi.fn() as unknown as typeof fetch;

    await expect(
      getExistingImageSha('ghp_123', 'octocat', 'media', 'main', 'docs/secret.png', mockFetch)
    ).rejects.toThrow(/Only the "images\/" folder/);

    await expect(
      deleteFileFromGitHub(
        {
          token: 'ghp_123',
          owner: 'octocat',
          repo: 'media',
          branch: 'main',
          path: 'README.md',
          sha: 'abc',
        },
        mockFetch
      )
    ).rejects.toThrow(/Only the "images\/" folder/);

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('always uploads original image content into images/ folder', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'Not Found' }, 404))
      .mockResolvedValueOnce(
        jsonResponse({
          content: {
            path: 'images/cat.png',
            sha: 'blob-sha-1',
            html_url: 'https://github.com/octocat/media/blob/main/images/cat.png',
            download_url:
              'https://raw.githubusercontent.com/octocat/media/main/images/cat.png',
          },
          commit: { sha: 'commit-sha-1' },
        })
      ) as unknown as typeof fetch;

    const result = await uploadImageToGitHub(
      {
        token: 'ghp_123',
        owner: 'octocat',
        repo: 'media',
        branch: 'main',
        fileName: 'other-folder/cat.png',
        base64Content: 'data:image/png;base64,SGVsbG8=',
        commitMessage: 'Upload cat.png',
        conflictStrategy: 'rename',
      },
      mockFetch
    );

    expect(result.path).toBe('images/cat.png');
    expect(result.sha).toBe('blob-sha-1');
    expect(result.commitSha).toBe('commit-sha-1');
    expect(result.markdown).toBe(
      '![cat.png](https://raw.githubusercontent.com/octocat/media/main/images/cat.png)'
    );
    expect(result.relativeMarkdown).toBe('![cat.png](./images/cat.png)');

    const putCall = (mockFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[1];
    expect(putCall[0]).toBe(
      'https://api.github.com/repos/octocat/media/contents/images/cat.png'
    );
    const parsedBody = JSON.parse(putCall[1].body as string);
    expect(parsedBody.content).toBe('SGVsbG8=');
    expect(parsedBody.sha).toBeUndefined();
  });

  it('auto-renames inside images/ when conflictStrategy is rename and file exists', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ sha: 'existing-sha' }, 200))
      .mockResolvedValueOnce(jsonResponse({ message: 'Not Found' }, 404))
      .mockResolvedValueOnce(
        jsonResponse({
          content: {
            path: 'images/cat-12345.png',
            sha: 'new-sha',
            html_url: 'https://github.com/octocat/media/blob/main/images/cat-12345.png',
            download_url: null,
          },
          commit: { sha: 'commit-sha-2' },
        })
      ) as unknown as typeof fetch;

    const result = await uploadImageToGitHub(
      {
        token: 'ghp_123',
        owner: 'octocat',
        repo: 'media',
        branch: 'main',
        fileName: 'cat.png',
        base64Content: 'SGVsbG8=',
        commitMessage: 'Upload cat',
        conflictStrategy: 'rename',
      },
      mockFetch
    );

    expect(result.path).toBe('images/cat-12345.png');
  });

  it('passes sha when conflictStrategy is overwrite and throws 409 when fail', async () => {
    const overwriteFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ sha: 'old-sha' }, 200))
      .mockResolvedValueOnce(
        jsonResponse({
          content: {
            path: 'images/cat.png',
            sha: 'updated-sha',
            html_url: 'https://github.com/octocat/media/blob/main/images/cat.png',
            download_url: null,
          },
          commit: { sha: 'commit-sha-3' },
        })
      ) as unknown as typeof fetch;

    await uploadImageToGitHub(
      {
        token: 'ghp_123',
        owner: 'octocat',
        repo: 'media',
        branch: 'main',
        fileName: 'cat.png',
        base64Content: 'SGVsbG8=',
        commitMessage: 'Replace cat',
        conflictStrategy: 'overwrite',
      },
      overwriteFetch
    );

    const putBody = JSON.parse(
      (overwriteFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[1][1].body as string
    );
    expect(putBody.sha).toBe('old-sha');

    const failFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ sha: 'old-sha' }, 200)) as unknown as typeof fetch;

    await expect(
      uploadImageToGitHub(
        {
          token: 'ghp_123',
          owner: 'octocat',
          repo: 'media',
          branch: 'main',
          fileName: 'cat.png',
          base64Content: 'SGVsbG8=',
          commitMessage: 'Upload cat',
          conflictStrategy: 'fail',
        },
        failFetch
      )
    ).rejects.toBeInstanceOf(GitHubApiError);
  });

  it('deletes a file inside images/ using its sha', async () => {
    const mockFetch = vi.fn(async () => jsonResponse({ commit: { sha: 'del-1' } })) as unknown as typeof fetch;

    await deleteFileFromGitHub(
      {
        token: 'ghp_123',
        owner: 'octocat',
        repo: 'media',
        branch: 'main',
        path: 'images/cat.png',
        sha: 'blob-sha-1',
      },
      mockFetch
    );

    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.github.com/repos/octocat/media/contents/images/cat.png',
      expect.objectContaining({
        method: 'DELETE',
      })
    );
  });
});
