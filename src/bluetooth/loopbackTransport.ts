import {
  AckStatus,
  DEFAULT_ATT_PAYLOAD_BYTES,
  TransferReassembler,
  decodeFrame,
  encodeAckFrame,
  encodeTransferFrames,
  FrameType,
} from '../protocol/framing';
import {
  BluetoothAdapterState,
  DiscoveredDevice,
} from '../types/transfer';
import { BLE_SERVICE_UUID } from './constants';
import { BluetoothTransport, TransportCallbacks } from './transport';

export const DEMO_PC_DEVICE: DiscoveredDevice = {
  id: 'demo-pc-peer-01',
  name: 'Demo PC (Loopback)',
  rssi: -42,
  isDemoPeer: true,
  serviceUuids: [BLE_SERVICE_UUID],
};

/**
 * In-memory BLE loopback transport exercising the exact framing & CRC32 pipeline.
 * Useful on iOS Simulator or single-device testing before pairing with a real PC.
 */
export class LoopbackBluetoothTransport implements BluetoothTransport {
  readonly mode = 'demo' as const;
  private callbacks: TransportCallbacks = {};
  private connectedId: string | null = null;
  private scanTimer: ReturnType<typeof setTimeout> | null = null;
  private pcReassembler = new TransferReassembler();

  async initialize(
    callbacks: TransportCallbacks,
  ): Promise<BluetoothAdapterState> {
    this.callbacks = callbacks;
    this.callbacks.onAdapterState?.('PoweredOn');
    return 'PoweredOn';
  }

  destroy(): void {
    if (this.scanTimer) {
      clearTimeout(this.scanTimer);
      this.scanTimer = null;
    }
  }

  async startScan(seconds: number): Promise<void> {
    if (this.scanTimer) {
      clearTimeout(this.scanTimer);
    }
    this.scanTimer = setTimeout(() => {
      this.callbacks.onDeviceDiscovered?.(DEMO_PC_DEVICE);
      this.scanTimer = setTimeout(() => {
        this.callbacks.onScanStopped?.();
      }, Math.min(seconds * 1000, 900));
    }, 250);
  }

  async stopScan(): Promise<void> {
    if (this.scanTimer) {
      clearTimeout(this.scanTimer);
      this.scanTimer = null;
    }
    this.callbacks.onScanStopped?.();
  }

  async connect(device: DiscoveredDevice): Promise<number> {
    await new Promise((r) => setTimeout(r, 200));
    this.connectedId = device.id;
    this.pcReassembler = new TransferReassembler();
    this.callbacks.onConnected?.(device, DEFAULT_ATT_PAYLOAD_BYTES);
    return DEFAULT_ATT_PAYLOAD_BYTES;
  }

  async disconnect(deviceId: string): Promise<void> {
    this.connectedId = null;
    this.callbacks.onDisconnected?.(deviceId);
  }

  async writePacket(deviceId: string, packet: Uint8Array): Promise<void> {
    if (this.connectedId !== deviceId) {
      throw new Error('Demo PC is not connected');
    }
    const decoded = decodeFrame(packet);
    if (decoded.type === FrameType.Ack) {
      return;
    }
    if (decoded.type === FrameType.HeaderPart && decoded.partIndex === 0) {
      this.pcReassembler = new TransferReassembler();
    }
    try {
      const completed = this.pcReassembler.pushPacket(packet);
      if (completed) {
        const ack = encodeAckFrame(
          decoded.tag,
          AckStatus.Ok,
          completed.crc32,
        );
        this.callbacks.onPacketReceived?.(ack);
      }
    } catch {
      const ack = encodeAckFrame(decoded.tag, AckStatus.CrcMismatch, 0);
      this.callbacks.onPacketReceived?.(ack);
    }
  }

  async simulateIncomingFromPc(payload: {
    payloadType: 'text' | 'image';
    title: string;
    bytes: Uint8Array;
    mimeType?: string;
    width?: number;
    height?: number;
  }): Promise<void> {
    const transferId = `pc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const encoded = encodeTransferFrames({
      transferId,
      payloadType: payload.payloadType,
      title: payload.title,
      bytes: payload.bytes,
      attPayloadBytes: DEFAULT_ATT_PAYLOAD_BYTES,
      mimeType: payload.mimeType,
      width: payload.width,
      height: payload.height,
    });
    for (const frame of encoded.frames) {
      this.callbacks.onPacketReceived?.(frame);
      await new Promise((r) => setTimeout(r, 8));
    }
  }
}
