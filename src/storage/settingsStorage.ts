import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { GitHubConfig } from '../types/github';

const TOKEN_KEY = 'github_uploader_pat';
const SETTINGS_KEY = 'github_uploader_settings_v3';
const LEGACY_SETTINGS_KEY = 'github_uploader_settings_v2';

export const DEFAULT_CONFIG: GitHubConfig = {
  token: '',
  owner: '',
  repo: '',
  branch: 'main',
  conflictStrategy: 'skip',
};

async function readToken(): Promise<string> {
  if (Platform.OS === 'web') {
    return (await AsyncStorage.getItem(TOKEN_KEY)) ?? '';
  }
  try {
    return (await SecureStore.getItemAsync(TOKEN_KEY)) ?? '';
  } catch {
    return (await AsyncStorage.getItem(TOKEN_KEY)) ?? '';
  }
}

async function writeToken(token: string): Promise<void> {
  const clean = token.trim();
  if (Platform.OS === 'web') {
    if (clean) {
      await AsyncStorage.setItem(TOKEN_KEY, clean);
    } else {
      await AsyncStorage.removeItem(TOKEN_KEY);
    }
    return;
  }

  try {
    if (clean) {
      await SecureStore.setItemAsync(TOKEN_KEY, clean);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    }
  } catch {
    if (clean) {
      await AsyncStorage.setItem(TOKEN_KEY, clean);
    } else {
      await AsyncStorage.removeItem(TOKEN_KEY);
    }
  }
}

export async function loadGitHubConfig(): Promise<GitHubConfig> {
  const [token, rawSettings, legacyRaw] = await Promise.all([
    readToken(),
    AsyncStorage.getItem(SETTINGS_KEY),
    AsyncStorage.getItem(LEGACY_SETTINGS_KEY),
  ]);

  const sourceRaw = rawSettings ?? legacyRaw;
  if (!sourceRaw) {
    return { ...DEFAULT_CONFIG, token };
  }

  try {
    const parsed = JSON.parse(sourceRaw) as Partial<Omit<GitHubConfig, 'token'>>;
    return {
      token,
      owner: parsed.owner ?? '',
      repo: parsed.repo ?? '',
      branch: parsed.branch || 'main',
      // When migrating from v2, switch default conflict handling to skip.
      conflictStrategy: rawSettings ? (parsed.conflictStrategy ?? 'skip') : 'skip',
    };
  } catch {
    return { ...DEFAULT_CONFIG, token };
  }
}

export async function saveGitHubConfig(config: GitHubConfig): Promise<void> {
  const { token, ...rest } = config;
  await Promise.all([
    writeToken(token),
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(rest)),
  ]);
}
