import { describe, expect, it, vi } from 'vitest';
import {
  checkRepoAccess,
  deleteFileFromGitHub,
  getExistingImageSha,
  GitHubApiError,
  listImagesFolderContents,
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

  it('lists only image files inside images/ and returns empty on 404', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse([
          {
            name: 'zebra.png',
            path: 'images/zebra.png',
            sha: 's2',
            size: 1200,
            type: 'file',
            download_url: 'https://raw.githubusercontent.com/o/r/main/images/zebra.png?token=abc',
            html_url: 'https://github.com/o/r/blob/main/images/zebra.png',
          },
          {
            name: 'notes.txt',
            path: 'images/notes.txt',
            sha: 's3',
            size: 50,
            type: 'file',
            download_url: 'https://raw.githubusercontent.com/o/r/main/images/notes.txt',
            html_url: 'https://github.com/o/r/blob/main/images/notes.txt',
          },
          {
            name: 'subdir',
            path: 'images/subdir',
            sha: 'd1',
            size: 0,
            type: 'dir',
            download_url: null,
            html_url: 'https://github.com/o/r/tree/main/images/subdir',
          },
          {
            name: 'alpha.jpg',
            path: 'images/alpha.jpg',
            sha: 's1',
            size: 800,
            type: 'file',
            download_url: null,
            html_url: 'https://github.com/o/r/blob/main/images/alpha.jpg',
          },
        ])
      )
      .mockResolvedValueOnce(jsonResponse({ message: 'Not Found' }, 404)) as unknown as typeof fetch;

    const images = await listImagesFolderContents('tok', 'o', 'r', 'main', mockFetch);
    expect(images.map((img) => img.name)).toEqual(['alpha.jpg', 'zebra.png']);
    expect(images[1].rawUrl).toBe(
      'https://raw.githubusercontent.com/o/r/main/images/zebra.png?token=abc'
    );
    expect((mockFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(
      'https://api.github.com/repos/o/r/contents/images?ref=main'
    );

    const empty = await listImagesFolderContents('tok', 'o', 'r', 'main', mockFetch);
    expect(empty).toEqual([]);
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

  it('skips upload without PUT when conflictStrategy is skip and file already exists', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ sha: 'existing-sha' }, 200)) as unknown as typeof fetch;

    const result = await uploadImageToGitHub(
      {
        token: 'ghp_123',
        owner: 'octocat',
        repo: 'media',
        branch: 'main',
        fileName: 'cat.png',
        base64Content: 'SGVsbG8=',
        commitMessage: 'Upload cat',
        conflictStrategy: 'skip',
      },
      mockFetch
    );

    expect(result.skipped).toBe(true);
    expect(result.path).toBe('images/cat.png');
    expect(result.sha).toBe('existing-sha');
    expect(result.relativeMarkdown).toBe('![cat.png](./images/cat.png)');
    expect(mockFetch).toHaveBeenCalledTimes(1);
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

  it('retries delete with fresh sha on 409 conflict and supports 204 responses', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'sha does not match' }, 409))
      .mockResolvedValueOnce(jsonResponse({ sha: 'fresh-sha-2' }, 200))
      .mockResolvedValueOnce(new Response(null, { status: 204 })) as unknown as typeof fetch;

    await deleteFileFromGitHub(
      {
        token: 'ghp_123',
        owner: 'octocat',
        repo: 'media',
        branch: 'main',
        path: 'images/cat.png',
        sha: 'stale-sha-1',
      },
      mockFetch
    );

    const calls = (mockFetch as unknown as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls).toHaveLength(3);
    expect(JSON.parse(calls[0][1].body as string).sha).toBe('stale-sha-1');
    expect(JSON.parse(calls[2][1].body as string).sha).toBe('fresh-sha-2');
  });

  it('surfaces error when delete fails with 403 or 404', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'Resource not accessible by integration' }, 403))
      .mockResolvedValueOnce(jsonResponse({ message: 'Not Found' }, 404)) as unknown as typeof fetch;

    await expect(
      deleteFileFromGitHub(
        {
          token: 'ghp_123',
          owner: 'octocat',
          repo: 'media',
          branch: 'main',
          path: 'images/cat.png',
          sha: 'blob-sha-1',
        },
        mockFetch
      )
    ).rejects.toThrow(/Permission denied/);

    await expect(
      deleteFileFromGitHub(
        {
          token: 'ghp_123',
          owner: 'octocat',
          repo: 'media',
          branch: 'main',
          path: 'images/cat.png',
          sha: 'blob-sha-1',
        },
        mockFetch
      )
    ).rejects.toThrow(/404/);
  });

  it('skips pre-PUT existence check when skipExistenceCheck is true and handles 422 race', async () => {
    const fastFetch = vi.fn().mockResolvedValueOnce(
      jsonResponse({
        content: {
          path: 'images/new.png',
          sha: 'new-sha-1',
          html_url: 'https://github.com/octocat/media/blob/main/images/new.png',
          download_url: null,
        },
        commit: { sha: 'commit-1' },
      })
    ) as unknown as typeof fetch;

    const uploaded = await uploadImageToGitHub(
      {
        token: 'ghp_123',
        owner: 'octocat',
        repo: 'media',
        branch: 'main',
        fileName: 'new.png',
        base64Content: 'SGVsbG8=',
        commitMessage: 'Upload new.png',
        conflictStrategy: 'skip',
        skipExistenceCheck: true,
      },
      fastFetch
    );

    expect(uploaded.skipped).toBe(false);
    expect(fastFetch).toHaveBeenCalledTimes(1);

    const raceFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: '"sha" wasn\'t supplied.' }, 422))
      .mockResolvedValueOnce(jsonResponse({ sha: 'race-sha' }, 200)) as unknown as typeof fetch;

    const raced = await uploadImageToGitHub(
      {
        token: 'ghp_123',
        owner: 'octocat',
        repo: 'media',
        branch: 'main',
        fileName: 'dup.png',
        base64Content: 'SGVsbG8=',
        commitMessage: 'Upload dup.png',
        conflictStrategy: 'skip',
        skipExistenceCheck: true,
      },
      raceFetch
    );

    expect(raced.skipped).toBe(true);
    expect(raced.sha).toBe('race-sha');
    expect(raceFetch).toHaveBeenCalledTimes(2);
  });
});
