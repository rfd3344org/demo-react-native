import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  checkRepoAccess,
  deleteFileFromGitHub,
  listImagesFolderContents,
  listUserRepos,
  uploadImageToGitHub,
  verifyGitHubToken,
} from '../services/githubApi';
import {
  DEFAULT_CONFIG,
  loadGitHubConfig,
  saveGitHubConfig,
} from '../storage/settingsStorage';
import type {
  GitHubConfig,
  GitHubRepoSummary,
  GitHubUser,
  RepoImageEntry,
  SelectedImage,
} from '../types/github';
import { prepareOriginalImage } from '../utils/imagePrep';
import { buildImagesRepoPath, sanitizeFileName } from '../utils/path';

export type UploadItemStatus = 'pending' | 'uploading' | 'uploaded' | 'skipped' | 'error';

export interface UploadQueueItem {
  id: string;
  image: SelectedImage;
  fileName: string;
  commitMessage: string;
  status: UploadItemStatus;
  error?: string;
}

export interface UploadProgressState {
  phase: 'scanning' | 'uploading';
  current: number;
  total: number;
  fileName: string;
  label: string;
}

export interface UploadSummary {
  uploaded: number;
  skipped: number;
  failed: number;
}

interface UploadOptions {
  image: SelectedImage;
  fileName: string;
  commitMessage: string;
  skipExistenceCheck?: boolean;
}

export type UploadImageOutcome =
  | {
      status: 'uploaded';
      path: string;
      fileName: string;
      byteLength: number;
      htmlUrl: string;
      rawUrl: string;
      cdnUrl: string;
      markdown: string;
      relativeMarkdown: string;
    }
  | {
      status: 'skipped';
      path: string;
      fileName: string;
      htmlUrl: string;
      rawUrl: string;
      cdnUrl: string;
      markdown: string;
      relativeMarkdown: string;
    };

interface ConnectionCheckResult {
  user: GitHubUser;
  repo: GitHubRepoSummary;
}

