import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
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
import { useAppState } from '../state/AppContext';
import { Colors } from '../theme/colors';

const CREATE_PAT_URL =
  'https://github.com/settings/tokens/new?scopes=repo&description=jh%20image%20keeper';

export const LoginScreen: React.FC = () => {
  const { config, authError, signInWithToken } = useAppState();
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [token, setToken] = useState(config.token);
  const [showToken, setShowToken] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(authError);

  useEffect(() => {
    setErrorMsg(authError);
  }, [authError]);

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

  const scrollToTokenArea = () => {
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 150);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
        >
          <View style={styles.hero}>
            <Image source={require('../../assets/icon.png')} style={styles.heroIcon} />
            <Text style={styles.title}>jh image keeper</Text>
            <Text style={styles.subtitle}>
              Enter your GitHub Personal Access Token to browse repositories and upload images.
            </Text>
          </View>

          {errorMsg ? <StatusBanner tone="error" message={errorMsg} /> : null}

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Personal Access Token</Text>
            <Text style={styles.helpText}>
              Create a GitHub token with <Text style={styles.bold}>repo</Text> (or fine-grained{' '}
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
                  onFocus={scrollToTokenArea}
                  placeholder="ghp_... or github_pat_..."
                  secureTextEntry={!showToken}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="go"
                  onSubmitEditing={() => void handlePatSignIn()}
                  editable={!loading}
                />
                <TouchableOpacity
                  style={styles.eyeBtn}
                  onPress={() => setShowToken((prev) => !prev)}
                  accessibilityRole="button"
                  accessibilityLabel={showToken ? 'Hide token' : 'Show token'}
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
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 20,
    paddingTop: 40,
    paddingBottom: 32,
    gap: 16,
    flexGrow: 1,
  },
  hero: {
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  heroIcon: {
    width: 72,
    height: 72,
    borderRadius: 18,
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
});
