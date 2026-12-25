import { File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { Platform } from 'react-native';

function sanitizeTempName(fileName: string): string {
  const cleaned = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || `image-${Date.now()}.jpg`;
}

async function saveImageOnWeb(url: string, fileName: string): Promise<void> {
  if (typeof document === 'undefined') {
    throw new Error('Saving images is not available in this environment.');
  }

  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to download image (${response.status}).`);
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
  } catch {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

export async function saveImageToLibrary(url: string, fileName: string): Promise<void> {
  if (Platform.OS === 'web') {
    await saveImageOnWeb(url, fileName);
    return;
  }

  const permission = await MediaLibrary.requestPermissionsAsync(true, ['photo']);
  if (!permission.granted) {
    throw new Error('Photo library permission is required to save images.');
  }

  const tempFile = new File(
    Paths.cache,
    `save-${Date.now()}-${sanitizeTempName(fileName)}`
  );
  let downloaded: File | null = null;

  try {
    downloaded = await File.downloadFileAsync(url, tempFile, { idempotent: true });
    await MediaLibrary.Asset.create(downloaded.uri);
  } finally {
    try {
      if (downloaded?.exists) {
        downloaded.delete();
      } else if (tempFile.exists) {
        tempFile.delete();
      }
    } catch {
      // Best-effort temp file cleanup.
    }
  }
}
