import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  checkRepoAccess,
  deleteFileFromGitHub,
  listUserRepos,
  uploadImageToGitHub,
  verifyGitHubToken,
} from '../services/githubApi';
import { loadUploadHistory, saveUploadHistory } from '../storage/historyStorage';
import {
  DEFAULT_CONFIG,
  loadGitHubConfig,
  saveGitHubConfig,
} from '../storage/settingsStorage';
import type {
  GitHubConfig,
  GitHubRepoSummary,
  GitHubUser,
  SelectedImage,
  UploadRecord,
} from '../types/github';
import { prepareOriginalImage } from '../utils/imagePrep';
import { sanitizeFileName } from '../utils/path';

interface UploadOptions {
  image: SelectedImage;
  fileName: string;
  commitMessage: string;
}

interface ConnectionCheckResult {
  user: GitHubUser;
  repo: GitHubRepoSummary;
}

interface AppContextValue {
  ready: boolean;
  config: GitHubConfig;
  isSignedIn: boolean;
  isConfigured: boolean;
  history: UploadRecord[];
  repos: GitHubRepoSummary[];
  loadingRepos: boolean;
  connectedUser: GitHubUser | null;
  connectedRepo: GitHubRepoSummary | null;
  authError: string | null;
  saveConfig: (next: GitHubConfig) => Promise<void>;
  selectTargetRepo: (repo: GitHubRepoSummary) => Promise<void>;
  refreshUserRepos: () => Promise<GitHubRepoSummary[]>;
  signInWithToken: (token: string, oauthClientId?: string) => Promise<GitHubUser>;
  signOut: () => Promise<void>;
  testConnection: (candidate?: GitHubConfig) => Promise<ConnectionCheckResult>;
  uploadImage: (options: UploadOptions) => Promise<UploadRecord>;
  deleteFromGitHubAndHistory: (record: UploadRecord) => Promise<void>;
  removeHistoryItem: (id: string) => Promise<void>;
  clearHistory: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<GitHubConfig>(DEFAULT_CONFIG);
  const [history, setHistory] = useState<UploadRecord[]>([]);
  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [connectedUser, setConnectedUser] = useState<GitHubUser | null>(null);
  const [connectedRepo, setConnectedRepo] = useState<GitHubRepoSummary | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const fetchReposForToken = useCallback(async (token: string): Promise<GitHubRepoSummary[]> => {
    setLoadingRepos(true);
    try {
      const items = await listUserRepos(token);
      setRepos(items);
      return items;
    } finally {
      setLoadingRepos(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [loadedConfig, loadedHistory] = await Promise.all([
          loadGitHubConfig(),
          loadUploadHistory(),
        ]);
        if (!active) return;
        setConfig(loadedConfig);
        setHistory(loadedHistory);

        if (loadedConfig.token.trim()) {
          try {
            const user = await verifyGitHubToken(loadedConfig.token);
            if (!active) return;
            setConnectedUser(user);
            void fetchReposForToken(loadedConfig.token).catch(() => {});
            if (loadedConfig.owner.trim() && loadedConfig.repo.trim()) {
              const repo = await checkRepoAccess(
                loadedConfig.token,
                loadedConfig.owner,
                loadedConfig.repo
              ).catch(() => null);
              if (active && repo) {
                setConnectedRepo(repo);
              }
            }
          } catch (err) {
            if (!active) return;
            setConnectedUser(null);
            setAuthError(
              err instanceof Error ? err.message : 'Saved GitHub session could not be verified.'
            );
          }
        }
      } finally {
        if (active) {
          setReady(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [fetchReposForToken]);

  const isSignedIn = Boolean(connectedUser && config.token.trim());
  const isConfigured = Boolean(
    isSignedIn && config.owner.trim() && config.repo.trim() && config.branch.trim()
  );

  const saveConfig = useCallback(async (next: GitHubConfig) => {
    const normalized: GitHubConfig = {
      ...next,
      token: next.token.trim(),
      oauthClientId: next.oauthClientId.trim(),
      owner: next.owner.trim(),
      repo: next.repo.trim(),
      branch: next.branch.trim() || 'main',
    };
    setConfig(normalized);
    await saveGitHubConfig(normalized);
  }, []);

  const selectTargetRepo = useCallback(
    async (repo: GitHubRepoSummary) => {
      const next: GitHubConfig = {
        ...config,
        owner: repo.owner,
        repo: repo.name,
        branch: repo.defaultBranch || 'main',
      };
      setConfig(next);
      setConnectedRepo(repo);
      await saveGitHubConfig(next);
    },
    [config]
  );

  const refreshUserRepos = useCallback(async (): Promise<GitHubRepoSummary[]> => {
    if (!config.token.trim()) {
      return [];
    }
    return await fetchReposForToken(config.token);
  }, [config.token, fetchReposForToken]);

  const signInWithToken = useCallback(
    async (token: string, oauthClientId?: string): Promise<GitHubUser> => {
      const cleanToken = token.trim();
      const user = await verifyGitHubToken(cleanToken);
      setAuthError(null);
      setConnectedUser(user);

      const nextConfig: GitHubConfig = {
        ...config,
        token: cleanToken,
        oauthClientId: oauthClientId !== undefined ? oauthClientId.trim() : config.oauthClientId,
      };
      setConfig(nextConfig);
      await saveGitHubConfig(nextConfig);

      void fetchReposForToken(cleanToken).catch(() => {});

      if (nextConfig.owner.trim() && nextConfig.repo.trim()) {
        const repo = await checkRepoAccess(
          cleanToken,
          nextConfig.owner,
          nextConfig.repo
        ).catch(() => null);
        setConnectedRepo(repo);
      }

      return user;
    },
    [config, fetchReposForToken]
  );

  const signOut = useCallback(async () => {
    const nextConfig: GitHubConfig = {
      ...config,
      token: '',
    };
    setConnectedUser(null);
    setConnectedRepo(null);
    setRepos([]);
    setAuthError(null);
    setConfig(nextConfig);
    await saveGitHubConfig(nextConfig);
  }, [config]);

  const testConnection = useCallback(
    async (candidate?: GitHubConfig): Promise<ConnectionCheckResult> => {
      const target = candidate ?? config;
      const user = await verifyGitHubToken(target.token);
      const repo = await checkRepoAccess(target.token, target.owner, target.repo);
      setConnectedUser(user);
      setConnectedRepo(repo);
      setAuthError(null);
      return { user, repo };
    },
    [config]
  );

  const uploadImage = useCallback(
    async (options: UploadOptions): Promise<UploadRecord> => {
      const prepared = await prepareOriginalImage(options.image);
      const finalFileName = sanitizeFileName(options.fileName, prepared.extension);

      const result = await uploadImageToGitHub({
        token: config.token,
        owner: config.owner,
        repo: config.repo,
        branch: config.branch,
        fileName: finalFileName,
        base64Content: prepared.base64,
        commitMessage: options.commitMessage,
        conflictStrategy: config.conflictStrategy,
      });

      const uploadedFileName = result.path.split('/').pop() ?? finalFileName;
      const record: UploadRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        owner: config.owner,
        repo: config.repo,
        branch: config.branch,
        path: result.path,
        fileName: uploadedFileName,
        sha: result.sha,
        commitSha: result.commitSha,
        commitMessage: options.commitMessage.trim() || `Upload ${uploadedFileName}`,
        byteLength: prepared.byteLength,
        width: prepared.width,
        height: prepared.height,
        htmlUrl: result.htmlUrl,
        rawUrl: result.rawUrl,
        cdnUrl: result.cdnUrl,
        markdown: result.markdown,
        relativePath: result.relativePath,
        relativeMarkdown: result.relativeMarkdown,
        localUri: prepared.uri,
        createdAt: new Date().toISOString(),
      };

      setHistory((prev) => {
        const next = [record, ...prev];
        void saveUploadHistory(next);
        return next;
      });

      return record;
    },
    [config]
  );

  const removeHistoryItem = useCallback(async (id: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item.id !== id);
      void saveUploadHistory(next);
      return next;
    });
  }, []);

  const deleteFromGitHubAndHistory = useCallback(
    async (record: UploadRecord) => {
      await deleteFileFromGitHub({
        token: config.token,
        owner: record.owner,
        repo: record.repo,
        branch: record.branch,
        path: record.path,
        sha: record.sha,
        commitMessage: `Delete ${record.fileName}`,
      });
      await removeHistoryItem(record.id);
    },
    [config.token, removeHistoryItem]
  );

  const clearHistory = useCallback(async () => {
    setHistory([]);
    await saveUploadHistory([]);
  }, []);

  return (
    <AppContext.Provider
      value={{
        ready,
        config,
        isSignedIn,
        isConfigured,
        history,
        repos,
        loadingRepos,
        connectedUser,
        connectedRepo,
        authError,
        saveConfig,
        selectTargetRepo,
        refreshUserRepos,
        signInWithToken,
        signOut,
        testConnection,
        uploadImage,
        deleteFromGitHubAndHistory,
        removeHistoryItem,
        clearHistory,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useAppState(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppState must be used within AppProvider');
  }
  return ctx;
}
