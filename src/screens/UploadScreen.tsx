import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { RepoPickerModal } from '../components/RepoPickerModal';
import { StatusBanner } from '../components/StatusBanner';
import {
  useAppState,
  type UploadItemStatus,
  type UploadQueueItem,
} from '../state/AppContext';
import { Colors } from '../theme/colors';
import {
  formatBytes,
  generateDefaultFileName,
  sanitizeFileName,
  UPLOAD_FOLDER,
} from '../utils/path';

let queueSeq = 0;

function makeQueueId(): string {
  queueSeq += 1;
  return `${Date.now()}-${queueSeq}-${Math.random().toString(36).slice(2, 7)}`;
}

function toQueueItem(asset: ImagePicker.ImagePickerAsset): UploadQueueItem {
  const mimeType = asset.mimeType ?? 'image/jpeg';
  const ext = mimeType.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
  const rawName = asset.fileName || generateDefaultFileName(ext);
  const cleanName = sanitizeFileName(rawName, ext);
  return {
    id: makeQueueId(),
    image: {
      uri: asset.uri,
      fileName: cleanName,
      mimeType,
      width: asset.width,
      height: asset.height,
      fileSize: asset.fileSize,
      base64: asset.base64 ?? undefined,
    },
    fileName: cleanName,
    commitMessage: `Upload ${cleanName}`,
    status: 'pending',
  };
}

function readWebFileAsQueueItem(file: File): Promise<UploadQueueItem> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error(`Could not read ${file.name}`));
        return;
      }
      const mimeType = file.type || 'image/png';
      const ext = mimeType.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
      const cleanName = sanitizeFileName(file.name || generateDefaultFileName(ext), ext);

      const img = new window.Image();
      img.onload = () => {
        resolve({
          id: makeQueueId(),
          image: {
            uri: dataUrl,
            fileName: cleanName,
            mimeType,
            width: img.naturalWidth || 0,
            height: img.naturalHeight || 0,
            fileSize: file.size,
            base64: dataUrl,
          },
          fileName: cleanName,
          commitMessage: `Upload ${cleanName}`,
          status: 'pending',
        });
      };
      img.onerror = () => {
        resolve({
          id: makeQueueId(),
          image: {
            uri: dataUrl,
            fileName: cleanName,
            mimeType,
            width: 0,
            height: 0,
            fileSize: file.size,
            base64: dataUrl,
          },
          fileName: cleanName,
          commitMessage: `Upload ${cleanName}`,
          status: 'pending',
        });
      };
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

const StatusPill: React.FC<{ status: UploadItemStatus }> = ({ status }) => {
  if (status === 'uploading') {
    return (
      <View style={[styles.statusPill, styles.statusUploading]}>
        <ActivityIndicator size="small" color={Colors.primary} />
        <Text style={[styles.statusText, styles.statusUploadingText]}>Uploading</Text>
      </View>
    );
  }
  if (status === 'uploaded') {
    return (
      <View style={[styles.statusPill, styles.statusUploaded]}>
        <Ionicons name="checkmark-circle" size={14} color={Colors.success} />
        <Text style={[styles.statusText, styles.statusUploadedText]}>Uploaded</Text>
      </View>
    );
  }
  if (status === 'skipped') {
    return (
      <View style={[styles.statusPill, styles.statusSkipped]}>
        <Ionicons name="remove-circle-outline" size={14} color={Colors.textSecondary} />
        <Text style={[styles.statusText, styles.statusSkippedText]}>Skipped</Text>
      </View>
    );
  }
  if (status === 'error') {
    return (
      <View style={[styles.statusPill, styles.statusError]}>
        <Ionicons name="alert-circle" size={14} color={Colors.danger} />
        <Text style={[styles.statusText, styles.statusErrorText]}>Failed</Text>
      </View>
    );
  }
  return (
    <View style={[styles.statusPill, styles.statusPending]}>
      <Text style={[styles.statusText, styles.statusPendingText]}>Queued</Text>
    </View>
  );
};

