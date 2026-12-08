export interface ImageVault {
  saveImageBytes(
    transferId: string,
    bytes: Uint8Array,
    mimeType?: string | null,
  ): Promise<string>;
  readImageBytes(localUri: string): Promise<Uint8Array>;
  deleteImage(localUri: string): Promise<void>;
}

export function extensionForMimeType(mimeType?: string | null): string {
  switch (mimeType?.toLowerCase()) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    case 'image/jpeg':
    case 'image/jpg':
    default:
      return 'jpg';
  }
}
