import React, { useState } from 'react';
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppState } from '../state/AppStateContext';
import { Colors } from '../theme/colors';
import { TransferRecord } from '../types/transfer';
import { formatBytes, formatTimestamp } from '../utils/format';

interface ReviewDetailScreenProps {
  record: TransferRecord;
  onBack: () => void;
}

export const ReviewDetailScreen: React.FC<ReviewDetailScreenProps> = ({
  record,
  onBack,
}) => {
  const {
    connectionStatus,
    acceptPendingRecord,
    rejectPendingRecord,
    deleteRecord,
    copyRecordText,
    exportRecord,
    resendRecord,
  } = useAppState();
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleAccept = async () => {
    await acceptPendingRecord(record.id);
    setNotice('Accepted and saved to Review history.');
  };

  const handleReject = () => {
    Alert.alert('Reject Incoming Data', 'Discard this incoming item?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          void rejectPendingRecord(record.id).then(onBack);
        },
      },
    ]);
  };

  const handleDelete = () => {
    Alert.alert(
      'Delete Transfer',
      'Remove this item and any stored image from the app?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteRecord(record.id).then(onBack);
          },
        },
      ],
    );
  };

  const handleCopy = async () => {
    await copyRecordText(record);
    setNotice('Copied text to clipboard.');
  };

  const handleExport = async () => {
    try {
      await exportRecord(record);
    } catch (error) {
      Alert.alert(
        'Export Failed',
        error instanceof Error ? error.message : 'Unable to share item',
      );
    }
  };

  const handleResend = async () => {
    if (connectionStatus !== 'connected') {
      Alert.alert('Not Connected', 'Connect to a PC peer first to re-send.');
      return;
    }
    setBusy(true);
    try {
      await resendRecord(record);
      setNotice('Re-sent successfully to connected PC.');
    } catch (error) {
      Alert.alert(
        'Re-send Failed',
        error instanceof Error ? error.message : 'Unable to re-send',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      <TouchableOpacity style={styles.backRow} onPress={onBack}>
        <Ionicons name="arrow-back" size={20} color={Colors.primary} />
        <Text style={styles.backText}>Back to Review List</Text>
      </TouchableOpacity>

      {notice && (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      )}

      {record.status === 'pending_review' && (
        <View style={styles.approvalCard}>
          <Text style={styles.approvalTitle}>Incoming Review Required</Text>
          <Text style={styles.mutedText}>
            Inspect the content below, then choose Save or Discard.
          </Text>
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.primaryBtn, { flex: 1 }]}
              onPress={() => void handleAccept()}
            >
              <Ionicons name="checkmark" size={18} color="#FFF" />
              <Text style={styles.primaryBtnText}>Accept & Save</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.dangerOutlineBtn, { flex: 1 }]}
              onPress={handleReject}
            >
              <Ionicons name="trash-outline" size={18} color={Colors.danger} />
              <Text style={styles.dangerOutlineText}>Discard</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.title}>{record.title}</Text>
        <Text style={styles.mutedText}>
          {record.direction === 'received' ? 'Received from' : 'Sent to'}{' '}
          {record.peerName} • {formatTimestamp(record.createdAt)}
        </Text>

        {record.payloadType === 'image' ? (
          record.localUri ? (
            <Image
              source={{ uri: record.localUri }}
              style={styles.fullImage}
              resizeMode="contain"
            />
          ) : (
            <Text style={styles.errorText}>Image file unavailable on disk.</Text>
          )
        ) : (
          <View style={styles.textBox}>
            <Text selectable style={styles.bodyText}>
              {record.textContent ?? ''}
            </Text>
          </View>
        )}

        <View style={styles.actionRow}>
          {record.payloadType === 'text' && (
            <TouchableOpacity
              style={[styles.secondaryBtn, { flex: 1 }]}
              onPress={() => void handleCopy()}
            >
              <Ionicons name="copy-outline" size={16} color={Colors.primary} />
              <Text style={styles.secondaryBtnText}>Copy Text</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.secondaryBtn, { flex: 1 }]}
            onPress={() => void handleExport()}
          >
            <Ionicons name="share-outline" size={16} color={Colors.primary} />
            <Text style={styles.secondaryBtnText}>Export</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Transfer Metadata</Text>
        <MetaRow label="Type" value={record.payloadType.toUpperCase()} />
        <MetaRow label="Size" value={formatBytes(record.byteSize)} />
        {record.width && record.height && (
          <MetaRow
            label="Dimensions"
            value={`${record.width} × ${record.height}`}
          />
        )}
        <MetaRow
          label="CRC32"
          value={`0x${record.crc32.toString(16).padStart(8, '0').toUpperCase()} (${record.checksumVerified ? 'Verified' : 'Unverified'})`}
        />
        <MetaRow label="Status" value={record.status} />
        {record.errorMessage && (
          <MetaRow label="Error" value={record.errorMessage} />
        )}
      </View>

      <View style={styles.actionRow}>
        <TouchableOpacity
          style={[styles.primaryBtn, { flex: 1 }, busy && { opacity: 0.5 }]}
          disabled={busy}
          onPress={() => void handleResend()}
        >
          <Ionicons name="repeat" size={16} color="#FFF" />
          <Text style={styles.primaryBtnText}>Re-send to PC</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.dangerOutlineBtn, { flex: 1 }]}
          onPress={handleDelete}
        >
          <Ionicons name="trash-outline" size={16} color={Colors.danger} />
          <Text style={styles.dangerOutlineText}>Delete</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
};

const MetaRow: React.FC<{ label: string; value: string }> = ({
  label,
  value,
}) => (
  <View style={styles.metaRow}>
    <Text style={styles.metaLabel}>{label}</Text>
    <Text style={styles.metaValue}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backText: { fontSize: 14, fontWeight: '700', color: Colors.primary },
  noticeBox: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: Colors.successSoft,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  noticeText: { color: Colors.success, fontWeight: '600', fontSize: 13 },
  approvalCard: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: Colors.warningSoft,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 8,
  },
  approvalTitle: { fontSize: 15, fontWeight: '700', color: Colors.text },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 10,
  },
  title: { fontSize: 18, fontWeight: '700', color: Colors.text },
  mutedText: { fontSize: 13, color: Colors.muted },
  fullImage: {
    width: '100%',
    height: 280,
    borderRadius: 10,
    backgroundColor: '#0F172A10',
  },
  textBox: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  bodyText: { fontSize: 14, lineHeight: 20, color: Colors.text },
  errorText: { fontSize: 13, color: Colors.danger },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: Colors.text },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: Colors.background,
  },
  metaLabel: { fontSize: 13, color: Colors.muted },
  metaValue: { fontSize: 13, fontWeight: '600', color: Colors.text, flexShrink: 1, textAlign: 'right' },
  actionRow: { flexDirection: 'row', gap: 10 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.primary,
    paddingVertical: 11,
    borderRadius: 10,
  },
  primaryBtnText: { color: '#FFF', fontSize: 14, fontWeight: '600' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.primarySoft,
    paddingVertical: 10,
    borderRadius: 10,
  },
  secondaryBtnText: { color: Colors.primary, fontSize: 14, fontWeight: '600' },
  dangerOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.danger,
    paddingVertical: 10,
    borderRadius: 10,
  },
  dangerOutlineText: { color: Colors.danger, fontSize: 14, fontWeight: '600' },
});
