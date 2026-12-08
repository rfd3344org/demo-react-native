export type TransferDirection = 'sent' | 'received';

export type PayloadType = 'text' | 'image';

export type TransferStatus =
  | 'pending'
  | 'pending_review'
  | 'completed'
  | 'failed'
  | 'rejected';

export interface TransferRecord {
  id: string;
  direction: TransferDirection;
  peerId: string;
  peerName: string;
  payloadType: PayloadType;
  title: string;
  textContent: string | null;
  localUri: string | null;
  mimeType: string | null;
  width: number | null;
  height: number | null;
  byteSize: number;
  crc32: number;
  checksumVerified: boolean;
  status: TransferStatus;
  errorMessage: string | null;
  createdAt: number;
  completedAt: number | null;
}

export type BluetoothAdapterState =
  | 'Unknown'
  | 'Resetting'
  | 'Unsupported'
  | 'Unauthorized'
  | 'PoweredOff'
  | 'PoweredOn';

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'disconnecting';

export interface DiscoveredDevice {
  id: string;
  name: string;
  rssi: number | null;
  isDemoPeer?: boolean;
  serviceUuids?: string[];
}

export interface TransferProgress {
  transferId: string;
  direction: TransferDirection;
  payloadType: PayloadType;
  title: string;
  bytesTransferred: number;
  totalBytes: number;
  chunksTransferred: number;
  totalChunks: number;
  startedAt: number;
}

export interface AppSettings {
  optimizeImagesForBle: boolean;
  requireIncomingApproval: boolean;
  scanTimeoutSeconds: number;
  useDemoLoopback: boolean;
}

export interface SendPayloadInput {
  payloadType: PayloadType;
  title: string;
  bytes: Uint8Array;
  textContent?: string;
  localUri?: string;
  mimeType?: string;
  width?: number;
  height?: number;
}
