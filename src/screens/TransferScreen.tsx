import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BLE_IMAGE_WARN_BYTES } from '../bluetooth/constants';
import { useAppState } from '../state/AppStateContext';
import { Colors } from '../theme/colors';
import { estimateBleSeconds, formatBytes } from '../utils/format';
import {
  PickedImageInfo,
  PreparedImagePayload,
  pickImageFromLibrary,
  prepareImageForBle,
} from '../utils/imagePrep';

export const TransferScreen: React.FC = () => {
  const {
    bleAvailable,
    adapterState,
    isScanning,
    discoveredDevices,
    connectedDevice,
    connectionStatus,
    attPayloadBytes,
    activeProgress,
    settings,
    lastError,
    clearError,
    refreshBluetoothState,
    startScan,
    stopScan,
    connectDevice,
    disconnectDevice,
    sendText,
    sendImage,
    updateSettings,
    simulateDemoIncomingText,
    simulateDemoIncomingImage,
  } = useAppState();

  const [textInput, setTextInput] = useState('');
  const [filterByAppService, setFilterByAppService] = useState(true);
  const [pickedImage, setPickedImage] = useState<PickedImageInfo | null>(null);
  const [preparedImage, setPreparedImage] =
    useState<PreparedImagePayload | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const isBluetoothReady = adapterState === 'PoweredOn';
  const isConnected = connectionStatus === 'connected' && connectedDevice !== null;

  const handlePickImage = async () => {
    try {
      setStatusNotice(null);
      const picked = await pickImageFromLibrary();
      if (!picked) {
        return;
      }
      setPickedImage(picked);
      const prepared = await prepareImageForBle(
        picked,
        settings.optimizeImagesForBle,
      );
      setPreparedImage(prepared);
    } catch (error) {
      Alert.alert(
        'Image Picker Error',
        error instanceof Error ? error.message : 'Unable to pick image',
      );
    }
  };

  const handleSendText = async () => {
    setIsSending(true);
    setStatusNotice(null);
    try {
      const saved = await sendText(textInput);
      setTextInput('');
      setStatusNotice(`Sent text "${saved.title}" (${formatBytes(saved.byteSize)})`);
    } catch (error) {
      Alert.alert(
        'Send Failed',
        error instanceof Error ? error.message : 'Unable to send text',
      );
    } finally {
      setIsSending(false);
    }
  };

  const performSendImage = async (payload: PreparedImagePayload) => {
    setIsSending(true);
    setStatusNotice(null);
    try {
      const saved = await sendImage({
        title: payload.fileName,
        bytes: payload.bytes,
        mimeType: payload.mimeType,
        width: payload.width,
        height: payload.height,
      });
      setPickedImage(null);
      setPreparedImage(null);
      setStatusNotice(
        `Sent image "${saved.title}" (${formatBytes(saved.byteSize)})`,
      );
    } catch (error) {
      Alert.alert(
        'Image Send Failed',
        error instanceof Error ? error.message : 'Unable to send image',
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleSendImagePress = () => {
    if (!preparedImage) {
      return;
    }
    if (preparedImage.bytes.length > BLE_IMAGE_WARN_BYTES) {
      const est = estimateBleSeconds(preparedImage.bytes.length);
      Alert.alert(
        'Large Image for Bluetooth',
        `This image is ${formatBytes(preparedImage.bytes.length)} (~${est}s over BLE). Continue sending?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Send Anyway',
            onPress: () => void performSendImage(preparedImage),
          },
        ],
      );
      return;
    }
    void performSendImage(preparedImage);
  };

  const progressPct =
    activeProgress && activeProgress.totalBytes > 0
      ? Math.min(
          100,
          Math.round(
            (activeProgress.bytesTransferred / activeProgress.totalBytes) * 100,
          ),
        )
      : 0;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {/* Adapter Status Banner (optional BLE / graceful UI-only mode) */}
      {!isBluetoothReady && (
        <View
          style={
            !bleAvailable ? styles.infoBanner : styles.warningBanner
          }
        >
          <Ionicons
            name="bluetooth-outline"
            size={20}
            color={!bleAvailable ? Colors.primary : Colors.warning}
          />
          <View style={styles.bannerBody}>
            <Text style={styles.bannerTitle}>
              {!bleAvailable
                ? 'Bluetooth Optional (UI Mode)'
                : `Bluetooth status: ${adapterState}`}
            </Text>
            <Text style={styles.bannerText}>
              {!bleAvailable
                ? 'Bluetooth hardware/native module is unavailable in this environment. You can still preview the full UI, manage stored items, or enable Demo Loopback.'
                : 'Turn on Bluetooth and grant Nearby / Bluetooth permissions to connect to your PC.'}
            </Text>
            <View style={styles.bannerActions}>
              {bleAvailable && (
                <TouchableOpacity
                  style={styles.smallBtn}
                  onPress={() => void Linking.openSettings()}
                >
                  <Text style={styles.smallBtnText}>Open Settings</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={() => void refreshBluetoothState()}
              >
                <Text style={styles.smallBtnText}>Retry</Text>
              </TouchableOpacity>
              {!settings.useDemoLoopback && (
                <TouchableOpacity
                  style={[styles.smallBtn, styles.smallBtnPrimary]}
                  onPress={() => void updateSettings({ useDemoLoopback: true })}
                >
                  <Text style={styles.smallBtnPrimaryText}>
                    Enable Demo Mode
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      )}

      {/* Error Banner */}
      {lastError && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{lastError}</Text>
          <TouchableOpacity onPress={clearError}>
            <Ionicons name="close" size={18} color={Colors.danger} />
          </TouchableOpacity>
        </View>
      )}

      {/* Success Toast */}
      {statusNotice && (
        <View style={styles.successBanner}>
          <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
          <Text style={styles.successText}>{statusNotice}</Text>
        </View>
      )}

      {/* Active Transfer Progress */}
      {activeProgress && (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>
              {activeProgress.direction === 'sent' ? 'Sending' : 'Receiving'}{' '}
              {activeProgress.payloadType}...
            </Text>
            <Text style={styles.mutedText}>{progressPct}%</Text>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
          </View>
          <Text style={styles.mutedText}>
            {activeProgress.title} ({formatBytes(activeProgress.bytesTransferred)}{' '}
            / {formatBytes(activeProgress.totalBytes)})
          </Text>
        </View>
      )}

      {/* PC Connection Card */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.cardTitle}>PC Bluetooth Link</Text>
            <Text style={styles.mutedText}>
              {settings.useDemoLoopback
                ? 'Demo Loopback Transport'
                : 'BLE Central (PC Companion)'}
            </Text>
          </View>
          <View
            style={[
              styles.pill,
              isConnected ? styles.pillSuccess : styles.pillNeutral,
            ]}
          >
            <Text
              style={[
                styles.pillText,
                isConnected ? styles.pillTextSuccess : styles.pillTextNeutral,
              ]}
            >
              {isConnected ? 'Connected' : connectionStatus}
            </Text>
          </View>
        </View>

        {isConnected && connectedDevice ? (
          <View style={styles.connectedBox}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={styles.deviceName}>{connectedDevice.name}</Text>
                <Text style={styles.mutedText}>
                  Packet payload: {attPayloadBytes} B
                </Text>
              </View>
              <TouchableOpacity
                style={styles.outlineDangerBtn}
                onPress={() => void disconnectDevice()}
              >
                <Text style={styles.outlineDangerText}>Disconnect</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            <View style={[styles.rowBetween, { marginTop: 12 }]}>
              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  (!isBluetoothReady || connectionStatus === 'connecting') &&
                    styles.disabledBtn,
                ]}
                disabled={!isBluetoothReady || connectionStatus === 'connecting'}
                onPress={() =>
                  isScanning
                    ? void stopScan()
                    : void startScan(filterByAppService)
                }
              >
                {isScanning ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Ionicons name="search" size={16} color="#FFF" />
                )}
                <Text style={styles.primaryBtnText}>
                  {isScanning ? 'Stop Scan' : 'Scan for PC'}
                </Text>
              </TouchableOpacity>

              {!settings.useDemoLoopback && (
                <TouchableOpacity
                  style={styles.filterToggle}
                  onPress={() => setFilterByAppService((v) => !v)}
                >
                  <Ionicons
                    name={filterByAppService ? 'checkbox' : 'square-outline'}
                    size={18}
                    color={Colors.primary}
                  />
                  <Text style={styles.filterToggleText}>App UUID only</Text>
                </TouchableOpacity>
              )}
            </View>

            {discoveredDevices.length > 0 ? (
              <View style={styles.deviceList}>
                {discoveredDevices.map((dev) => (
                  <TouchableOpacity
                    key={dev.id}
                    style={styles.deviceRow}
                    onPress={() => void connectDevice(dev)}
                    disabled={connectionStatus === 'connecting'}
                  >
                    <View>
                      <Text style={styles.deviceName}>{dev.name}</Text>
                      <Text style={styles.mutedText}>
                        {dev.id} {dev.rssi !== null ? `• ${dev.rssi} dBm` : ''}
                      </Text>
                    </View>
                    <Text style={styles.connectAction}>Connect</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <Text style={[styles.mutedText, { marginTop: 10 }]}>
                {isScanning
                  ? 'Scanning for nearby PC companion...'
                  : 'Run swift tools/pc-ble-peer/mac_ble_peer.swift on your Mac, then tap Scan.'}
              </Text>
            )}
          </>
        )}
      </View>

      {/* Send Plain Text Card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Send Plain Text</Text>
        <TextInput
          style={styles.textInput}
          placeholder="Type or paste plain text to send to PC..."
          placeholderTextColor={Colors.muted}
          value={textInput}
          onChangeText={setTextInput}
          multiline
          textAlignVertical="top"
        />
        <TouchableOpacity
          style={[
            styles.primaryBtn,
            (!isConnected || isSending || textInput.trim().length === 0) &&
              styles.disabledBtn,
          ]}
          disabled={!isConnected || isSending || textInput.trim().length === 0}
          onPress={() => void handleSendText()}
        >
          <Ionicons name="send" size={16} color="#FFF" />
          <Text style={styles.primaryBtnText}>Send Text</Text>
        </TouchableOpacity>
      </View>

      {/* Send Image Card */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Send Image</Text>
          <Text style={styles.mutedText}>
            {settings.optimizeImagesForBle ? 'BLE Optimized' : 'Original Quality'}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.secondaryBtn, { marginTop: 10 }]}
          onPress={() => void handlePickImage()}
          disabled={isSending}
        >
          <Ionicons name="image-outline" size={18} color={Colors.primary} />
          <Text style={styles.secondaryBtnText}>
            {pickedImage ? 'Pick Another Image' : 'Pick Image from Library'}
          </Text>
        </TouchableOpacity>

        {pickedImage && preparedImage && (
          <View style={styles.imagePreviewBox}>
            <Image
              source={{ uri: preparedImage.uri }}
              style={styles.thumbnail}
              resizeMode="cover"
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.deviceName} numberOfLines={1}>
                {preparedImage.fileName}
              </Text>
              <Text style={styles.mutedText}>
                {preparedImage.width}×{preparedImage.height} •{' '}
                {formatBytes(preparedImage.bytes.length)}
              </Text>
              {settings.optimizeImagesForBle &&
                pickedImage.byteSize > preparedImage.bytes.length && (
                  <Text style={styles.savedBytesText}>
                    Compressed from {formatBytes(pickedImage.byteSize)} (~
                    {estimateBleSeconds(preparedImage.bytes.length)}s BLE)
                  </Text>
                )}
            </View>
          </View>
        )}

        {preparedImage && (
          <TouchableOpacity
            style={[
              styles.primaryBtn,
              { marginTop: 10 },
              (!isConnected || isSending) && styles.disabledBtn,
            ]}
            disabled={!isConnected || isSending}
            onPress={handleSendImagePress}
          >
            <Ionicons name="cloud-upload-outline" size={16} color="#FFF" />
            <Text style={styles.primaryBtnText}>Send Image</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Demo Loopback Simulate Incoming Controls */}
      {settings.useDemoLoopback && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Demo PC Receive Simulator</Text>
          <Text style={[styles.mutedText, { marginBottom: 10 }]}>
            Simulate the PC pushing framed text or an image over Bluetooth into
            your Review storage.
          </Text>
          <View style={styles.demoBtnRow}>
            <TouchableOpacity
              style={[styles.secondaryBtn, { flex: 1 }]}
              onPress={() => void simulateDemoIncomingText()}
            >
              <Text style={styles.secondaryBtnText}>Receive Demo Text</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.secondaryBtn, { flex: 1 }]}
              onPress={() => void simulateDemoIncomingImage()}
            >
              <Text style={styles.secondaryBtnText}>Receive Demo Image</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: Colors.text },
  mutedText: { fontSize: 13, color: Colors.muted, marginTop: 2 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  warningBanner: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: Colors.warningSoft,
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  infoBanner: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: Colors.primarySoft,
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  bannerBody: { flex: 1, gap: 6 },
  bannerTitle: { fontSize: 14, fontWeight: '700', color: Colors.text },
  bannerText: { fontSize: 13, color: Colors.muted },
  bannerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  smallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  smallBtnText: { fontSize: 12, fontWeight: '600', color: Colors.text },
  smallBtnPrimary: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  smallBtnPrimaryText: { fontSize: 12, fontWeight: '600', color: '#FFF' },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.dangerSoft,
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 8,
  },
  errorText: { flex: 1, color: Colors.danger, fontSize: 13, fontWeight: '500' },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.successSoft,
    borderColor: '#BBF7D0',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  successText: { flex: 1, color: Colors.success, fontSize: 13, fontWeight: '600' },
  progressTrack: {
    height: 8,
    backgroundColor: Colors.border,
    borderRadius: 4,
    overflow: 'hidden',
    marginVertical: 8,
  },
  progressFill: { height: '100%', backgroundColor: Colors.primary },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  pillSuccess: { backgroundColor: Colors.successSoft },
  pillNeutral: { backgroundColor: Colors.background },
  pillText: { fontSize: 12, fontWeight: '600', textTransform: 'capitalize' },
  pillTextSuccess: { color: Colors.success },
  pillTextNeutral: { color: Colors.muted },
  connectedBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: Colors.primarySoft,
  },
  deviceName: { fontSize: 15, fontWeight: '600', color: Colors.text },
  outlineDangerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.danger,
  },
  outlineDangerText: { color: Colors.danger, fontSize: 13, fontWeight: '600' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
  },
  primaryBtnText: { color: '#FFF', fontSize: 14, fontWeight: '600' },
  disabledBtn: { opacity: 0.45 },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  secondaryBtnText: { color: Colors.primary, fontSize: 14, fontWeight: '600' },
  filterToggle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  filterToggleText: { fontSize: 13, color: Colors.text, fontWeight: '500' },
  deviceList: { marginTop: 12, gap: 8 },
  deviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  connectAction: { color: Colors.primary, fontWeight: '700', fontSize: 13 },
  textInput: {
    marginTop: 10,
    marginBottom: 12,
    minHeight: 90,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: Colors.text,
    backgroundColor: Colors.background,
  },
  imagePreviewBox: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: Colors.background,
  },
  thumbnail: { width: 56, height: 56, borderRadius: 8, backgroundColor: '#CBD5E1' },
  savedBytesText: { fontSize: 12, color: Colors.success, marginTop: 2 },
  demoBtnRow: { flexDirection: 'row', gap: 10 },
});
