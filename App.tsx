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
import { ImagesScreen } from './src/screens/ImagesScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { UploadScreen } from './src/screens/UploadScreen';
import { AppProvider, useAppState } from './src/state/AppContext';
import { Colors } from './src/theme/colors';

type TabKey = 'upload' | 'images' | 'settings';

const AppShell: React.FC = () => {
  const {
    ready,
    isSignedIn,
    repoImages,
    loadingRepoImages,
    connectedUser,
    refreshRepoImages,
    uploadQueue,
    uploading,
    uploadProgress,
  } = useAppState();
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
          <Image source={require('./assets/icon.png')} style={styles.headerAppIcon} />
          <Text style={styles.headerTitle}>jh image keeper</Text>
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

      {uploading && activeTab !== 'upload' ? (
        <TouchableOpacity
          style={styles.uploadBanner}
          onPress={() => setActiveTab('upload')}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="View upload progress"
        >
          <View style={styles.uploadBannerRow}>
            <ActivityIndicator size="small" color={Colors.primary} />
            <Text style={styles.uploadBannerText} numberOfLines={1}>
              {uploadProgress?.label ?? 'Uploading images...'}
            </Text>
            <Text style={styles.uploadBannerAction}>View</Text>
          </View>
          {uploadProgress && uploadProgress.phase === 'uploading' && uploadProgress.total > 0 ? (
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(
                      100,
                      Math.round((uploadProgress.current / uploadProgress.total) * 100)
                    )}%`,
                  },
                ]}
              />
            </View>
          ) : null}
        </TouchableOpacity>
      ) : null}

      <View style={styles.body}>
        <View style={[styles.tabPane, activeTab !== 'upload' && styles.hiddenPane]}>
          <UploadScreen
            active={activeTab === 'upload'}
            onOpenSettings={() => setActiveTab('settings')}
          />
        </View>
        {activeTab === 'images' && (
          <ImagesScreen onSelectRepoPress={() => setActiveTab('upload')} />
        )}
        {activeTab === 'settings' && <SettingsScreen />}
      </View>

      <View style={styles.tabBar}>
        <TabButton
          label="Upload"
          icon="cloud-upload-outline"
          badge={uploading || uploadQueue.length > 0 ? uploadQueue.length : undefined}
          active={activeTab === 'upload'}
          onPress={() => setActiveTab('upload')}
        />
        <TabButton
          label="Preview"
          icon="eye-outline"
          badge={repoImages.length}
          active={activeTab === 'images'}
          onPress={() => {
            setActiveTab('images');
            if (!loadingRepoImages && !uploading) {
              void refreshRepoImages();
            }
          }}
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
          <Text style={styles.badgeText}>{badge}</Text>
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
  headerAppIcon: {
    width: 24,
    height: 24,
    borderRadius: 6,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.text,
  },
  uploadBanner: {
    backgroundColor: Colors.primarySoft,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 6,
  },
  uploadBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  uploadBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: Colors.text,
  },
  uploadBannerAction: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  progressTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(9, 105, 218, 0.2)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: Colors.primary,
  },
  tabPane: {
    flex: 1,
  },
  hiddenPane: {
    display: 'none',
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
    left: 14,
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
