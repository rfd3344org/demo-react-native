import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Colors } from '../theme/colors';
import type { GitHubRepoSummary } from '../types/github';

export const RepoPickerModal: React.FC<{
  visible: boolean;
  repos: GitHubRepoSummary[];
  loading: boolean;
  selectedFullName?: string;
  onRefresh: () => void;
  onSelect: (repo: GitHubRepoSummary) => void;
  onClose: () => void;
}> = ({
  visible,
  repos,
  loading,
  selectedFullName,
  onRefresh,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter((r) => r.fullName.toLowerCase().includes(q));
  }, [repos, query]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Select GitHub Repository</Text>
            <View style={styles.headerActions}>
              <TouchableOpacity onPress={onRefresh} disabled={loading} style={styles.iconBtn}>
                <Ionicons name="refresh-outline" size={20} color={Colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
                <Ionicons name="close" size={22} color={Colors.text} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={16} color={Colors.muted} />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Filter repositories..."
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={Colors.primary} />
              <Text style={styles.mutedText}>Loading repositories...</Text>
            </View>
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={(item) => item.fullName}
              ListEmptyComponent={
                <View style={styles.center}>
                  <Text style={styles.mutedText}>No matching repositories found.</Text>
                </View>
              }
              renderItem={({ item }) => {
                const isSelected = item.fullName === selectedFullName;
                return (
                  <TouchableOpacity
                    style={[styles.row, isSelected && styles.rowSelected]}
                    onPress={() => onSelect(item)}
                  >
                    <View style={styles.rowText}>
                      <Text style={styles.repoName}>{item.fullName}</Text>
                      <Text style={styles.repoMeta}>
                        {item.isPrivate ? 'Private' : 'Public'} · branch: {item.defaultBranch}
                      </Text>
                    </View>
                    {isSelected ? (
                      <Ionicons name="checkmark-circle" size={20} color={Colors.primary} />
                    ) : (
                      <Ionicons name="chevron-forward" size={18} color={Colors.muted} />
                    )}
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.card,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: '80%',
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    padding: 4,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: Colors.text,
  },
  center: {
    padding: 36,
    alignItems: 'center',
    gap: 10,
  },
  mutedText: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: Colors.surfaceMuted,
  },
  rowSelected: {
    backgroundColor: Colors.primarySoft,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  repoName: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.text,
  },
  repoMeta: {
    fontSize: 12,
    color: Colors.muted,
  },
});
