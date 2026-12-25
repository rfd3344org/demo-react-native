import AsyncStorage from '@react-native-async-storage/async-storage';
import type { UploadRecord } from '../types/github';

const HISTORY_KEY = 'github_uploader_history_v1';
const MAX_HISTORY_ITEMS = 100;

export async function loadUploadHistory(): Promise<UploadRecord[]> {
  const raw = await AsyncStorage.getItem(HISTORY_KEY);
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UploadRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveUploadHistory(records: UploadRecord[]): Promise<void> {
  const trimmed = records.slice(0, MAX_HISTORY_ITEMS);
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
}
