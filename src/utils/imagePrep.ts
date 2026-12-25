import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import type { PreparedImage, SelectedImage } from '../types/github';
import {
  estimateBase64ByteLength,
  stripBase64DataUrlPrefix,
} from './path';

function inferExtension(fileName: string, mimeType: string): string {
  const fromName = fileName.split('.').pop()?.toLowerCase();
  if (fromName && ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'avif', 'svg'].includes(fromName)) {
    return fromName;
  }
  const fromMime = mimeType.split('/')[1]?.toLowerCase();
  if (fromMime === 'jpeg') return 'jpg';
  if (fromMime === 'svg+xml') return 'svg';
  if (fromMime && ['png', 'webp', 'gif', 'avif'].includes(fromMime)) return fromMime;
  return 'jpg';
}

async function readUriAsBase64(uri: string): Promise<string> {
  if (uri.startsWith('data:')) {
    return stripBase64DataUrlPrefix(uri);
  }

  if (Platform.OS === 'web') {
    const response = await fetch(uri);
    const blob = await response.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          resolve(stripBase64DataUrlPrefix(reader.result));
        } else {
          reject(new Error('Failed to read original image bytes on web.'));
        }
      };
      reader.onerror = () => reject(new Error('FileReader failed to read selected image.'));
      reader.readAsDataURL(blob);
    });
  }

  const file = new File(uri);
  return await file.base64();
}

export async function prepareOriginalImage(image: SelectedImage): Promise<PreparedImage> {
  const base64 = image.base64
    ? stripBase64DataUrlPrefix(image.base64)
    : await readUriAsBase64(image.uri);
  const extension = inferExtension(image.fileName, image.mimeType);

  return {
    uri: image.uri,
    base64,
    width: image.width,
    height: image.height,
    byteLength: image.fileSize ?? estimateBase64ByteLength(base64),
    extension,
  };
}
