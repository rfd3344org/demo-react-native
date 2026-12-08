import React from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppState } from '../state/AppStateContext';
import { Colors } from '../theme/colors';
import { formatBytes } from '../utils/format';

const SCAN_TIMEOUT_OPTIONS = [10, 20, 30] as const;

export const SettingsScreen: React.FC = () => {
  const { settings, records, updateSettings, clearAllRecords } = useAppState();

  const totalBytes = records.reduce((acc, r) => acc + r.byteSize, 0);

  const handleClearAll = () => {
    Alert.alert(
      'Clear All Stored Data',
      'Delete all stored text and image transfers from the app?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: () => void clearAllRecords(),
        },
      ],
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Transfer Preferences</Text>

        <SettingToggle
          title="Optimize Images for Bluetooth"
          description="Resize large photos to 1280px JPEG before sending for fast BLE transfer."
          value={settings.optimizeImagesForBle}
          onValueChange={(val) =>
            void updateSettings({ optimizeImagesForBle: val })
          }
        />

        <SettingToggle
          title="Require Approval Before Saving Incoming"
          description="Hold incoming PC text/images in Pending Review until you tap Accept or Discard."
          value={settings.requireIncomingApproval}
          onValueChange={(val) =>
            void updateSettings({ requireIncomingApproval: val })
          }
        />

        <SettingToggle
          title="Demo Loopback Transport"
          description="Simulate PC Bluetooth transfers locally (for Simulator or single-device testing)."
          value={settings.useDemoLoopback}
          onValueChange={(val) => void updateSettings({ useDemoLoopback: val })}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Scan Auto-Stop Timeout</Text>
        <View style={styles.timeoutRow}>
          {SCAN_TIMEOUT_OPTIONS.map((sec) => {
            const active = settings.scanTimeoutSeconds === sec;
            return (
              <TouchableOpacity
                key={sec}
                style={[styles.timeoutBtn, active && styles.timeoutBtnActive]}
                onPress={() => void updateSettings({ scanTimeoutSeconds: sec })}
              >
                <Text
                  style={[
                    styles.timeoutBtnText,
                    active && styles.timeoutBtnTextActive,
                  ]}
                >
                  {sec}s
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Local App Storage</Text>
        <Text style={styles.mutedText}>
          {records.length} stored transfer{records.length === 1 ? '' : 's'} •{' '}
          {formatBytes(totalBytes)} total
        </Text>
        <TouchableOpacity
          style={[
            styles.dangerOutlineBtn,
            records.length === 0 && { opacity: 0.45 },
          ]}
          disabled={records.length === 0}
          onPress={handleClearAll}
        >
          <Text style={styles.dangerOutlineText}>Clear All Stored Transfers</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
};

const SettingToggle: React.FC<{
  title: string;
  description: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
}> = ({ title, description, value, onValueChange }) => (
  <View style={styles.settingRow}>
    <View style={{ flex: 1, paddingRight: 12 }}>
      <Text style={styles.settingTitle}>{title}</Text>
      <Text style={styles.mutedText}>{description}</Text>
    </View>
    <Switch value={value} onValueChange={onValueChange} />
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: Colors.text },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  settingTitle: { fontSize: 14, fontWeight: '600', color: Colors.text },
  mutedText: { fontSize: 13, color: Colors.muted, marginTop: 2 },
  timeoutRow: { flexDirection: 'row', gap: 10 },
  timeoutBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  timeoutBtnActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  timeoutBtnText: { fontSize: 14, fontWeight: '600', color: Colors.text },
  timeoutBtnTextActive: { color: '#FFF' },
  dangerOutlineBtn: {
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.danger,
  },
  dangerOutlineText: { color: Colors.danger, fontSize: 14, fontWeight: '600' },
});
