import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

const THUMB_MAX_DIMENSION = 400;
const THUMB_JPEG_QUALITY = 0.7;
const MAX_CONCURRENT_THUMBS = 3;
const SKIP_THUMB_EXTENSIONS = new Set(['svg', 'gif']);

const inFlightThumbs = new Map<string, Promise<string>>();
let activeThumbJobs = 0;
const pendingQueue: Array<() => void> = [];

async function runWithConcurrency<T>(fn: () => Promise<T>): Promise<T> {
  if (activeThumbJobs >= MAX_CONCURRENT_THUMBS) {
    await new Promise<void>((resolve) => {
      pendingQueue.push(resolve);
    });
  }
  activeThumbJobs += 1;
  try {
    return await fn();
  } finally {
    activeThumbJobs -= 1;
    const next = pendingQueue.shift();
    if (next) {
      next();
    }
  }
}

function getExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return '';
  return name.slice(dot + 1).toLowerCase();
}

function getThumbKey(sha: string): string {
  return sha.replace(/[^a-zA-Z0-9_-]/g, '');
}

function getThumbsDirectory(): Directory {
  const dir = new Directory(Paths.cache, 'thumbs');
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return dir;
}

export async function getPreviewThumbnailUri(item: {
  rawUrl: string;
  name: string;
  sha: string;
}): Promise<string> {
  if (Platform.OS === 'web') {
    return item.rawUrl;
  }

  const ext = getExtension(item.name);
  if (SKIP_THUMB_EXTENSIONS.has(ext)) {
    return item.rawUrl;
  }

  const key = getThumbKey(item.sha);
  if (!key) {
    return item.rawUrl;
  }

  // Fast path: return cached thumbnail immediately without entering the download queue.
  try {
    const cachedFile = new File(getThumbsDirectory(), `${key}.jpg`);
    if (cachedFile.exists) {
      return cachedFile.uri;
    }
  } catch {
    // Fall through to generation.
  }

  const existingPromise = inFlightThumbs.get(key);
  if (existingPromise) {
    return existingPromise;
  }

  const task = runWithConcurrency(async (): Promise<string> => {
    let tempSource: File | null = null;
    let savedThumbFile: File | null = null;
    let context: ReturnType<typeof ImageManipulator.manipulate> | null = null;
    let imageRef: Awaited<ReturnType<ReturnType<typeof ImageManipulator.manipulate>['renderAsync']>> | null =
      null;
    try {
      const thumbsDir = getThumbsDirectory();
      const cachedFile = new File(thumbsDir, `${key}.jpg`);
      if (cachedFile.exists) {
        return cachedFile.uri;
      }

      const sourceExt = ext || 'jpg';
      tempSource = new File(thumbsDir, `tmp-${key}.${sourceExt}`);
      const downloaded = await File.downloadFileAsync(item.rawUrl, tempSource, {
        idempotent: true,
      });

      context = ImageManipulator.manipulate(downloaded.uri, {
        maxWidth: THUMB_MAX_DIMENSION,
        maxHeight: THUMB_MAX_DIMENSION,
      });
      imageRef = await context.renderAsync();
      const result = await imageRef.saveAsync({
        format: SaveFormat.JPEG,
        compress: THUMB_JPEG_QUALITY,
      });

      savedThumbFile = new File(result.uri);
      if (savedThumbFile.exists) {
        await savedThumbFile.copy(cachedFile, { overwrite: true });
        return cachedFile.uri;
      }

      return result.uri;
    } catch {
      return item.rawUrl;
    } finally {
      try {
        imageRef?.release();
      } catch {
        // Ignore native release failure.
      }
      try {
        context?.release();
      } catch {
        // Ignore native release failure.
      }
      try {
        if (tempSource?.exists) {
          tempSource.delete();
        }
      } catch {
        // Ignore cleanup failure.
      }
      try {
        if (savedThumbFile?.exists) {
          savedThumbFile.delete();
        }
      } catch {
        // Ignore cleanup failure.
      }
    }
  });

  inFlightThumbs.set(key, task);
  try {
    return await task;
  } finally {
    inFlightThumbs.delete(key);
  }
}