export const UploadScreen: React.FC<{
  active: boolean;
  onOpenSettings: () => void;
}> = ({ active, onOpenSettings }) => {
  const {
    config,
    isConfigured,
    repos,
    loadingRepos,
    refreshUserRepos,
    selectTargetRepo,
    uploadQueue,
    uploading,
    uploadProgress,
    uploadError,
    lastUploadSummary,
    addUploadItems,
    removeUploadItem,
    clearUploadQueue,
    setUploadError,
    dismissUploadSummary,
    startUploadQueue,
  } = useAppState();

  const [repoModalOpen, setRepoModalOpen] = useState(false);

  const appendWebFiles = useCallback(
    async (files: File[]) => {
      const imageFiles = files.filter((f) => f.type.startsWith('image/'));
      if (!imageFiles.length) return;
      setUploadError(null);
      try {
        const items = await Promise.all(imageFiles.map(readWebFileAsQueueItem));
        addUploadItems(items);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : 'Failed to load image.');
      }
    },
    [addUploadItems, setUploadError]
  );

  useEffect(() => {
    if (!active || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handlePaste = (event: ClipboardEvent) => {
      const items = Array.from(event.clipboardData?.items ?? []);
      const imageFiles = items
        .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
        .map((it) => it.getAsFile())
        .filter((f): f is File => Boolean(f));
      if (imageFiles.length > 0) {
        void appendWebFiles(imageFiles);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [active, appendWebFiles]);

  const handlePickFromLibrary = async () => {
    setUploadError(null);
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setUploadError('Photo library permission is required to pick images.');
        return;
      }
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 0,
      quality: 1,
    });

    if (res.canceled || !res.assets.length) {
      return;
    }

    addUploadItems(res.assets.map(toQueueItem));
  };

  const handleTakePhoto = async () => {
    setUploadError(null);
    if (Platform.OS === 'web') {
      setUploadError('Camera capture is available on iOS and Android devices.');
      return;
    }

    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setUploadError('Camera permission is required to take a photo.');
      return;
    }

    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 1,
    });

    if (res.canceled || !res.assets.length) {
      return;
    }

    addUploadItems(res.assets.map(toQueueItem));
  };

  const handleUploadAll = async () => {
    if (!isConfigured) {
      setUploadError('Select a target GitHub repository first.');
      setRepoModalOpen(true);
      return;
    }
    if (!uploadQueue.length) {
      return;
    }

    await startUploadQueue();
  };

  const summaryMessage = lastUploadSummary
    ? [
        lastUploadSummary.uploaded > 0
          ? `${lastUploadSummary.uploaded} uploaded`
          : null,
        lastUploadSummary.skipped > 0
          ? `${lastUploadSummary.skipped} skipped (already uploaded)`
          : null,
        lastUploadSummary.failed > 0
          ? `${lastUploadSummary.failed} failed`
          : null,
      ]
        .filter(Boolean)
        .join(', ')
    : null;

  const webDropProps =
    Platform.OS === 'web'
      ? {
          onDragOver: (e: { preventDefault: () => void }) => e.preventDefault(),
          onDrop: (e: {
            preventDefault: () => void;
            dataTransfer?: { files?: FileList };
          }) => {
            e.preventDefault();
            const files = Array.from(e.dataTransfer?.files ?? []);
            if (files.length > 0) {
              void appendWebFiles(files);
            }
          },
        }
      : {};

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>Target Repository</Text>
          <TouchableOpacity onPress={onOpenSettings}>
            <Text style={styles.linkText}>Settings</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.repoSelectorBtn}
          onPress={() => {
            if (!repos.length) {
              void refreshUserRepos();
            }
            setRepoModalOpen(true);
          }}
        >
          <Ionicons name="git-branch-outline" size={18} color={Colors.primary} />
          <View style={styles.repoSelectorInfo}>
            <Text style={styles.repoSelectorTitle} numberOfLines={1}>
              {isConfigured
                ? `${config.owner}/${config.repo}`
                : 'Tap to choose a GitHub repository'}
            </Text>
            <Text style={styles.repoSelectorSub} numberOfLines={1}>
              {isConfigured
                ? `Branch: ${config.branch} · ./${UPLOAD_FOLDER}/`
                : `Uploads original images to ./${UPLOAD_FOLDER}/`}
            </Text>
          </View>
          <Ionicons name="chevron-down" size={18} color={Colors.muted} />
        </TouchableOpacity>
      </View>

      {uploadError ? (
        <StatusBanner
          tone="error"
          message={uploadError}
          actionLabel="Dismiss"
          onAction={() => setUploadError(null)}
        />
      ) : null}
      {summaryMessage ? (
        <StatusBanner
          tone={lastUploadSummary && lastUploadSummary.failed > 0 ? 'warning' : 'success'}
          message={`Upload finished: ${summaryMessage}.`}
          actionLabel="Dismiss"
          onAction={dismissUploadSummary}
        />
      ) : null}

      <View style={styles.card} {...webDropProps}>
        <Text style={styles.sectionTitle}>Select Images</Text>
        <View style={styles.pickerRow}>
          <TouchableOpacity
            style={styles.primaryPickBtn}
            onPress={handlePickFromLibrary}
            disabled={uploading}
          >
            <Ionicons name="images-outline" size={20} color="#FFFFFF" />
            <Text style={styles.primaryPickText}>Choose Images</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryPickBtn}
            onPress={handleTakePhoto}
            disabled={uploading}
          >
            <Ionicons name="camera-outline" size={20} color={Colors.primary} />
            <Text style={styles.secondaryPickText}>Camera</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.hintText}>
          Already-uploaded files in ./{UPLOAD_FOLDER}/ are scanned and skipped automatically.
        </Text>
      </View>

      {uploadQueue.length > 0 ? (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>
              Images ({uploadQueue.length})
            </Text>
            <TouchableOpacity onPress={clearUploadQueue} disabled={uploading}>
              <Text style={styles.clearText}>Clear</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.list}>
            {uploadQueue.map((item) => (
              <View key={item.id} style={styles.listRow}>
                <Image source={{ uri: item.image.uri }} style={styles.rowThumb} />
                <View style={styles.rowInfo}>
                  <Text style={styles.rowName} numberOfLines={1}>
                    {item.fileName}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {item.image.fileSize ? formatBytes(item.image.fileSize) : 'Original image'}
                    {item.error ? ` · ${item.error}` : ''}
                  </Text>
                </View>
                <StatusPill status={item.status} />
                {!uploading ? (
                  <TouchableOpacity
                    onPress={() => removeUploadItem(item.id)}
                    hitSlop={8}
                    style={styles.rowRemoveBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item.fileName}`}
                  >
                    <Ionicons name="close" size={18} color={Colors.muted} />
                  </TouchableOpacity>
                ) : null}
              </View>
            ))}
          </View>

          <TouchableOpacity
            style={[styles.uploadBtn, uploading && styles.uploadBtnDisabled]}
            onPress={() => void handleUploadAll()}
            disabled={uploading}
          >
            {uploading ? (
              <>
                <ActivityIndicator color="#FFFFFF" size="small" />
                <Text style={styles.uploadBtnText}>
                  {uploadProgress?.label ?? 'Processing...'}
                </Text>
              </>
            ) : (
              <>
                <Ionicons name="cloud-upload-outline" size={20} color="#FFFFFF" />
                <Text style={styles.uploadBtnText}>
                  {uploadQueue.length > 1
                    ? `Scan & Upload ${uploadQueue.length} Images`
                    : 'Scan & Upload Image'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      ) : null}

      <RepoPickerModal
        visible={repoModalOpen}
        repos={repos}
        loading={loadingRepos}
        selectedFullName={isConfigured ? `${config.owner}/${config.repo}` : undefined}
        onRefresh={() => void refreshUserRepos()}
        onSelect={(repo) => {
          void selectTargetRepo(repo);
          setRepoModalOpen(false);
        }}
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
  card: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    gap: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
  },
  linkText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  repoSelectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.surfaceMuted,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  repoSelectorInfo: {
    flex: 1,
    gap: 2,
  },
  repoSelectorTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text,
  },
  repoSelectorSub: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryPickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingVertical: 12,
  },
  primaryPickText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryPickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primarySoft,
    borderRadius: 10,
    paddingVertical: 12,
  },
  secondaryPickText: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  hintText: {
    fontSize: 12,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  clearText: {
    color: Colors.danger,
    fontSize: 13,
    fontWeight: '600',
  },
  list: {
    gap: 8,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 10,
    backgroundColor: Colors.surfaceMuted,
  },
  rowThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: Colors.border,
  },
  rowInfo: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.text,
  },
  rowMeta: {
    fontSize: 11,
    color: Colors.textSecondary,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusPending: {
    backgroundColor: Colors.card,
  },
  statusPendingText: {
    color: Colors.textSecondary,
  },
  statusUploading: {
    backgroundColor: Colors.primarySoft,
  },
  statusUploadingText: {
    color: Colors.primary,
  },
  statusUploaded: {
    backgroundColor: Colors.successSoft,
  },
  statusUploadedText: {
    color: Colors.success,
  },
  statusSkipped: {
    backgroundColor: Colors.border,
  },
  statusSkippedText: {
    color: Colors.textSecondary,
  },
  statusError: {
    backgroundColor: Colors.dangerSoft,
  },
  statusErrorText: {
    color: Colors.danger,
  },
  rowRemoveBtn: {
    padding: 2,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.success,
    borderRadius: 10,
    paddingVertical: 14,
    marginTop: 2,
  },
  uploadBtnDisabled: {
    opacity: 0.65,
  },
  uploadBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
