export const UPLOAD_FOLDER = 'images';

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'avif', 'svg']);

export function isImageFileName(name: string): boolean {
  const dotIndex = name.lastIndexOf('.');
  if (dotIndex <= 0) {
    return false;
  }
  const ext = name.slice(dotIndex + 1).toLowerCase();
  return IMAGE_EXTENSIONS.has(ext);
}

export function parseRepoSlug(input: string): { owner: string; repo: string } | null {
  const trimmed = input
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length !== 2) {
    return null;
  }
  return { owner: parts[0], repo: parts[1] };
}

export function sanitizeFileName(rawName: string, fallbackExt = 'jpg'): string {
  const cleaned = rawName.trim().split('/').pop()?.split('\\').pop() ?? '';
  const dotIndex = cleaned.lastIndexOf('.');
  let stem = dotIndex > 0 ? cleaned.slice(0, dotIndex) : cleaned;
  let ext = dotIndex > 0 ? cleaned.slice(dotIndex + 1).toLowerCase() : '';

  stem = stem
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');

  if (!stem) {
    stem = `image-${Date.now()}`;
  }

  ext = ext.replace(/[^a-z0-9]/g, '');
  if (!IMAGE_EXTENSIONS.has(ext)) {
    ext = fallbackExt.replace(/^\./, '').toLowerCase() || 'jpg';
  }

  return `${stem}.${ext}`;
}

export function generateDefaultFileName(extension = 'jpg', now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    '-',
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('');
  const rand = Math.random().toString(36).slice(2, 6);
  const cleanExt = extension.replace(/^\./, '').toLowerCase() || 'jpg';
  return `img-${stamp}-${rand}.${cleanExt}`;
}

export function appendSuffixToFileName(fileName: string, suffix: string): string {
  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex <= 0) {
    return `${fileName}-${suffix}`;
  }
  const stem = fileName.slice(0, dotIndex);
  const ext = fileName.slice(dotIndex);
  return `${stem}-${suffix}${ext}`;
}

export function buildImagesRepoPath(fileName: string, fallbackExt = 'jpg'): string {
  const cleanName = sanitizeFileName(fileName, fallbackExt);
  return `${UPLOAD_FOLDER}/${cleanName}`;
}

export function encodeRepoPath(repoPath: string): string {
  return repoPath
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export function buildGitHubUrls(params: {
  owner: string;
  repo: string;
  branch: string;
  path: string;
  downloadUrl?: string | null;
  altText?: string;
}): {
  htmlUrl: string;
  rawUrl: string;
  cdnUrl: string;
  markdown: string;
  relativePath: string;
  relativeMarkdown: string;
} {
  const owner = encodeURIComponent(params.owner.trim());
  const repo = encodeURIComponent(params.repo.trim());
  const branch = encodeURIComponent(params.branch.trim());
  const cleanPath = params.path.replace(/^\/+/, '');
  const encodedPath = encodeRepoPath(cleanPath);

  const htmlUrl = `https://github.com/${owner}/${repo}/blob/${branch}/${encodedPath}`;
  const rawUrl =
    params.downloadUrl?.trim() ||
    `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${encodedPath}`;
  const cdnUrl = `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/${encodedPath}`;
  const alt = (params.altText ?? cleanPath.split('/').pop() ?? 'image').replace(/[\[\]]/g, '');
  const markdown = `![${alt}](${rawUrl})`;
  const relativePath = `./${cleanPath}`;
  const relativeMarkdown = `![${alt}](./${encodedPath})`;

  return { htmlUrl, rawUrl, cdnUrl, markdown, relativePath, relativeMarkdown };
}

export function stripBase64DataUrlPrefix(value: string): string {
  const trimmed = value.trim();
  const commaIdx = trimmed.indexOf(',');
  if (trimmed.startsWith('data:') && commaIdx !== -1) {
    return trimmed.slice(commaIdx + 1).replace(/\s+/g, '');
  }
  return trimmed.replace(/\s+/g, '');
}

export function estimateBase64ByteLength(base64: string): number {
  const clean = stripBase64DataUrlPrefix(base64);
  if (!clean) {
    return 0;
  }
  let padding = 0;
  if (clean.endsWith('==')) {
    padding = 2;
  } else if (clean.endsWith('=')) {
    padding = 1;
  }
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return date.toLocaleString();
}
