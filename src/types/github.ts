export type ConflictStrategy = 'skip' | 'rename' | 'overwrite' | 'fail';

export interface GitHubConfig {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  conflictStrategy: ConflictStrategy;
}

export interface GitHubUser {
  login: string;
  name: string | null;
  avatarUrl: string;
}

export interface GitHubRepoSummary {
  fullName: string;
  owner: string;
  name: string;
  defaultBranch: string;
  isPrivate: boolean;
  canPush: boolean;
}

export interface SelectedImage {
  uri: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  fileSize?: number;
  base64?: string;
}

export interface PreparedImage {
  uri: string;
  base64: string;
  width: number;
  height: number;
  byteLength: number;
  extension: string;
}

export interface RepoImageEntry {
  name: string;
  path: string;
  sha: string;
  size: number;
  htmlUrl: string;
  rawUrl: string;
  cdnUrl: string;
  markdown: string;
  relativeMarkdown: string;
}
