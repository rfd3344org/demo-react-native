import {
  BluetoothAdapterState,
  DiscoveredDevice,
} from '../types/transfer';

export interface TransportCallbacks {
  onAdapterState?: (state: BluetoothAdapterState) => void;
  onDeviceDiscovered?: (device: DiscoveredDevice) => void;
  onScanStopped?: () => void;
  onConnected?: (device: DiscoveredDevice, attPayloadBytes: number) => void;
  onDisconnected?: (deviceId: string, reason?: string) => void;
  onPacketReceived?: (packet: Uint8Array) => void;
}

export interface BluetoothTransport {
  readonly mode: 'ble' | 'demo';
  initialize(callbacks: TransportCallbacks): Promise<BluetoothAdapterState>;
  destroy(): void;
  startScan(seconds: number, filterByAppService?: boolean): Promise<void>;
  stopScan(): Promise<void>;
  connect(device: DiscoveredDevice): Promise<number>;
  disconnect(deviceId: string): Promise<void>;
  writePacket(deviceId: string, packet: Uint8Array): Promise<void>;
  simulateIncomingFromPc?(payload: {
    payloadType: 'text' | 'image';
    title: string;
    bytes: Uint8Array;
    mimeType?: string;
    width?: number;
    height?: number;
  }): Promise<void>;
}
