import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppState } from '../state/AppStateContext';
import { Colors } from '../theme/colors';
import {
  PayloadType,
  TransferDirection,
  TransferRecord,
} from '../types/transfer';
import { formatBytes, formatTimestamp } from '../utils/format';

interface ReviewListScreenProps {
  onSelectRecord: (record: TransferRecord) => void;
}

type FilterChip = 'all' | 'received' | 'sent' | 'text' | 'image';

const FILTER_CHIPS: { key: FilterChip; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'received', label: 'Received' },
  { key: 'sent', label: 'Sent' },
  { key: 'text', label: 'Text' },
  { key: 'image', label: 'Images' },
];

export const ReviewListScreen: React.FC<ReviewListScreenProps> = ({
  onSelectRecord,
}) => {
  const { getFilteredRecords, pendingReviewCount } = useAppState();
  const [activeChip, setActiveChip] = useState<FilterChip>('all');
  const [search, setSearch] = useState('');

  const items = useMemo(() => {
    const direction: TransferDirection | 'all' =
      activeChip === 'received' || activeChip === 'sent' ? activeChip : 'all';
    const payloadType: PayloadType | 'all' =
      activeChip === 'text' || activeChip === 'image' ? activeChip : 'all';
    return getFilteredRecords({ direction, payloadType, search });
  }, [activeChip, getFilteredRecords, search]);

  return (
    <View style={styles.container}>
      {pendingReviewCount > 0 && (
        <View style={styles.pendingBanner}>
          <Ionicons name="time-outline" size={18} color={Colors.warning} />
          <Text style={styles.pendingBannerText}>
            {pendingReviewCount} incoming item
            {pendingReviewCount > 1 ? 's' : ''} waiting for your review
            approval.
          </Text>
        </View>
      )}

      <View style={styles.searchBar}>
        <Ionicons name="search" size={18} color={Colors.muted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search text, image name, or PC..."
          placeholderTextColor={Colors.muted}
          value={search}
          onChangeText={setSearch}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')}>
            <Ionicons name="close-circle" size={18} color={Colors.muted} />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.chipsRow}>
        {FILTER_CHIPS.map((chip) => {
          const selected = activeChip === chip.key;
          return (
            <TouchableOpacity
              key={chip.key}
              style={[styles.chip, selected && styles.chipSelected]}
              onPress={() => setActiveChip(chip.key)}
            >
              <Text
                style={[styles.chipText, selected && styles.chipTextSelected]}
              >
                {chip.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={
          items.length === 0 ? styles.emptyContainer : styles.listContent
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.itemCard}
            onPress={() => onSelectRecord(item)}
          >
            {item.payloadType === 'image' && item.localUri ? (
              <Image
                source={{ uri: item.localUri }}
                style={styles.thumb}
                resizeMode="cover"
              />
            ) : (
              <View style={styles.iconBox}>
                <Ionicons
                  name={
                    item.payloadType === 'image'
                      ? 'image-outline'
                      : 'document-text-outline'
                  }
                  size={22}
                  color={Colors.primary}
                />
              </View>
            )}

            <View style={styles.itemBody}>
              <View style={styles.topLine}>
                <Text style={styles.itemTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <StatusBadge status={item.status} />
              </View>

              {item.payloadType === 'text' && item.textContent && (
                <Text style={styles.snippet} numberOfLines={2}>
                  {item.textContent}
                </Text>
              )}

              <View style={styles.metaRow}>
                <Text style={styles.metaText}>
                  {item.direction === 'received' ? 'From' : 'To'} {item.peerName}{' '}
                  • {formatBytes(item.byteSize)} •{' '}
                  {formatTimestamp(item.createdAt)}
                </Text>
              </View>
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons
              name="folder-open-outline"
              size={40}
              color={Colors.muted}
            />
            <Text style={styles.emptyTitle}>No transferred items yet</Text>
            <Text style={styles.emptyText}>
              Send or receive plain text and images in the Transfer tab to
              review them here.
            </Text>
          </View>
        }
      />
    </View>
  );
};

const StatusBadge: React.FC<{ status: TransferRecord['status'] }> = ({
  status,
}) => {
  const palette =
    status === 'completed'
      ? { bg: Colors.successSoft, fg: Colors.success, label: 'Verified' }
      : status === 'pending_review'
        ? { bg: Colors.warningSoft, fg: Colors.warning, label: 'Review' }
        : status === 'failed'
          ? { bg: Colors.dangerSoft, fg: Colors.danger, label: 'Failed' }
          : { bg: Colors.background, fg: Colors.muted, label: status };

  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      <Text style={[styles.badgeText, { color: palette.fg }]}>
        {palette.label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: Colors.warningSoft,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  pendingBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.text,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  searchInput: { flex: 1, fontSize: 14, color: Colors.text, padding: 0 },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipSelected: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  chipText: { fontSize: 13, fontWeight: '600', color: Colors.text },
  chipTextSelected: { color: '#FFF' },
  listContent: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  emptyContainer: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  itemCard: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: Colors.card,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  thumb: { width: 52, height: 52, borderRadius: 8, backgroundColor: '#E2E8F0' },
  iconBox: {
    width: 52,
    height: 52,
    borderRadius: 8,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBody: { flex: 1, gap: 4 },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: Colors.text },
  snippet: { fontSize: 13, color: Colors.muted },
  metaRow: { flexDirection: 'row', alignItems: 'center' },
  metaText: { fontSize: 12, color: Colors.muted },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  emptyBox: { alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: Colors.text },
  emptyText: { fontSize: 13, color: Colors.muted, textAlign: 'center' },
});
