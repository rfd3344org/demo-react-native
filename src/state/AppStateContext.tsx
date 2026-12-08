import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { BleManagerTransport } from '../bluetooth/bleManagerTransport';
import { DEMO_PC_DEVICE, LoopbackBluetoothTransport } from '../bluetooth/loopbackTransport';
import { BluetoothTransferClient } from '../bluetooth/transferClient';
import { BluetoothTransport } from '../bluetooth/transport';
import { DEFAULT_ATT_PAYLOAD_BYTES } from '../protocol/framing';
import { ExpoImageVault } from '../storage/expoImageVault';
import { SqliteTransferRepository } from '../storage/sqliteRepository';
import {
  DEFAULT_APP_SETTINGS,
  InMemoryTransferRepository,
  TransferFilter,
  TransferRepository,
  filterTransferRecords,
} from '../storage/transferRepository';
import {
  AppSettings,
  BluetoothAdapterState,
  ConnectionStatus,
  DiscoveredDevice,
  SendPayloadInput,
  TransferProgress,
  TransferRecord,
} from '../types/transfer';
import { buildTextTitle } from '../utils/format';

// Valid 16x16 blue/teal PNG sample (~120 bytes) for Demo Loopback incoming image tests
const SAMPLE_DEMO_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x10, 0x00, 0x00, 0x00, 0x10,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x91, 0x68, 0x36, 0x00, 0x00, 0x00,
  0x21, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x64, 0x60, 0xf8, 0xcf,
  0x80, 0x0d, 0x60, 0x8c, 0x18, 0x31, 0x62, 0xc4, 0x88, 0x11, 0x23, 0x46,
  0x8c, 0x18, 0x31, 0x62, 0xc4, 0x88, 0x11, 0x23, 0x06, 0x00, 0x4a, 0x0b,
  0x04, 0x01, 0xc5, 0x12, 0x34, 0x73, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45,
  0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

const textEncoder = new TextEncoder();

interface AppStateContextValue {
  ready: boolean;
  bleAvailable: boolean;
  adapterState: BluetoothAdapterState;
  isScanning: boolean;
  discoveredDevices: DiscoveredDevice[];
  connectedDevice: DiscoveredDevice | null;
  connectionStatus: ConnectionStatus;
  attPayloadBytes: number;
  activeProgress: TransferProgress | null;
  records: TransferRecord[];
  pendingReviewCount: number;
  settings: AppSettings;
  lastError: string | null;
  clearError: () => void;
  refreshBluetoothState: () => Promise<void>;
  startScan: (filterByAppService?: boolean) => Promise<void>;
  stopScan: () => Promise<void>;
  connectDevice: (device: DiscoveredDevice) => Promise<void>;
  disconnectDevice: () => Promise<void>;
  sendText: (text: string) => Promise<TransferRecord>;
  sendImage: (input: Omit<SendPayloadInput, 'payloadType'>) => Promise<TransferRecord>;
  resendRecord: (record: TransferRecord) => Promise<TransferRecord>;
  acceptPendingRecord: (id: string) => Promise<void>;
  rejectPendingRecord: (id: string) => Promise<void>;
  deleteRecord: (id: string) => Promise<void>;
  clearAllRecords: () => Promise<void>;
  copyRecordText: (record: TransferRecord) => Promise<void>;
  exportRecord: (record: TransferRecord) => Promise<void>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  getFilteredRecords: (filter: TransferFilter) => TransferRecord[];
  simulateDemoIncomingText: (text?: string) => Promise<void>;
  simulateDemoIncomingImage: () => Promise<void>;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export const AppStateProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const imageVault = useMemo(() => new ExpoImageVault(), []);
  const repositoryRef = useRef<TransferRepository>(
    new SqliteTransferRepository(imageVault),
  );
  const repository = repositoryRef.current;

  const [ready, setReady] = useState(false);
  const [bleAvailable, setBleAvailable] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const settingsRef = useRef<AppSettings>(DEFAULT_APP_SETTINGS);
  settingsRef.current = settings;

  const [adapterState, setAdapterState] =
    useState<BluetoothAdapterState>('Unknown');
  const [isScanning, setIsScanning] = useState(false);
  const [discoveredDevices, setDiscoveredDevices] = useState<
    DiscoveredDevice[]
  >([]);
  const [connectedDevice, setConnectedDevice] =
    useState<DiscoveredDevice | null>(null);
  const connectedDeviceRef = useRef<DiscoveredDevice | null>(null);
  connectedDeviceRef.current = connectedDevice;

  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('disconnected');
  const [attPayloadBytes, setAttPayloadBytes] = useState(
    DEFAULT_ATT_PAYLOAD_BYTES,
  );
  const [activeProgress, setActiveProgress] =
    useState<TransferProgress | null>(null);
  const [records, setRecords] = useState<TransferRecord[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);

