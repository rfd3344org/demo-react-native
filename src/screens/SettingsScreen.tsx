import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { RepoPickerModal } from '../components/RepoPickerModal';
import { StatusBanner } from '../components/StatusBanner';
import { listRepoBranches } from '../services/githubApi';
import { useAppState } from '../state/AppContext';
import { Colors } from '../theme/colors';
import type {
  ConflictStrategy,
  GitHubConfig,
  GitHubRepoSummary,
} from '../types/github';
import { parseRepoSlug, UPLOAD_FOLDER } from '../utils/path';

const CONFLICT_OPTIONS: Array<{ value: ConflictStrategy; label: string }> = [
  { value: 'rename', label: 'Auto-rename' },
  { value: 'overwrite', label: 'Overwrite' },
  { value: 'fail', label: 'Stop on conflict' },
];

export const SettingsScreen: React.FC = () => {
  const {
    config,
    repos,
    loadingRepos,
    connectedUser,
    connectedRepo,
    refreshUserRepos,
    saveConfig,
    testConnection,
    signOut,
  } = useAppState();

  const [draft, setDraft] = useState<GitHubConfig>(config);
  const [repoSlugInput, setRepoSlugInput] = useState(
    config.owner && config.repo ? `${config.owner}/${config.repo}` : ''
  );
  const [showToken, setShowToken] = useState(false);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [banner, setBanner] = useState<{
    tone: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const [repoModalOpen, setRepoModalOpen] = useState(false);
  const [branches, setBranches] = useState<string[]>([]);
  const [loadingBranches, setLoadingBranches] = useState(false);

  useEffect(() => {
    setDraft(config);
    setRepoSlugInput(config.owner && config.repo ? `${config.owner}/${config.repo}` : '');
  }, [config]);

  const buildCandidateConfig = (): GitHubConfig => {
    const parsed = parseRepoSlug(repoSlugInput);
    if (parsed) {
      return {
        ...draft,
        owner: parsed.owner,
        repo: parsed.repo,
      };
    }
    return draft;
  };

  const handleSave = async () => {
    setSaving(true);
    setBanner(null);
    try {
      const candidate = buildCandidateConfig();
      await saveConfig(candidate);
      setBanner({ tone: 'success', message: 'Settings saved.' });
    } catch (err) {
      setBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndTest = async () => {
    setTesting(true);
    setBanner(null);
    try {
      const candidate = buildCandidateConfig();
      await saveConfig(candidate);
      const result = await testConnection(candidate);
      const permMsg = result.repo.canPush
        ? 'write access verified'
        : 'warning: token may lack push access';
      setBanner({
        tone: result.repo.canPush ? 'success' : 'info',
        message: `Connected as @${result.user.login} to ${result.repo.fullName} (${permMsg}).`,
      });
    } catch (err) {
      setBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleOpenRepoPicker = () => {
    if (!draft.token.trim()) {
      setBanner({ tone: 'error', message: 'Enter your GitHub Personal Access Token first.' });
      return;
    }
    setRepoModalOpen(true);
    if (!repos.length) {
      void refreshUserRepos();
    }
  };

  const handleSelectRepo = (item: GitHubRepoSummary) => {
    setRepoSlugInput(item.fullName);
    setDraft((prev) => ({
      ...prev,
      owner: item.owner,
      repo: item.name,
      branch: item.defaultBranch || 'main',
    }));
    setBranches([]);
    setRepoModalOpen(false);
  };

  const handleLoadBranches = async () => {
    const candidate = buildCandidateConfig();
    if (!candidate.token.trim() || !candidate.owner.trim() || !candidate.repo.trim()) {
      setBanner({ tone: 'error', message: 'Enter token and repository (owner/repo) first.' });
      return;
    }
    setLoadingBranches(true);
    setBanner(null);
    try {
      const names = await listRepoBranches(candidate.token, candidate.owner, candidate.repo);
      setBranches(names);
    } catch (err) {
      setBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Could not load branches.',
      });
    } finally {
      setLoadingBranches(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      {connectedUser ? (
        <View style={styles.accountCard}>
          <Image source={{ uri: connectedUser.avatarUrl }} style={styles.avatar} />
          <View style={styles.accountInfo}>
            <Text style={styles.accountName}>
              {connectedUser.name || connectedUser.login}
            </Text>
            <Text style={styles.accountHandle}>@{connectedUser.login}</Text>
          </View>
          <TouchableOpacity style={styles.signOutBtn} onPress={() => void signOut()}>
            <Ionicons name="log-out-outline" size={16} color={Colors.danger} />
            <Text style={styles.signOutText}>Sign Out</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {banner ? <StatusBanner tone={banner.tone} message={banner.message} /> : null}

      {!banner && connectedUser && connectedRepo ? (
        <StatusBanner
          tone="success"
          message={`Active target: ${connectedRepo.fullName} (${draft.branch}) → ./${UPLOAD_FOLDER}/`}
        />
      ) : null}

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>Target Repository</Text>
          <TouchableOpacity onPress={handleOpenRepoPicker} style={styles.linkBtn}>
            <Ionicons name="folder-open-outline" size={15} color={Colors.primary} />
            <Text style={styles.linkBtnText}>Browse My Repos</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Repository (owner/repo or GitHub URL)</Text>
          <TextInput
            style={styles.input}
            value={repoSlugInput}
            onChangeText={(text) => {
              setRepoSlugInput(text);
              const parsed = parseRepoSlug(text);
              if (parsed) {
                setDraft((prev) => ({ ...prev, owner: parsed.owner, repo: parsed.repo }));
              }
            }}
            placeholder="octocat/my-images"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        <View style={styles.field}>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Branch</Text>
            <TouchableOpacity onPress={handleLoadBranches} disabled={loadingBranches}>
              <Text style={styles.linkBtnText}>
                {loadingBranches ? 'Loading...' : 'Load Branches'}
              </Text>
            </TouchableOpacity>
          </View>
          <TextInput
            style={styles.input}
            value={draft.branch}
            onChangeText={(branch) => setDraft((prev) => ({ ...prev, branch }))}
            placeholder="main"
            autoCapitalize="none"
            autoCorrect={false}
          />
          {branches.length > 0 ? (
            <View style={styles.chipRow}>
              {branches.map((branchName) => (
                <TouchableOpacity
                  key={branchName}
                  style={[styles.chip, draft.branch === branchName && styles.chipActive]}
                  onPress={() => setDraft((prev) => ({ ...prev, branch: branchName }))}
                >
                  <Text
                    style={[
                      styles.chipText,
                      draft.branch === branchName && styles.chipTextActive,
                    ]}
                  >
                    {branchName}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </View>

        <Text style={styles.helpText}>
          Images are always uploaded in original quality and resolution to{' '}
          <Text style={styles.bold}>./{UPLOAD_FOLDER}/</Text>.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Upload Options</Text>

        <View style={styles.field}>
          <Text style={styles.label}>If Filename Exists in {UPLOAD_FOLDER}/</Text>
          <View style={styles.chipRow}>
            {CONFLICT_OPTIONS.map((opt) => (
              <TouchableOpacity
                key={opt.value}
                style={[styles.chip, draft.conflictStrategy === opt.value && styles.chipActive]}
                onPress={() => setDraft((prev) => ({ ...prev, conflictStrategy: opt.value }))}
              >
                <Text
                  style={[
                    styles.chipText,
                    draft.conflictStrategy === opt.value && styles.chipTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Token</Text>
        <Text style={styles.helpText}>
          {Platform.OS === 'web'
            ? 'Stored in browser storage on Web.'
            : 'Stored securely in device Keychain / Keystore.'}
        </Text>
        <View style={styles.tokenRow}>
          <TextInput
            style={[styles.input, styles.tokenInput]}
            value={draft.token}
            onChangeText={(token) => setDraft((prev) => ({ ...prev, token }))}
            placeholder="github_pat_... or ghp_..."
            secureTextEntry={!showToken}
            autoCapitalize="none"
            autoCorrect={false}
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

      <View style={styles.buttonRow}>
        <TouchableOpacity
          style={styles.secondaryBtn}
          onPress={handleSave}
          disabled={saving || testing}
        >
          {saving ? (
            <ActivityIndicator size="small" color={Colors.primary} />
          ) : (
            <Text style={styles.secondaryBtnText}>Save Only</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={handleSaveAndTest}
          disabled={saving || testing}
        >
          {testing ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
          )}
          <Text style={styles.primaryBtnText}>
            {testing ? 'Testing...' : 'Save & Test'}
          </Text>
        </TouchableOpacity>
      </View>

      <RepoPickerModal
        visible={repoModalOpen}
        repos={repos}
        loading={loadingRepos}
        selectedFullName={repoSlugInput}
        onRefresh={() => void refreshUserRepos()}
        onSelect={handleSelectRepo}
        onClose={() => setRepoModalOpen(false)}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 14,
  },
  accountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.surfaceMuted,
  },
  accountInfo: {
    flex: 1,
    gap: 2,
  },
  accountName: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
  },
  accountHandle: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: Colors.dangerSoft,
  },
  signOutText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.danger,
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 15,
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
  field: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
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
  tokenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tokenInput: {
    flex: 1,
  },
  eyeBtn: {
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    backgroundColor: Colors.background,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  linkBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  chipActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySoft,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  chipTextActive: {
    color: Colors.primary,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text,
  },
  primaryBtn: {
    flex: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: Colors.primary,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
