import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CopyRow } from '../components/CopyRow';
import { StatusBanner } from '../components/StatusBanner';
import { useAppState } from '../state/AppContext';
import { Colors } from '../theme/colors';
import type { UploadRecord } from '../types/github';
import { buildGitHubUrls, formatBytes, formatTimestamp } from '../utils/path';

function confirmAction(title: string, message: string, onConfirm: () => void): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
    if (window.confirm(`${title}\n\n${message}`)) {
      onConfirm();
    }
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Confirm', style: 'destructive', onPress: onConfirm },
  ]);
}

export const HistoryScreen: React.FC = () => {
  const { history, deleteFromGitHubAndHistory, removeHistoryItem, clearHistory } = useAppState();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleDeleteRemote = (record: UploadRecord) => {
    confirmAction(
      'Delete from GitHub?',
      `This will commit a deletion of "${record.path}" from ${record.owner}/${record.repo} (${record.branch}).`,
      () => {
        void (async () => {
          setDeletingId(record.id);
          setErrorMsg(null);
          try {
            await deleteFromGitHubAndHistory(record);
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Failed to delete file from GitHub.');
          } finally {
            setDeletingId(null);
          }
        })();
      }
    );
  };

  const handleClearAll = () => {
    confirmAction(
      'Clear Local History?',
      'This removes history records from this device only. Files on GitHub stay untouched.',
      () => {
        void clearHistory();
      }
    );
  };

  if (history.length === 0) {
    return (
      <View style={styles.emptyState}>
        <Ionicons name="cloud-done-outline" size={48} color={Colors.muted} />
        <Text style={styles.emptyTitle}>No Uploads Yet</Text>
        <Text style={styles.emptySubtitle}>
          Images you upload to GitHub will appear here with instant Markdown, Raw URL, and CDN links.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {errorMsg ? <StatusBanner tone="error" message={errorMsg} /> : null}

      <View style={styles.headerRow}>
        <Text style={styles.countText}>
          {history.length} {history.length === 1 ? 'upload' : 'uploads'}
        </Text>
        <TouchableOpacity onPress={handleClearAll}>
          <Text style={styles.clearAllText}>Clear History</Text>
        </TouchableOpacity>
      </View>

      {history.map((item) => {
        const isExpanded = expandedId === item.id;
        const isDeleting = deletingId === item.id;
        const previewUri = item.localUri || item.rawUrl;
        const fallbackUrls = buildGitHubUrls({
          owner: item.owner,
          repo: item.repo,
          branch: item.branch,
          path: item.path,
          downloadUrl: item.rawUrl,
          altText: item.fileName,
        });

        return (
          <View key={item.id} style={styles.card}>
            <TouchableOpacity
              style={styles.cardHeader}
              onPress={() => setExpandedId(isExpanded ? null : item.id)}
              activeOpacity={0.75}
            >
              <Image source={{ uri: previewUri }} style={styles.thumb} />
              <View style={styles.cardInfo}>
                <Text style={styles.fileName} numberOfLines={1}>
                  {item.fileName}
                </Text>
                <Text style={styles.repoPath} numberOfLines={1}>
                  {item.owner}/{item.repo} · {item.path}
                </Text>
                <Text style={styles.metaLine}>
                  {formatBytes(item.byteLength)}
                  {item.width > 0 ? ` · ${item.width}×${item.height}` : ''} ·{' '}
                  {formatTimestamp(item.createdAt)}
                </Text>
              </View>
              <Ionicons
                name={isExpanded ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={Colors.muted}
              />
            </TouchableOpacity>

            <CopyRow label="Markdown (Raw)" value={item.markdown} />

            {isExpanded ? (
              <View style={styles.expandedSection}>
                <CopyRow
                  label="Markdown (Relative)"
                  value={item.relativeMarkdown || fallbackUrls.relativeMarkdown}
                />
                <CopyRow label="Raw URL" value={item.rawUrl} />
                <CopyRow label="jsDelivr CDN" value={item.cdnUrl} />
                <CopyRow label="GitHub Page" value={item.htmlUrl} />

                <View style={styles.actionsRow}>
                  <TouchableOpacity
                    style={styles.removeLocalBtn}
                    onPress={() => void removeHistoryItem(item.id)}
                    disabled={isDeleting}
                  >
                    <Ionicons name="eye-off-outline" size={16} color={Colors.textSecondary} />
                    <Text style={styles.removeLocalText}>Hide Record</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.deleteRemoteBtn}
                    onPress={() => handleDeleteRemote(item)}
                    disabled={isDeleting}
                  >
                    {isDeleting ? (
                      <ActivityIndicator size="small" color={Colors.danger} />
                    ) : (
                      <Ionicons name="trash-outline" size={16} color={Colors.danger} />
                    )}
                    <Text style={styles.deleteRemoteText}>
                      {isDeleting ? 'Deleting...' : 'Delete from GitHub'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 12,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.text,
  },
  emptySubtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  countText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  clearAllText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.danger,
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: 8,
    backgroundColor: Colors.surfaceMuted,
  },
  cardInfo: {
    flex: 1,
    gap: 2,
  },
  fileName: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text,
  },
  repoPath: {
    fontSize: 12,
    color: Colors.primary,
    fontWeight: '500',
  },
  metaLine: {
    fontSize: 11,
    color: Colors.muted,
  },
  expandedSection: {
    gap: 8,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  removeLocalBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  removeLocalText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  deleteRemoteBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: Colors.dangerSoft,
  },
  deleteRemoteText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.danger,
  },
});
