import {
  AckStatus,
  decodeFrame,
  encodeAckFrame,
  encodeTransferFrames,
  FrameType,
  ReassembledPayload,
  TransferReassembler,
} from '../protocol/framing';
import { ImageVault } from '../storage/imageVault';
import { TransferRepository } from '../storage/transferRepository';
import {
  AppSettings,
  DiscoveredDevice,
  SendPayloadInput,
  TransferProgress,
  TransferRecord,
} from '../types/transfer';
import { BLE_ACK_TIMEOUT_MS } from './constants';
import { BluetoothTransport } from './transport';

const textDecoder = new TextDecoder();

export interface TransferClientEvents {
  onSendProgress?: (progress: TransferProgress) => void;
  onReceiveProgress?: (progress: TransferProgress) => void;
  onRecordChanged?: (record: TransferRecord) => void;
  onError?: (message: string) => void;
}

export class BluetoothTransferClient {
  private inboundReassembler = new TransferReassembler();
  private inboundStartedAt = 0;
  private pendingAckResolvers = new Map<
    number,
    {
      resolve: (status: number) => void;
      reject: (err: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  constructor(
    private readonly transport: BluetoothTransport,
    private readonly repository: TransferRepository,
    private readonly imageVault: ImageVault,
    private readonly getSettings: () => AppSettings,
    private readonly events: TransferClientEvents,
  ) {}

  handleIncomingPacket = async (
    packet: Uint8Array,
    peer: DiscoveredDevice | null,
  ): Promise<void> => {
    let decoded;
    try {
      decoded = decodeFrame(packet);
    } catch (error) {
      this.events.onError?.(
        error instanceof Error ? error.message : 'Malformed Bluetooth packet',
      );
      return;
    }

    if (decoded.type === FrameType.Ack) {
      const pending = this.pendingAckResolvers.get(decoded.tag);
      if (pending) {
        clearTimeout(pending.timer);
        this.pendingAckResolvers.delete(decoded.tag);
        pending.resolve(decoded.status);
      }
      return;
    }

    if (decoded.type === FrameType.HeaderPart && decoded.partIndex === 0) {
      this.inboundReassembler = new TransferReassembler();
      this.inboundStartedAt = Date.now();
    }

    let completed: ReassembledPayload | null = null;
    try {
      completed = this.inboundReassembler.pushPacket(packet);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Incoming transfer corrupted';
      if (peer) {
        try {
          await this.transport.writePacket(
            peer.id,
            encodeAckFrame(decoded.tag, AckStatus.CrcMismatch, 0),
          );
        } catch {
          // Best-effort NACK
        }
      }
      this.inboundReassembler = new TransferReassembler();
      this.events.onError?.(message);
      return;
    }

    const progress = this.inboundReassembler.getProgress();
    if (progress.meta && !completed) {
      this.events.onReceiveProgress?.({
        transferId: progress.meta.transferId,
        direction: 'received',
        payloadType: progress.meta.payloadType,
        title: progress.meta.title,
        bytesTransferred: progress.bytesReceived,
        totalBytes: progress.totalBytes,
        chunksTransferred: progress.chunksReceived,
        totalChunks: progress.totalChunks,
        startedAt: this.inboundStartedAt || Date.now(),
      });
    }

    if (!completed) {
      return;
    }

    const now = Date.now();
    const { meta, bytes, crc32 } = completed;
    let localUri: string | null = null;
    let textContent: string | null = null;

    if (meta.payloadType === 'image') {
      localUri = await this.imageVault.saveImageBytes(
        meta.transferId,
        bytes,
        meta.mimeType,
      );
    } else {
      textContent = textDecoder.decode(bytes);
    }

    const settings = this.getSettings();
    const record: TransferRecord = {
      id: meta.transferId,
      direction: 'received',
      peerId: peer?.id ?? 'pc-peer',
      peerName: peer?.name ?? 'Connected PC',
      payloadType: meta.payloadType,
      title: meta.title,
      textContent,
      localUri,
      mimeType:
        meta.mimeType ??
        (meta.payloadType === 'text' ? 'text/plain' : 'image/jpeg'),
      width: meta.width ?? null,
      height: meta.height ?? null,
      byteSize: meta.totalBytes,
      crc32,
      checksumVerified: true,
      status: settings.requireIncomingApproval ? 'pending_review' : 'completed',
      errorMessage: null,
      createdAt: now,
      completedAt: settings.requireIncomingApproval ? null : now,
    };

    await this.repository.insert(record);

    if (peer) {
      try {
        await this.transport.writePacket(
          peer.id,
          encodeAckFrame(decoded.tag, AckStatus.Ok, crc32),
        );
      } catch {
        // Best-effort ACK
      }
    }

    this.events.onRecordChanged?.(record);
  };

  async sendPayload(
    peer: DiscoveredDevice,
    attPayloadBytes: number,
    input: SendPayloadInput,
  ): Promise<TransferRecord> {
    const transferId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const createdAt = Date.now();

    const encoded = encodeTransferFrames({
      transferId,
      payloadType: input.payloadType,
      title: input.title,
      bytes: input.bytes,
      attPayloadBytes,
      mimeType: input.mimeType,
      width: input.width,
      height: input.height,
    });

    let storedUri = input.localUri ?? null;
    if (input.payloadType === 'image' && !storedUri) {
      storedUri = await this.imageVault.saveImageBytes(
        transferId,
        input.bytes,
        input.mimeType,
      );
    }

    const record: TransferRecord = {
      id: transferId,
      direction: 'sent',
      peerId: peer.id,
      peerName: peer.name,
      payloadType: input.payloadType,
      title: input.title,
      textContent:
        input.payloadType === 'text'
          ? (input.textContent ?? textDecoder.decode(input.bytes))
          : null,
      localUri: storedUri,
      mimeType:
        input.mimeType ??
        (input.payloadType === 'text' ? 'text/plain' : 'image/jpeg'),
      width: input.width ?? null,
      height: input.height ?? null,
      byteSize: input.bytes.length,
      crc32: encoded.meta.crc32,
      checksumVerified: false,
      status: 'pending',
      errorMessage: null,
      createdAt,
      completedAt: null,
    };

    await this.repository.insert(record);
    this.events.onRecordChanged?.(record);

    try {
      const ackPromise = this.waitForAck(encoded.tag);
      let bytesSent = 0;
      let chunksSent = 0;

      for (const frame of encoded.frames) {
        await this.transport.writePacket(peer.id, frame);
        const decoded = decodeFrame(frame);
        if (decoded.type === FrameType.DataChunk) {
          chunksSent += 1;
          bytesSent += decoded.data.length;
          this.events.onSendProgress?.({
            transferId,
            direction: 'sent',
            payloadType: input.payloadType,
            title: input.title,
            bytesTransferred: bytesSent,
            totalBytes: encoded.meta.totalBytes,
            chunksTransferred: chunksSent,
            totalChunks: encoded.meta.totalChunks,
            startedAt: createdAt,
          });
        }
      }

      const ackStatus = await ackPromise;
      if (ackStatus !== AckStatus.Ok) {
        throw new Error(`Peer rejected transfer (status ${ackStatus})`);
      }

      const completedAt = Date.now();
      await this.repository.updateStatus(transferId, {
        status: 'completed',
        checksumVerified: true,
        completedAt,
        errorMessage: null,
      });

      const updated: TransferRecord = {
        ...record,
        status: 'completed',
        checksumVerified: true,
        completedAt,
      };
      this.events.onRecordChanged?.(updated);
      return updated;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Bluetooth send failed';
      await this.repository.updateStatus(transferId, {
        status: 'failed',
        checksumVerified: false,
        errorMessage: message,
      });
      const failed: TransferRecord = {
        ...record,
        status: 'failed',
        errorMessage: message,
      };
      this.events.onRecordChanged?.(failed);
      throw new Error(message);
    }
  }

  private waitForAck(tag: number): Promise<number> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingAckResolvers.delete(tag);
        reject(new Error('Timed out waiting for PC checksum acknowledgement'));
      }, BLE_ACK_TIMEOUT_MS);

      this.pendingAckResolvers.set(tag, { resolve, reject, timer });
    });
  }

  cancelPendingAcks(reason: string): void {
    for (const [tag, entry] of this.pendingAckResolvers.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
      this.pendingAckResolvers.delete(tag);
    }
  }
}
