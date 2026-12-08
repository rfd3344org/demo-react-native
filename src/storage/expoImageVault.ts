import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageVault, extensionForMimeType } from './imageVault';

export class ExpoImageVault implements ImageVault {
  private memoryFallback = new Map<string, Uint8Array>();

  private ensureImagesDir(): Directory {
    const dir = new Directory(Paths.document, 'transfers', 'images');
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    return dir;
  }

  async saveImageBytes(
    transferId: string,
    bytes: Uint8Array,
    mimeType?: string | null,
  ): Promise<string> {
    if (Platform.OS === 'web') {
      return this.saveToMemory(transferId, bytes, mimeType);
    }
    try {
      const dir = this.ensureImagesDir();
      const ext = extensionForMimeType(mimeType);
      const safeId = transferId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const file = new File(dir, `${safeId}.${ext}`);
      await file.write(bytes);
      return file.uri;
    } catch {
      return this.saveToMemory(transferId, bytes, mimeType);
    }
  }

  async readImageBytes(localUri: string): Promise<Uint8Array> {
    const mem = this.memoryFallback.get(localUri);
    if (mem) {
      return mem;
    }
    const file = new File(localUri);
    if (!file.exists) {
      throw new Error(`Stored image file no longer exists: ${localUri}`);
    }
    return file.bytes();
  }

  async deleteImage(localUri: string): Promise<void> {
    if (this.memoryFallback.delete(localUri)) {
      return;
    }
    const file = new File(localUri);
    if (file.exists) {
      file.delete();
    }
  }

  private saveToMemory(
    transferId: string,
    bytes: Uint8Array,
    mimeType?: string | null,
  ): string {
    const mime = mimeType || 'image/png';
    const b64 = uint8ToBase64(bytes);
    const dataUri = `data:${mime};base64,${b64}`;
    this.memoryFallback.set(dataUri, new Uint8Array(bytes));
    return dataUri;
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    const triple = (a << 16) | (b << 8) | c;
    out += chars[(triple >> 18) & 63];
    out += chars[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? chars[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? chars[triple & 63] : '=';
  }
  return out;
}
