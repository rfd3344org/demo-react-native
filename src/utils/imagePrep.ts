import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export interface PickedImageInfo {
  uri: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  byteSize: number;
}

export interface PreparedImagePayload {
  uri: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  bytes: Uint8Array;
}

const MAX_BLE_IMAGE_DIMENSION = 1280;

export async function pickImageFromLibrary(): Promise<PickedImageInfo | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Photo library permission is required to pick an image.');
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  if (!asset) {
    return null;
  }

  const file = new File(asset.uri);
  const bytes = await file.bytes();
  const fallbackName = `image_${Date.now()}.jpg`;

  return {
    uri: asset.uri,
    fileName: asset.fileName ?? fallbackName,
    mimeType: asset.mimeType ?? 'image/jpeg',
    width: asset.width,
    height: asset.height,
    byteSize: asset.fileSize ?? bytes.length,
  };
}

export async function prepareImageForBle(
  picked: PickedImageInfo,
  optimizeForBle: boolean,
): Promise<PreparedImagePayload> {
  if (!optimizeForBle) {
    const bytes = await new File(picked.uri).bytes();
    return {
      uri: picked.uri,
      fileName: picked.fileName,
      mimeType: picked.mimeType,
      width: picked.width,
      height: picked.height,
      bytes,
    };
  }

  const ctx = ImageManipulator.manipulate(picked.uri);
  const longestSide = Math.max(picked.width, picked.height);
  if (longestSide > MAX_BLE_IMAGE_DIMENSION) {
    if (picked.width >= picked.height) {
      ctx.resize({ width: MAX_BLE_IMAGE_DIMENSION });
    } else {
      ctx.resize({ height: MAX_BLE_IMAGE_DIMENSION });
    }
  }

  const rendered = await ctx.renderAsync();
  const saved = await rendered.saveAsync({
    compress: 0.78,
    format: SaveFormat.JPEG,
  });
  const bytes = await new File(saved.uri).bytes();

  const baseName = picked.fileName.replace(/\.[^.]+$/, '');
  return {
    uri: saved.uri,
    fileName: `${baseName}_ble.jpg`,
    mimeType: 'image/jpeg',
    width: saved.width,
    height: saved.height,
    bytes,
  };
}
