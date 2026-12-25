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
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { CopyRow } from '../components/CopyRow';
import { RepoPickerModal } from '../components/RepoPickerModal';
import { StatusBanner } from '../components/StatusBanner';
import { useAppState } from '../state/AppContext';
import { Colors } from '../theme/colors';
import type { SelectedImage, UploadRecord } from '../types/github';
import {
  buildGitHubUrls,
  buildImagesRepoPath,
  formatBytes,
  generateDefaultFileName,
  sanitizeFileName,
  UPLOAD_FOLDER,
} from '../utils/path';

interface QueueItem {
  id: string;
  image: SelectedImage;
  fileName: string;
  commitMessage: string;
}

function toQueueItem(asset: ImagePicker.ImagePickerAsset): QueueItem {
  const mimeType = asset.mimeType ?? 'image/jpeg';
  const ext = mimeType.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
  const rawName = asset.fileName || generateDefaultFileName(ext);
  const cleanName = sanitizeFileName(rawName, ext);
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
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
  };
}

function readWebFileAsQueueItem(file: File): Promise<QueueItem> {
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
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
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
        });
      };
      img.onerror = () => {
        resolve({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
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
        });
      };
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const UploadScreen: React.FC<{
  onOpenSettings: () => void;
}> = ({ onOpenSettings }) => {
  const {
    config,
    isConfigured,
    repos,
    loadingRepos,
    refreshUserRepos,
    selectTargetRepo,
    uploadImage,
  } = useAppState();

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [repoModalOpen, setRepoModalOpen] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadedResults, setUploadedResults] = useState<UploadRecord[]>([]);

  const appendWebFiles = useCallback(async (files: File[]) => {
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    if (!imageFiles.length) return;
    setErrorMsg(null);
    try {
      const items = await Promise.all(imageFiles.slice(0, 10).map(readWebFileAsQueueItem));
      setQueue((prev) => [...prev, ...items]);
      setUploadedResults([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load image.');
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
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
  }, [appendWebFiles]);

  const activeItem = queue[selectedIndex] ?? null;

  const updateActiveItem = (patch: Partial<Pick<QueueItem, 'fileName' | 'commitMessage'>>) => {
    setQueue((prev) =>
      prev.map((item, idx) => (idx === selectedIndex ? { ...item, ...patch } : item))
    );
  };

  const handlePickFromLibrary = async () => {
    setErrorMsg(null);
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg('Photo library permission is required to pick images.');
        return;
      }
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 10,
      quality: 1,
    });

    if (res.canceled || !res.assets.length) {
      return;
    }

    const items = res.assets.map(toQueueItem);
    setQueue(items);
    setSelectedIndex(0);
    setUploadedResults([]);
  };

  const handleTakePhoto = async () => {
    setErrorMsg(null);
    if (Platform.OS === 'web') {
      setErrorMsg('Camera capture is available on iOS and Android devices.');
      return;
    }

    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setErrorMsg('Camera permission is required to take a photo.');
      return;
    }

    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 1,
    });

    if (res.canceled || !res.assets.length) {
      return;
    }

    const items = res.assets.map(toQueueItem);
    setQueue(items);
    setSelectedIndex(0);
    setUploadedResults([]);
  };

  const handleRemoveQueued = (index: number) => {
    setQueue((prev) => {
      const next = prev.filter((_, i) => i !== index);
      if (selectedIndex >= next.length) {
        setSelectedIndex(Math.max(0, next.length - 1));
      }
      return next;
    });
  };

  const handleUploadAll = async () => {
    if (!isConfigured) {
      setErrorMsg('Select a target GitHub repository first.');
      setRepoModalOpen(true);
      return;
    }
    if (!queue.length) {
      return;
    }

    setUploading(true);
    setErrorMsg(null);
    const completed: UploadRecord[] = [];

    try {
      for (let i = 0; i < queue.length; i += 1) {
        const item = queue[i];
        setProgressLabel(
          queue.length > 1
            ? `Uploading ${i + 1} of ${queue.length}: ${item.fileName}...`
            : `Uploading ${item.fileName}...`
        );
        const record = await uploadImage({
          image: item.image,
          fileName: item.fileName,
          commitMessage: item.commitMessage,
        });
        completed.push(record);
      }

      setUploadedResults(completed);
      setQueue([]);
      setSelectedIndex(0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setErrorMsg(msg);
      if (completed.length > 0) {
        setUploadedResults(completed);
        setQueue((prev) => prev.slice(completed.length));
        setSelectedIndex(0);
      }
    } finally {
      setUploading(false);
      setProgressLabel(null);
    }
  };

  const previewPath = activeItem
    ? buildImagesRepoPath(activeItem.fileName)
    : `${UPLOAD_FOLDER}/example.jpg`;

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
                ? `Branch: ${config.branch} · Uploads to ./${UPLOAD_FOLDER}/ (original size)`
                : `Uploads original images to ./${UPLOAD_FOLDER}/`}
            </Text>
          </View>
          <Ionicons name="chevron-down" size={18} color={Colors.muted} />
        </TouchableOpacity>
      </View>

      {errorMsg ? <StatusBanner tone="error" message={errorMsg} /> : null}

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
        {Platform.OS === 'web' ? (
          <Text style={styles.webHint}>
            Drag & drop image files here or press Cmd/Ctrl+V to paste. Original files are
            uploaded without resizing.
          </Text>
        ) : (
          <Text style={styles.webHint}>
            Original images are uploaded directly to ./{UPLOAD_FOLDER}/ without resizing.
          </Text>
        )}
      </View>

      {queue.length > 0 && activeItem ? (
        <View style={styles.card}>
          <View style={styles.queueHeader}>
            <Text style={styles.sectionTitle}>
              Ready to Upload ({queue.length} {queue.length === 1 ? 'image' : 'images'})
            </Text>
            <TouchableOpacity
              onPress={() => {
                setQueue([]);
                setSelectedIndex(0);
              }}
              disabled={uploading}
            >
              <Text style={styles.clearText}>Clear</Text>
            </TouchableOpacity>
          </View>

          {queue.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.thumbStrip}>
              {queue.map((item, idx) => (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => setSelectedIndex(idx)}
                  style={[
                    styles.thumbWrap,
                    idx === selectedIndex && styles.thumbWrapSelected,
                  ]}
                >
                  <Image source={{ uri: item.image.uri }} style={styles.thumbImg} />
                  <TouchableOpacity
                    style={styles.thumbRemove}
                    onPress={() => handleRemoveQueued(idx)}
                    hitSlop={6}
                  >
                    <Ionicons name="close-circle" size={18} color={Colors.danger} />
                  </TouchableOpacity>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : null}

          <Image
            source={{ uri: activeItem.image.uri }}
            style={styles.previewImage}
            resizeMode="contain"
          />

          <Text style={styles.metaText}>
            Original: {activeItem.image.width > 0
              ? `${activeItem.image.width} × ${activeItem.image.height}px`
              : 'Original resolution'}
            {activeItem.image.fileSize ? ` · ${formatBytes(activeItem.image.fileSize)}` : ''}
          </Text>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Filename</Text>
            <TextInput
              style={styles.input}
              value={activeItem.fileName}
              onChangeText={(text) => updateActiveItem({ fileName: text })}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="image.jpg"
              editable={!uploading}
            />
            <Text style={styles.helperText}>Destination: ./{previewPath}</Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Commit Message</Text>
            <TextInput
              style={styles.input}
              value={activeItem.commitMessage}
              onChangeText={(text) => updateActiveItem({ commitMessage: text })}
              placeholder={`Upload ${activeItem.fileName}`}
              editable={!uploading}
            />
          </View>

          <TouchableOpacity
            style={[styles.uploadBtn, uploading && styles.uploadBtnDisabled]}
            onPress={() => void handleUploadAll()}
            disabled={uploading}
          >
            {uploading ? (
              <>
                <ActivityIndicator color="#FFFFFF" size="small" />
                <Text style={styles.uploadBtnText}>{progressLabel ?? 'Uploading...'}</Text>
              </>
            ) : (
              <>
                <Ionicons name="cloud-upload-outline" size={20} color="#FFFFFF" />
                <Text style={styles.uploadBtnText}>
                  {queue.length > 1
                    ? `Upload ${queue.length} Images to ${UPLOAD_FOLDER}/`
                    : `Upload to ${UPLOAD_FOLDER}/`}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      ) : null}

      {uploadedResults.length > 0 ? (
        <View style={styles.card}>
          <StatusBanner
            tone="success"
            message={`Uploaded ${uploadedResults.length} ${
              uploadedResults.length === 1 ? 'image' : 'images'
            } to ${config.owner}/${config.repo}`}
          />
          {uploadedResults.map((item) => {
            const fallbackUrls = buildGitHubUrls({
              owner: item.owner,
              repo: item.repo,
              branch: item.branch,
              path: item.path,
              downloadUrl: item.rawUrl,
              altText: item.fileName,
            });
            return (
              <View key={item.id} style={styles.resultBox}>
                <Text style={styles.resultTitle}>
                  {item.path} ({formatBytes(item.byteLength)})
                </Text>
                <CopyRow label="Markdown (Raw)" value={item.markdown} />
                <CopyRow
                  label="Markdown (Relative)"
                  value={item.relativeMarkdown || fallbackUrls.relativeMarkdown}
                />
                <CopyRow label="Raw URL" value={item.rawUrl} />
                <CopyRow label="jsDelivr CDN" value={item.cdnUrl} />
                <CopyRow label="GitHub Page" value={item.htmlUrl} />
              </View>
            );
          })}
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
  webHint: {
    fontSize: 12,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  queueHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  clearText: {
    color: Colors.danger,
    fontSize: 13,
    fontWeight: '600',
  },
  thumbStrip: {
    flexDirection: 'row',
  },
  thumbWrap: {
    width: 68,
    height: 68,
    marginRight: 8,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  thumbWrapSelected: {
    borderColor: Colors.primary,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  thumbRemove: {
    position: 'absolute',
    top: 2,
    right: 2,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
  },
  previewImage: {
    width: '100%',
    height: 220,
    borderRadius: 10,
    backgroundColor: Colors.surfaceMuted,
  },
  metaText: {
    fontSize: 12,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  field: {
    gap: 6,
  },
  fieldLabel: {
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
  helperText: {
    fontSize: 12,
    color: Colors.muted,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.success,
    borderRadius: 10,
    paddingVertical: 14,
    marginTop: 4,
  },
  uploadBtnDisabled: {
    opacity: 0.65,
  },
  uploadBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  resultBox: {
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  resultTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
  },
});
