import { Ionicons } from '@expo/vector-icons';
import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBanner } from '../components/StatusBanner';
import { useAppState } from '../state/AppContext';
import { Colors } from '../theme/colors';
import type { RepoImageEntry } from '../types/github';
import { formatBytes, UPLOAD_FOLDER } from '../utils/path';
import { saveImageToLibrary } from '../utils/saveImage';
import { getPreviewThumbnailUri } from '../utils/thumbnailCache';

const RepoImageCard = memo<{
  item: RepoImageEntry;
  saving: boolean;
  saved: boolean;
  deleting: boolean;
  onPreview: (entry: RepoImageEntry) => void;
  onSave: (entry: RepoImageEntry) => void;
  onDelete: (entry: RepoImageEntry) => void;
}>(({ item, saving, saved, deleting, onPreview, onSave, onDelete }) => {
  const [thumbUri, setThumbUri] = useState<string | null>(
    Platform.OS === 'web' ? item.rawUrl : null
  );
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    setLoadFailed(false);
    if (Platform.OS === 'web') {
      setThumbUri(item.rawUrl);
      return;
    }

    let active = true;
    setThumbUri(null);
    void getPreviewThumbnailUri({
      rawUrl: item.rawUrl,
      name: item.name,
      sha: item.sha,
    }).then((uri) => {
      if (active) {
        setThumbUri(uri);
      }
    });

    return () => {
      active = false;
    };
  }, [item.rawUrl, item.name, item.sha]);

  return (
    <View style={styles.card}>
      <TouchableOpacity
        onPress={() => onPreview(item)}
        activeOpacity={0.85}
        style={styles.previewWrap}
        accessibilityRole="button"
        accessibilityLabel={`Preview ${item.name}`}
      >
        {loadFailed ? (
          <View style={styles.brokenPreview}>
            <Ionicons name="image-outline" size={28} color={Colors.muted} />
            <Text style={styles.brokenText}>Preview unavailable</Text>
          </View>
        ) : thumbUri ? (
          <Image
            source={{ uri: thumbUri }}
            style={styles.previewImage}
            resizeMode="cover"
            onError={() => {
              if (thumbUri !== item.rawUrl) {
                setThumbUri(item.rawUrl);
              } else {
                setLoadFailed(true);
              }
            }}
          />
        ) : (
          <View style={styles.brokenPreview}>
            <ActivityIndicator size="small" color={Colors.muted} />
          </View>
        )}
      </TouchableOpacity>

      <View style={styles.cardBody}>
        <Text style={styles.fileName} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.metaLine}>{formatBytes(item.size)}</Text>

        <View style={styles.cardActions}>
          <TouchableOpacity
            style={[styles.saveBtn, saved && styles.saveBtnActive]}
            onPress={() => onSave(item)}
            disabled={saving || deleting}
            accessibilityRole="button"
            accessibilityLabel={`Save ${item.name} to photo library`}
          >
            {saving ? (
              <ActivityIndicator size="small" color={Colors.primary} />
            ) : (
              <>
                <Ionicons
                  name={saved ? 'checkmark' : 'download-outline'}
                  size={14}
                  color={saved ? Colors.success : Colors.primary}
                />
                <Text style={[styles.saveBtnText, saved && styles.saveBtnTextActive]}>
                  {saved ? 'Saved' : 'Save'}
                </Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.deleteBtn}
            onPress={() => onDelete(item)}
            disabled={deleting || saving}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${item.name}`}
          >
            {deleting ? (
              <ActivityIndicator size="small" color={Colors.danger} />
            ) : (
              <Ionicons name="trash-outline" size={16} color={Colors.danger} />
            )}
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
});

RepoImageCard.displayName = 'RepoImageCard';

export const ImagesScreen: React.FC<{
  onSelectRepoPress?: () => void;
}> = ({ onSelectRepoPress }) => {
  const insets = useSafeAreaInsets();
  const {
    config,
    isConfigured,
    repoImages,
    loadingRepoImages,
    repoImagesError,
    refreshRepoImages,
    deleteRepoImage,
  } = useAppState();

  const [previewItem, setPreviewItem] = useState<RepoImageEntry | null>(null);
  const [pendingDelete, setPendingDelete] = useState<RepoImageEntry | null>(null);
  const [deletingPath, setDeletingPath] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [savingPath, setSavingPath] = useState<string | null>(null);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) {
        clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    if (!previewItem && !pendingDelete) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (pendingDelete && deletingPath !== pendingDelete.path) {
          setPendingDelete(null);
        } else if (previewItem) {
          setPreviewItem(null);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewItem, pendingDelete, deletingPath]);

  const closePreview = useCallback(() => {
    setSaveError(null);
    setPreviewItem(null);
  }, []);

  const handlePreview = useCallback((entry: RepoImageEntry) => {
    setSaveError(null);
    setPreviewItem(entry);
  }, []);

  const handleSaveImage = useCallback(async (entry: RepoImageEntry) => {
    setSavingPath(entry.path);
    setSaveError(null);
    try {
      await saveImageToLibrary(entry.rawUrl, entry.name);
      setSavedPath(entry.path);
      if (savedTimerRef.current) {
        clearTimeout(savedTimerRef.current);
      }
      savedTimerRef.current = setTimeout(() => {
        setSavedPath((prev) => (prev === entry.path ? null : prev));
      }, 2000);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Failed to save image to photo library.'
      );
    } finally {
      setSavingPath(null);
    }
  }, []);

  const handleRequestDelete = useCallback((entry: RepoImageEntry) => {
    setDeleteError(null);
    setPendingDelete(entry);
  }, []);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const entry = pendingDelete;
    setDeletingPath(entry.path);
    setDeleteError(null);
    try {
      await deleteRepoImage(entry);
      setPendingDelete(null);
      if (previewItem?.path === entry.path) {
        setPreviewItem(null);
      }
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Failed to delete image from GitHub.'
      );
      setPendingDelete(null);
    } finally {
      setDeletingPath(null);
    }
  };

  const renderItem = useCallback(
    ({ item }: { item: RepoImageEntry }) => (
      <RepoImageCard
        item={item}
        saving={savingPath === item.path}
        saved={savedPath === item.path}
        deleting={deletingPath === item.path}
        onPreview={handlePreview}
        onSave={(entry) => void handleSaveImage(entry)}
        onDelete={handleRequestDelete}
      />
    ),
    [savingPath, savedPath, deletingPath, handlePreview, handleSaveImage, handleRequestDelete]
  );

  if (!isConfigured) {
    return (
      <View style={styles.emptyState}>
        <Ionicons name="git-branch-outline" size={48} color={Colors.muted} />
        <Text style={styles.emptyTitle}>No Repository Selected</Text>
        <Text style={styles.emptySubtitle}>
          Choose a target repository on the Upload tab to preview its ./{UPLOAD_FOLDER}/ folder.
        </Text>
        {onSelectRepoPress ? (
          <TouchableOpacity style={styles.actionBtn} onPress={onSelectRepoPress}>
            <Text style={styles.actionBtnText}>Choose Repository</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.screenWrap}>
      <FlatList
        data={repoImages}
        keyExtractor={(item) => item.path}
        numColumns={2}
        renderItem={renderItem}
        contentContainerStyle={styles.container}
        columnWrapperStyle={styles.columnWrap}
        initialNumToRender={8}
        maxToRenderPerBatch={6}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        ListHeaderComponent={
          <View style={styles.headerGroup}>
            <View style={styles.headerCard}>
              <View style={styles.headerInfo}>
                <Text style={styles.repoName} numberOfLines={1}>
                  {config.owner}/{config.repo} ({config.branch})
                </Text>
                <Text style={styles.folderSubtitle}>
                  ./{UPLOAD_FOLDER}/ · {repoImages.length}{' '}
                  {repoImages.length === 1 ? 'image' : 'images'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.refreshBtn}
                onPress={() => void refreshRepoImages()}
                disabled={loadingRepoImages}
                accessibilityRole="button"
                accessibilityLabel="Refresh preview folder"
              >
                {loadingRepoImages ? (
                  <ActivityIndicator size="small" color={Colors.primary} />
                ) : (
                  <Ionicons name="refresh-outline" size={18} color={Colors.primary} />
                )}
              </TouchableOpacity>
            </View>

            {repoImagesError ? <StatusBanner tone="error" message={repoImagesError} /> : null}
            {saveError && !previewItem ? (
              <StatusBanner
                tone="error"
                message={saveError}
                actionLabel="Dismiss"
                onAction={() => setSaveError(null)}
              />
            ) : null}
            {deleteError ? (
              <StatusBanner
                tone="error"
                message={deleteError}
                actionLabel="Dismiss"
                onAction={() => setDeleteError(null)}
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          loadingRepoImages ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={Colors.primary} />
              <Text style={styles.mutedText}>Loading ./{UPLOAD_FOLDER}/...</Text>
            </View>
          ) : (
            <View style={styles.emptyFolderCard}>
              <Ionicons name="images-outline" size={40} color={Colors.muted} />
              <Text style={styles.emptyTitle}>No Images in ./{UPLOAD_FOLDER}/</Text>
              <Text style={styles.emptySubtitle}>
                Upload images on the Upload tab and they will appear here.
              </Text>
            </View>
          )
        }
      />

      <Modal
        visible={Boolean(previewItem)}
        transparent
        animationType="fade"
        onRequestClose={closePreview}
      >
        <View
          style={[
            styles.modalBackdrop,
            {
              paddingTop: Math.max(insets.top, 16),
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle} numberOfLines={1}>
              {previewItem?.path}
            </Text>
            <View style={styles.modalHeaderActions}>
              {previewItem ? (
                <TouchableOpacity
                  onPress={() => void handleSaveImage(previewItem)}
                  style={[
                    styles.modalSaveBtn,
                    savedPath === previewItem.path && styles.modalSaveBtnActive,
                  ]}
                  disabled={savingPath === previewItem.path}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Save image to photo library"
                >
                  {savingPath === previewItem.path ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons
                        name={savedPath === previewItem.path ? 'checkmark' : 'download-outline'}
                        size={18}
                        color="#FFFFFF"
                      />
                      <Text style={styles.modalActionText}>
                        {savedPath === previewItem.path ? 'Saved' : 'Save'}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                onPress={closePreview}
                style={styles.modalCloseBtn}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Close image preview"
              >
                <Ionicons name="close" size={20} color="#FFFFFF" />
                <Text style={styles.modalActionText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>

          {saveError ? (
            <StatusBanner
              tone="error"
              message={saveError}
              actionLabel="Dismiss"
              onAction={() => setSaveError(null)}
            />
          ) : null}

          <Pressable
            style={styles.modalImageArea}
            onPress={closePreview}
            accessibilityRole="button"
            accessibilityLabel="Dismiss image preview"
          >
            {previewItem ? (
              <Image
                source={{ uri: previewItem.rawUrl }}
                style={styles.fullPreviewImage}
                resizeMode="contain"
              />
            ) : null}
          </Pressable>
        </View>
      </Modal>

      <Modal
        visible={Boolean(pendingDelete)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deletingPath) {
            setPendingDelete(null);
          }
        }}
      >
        <Pressable
          style={styles.confirmBackdrop}
          onPress={() => {
            if (!deletingPath) {
              setPendingDelete(null);
            }
          }}
        >
          <Pressable style={styles.confirmCard} onPress={() => {}}>
            <Text style={styles.confirmTitle}>Delete Image?</Text>
            <Text style={styles.confirmMessage}>
              Delete "{pendingDelete?.path}" from {config.owner}/{config.repo} ({config.branch})?
            </Text>
            <View style={styles.confirmActions}>
              <TouchableOpacity
                style={styles.confirmCancelBtn}
                onPress={() => setPendingDelete(null)}
                disabled={Boolean(deletingPath)}
              >
                <Text style={styles.confirmCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmDeleteBtn, Boolean(deletingPath) && styles.disabledBtn]}
                onPress={() => void handleConfirmDelete()}
                disabled={Boolean(deletingPath)}
              >
                {deletingPath ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.confirmDeleteText}>Delete</Text>
                )}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  screenWrap: {
    flex: 1,
  },
  container: {
    padding: 10,
    paddingBottom: 24,
  },
  headerGroup: {
    padding: 6,
    gap: 12,
    marginBottom: 4,
  },
  columnWrap: {
    justifyContent: 'flex-start',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 10,
  },
  emptyFolderCard: {
    margin: 6,
    backgroundColor: Colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 28,
    alignItems: 'center',
    gap: 8,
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
  actionBtn: {
    marginTop: 6,
    backgroundColor: Colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 10,
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
  },
  headerInfo: {
    flex: 1,
    gap: 2,
  },
  repoName: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text,
  },
  folderSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.primary,
  },
  refreshBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: Colors.primarySoft,
  },
  loadingWrap: {
    padding: 36,
    alignItems: 'center',
    gap: 10,
  },
  mutedText: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  card: {
    flex: 1,
    maxWidth: '50%',
    margin: 6,
    backgroundColor: Colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  previewWrap: {
    backgroundColor: Colors.surfaceMuted,
    height: 150,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  brokenPreview: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  brokenText: {
    fontSize: 11,
    color: Colors.muted,
  },
  cardBody: {
    padding: 10,
    gap: 4,
  },
  fileName: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
  },
  metaLine: {
    fontSize: 11,
    color: Colors.muted,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  saveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: Colors.primarySoft,
  },
  saveBtnActive: {
    backgroundColor: Colors.successSoft,
  },
  saveBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  saveBtnTextActive: {
    color: Colors.success,
  },
  deleteBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: Colors.dangerSoft,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    paddingHorizontal: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    zIndex: 2,
    gap: 8,
  },
  modalTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modalHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalSaveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  modalSaveBtnActive: {
    backgroundColor: Colors.success,
  },
  modalCloseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  modalActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  modalImageArea: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullPreviewImage: {
    width: '100%',
    height: '100%',
  },
  confirmBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  confirmCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Colors.card,
    borderRadius: 14,
    padding: 20,
    gap: 12,
  },
  confirmTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.text,
  },
  confirmMessage: {
    fontSize: 14,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  confirmActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  confirmCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: Colors.surfaceMuted,
  },
  confirmCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.text,
  },
  confirmDeleteBtn: {
    minWidth: 84,
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: Colors.danger,
  },
  confirmDeleteText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  disabledBtn: {
    opacity: 0.65,
  },
});