interface AppContextValue {
  ready: boolean;
  config: GitHubConfig;
  isSignedIn: boolean;
  isConfigured: boolean;
  repoImages: RepoImageEntry[];
  loadingRepoImages: boolean;
  repoImagesError: string | null;
  repos: GitHubRepoSummary[];
  loadingRepos: boolean;
  connectedUser: GitHubUser | null;
  connectedRepo: GitHubRepoSummary | null;
  authError: string | null;
  saveConfig: (next: GitHubConfig) => Promise<void>;
  selectTargetRepo: (repo: GitHubRepoSummary) => Promise<void>;
  refreshUserRepos: () => Promise<GitHubRepoSummary[]>;
  refreshRepoImages: () => Promise<void>;
  signInWithToken: (token: string) => Promise<GitHubUser>;
  signOut: () => Promise<void>;
  testConnection: (candidate?: GitHubConfig) => Promise<ConnectionCheckResult>;
  uploadQueue: UploadQueueItem[];
  uploading: boolean;
  uploadProgress: UploadProgressState | null;
  uploadError: string | null;
  lastUploadSummary: UploadSummary | null;
  addUploadItems: (items: UploadQueueItem[]) => void;
  removeUploadItem: (id: string) => void;
  clearUploadQueue: () => void;
  setUploadError: (message: string | null) => void;
  dismissUploadSummary: () => void;
  startUploadQueue: () => Promise<void>;
  uploadImage: (options: UploadOptions) => Promise<UploadImageOutcome>;
  deleteRepoImage: (entry: RepoImageEntry) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<GitHubConfig>(DEFAULT_CONFIG);
  const [repoImages, setRepoImages] = useState<RepoImageEntry[]>([]);
  const [loadingRepoImages, setLoadingRepoImages] = useState(false);
  const [repoImagesError, setRepoImagesError] = useState<string | null>(null);
  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [connectedUser, setConnectedUser] = useState<GitHubUser | null>(null);
  const [connectedRepo, setConnectedRepo] = useState<GitHubRepoSummary | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lastUploadSummary, setLastUploadSummary] = useState<UploadSummary | null>(null);
  const uploadingRef = useRef(false);
  const repoImagesRequestIdRef = useRef(0);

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
        const loadedConfig = await loadGitHubConfig();
        if (!active) return;
        setConfig(loadedConfig);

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

  const refreshRepoImages = useCallback(async () => {
    const requestId = ++repoImagesRequestIdRef.current;
    if (!isConfigured) {
      setRepoImages([]);
      setRepoImagesError(null);
      setLoadingRepoImages(false);
      return;
    }
    setLoadingRepoImages(true);
    setRepoImagesError(null);
    try {
      const items = await listImagesFolderContents(
        config.token,
        config.owner,
        config.repo,
        config.branch
      );
      if (repoImagesRequestIdRef.current !== requestId) {
        return;
      }
      const deduped = Array.from(new Map(items.map((item) => [item.path, item])).values());
      setRepoImages(deduped);
    } catch (err) {
      if (repoImagesRequestIdRef.current !== requestId) {
        return;
      }
      setRepoImagesError(
        err instanceof Error ? err.message : 'Failed to load images folder from repository.'
      );
    } finally {
      if (repoImagesRequestIdRef.current === requestId) {
        setLoadingRepoImages(false);
      }
    }
  }, [isConfigured, config.token, config.owner, config.repo, config.branch]);

  useEffect(() => {
    if (ready && isConfigured) {
      void refreshRepoImages();
    } else if (ready && !isConfigured) {
      setRepoImages([]);
      setRepoImagesError(null);
    }
  }, [ready, isConfigured, refreshRepoImages]);

  const saveConfig = useCallback(
    async (next: GitHubConfig) => {
      const normalized: GitHubConfig = {
        ...next,
        token: next.token.trim(),
        owner: next.owner.trim(),
        repo: next.repo.trim(),
        branch: next.branch.trim() || 'main',
      };
      const targetChanged =
        normalized.owner !== config.owner ||
        normalized.repo !== config.repo ||
        normalized.branch !== config.branch;
      if (targetChanged) {
        repoImagesRequestIdRef.current += 1;
        setRepoImages([]);
        setRepoImagesError(null);
      }
      setConfig(normalized);
      await saveGitHubConfig(normalized);
    },
    [config.owner, config.repo, config.branch]
  );

  const selectTargetRepo = useCallback(
    async (repo: GitHubRepoSummary) => {
      const next: GitHubConfig = {
        ...config,
        owner: repo.owner,
        repo: repo.name,
        branch: repo.defaultBranch || 'main',
      };
      const targetChanged =
        next.owner !== config.owner ||
        next.repo !== config.repo ||
        next.branch !== config.branch;
      if (targetChanged) {
        repoImagesRequestIdRef.current += 1;
        setRepoImages([]);
        setRepoImagesError(null);
      }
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
    async (token: string): Promise<GitHubUser> => {
      const cleanToken = token.trim();
      const user = await verifyGitHubToken(cleanToken);
      setAuthError(null);
      setConnectedUser(user);

      const nextConfig: GitHubConfig = {
        ...config,
        token: cleanToken,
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
    repoImagesRequestIdRef.current += 1;
    setRepoImages([]);
    setRepoImagesError(null);
    setLoadingRepoImages(false);
    setAuthError(null);
    setUploadQueue([]);
    setUploading(false);
    uploadingRef.current = false;
    setUploadProgress(null);
    setUploadError(null);
    setLastUploadSummary(null);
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
    async (options: UploadOptions): Promise<UploadImageOutcome> => {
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
        conflictStrategy: options.skipExistenceCheck ? 'skip' : config.conflictStrategy,
        skipExistenceCheck: options.skipExistenceCheck,
      });

      const uploadedFileName = result.path.split('/').pop() ?? finalFileName;
      if (result.skipped) {
        return {
          status: 'skipped',
          path: result.path,
          fileName: uploadedFileName,
          htmlUrl: result.htmlUrl,
          rawUrl: result.rawUrl,
          cdnUrl: result.cdnUrl,
          markdown: result.markdown,
          relativeMarkdown: result.relativeMarkdown,
        };
      }

      const nextEntry: RepoImageEntry = {
        name: uploadedFileName,
        path: result.path,
        sha: result.sha,
        size: prepared.byteLength,
        htmlUrl: result.htmlUrl,
        rawUrl: result.rawUrl,
        cdnUrl: result.cdnUrl,
        markdown: result.markdown,
        relativeMarkdown: result.relativeMarkdown,
      };
      setRepoImages((prev) =>
        [...prev.filter((item) => item.path !== nextEntry.path), nextEntry].sort((a, b) =>
          a.name.localeCompare(b.name)
        )
      );

      return {
        status: 'uploaded',
        path: result.path,
        fileName: uploadedFileName,
        byteLength: prepared.byteLength,
        htmlUrl: result.htmlUrl,
        rawUrl: result.rawUrl,
        cdnUrl: result.cdnUrl,
        markdown: result.markdown,
        relativeMarkdown: result.relativeMarkdown,
      };
    },
    [config]
  );

  const addUploadItems = useCallback((items: UploadQueueItem[]) => {
    if (!items.length) return;
    setUploadQueue((prev) => {
      const seenPaths = new Set(
        prev.map((item) => buildImagesRepoPath(item.fileName).toLowerCase())
      );
      const uniqueNew: UploadQueueItem[] = [];
      for (const item of items) {
        const key = buildImagesRepoPath(item.fileName).toLowerCase();
        if (seenPaths.has(key)) continue;
        seenPaths.add(key);
        uniqueNew.push({ ...item, status: 'pending', error: undefined });
      }
      return uniqueNew.length ? [...prev, ...uniqueNew] : prev;
    });
    setLastUploadSummary(null);
    setUploadError(null);
  }, []);

  const removeUploadItem = useCallback((id: string) => {
    setUploadQueue((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearUploadQueue = useCallback(() => {
    setUploadQueue([]);
    setUploadError(null);
  }, []);

  const dismissUploadSummary = useCallback(() => {
    setLastUploadSummary(null);
  }, []);

  const startUploadQueue = useCallback(async () => {
    if (uploadingRef.current || !uploadQueue.length || !isConfigured) {
      return;
    }

    const snapshot = [...uploadQueue];
    uploadingRef.current = true;
    setUploading(true);
    setUploadError(null);
    setLastUploadSummary(null);

    let uploadedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    const finishedIds = new Set<string>();

    try {
      setUploadProgress({
        phase: 'scanning',
        current: 0,
        total: snapshot.length,
        fileName: '',
        label: 'Scanning images/ folder...',
      });

      const remoteItems = await listImagesFolderContents(
        config.token,
        config.owner,
        config.repo,
        config.branch
      );
      const dedupedRemote = Array.from(
        new Map(remoteItems.map((item) => [item.path, item])).values()
      );
      setRepoImages(dedupedRemote);

      const existingPaths = new Set(dedupedRemote.map((item) => item.path.toLowerCase()));
      const seenBatchPaths = new Set<string>();
      const toUpload: UploadQueueItem[] = [];
      const skippedIds = new Set<string>();

      for (const item of snapshot) {
        const targetPath = buildImagesRepoPath(item.fileName).toLowerCase();
        if (existingPaths.has(targetPath) || seenBatchPaths.has(targetPath)) {
          skippedIds.add(item.id);
          finishedIds.add(item.id);
          skippedCount += 1;
        } else {
          seenBatchPaths.add(targetPath);
          toUpload.push(item);
        }
      }

      if (skippedIds.size > 0) {
        setUploadQueue((prev) =>
          prev.map((item) =>
            skippedIds.has(item.id) ? { ...item, status: 'skipped', error: undefined } : item
          )
        );
      }

      for (let i = 0; i < toUpload.length; i += 1) {
        const item = toUpload[i];
        setUploadProgress({
          phase: 'uploading',
          current: i + 1,
          total: toUpload.length,
          fileName: item.fileName,
          label:
            toUpload.length > 1
              ? `Uploading ${i + 1} of ${toUpload.length}: ${item.fileName}...`
              : `Uploading ${item.fileName}...`,
        });

        setUploadQueue((prev) =>
          prev.map((entry) =>
            entry.id === item.id ? { ...entry, status: 'uploading', error: undefined } : entry
          )
        );

        try {
          const outcome = await uploadImage({
            image: item.image,
            fileName: item.fileName,
            commitMessage: item.commitMessage,
            skipExistenceCheck: true,
          });
          finishedIds.add(item.id);
          if (outcome.status === 'uploaded') {
            uploadedCount += 1;
            setUploadQueue((prev) =>
              prev.map((entry) =>
                entry.id === item.id ? { ...entry, status: 'uploaded' } : entry
              )
            );
          } else {
            skippedCount += 1;
            setUploadQueue((prev) =>
              prev.map((entry) =>
                entry.id === item.id ? { ...entry, status: 'skipped' } : entry
              )
            );
          }
        } catch (err) {
          failedCount += 1;
          const message = err instanceof Error ? err.message : 'Upload failed.';
          setUploadError(message);
          setUploadQueue((prev) =>
            prev.map((entry) =>
              entry.id === item.id ? { ...entry, status: 'error', error: message } : entry
            )
          );
        }
      }

      setLastUploadSummary({
        uploaded: uploadedCount,
        skipped: skippedCount,
        failed: failedCount,
      });

      if (failedCount === 0) {
        setUploadQueue((prev) => prev.filter((item) => !finishedIds.has(item.id)));
      } else {
        setUploadQueue((prev) =>
          prev.filter((item) => !finishedIds.has(item.id) || item.status === 'error')
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to scan images folder.';
      setUploadError(msg);
    } finally {
      uploadingRef.current = false;
      setUploading(false);
      setUploadProgress(null);
    }
  }, [uploadQueue, uploadImage, isConfigured, config.token, config.owner, config.repo, config.branch]);

  const deleteRepoImage = useCallback(
    async (entry: RepoImageEntry) => {
      await deleteFileFromGitHub({
        token: config.token,
        owner: config.owner,
        repo: config.repo,
        branch: config.branch,
        path: entry.path,
        sha: entry.sha,
        commitMessage: `Delete ${entry.name}`,
      });
      setRepoImages((prev) => prev.filter((item) => item.path !== entry.path));
    },
    [config.token, config.owner, config.repo, config.branch]
  );

  return (
    <AppContext.Provider
      value={{
        ready,
        config,
        isSignedIn,
        isConfigured,
        repoImages,
        loadingRepoImages,
        repoImagesError,
        repos,
        loadingRepos,
        connectedUser,
        connectedRepo,
        authError,
        saveConfig,
        selectTargetRepo,
        refreshUserRepos,
        refreshRepoImages,
        signInWithToken,
        signOut,
        testConnection,
        uploadQueue,
        uploading,
        uploadProgress,
        uploadError,
        lastUploadSummary,
        addUploadItems,
        removeUploadItem,
        clearUploadQueue,
        setUploadError,
        dismissUploadSummary,
        startUploadQueue,
        uploadImage,
        deleteRepoImage,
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
