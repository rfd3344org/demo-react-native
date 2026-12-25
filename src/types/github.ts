export type ConflictStrategy = 'rename' | 'overwrite' | 'fail';

export interface GitHubConfig {
  token: string;
  oauthClientId: string;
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

export interface DeviceCodeResponse {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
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

export interface UploadRecord {
  id: string;
  owner: string;
  repo: string;
  branch: string;
  path: string;
  fileName: string;
  sha: string;
  commitSha: string;
  commitMessage: string;
  byteLength: number;
  width: number;
  height: number;
  htmlUrl: string;
  rawUrl: string;
  cdnUrl: string;
  markdown: string;
  relativePath?: string;
  relativeMarkdown?: string;
  localUri?: string;
  createdAt: string;
}
