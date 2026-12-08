import React, { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { ReviewDetailScreen } from './src/screens/ReviewDetailScreen';
import { ReviewListScreen } from './src/screens/ReviewListScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { TransferScreen } from './src/screens/TransferScreen';
import { AppStateProvider, useAppState } from './src/state/AppStateContext';
import { Colors } from './src/theme/colors';

type TabKey = 'transfer' | 'review' | 'settings';

const MainShell: React.FC = () => {
  const { ready, records, pendingReviewCount } = useAppState();
  const [activeTab, setActiveTab] = useState<TabKey>('transfer');
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  const selectedRecord = selectedRecordId
    ? (records.find((r) => r.id === selectedRecordId) ?? null)
    : null;

  if (!ready) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={styles.loadingText}>Initializing Bluetooth & Vault...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>BT Share & Review</Text>
      </View>

      <View style={styles.body}>
        {activeTab === 'transfer' && <TransferScreen />}
        {activeTab === 'review' &&
          (selectedRecord ? (
            <ReviewDetailScreen
              record={selectedRecord}
              onBack={() => setSelectedRecordId(null)}
            />
          ) : (
            <ReviewListScreen
              onSelectRecord={(rec) => setSelectedRecordId(rec.id)}
            />
          ))}
        {activeTab === 'settings' && <SettingsScreen />}
      </View>

      <View style={styles.tabBar}>
        <TabButton
          label="Transfer"
          icon="swap-horizontal"
          active={activeTab === 'transfer'}
          onPress={() => setActiveTab('transfer')}
        />
        <TabButton
          label="Review"
          icon="folder-open"
          badge={pendingReviewCount}
          active={activeTab === 'review'}
          onPress={() => {
            setSelectedRecordId(null);
            setActiveTab('review');
          }}
        />
        <TabButton
          label="Settings"
          icon="settings"
          active={activeTab === 'settings'}
          onPress={() => setActiveTab('settings')}
        />
      </View>
    </SafeAreaView>
  );
};

const TabButton: React.FC<{
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  active: boolean;
  badge?: number;
  onPress: () => void;
}> = ({ label, icon, active, badge, onPress }) => (
  <TouchableOpacity style={styles.tabItem} onPress={onPress}>
    <View>
      <Ionicons
        name={icon}
        size={22}
        color={active ? Colors.primary : Colors.muted}
      />
      {badge !== undefined && badge > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      )}
    </View>
    <Text
      style={[
        styles.tabLabel,
        { color: active ? Colors.primary : Colors.muted },
      ]}
    >
      {label}
    </Text>
  </TouchableOpacity>
);

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppStateProvider>
        <MainShell />
      </AppStateProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.card },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: Colors.background,
  },
  loadingText: { fontSize: 14, color: Colors.muted },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: Colors.card,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: Colors.text },
  body: { flex: 1, backgroundColor: Colors.background },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingVertical: 8,
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 2 },
  tabLabel: { fontSize: 11, fontWeight: '600' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Colors.warning,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: '#FFF', fontSize: 10, fontWeight: '700' },
});