  const transportRef = useRef<BluetoothTransport | null>(null);
  const clientRef = useRef<BluetoothTransferClient | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reloadRecords = useCallback(async () => {
    const all = await repositoryRef.current.list();
    setRecords(all);
  }, []);

  const clearScanTimer = useCallback(() => {
    if (scanTimerRef.current) {
      clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
  }, []);

  const initTransport = useCallback(
    async (useDemo: boolean) => {
      clearScanTimer();
      transportRef.current?.destroy();
      clientRef.current?.cancelPendingAcks('Transport reinitialized');

      const transport: BluetoothTransport = useDemo
        ? new LoopbackBluetoothTransport()
        : new BleManagerTransport();
      transportRef.current = transport;

      const client = new BluetoothTransferClient(
        transport,
        repositoryRef.current,
        imageVault,
        () => settingsRef.current,
        {
          onSendProgress: (progress) => setActiveProgress(progress),
          onReceiveProgress: (progress) => setActiveProgress(progress),
          onRecordChanged: () => {
            void reloadRecords();
          },
          onError: (msg) => {
            setActiveProgress(null);
            setLastError(msg);
          },
        },
      );
      clientRef.current = client;

      setDiscoveredDevices([]);
      setConnectedDevice(null);
      setConnectionStatus('disconnected');
      setIsScanning(false);

      try {
        const state = await transport.initialize({
          onAdapterState: (s) => {
            setAdapterState(s);
            setBleAvailable(useDemo || s !== 'Unsupported');
          },
          onDeviceDiscovered: (device) => {
            setDiscoveredDevices((prev) => {
              const existingIdx = prev.findIndex((d) => d.id === device.id);
              if (existingIdx >= 0) {
                const next = [...prev];
                next[existingIdx] = device;
                return next;
              }
              return [...prev, device];
            });
          },
          onScanStopped: () => {
            clearScanTimer();
            setIsScanning(false);
          },
          onConnected: (device, negotiatedPayload) => {
            setConnectedDevice(device);
            setConnectionStatus('connected');
            setAttPayloadBytes(negotiatedPayload);
          },
          onDisconnected: () => {
            setConnectedDevice(null);
            setConnectionStatus('disconnected');
            setActiveProgress(null);
            client.cancelPendingAcks('Bluetooth connection dropped');
          },
          onPacketReceived: (packet) => {
            void client.handleIncomingPacket(
              packet,
              connectedDeviceRef.current,
            );
          },
        });
        setAdapterState(state);
        setBleAvailable(useDemo || state !== 'Unsupported');
      } catch {
        setAdapterState('Unsupported');
        setBleAvailable(false);
      }
    },
    [clearScanTimer, imageVault, reloadRecords],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (Platform.OS === 'web') {
          throw new Error('Use in-memory storage on web preview');
        }
        await repositoryRef.current.init();
      } catch {
        repositoryRef.current = new InMemoryTransferRepository(async (uri) => {
          await imageVault.deleteImage(uri);
        });
        await repositoryRef.current.init();
      }
      const loadedSettings = await repositoryRef.current.getSettings();
      if (!active) {
        return;
      }
      settingsRef.current = loadedSettings;
      setSettings(loadedSettings);
      await reloadRecords();
      await initTransport(loadedSettings.useDemoLoopback);
      if (active) {
        setReady(true);
      }
    })();

    return () => {
      active = false;
      clearScanTimer();
      transportRef.current?.destroy();
    };
  }, [clearScanTimer, imageVault, initTransport, reloadRecords]);

  const refreshBluetoothState = useCallback(async () => {
    setLastError(null);
    await initTransport(settingsRef.current.useDemoLoopback);
  }, [initTransport]);

  const stopScan = useCallback(async () => {
    clearScanTimer();
    try {
      await transportRef.current?.stopScan();
    } finally {
      setIsScanning(false);
    }
  }, [clearScanTimer]);

  const startScan = useCallback(
    async (filterByAppService = true) => {
      const transport = transportRef.current;
      if (!transport) {
        return;
      }
      setLastError(null);
      setDiscoveredDevices([]);
      setIsScanning(true);
      const timeoutSec = settingsRef.current.scanTimeoutSeconds;
      clearScanTimer();
      scanTimerRef.current = setTimeout(() => {
        void stopScan();
      }, timeoutSec * 1000);

      try {
        await transport.startScan(timeoutSec, filterByAppService);
      } catch (error) {
        clearScanTimer();
        setIsScanning(false);
        setLastError(
          error instanceof Error ? error.message : 'Unable to start scan',
        );
      }
    },
    [clearScanTimer, stopScan],
  );

  const connectDevice = useCallback(
    async (device: DiscoveredDevice) => {
      const transport = transportRef.current;
      if (!transport) {
        return;
      }
      setLastError(null);
      if (isScanning) {
        await stopScan();
      }
      setConnectionStatus('connecting');
      try {
        const negotiated = await transport.connect(device);
        setConnectedDevice(device);
        setConnectionStatus('connected');
        setAttPayloadBytes(negotiated);
      } catch (error) {
        setConnectedDevice(null);
        setConnectionStatus('disconnected');
        setLastError(
          error instanceof Error ? error.message : 'Connection failed',
        );
      }
    },
    [isScanning, stopScan],
  );

  const disconnectDevice = useCallback(async () => {
    const peer = connectedDeviceRef.current;
    if (!peer || !transportRef.current) {
      return;
    }
    setConnectionStatus('disconnecting');
    try {
      await transportRef.current.disconnect(peer.id);
    } finally {
      setConnectedDevice(null);
      setConnectionStatus('disconnected');
    }
  }, []);

  const sendText = useCallback(
    async (text: string): Promise<TransferRecord> => {
      const peer = connectedDeviceRef.current;
      const client = clientRef.current;
      if (!peer || !client) {
        throw new Error('Connect to a PC peer first.');
      }
      const trimmed = text.trim();
      if (!trimmed) {
        throw new Error('Enter some text before sending.');
      }
      setLastError(null);
      const bytes = textEncoder.encode(text);
      try {
        const result = await client.sendPayload(peer, attPayloadBytes, {
          payloadType: 'text',
          title: buildTextTitle(text),
          bytes,
          textContent: text,
          mimeType: 'text/plain',
        });
        return result;
      } finally {
        setActiveProgress(null);
      }
    },
    [attPayloadBytes],
  );

  const sendImage = useCallback(
    async (
      input: Omit<SendPayloadInput, 'payloadType'>,
    ): Promise<TransferRecord> => {
      const peer = connectedDeviceRef.current;
      const client = clientRef.current;
      if (!peer || !client) {
        throw new Error('Connect to a PC peer first.');
      }
      setLastError(null);
      try {
        return await client.sendPayload(peer, attPayloadBytes, {
          ...input,
          payloadType: 'image',
        });
      } finally {
        setActiveProgress(null);
      }
    },
    [attPayloadBytes],
  );

  const resendRecord = useCallback(
    async (record: TransferRecord): Promise<TransferRecord> => {
      if (record.payloadType === 'text') {
        return sendText(record.textContent ?? '');
      }
      if (!record.localUri) {
        throw new Error('Image file is missing from local storage.');
      }
      const bytes = await imageVault.readImageBytes(record.localUri);
      return sendImage({
        title: record.title,
        bytes,
        mimeType: record.mimeType ?? 'image/jpeg',
        width: record.width ?? undefined,
        height: record.height ?? undefined,
      });
    },
    [imageVault, sendImage, sendText],
  );

  const acceptPendingRecord = useCallback(
    async (id: string) => {
      await repositoryRef.current.updateStatus(id, {
        status: 'completed',
        completedAt: Date.now(),
      });
      await reloadRecords();
    },
    [reloadRecords],
  );

  const rejectPendingRecord = useCallback(
    async (id: string) => {
      await repositoryRef.current.delete(id);
      await reloadRecords();
    },
    [reloadRecords],
  );

  const deleteRecord = useCallback(
    async (id: string) => {
      await repositoryRef.current.delete(id);
      await reloadRecords();
    },
    [reloadRecords],
  );

  const clearAllRecords = useCallback(async () => {
    await repositoryRef.current.clearAll();
    await reloadRecords();
  }, [reloadRecords]);

  const copyRecordText = useCallback(async (record: TransferRecord) => {
    if (!record.textContent) {
      return;
    }
    await Clipboard.setStringAsync(record.textContent);
  }, []);

  const exportRecord = useCallback(async (record: TransferRecord) => {
    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      throw new Error('System sharing is unavailable on this device.');
    }
    if (record.payloadType === 'image' && record.localUri) {
      await Sharing.shareAsync(record.localUri, {
        mimeType: record.mimeType ?? 'image/jpeg',
        dialogTitle: `Export ${record.title}`,
      });
      return;
    }
    const tempFile = new File(Paths.cache, `export_${record.id}.txt`);
    await tempFile.write(record.textContent ?? '');
    await Sharing.shareAsync(tempFile.uri, {
      mimeType: 'text/plain',
      dialogTitle: `Export ${record.title}`,
    });
  }, []);

  const updateSettings = useCallback(
    async (partial: Partial<AppSettings>) => {
      const next: AppSettings = { ...settingsRef.current, ...partial };
      const demoChanged =
        partial.useDemoLoopback !== undefined &&
        partial.useDemoLoopback !== settingsRef.current.useDemoLoopback;
      settingsRef.current = next;
      setSettings(next);
      await repositoryRef.current.saveSettings(next);
      if (demoChanged) {
        await initTransport(next.useDemoLoopback);
      }
    },
    [initTransport],
  );

  const getFilteredRecords = useCallback(
    (filter: TransferFilter) => filterTransferRecords(records, filter),
    [records],
  );

  const simulateDemoIncomingText = useCallback(async (text?: string) => {
    const transport = transportRef.current;
    if (!transport?.simulateIncomingFromPc) {
      throw new Error('Enable Demo Loopback Mode in Settings to simulate PC transfers.');
    }
    if (!connectedDeviceRef.current) {
      await transport.connect(DEMO_PC_DEVICE);
    }
    const body =
      text ??
      `Hello from Demo PC at ${new Date().toLocaleTimeString()}!\nTransfer verified with CRC32.`;
    await transport.simulateIncomingFromPc({
      payloadType: 'text',
      title: buildTextTitle(body),
      bytes: textEncoder.encode(body),
      mimeType: 'text/plain',
    });
  }, []);

  const simulateDemoIncomingImage = useCallback(async () => {
    const transport = transportRef.current;
    if (!transport?.simulateIncomingFromPc) {
      throw new Error('Enable Demo Loopback Mode in Settings to simulate PC transfers.');
    }
    if (!connectedDeviceRef.current) {
      await transport.connect(DEMO_PC_DEVICE);
    }
    await transport.simulateIncomingFromPc({
      payloadType: 'image',
      title: `pc_snapshot_${new Date().getMinutes()}${new Date().getSeconds()}.png`,
      bytes: SAMPLE_DEMO_PNG_BYTES,
      mimeType: 'image/png',
      width: 16,
      height: 16,
    });
  }, []);

  const pendingReviewCount = useMemo(
    () => records.filter((r) => r.status === 'pending_review').length,
    [records],
  );

  const value = useMemo<AppStateContextValue>(
    () => ({
      ready,
      bleAvailable,
      adapterState,
      isScanning,
      discoveredDevices,
      connectedDevice,
      connectionStatus,
      attPayloadBytes,
      activeProgress,
      records,
      pendingReviewCount,
      settings,
      lastError,
      clearError: () => setLastError(null),
      refreshBluetoothState,
      startScan,
      stopScan,
      connectDevice,
      disconnectDevice,
      sendText,
      sendImage,
      resendRecord,
      acceptPendingRecord,
      rejectPendingRecord,
      deleteRecord,
      clearAllRecords,
      copyRecordText,
      exportRecord,
      updateSettings,
      getFilteredRecords,
      simulateDemoIncomingText,
      simulateDemoIncomingImage,
    }),
    [
      ready,
      bleAvailable,
      adapterState,
      isScanning,
      discoveredDevices,
      connectedDevice,
      connectionStatus,
      attPayloadBytes,
      activeProgress,
      records,
      pendingReviewCount,
      settings,
      lastError,
      refreshBluetoothState,
      startScan,
      stopScan,
      connectDevice,
      disconnectDevice,
      sendText,
      sendImage,
      resendRecord,
      acceptPendingRecord,
      rejectPendingRecord,
      deleteRecord,
      clearAllRecords,
      copyRecordText,
      exportRecord,
      updateSettings,
      getFilteredRecords,
      simulateDemoIncomingText,
      simulateDemoIncomingImage,
    ],
  );

  return (
    <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
  );
};

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState must be used inside AppStateProvider');
  }
  return ctx;
}
