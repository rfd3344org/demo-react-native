import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBanner } from '../components/StatusBanner';
import {
  pollDeviceAccessToken,
  requestDeviceCode,
} from '../services/githubApi';
import { useAppState } from '../state/AppContext';
import { Colors } from '../theme/colors';
import type { DeviceCodeResponse } from '../types/github';

type LoginMode = 'pat' | 'device';

const CREATE_PAT_URL =
  'https://github.com/settings/tokens/new?scopes=repo&description=GitHub%20Image%20Uploader';

export const LoginScreen: React.FC = () => {
  const { config, authError, signInWithToken } = useAppState();

  const [mode, setMode] = useState<LoginMode>('pat');
  const [token, setToken] = useState(config.token);
  const [showToken, setShowToken] = useState(false);
  const [clientId, setClientId] = useState(config.oauthClientId);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(authError);

  const [deviceSession, setDeviceSession] = useState<DeviceCodeResponse | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const pollingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollingCancelledRef = useRef(false);

  useEffect(() => {
    setErrorMsg(authError);
  }, [authError]);

  useEffect(() => {
    return () => {
      pollingCancelledRef.current = true;
      if (pollingTimerRef.current) {
        clearTimeout(pollingTimerRef.current);
      }
    };
  }, []);

  const stopDevicePolling = () => {
    pollingCancelledRef.current = true;
    if (pollingTimerRef.current) {
      clearTimeout(pollingTimerRef.current);
      pollingTimerRef.current = null;
    }
    setDeviceSession(null);
  };

  const handlePatSignIn = async () => {
    if (!token.trim()) {
      setErrorMsg('Please paste your GitHub Personal Access Token.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      await signInWithToken(token);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'GitHub sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const startDeviceFlow = async () => {
    const cleanClientId = clientId.trim();
    if (!cleanClientId) {
      setErrorMsg('Enter your GitHub OAuth App Client ID first.');
      return;
    }

    stopDevicePolling();
    pollingCancelledRef.current = false;
    setLoading(true);
    setErrorMsg(null);

    try {
      const session = await requestDeviceCode(cleanClientId, 'repo');
      setDeviceSession(session);
      setLoading(false);

      let intervalMs = Math.max(5, session.interval) * 1000;
      const poll = async () => {
        if (pollingCancelledRef.current) return;
        try {
          const result = await pollDeviceAccessToken(cleanClientId, session.deviceCode);
          if (pollingCancelledRef.current) return;
          if (result.status === 'authorized') {
            stopDevicePolling();
            setLoading(true);
            await signInWithToken(result.accessToken, cleanClientId);
            setLoading(false);
            return;
          }
          if (result.slowDown) {
            intervalMs += 5000;
          }
          pollingTimerRef.current = setTimeout(() => {
            void poll();
          }, intervalMs);
        } catch (err) {
          if (pollingCancelledRef.current) return;
          stopDevicePolling();
          setErrorMsg(err instanceof Error ? err.message : 'GitHub OAuth login failed.');
        }
      };

      pollingTimerRef.current = setTimeout(() => {
        void poll();
      }, intervalMs);
    } catch (err) {
      setLoading(false);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not start GitHub Device Flow. On web, use a Personal Access Token instead.'
      );
    }
  };

  const handleCopyDeviceCode = async () => {
    if (!deviceSession) return;
    await Clipboard.setStringAsync(deviceSession.userCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.hero}>
          <View style={styles.logoCircle}>
            <Ionicons name="logo-github" size={42} color={Colors.dark} />
          </View>
          <Text style={styles.title}>Sign in to GitHub</Text>
          <Text style={styles.subtitle}>
            Connect your GitHub account first so you can browse repositories and upload images.
          </Text>
        </View>

        <View style={styles.modeSwitch}>
          <TouchableOpacity
            style={[styles.modeBtn, mode === 'pat' && styles.modeBtnActive]}
            onPress={() => {
              stopDevicePolling();
              setErrorMsg(null);
              setMode('pat');
            }}
          >
            <Text style={[styles.modeText, mode === 'pat' && styles.modeTextActive]}>
              Access Token (PAT)
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeBtn, mode === 'device' && styles.modeBtnActive]}
            onPress={() => {
              setErrorMsg(null);
              setMode('device');
            }}
          >
            <Text style={[styles.modeText, mode === 'device' && styles.modeTextActive]}>
              OAuth Device Login
            </Text>
          </TouchableOpacity>
        </View>

        {errorMsg ? <StatusBanner tone="error" message={errorMsg} /> : null}

        {mode === 'pat' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Personal Access Token</Text>
            <Text style={styles.helpText}>
              Works on iOS, Android, and Web. Create a GitHub token with{' '}
              <Text style={styles.bold}>repo</Text> (or fine-grained{' '}
              <Text style={styles.bold}>Contents: Read & write</Text>) permission.
            </Text>

            <TouchableOpacity
              style={styles.createTokenLink}
              onPress={() => void Linking.openURL(CREATE_PAT_URL)}
            >
              <Ionicons name="open-outline" size={16} color={Colors.primary} />
              <Text style={styles.createTokenLinkText}>
                Create a GitHub Token in Browser
              </Text>
            </TouchableOpacity>

            <View style={styles.field}>
              <Text style={styles.label}>GitHub Token</Text>
              <View style={styles.tokenRow}>
                <TextInput
                  style={[styles.input, styles.tokenInput]}
                  value={token}
                  onChangeText={setToken}
                  placeholder="ghp_... or github_pat_..."
                  secureTextEntry={!showToken}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!loading}
                />
                <TouchableOpacity
                  style={styles.eyeBtn}
                  onPress={() => setShowToken((prev) => !prev)}
                >
                  <Ionicons
                    name={showToken ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={Colors.textSecondary}
                  />
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.primaryBtn, loading && styles.btnDisabled]}
              onPress={() => void handlePatSignIn()}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Ionicons name="log-in-outline" size={20} color="#FFFFFF" />
              )}
              <Text style={styles.primaryBtnText}>
                {loading ? 'Signing in...' : 'Sign In with GitHub'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>GitHub OAuth Device Flow</Text>
            <Text style={styles.helpText}>
              Sign in via your browser using a GitHub OAuth App with{' '}
              <Text style={styles.bold}>Device Flow</Text> enabled (no backend server required on
              iOS & Android).
            </Text>

            {Platform.OS === 'web' ? (
              <StatusBanner
                tone="warning"
                message="GitHub's OAuth device endpoint blocks browser CORS requests. On Web, use Access Token (PAT) login."
              />
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>GitHub OAuth App Client ID</Text>
              <TextInput
                style={styles.input}
                value={clientId}
                onChangeText={setClientId}
                placeholder="Ov23li..."
                autoCapitalize="none"
                autoCorrect={false}
                editable={!loading && !deviceSession}
              />
            </View>

            {!deviceSession ? (
              <TouchableOpacity
                style={[styles.primaryBtn, loading && styles.btnDisabled]}
                onPress={() => void startDeviceFlow()}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Ionicons name="logo-github" size={20} color="#FFFFFF" />
                )}
                <Text style={styles.primaryBtnText}>
                  {loading ? 'Starting login...' : 'Continue with GitHub'}
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.deviceBox}>
                <Text style={styles.devicePrompt}>
                  1. Copy this code and authorize in GitHub:
                </Text>

                <TouchableOpacity
                  style={styles.codeBox}
                  onPress={() => void handleCopyDeviceCode()}
                >
                  <Text style={styles.userCode}>{deviceSession.userCode}</Text>
                  <View style={styles.copyChip}>
                    <Ionicons
                      name={copiedCode ? 'checkmark' : 'copy-outline'}
                      size={14}
                      color={copiedCode ? Colors.success : Colors.primary}
                    />
                    <Text
                      style={[
                        styles.copyChipText,
                        copiedCode && { color: Colors.success },
                      ]}
                    >
                      {copiedCode ? 'Copied' : 'Copy'}
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => void Linking.openURL(deviceSession.verificationUri)}
                >
                  <Ionicons name="open-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>Open GitHub Authorization</Text>
                </TouchableOpacity>

                <View style={styles.waitingRow}>
                  <ActivityIndicator size="small" color={Colors.primary} />
                  <Text style={styles.waitingText}>
                    Waiting for approval on GitHub...
                  </Text>
                  <TouchableOpacity onPress={stopDevicePolling}>
                    <Text style={styles.cancelText}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  container: {
    padding: 20,
    gap: 16,
    flexGrow: 1,
    justifyContent: 'center',
  },
  hero: {
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  logoCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 340,
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceMuted,
    borderRadius: 10,
    padding: 4,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  modeBtnActive: {
    backgroundColor: Colors.card,
  },
  modeText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  modeTextActive: {
    color: Colors.text,
    fontWeight: '700',
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 12,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
  },
  helpText: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  bold: {
    fontWeight: '700',
    color: Colors.text,
  },
  createTokenLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  createTokenLinkText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  tokenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tokenInput: {
    flex: 1,
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: Colors.text,
    backgroundColor: Colors.background,
  },
  eyeBtn: {
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    backgroundColor: Colors.background,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.dark,
    borderRadius: 10,
    paddingVertical: 13,
  },
  btnDisabled: {
    opacity: 0.65,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  deviceBox: {
    gap: 12,
    paddingTop: 4,
  },
  devicePrompt: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.text,
  },
  codeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surfaceMuted,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  userCode: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 2,
    color: Colors.text,
  },
  copyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: Colors.card,
  },
  copyChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  waitingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  waitingText: {
    flex: 1,
    fontSize: 12,
    color: Colors.textSecondary,
  },
  cancelText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.danger,
  },
});
