import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { UploadScreen } from './src/screens/UploadScreen';
import { AppProvider, useAppState } from './src/state/AppContext';
import { Colors } from './src/theme/colors';

type TabKey = 'upload' | 'history' | 'settings';

const AppShell: React.FC = () => {
  const { ready, isSignedIn, history, connectedUser } = useAppState();
  const [activeTab, setActiveTab] = useState<TabKey>('upload');

  if (!ready) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={styles.loadingText}>Checking GitHub session...</Text>
      </View>
    );
  }

  if (!isSignedIn) {
    return <LoginScreen />;
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Ionicons name="logo-github" size={22} color={Colors.dark} />
          <Text style={styles.headerTitle}>GitHub Image Uploader</Text>
        </View>
        {connectedUser ? (
          <TouchableOpacity
            style={styles.userPill}
            onPress={() => setActiveTab('settings')}
          >
            <Image source={{ uri: connectedUser.avatarUrl }} style={styles.headerAvatar} />
            <Text style={styles.userHandle} numberOfLines={1}>
              @{connectedUser.login}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.body}>
        {activeTab === 'upload' && (
          <UploadScreen onOpenSettings={() => setActiveTab('settings')} />
        )}
        {activeTab === 'history' && <HistoryScreen />}
        {activeTab === 'settings' && <SettingsScreen />}
      </View>

      <View style={styles.tabBar}>
        <TabButton
          label="Upload"
          icon="cloud-upload-outline"
          active={activeTab === 'upload'}
          onPress={() => setActiveTab('upload')}
        />
        <TabButton
          label="History"
          icon="images-outline"
          badge={history.length}
          active={activeTab === 'history'}
          onPress={() => setActiveTab('history')}
        />
        <TabButton
          label="Settings"
          icon="settings-outline"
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
      {badge !== undefined && badge > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      ) : null}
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
      <AppProvider>
        <AppShell />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.card,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: Colors.background,
  },
  loadingText: {
    fontSize: 14,
    color: Colors.textSecondary,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: Colors.card,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.text,
  },
  userPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 16,
    backgroundColor: Colors.surfaceMuted,
    maxWidth: 150,
  },
  headerAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  userHandle: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.text,
  },
  body: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingVertical: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -12,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
});
