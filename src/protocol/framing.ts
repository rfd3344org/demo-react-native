import { PayloadType } from '../types/transfer';
import { computeCrc32 } from './crc32';

export const FRAME_MAGIC = 0xb7;
export const FRAME_HEADER_OVERHEAD = 10;
export const MIN_ATT_PAYLOAD_BYTES = 20;
export const DEFAULT_ATT_PAYLOAD_BYTES = 180;
export const MAX_ATT_PAYLOAD_BYTES = 509;

export const FrameType = {
  HeaderPart: 0x01,
  DataChunk: 0x02,
  End: 0x03,
  Ack: 0x04,
} as const;

export const AckStatus = {
  Ok: 0x00,
  CrcMismatch: 0x01,
  MissingChunks: 0x02,
  Rejected: 0x03,
} as const;

export type AckStatusCode = (typeof AckStatus)[keyof typeof AckStatus];

export interface TransferHeaderMeta {
  transferId: string;
  payloadType: PayloadType;
  title: string;
  totalBytes: number;
  totalChunks: number;
  crc32: number;
  mimeType?: string;
  width?: number;
  height?: number;
}

export type DecodedFrame =
  | {
      type: typeof FrameType.HeaderPart;
      tag: number;
      partIndex: number;
      totalParts: number;
      slice: Uint8Array;
    }
  | {
      type: typeof FrameType.DataChunk;
      tag: number;
      chunkIndex: number;
      data: Uint8Array;
    }
  | {
      type: typeof FrameType.End;
      tag: number;
      crc32: number;
      totalBytes: number;
    }
  | {
      type: typeof FrameType.Ack;
      tag: number;
      status: AckStatusCode;
      crc32: number;
    };

export interface EncodedTransfer {
  tag: number;
  meta: TransferHeaderMeta;
  frames: Uint8Array[];
}

export interface ReassembledPayload {
  meta: TransferHeaderMeta;
  bytes: Uint8Array;
  crc32: number;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/** Derive a deterministic 32-bit session tag from a transfer ID. */
export function tagFromTransferId(transferId: string): number {
  return computeCrc32(textEncoder.encode(transferId));
}

/** Clamp ATT payload size into safe bounds for BLE framing. */
export function normalizeAttPayloadSize(attPayloadBytes: number): number {
  if (!Number.isFinite(attPayloadBytes)) {
    return DEFAULT_ATT_PAYLOAD_BYTES;
  }
  return Math.max(
    MIN_ATT_PAYLOAD_BYTES,
    Math.min(MAX_ATT_PAYLOAD_BYTES, Math.floor(attPayloadBytes)),
  );
}

/** Encode a payload (plain text or image bytes) into BLE-safe framed packets. */
export function encodeTransferFrames(params: {
  transferId: string;
  payloadType: PayloadType;
  title: string;
  bytes: Uint8Array;
  attPayloadBytes?: number;
  mimeType?: string;
  width?: number;
  height?: number;
}): EncodedTransfer {
  const attSize = normalizeAttPayloadSize(
    params.attPayloadBytes ?? DEFAULT_ATT_PAYLOAD_BYTES,
  );
  const maxChunkDataBytes = Math.max(10, attSize - FRAME_HEADER_OVERHEAD);
  const totalBytes = params.bytes.length;
  const totalChunks =
    totalBytes === 0 ? 0 : Math.ceil(totalBytes / maxChunkDataBytes);
  const crc32 = computeCrc32(params.bytes);
  const tag = tagFromTransferId(params.transferId);

  const meta: TransferHeaderMeta = {
    transferId: params.transferId,
    payloadType: params.payloadType,
    title: params.title,
    totalBytes,
    totalChunks,
    crc32,
    ...(params.mimeType !== undefined ? { mimeType: params.mimeType } : {}),
    ...(params.width !== undefined ? { width: params.width } : {}),
    ...(params.height !== undefined ? { height: params.height } : {}),
  };

  const metaBytes = textEncoder.encode(JSON.stringify(meta));
  const totalHeaderParts = Math.max(
    1,
    Math.ceil(metaBytes.length / maxChunkDataBytes),
  );

  const frames: Uint8Array[] = [];

  for (let part = 0; part < totalHeaderParts; part += 1) {
    const start = part * maxChunkDataBytes;
    const slice = metaBytes.slice(start, start + maxChunkDataBytes);
    const frame = new Uint8Array(FRAME_HEADER_OVERHEAD + slice.length);
    const view = new DataView(frame.buffer);
    frame[0] = FRAME_MAGIC;
    frame[1] = FrameType.HeaderPart;
    view.setUint32(2, tag, false);
    view.setUint16(6, part, false);
    view.setUint16(8, totalHeaderParts, false);
    frame.set(slice, FRAME_HEADER_OVERHEAD);
    frames.push(frame);
  }

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
    const start = chunkIndex * maxChunkDataBytes;
    const slice = params.bytes.slice(start, start + maxChunkDataBytes);
    const frame = new Uint8Array(FRAME_HEADER_OVERHEAD + slice.length);
    const view = new DataView(frame.buffer);
    frame[0] = FRAME_MAGIC;
    frame[1] = FrameType.DataChunk;
    view.setUint32(2, tag, false);
    view.setUint32(6, chunkIndex, false);
    frame.set(slice, FRAME_HEADER_OVERHEAD);
    frames.push(frame);
  }

  frames.push(encodeEndFrame(tag, crc32, totalBytes));

  return { tag, meta, frames };
}

export function encodeEndFrame(
  tag: number,
  crc32: number,
  totalBytes: number,
): Uint8Array {
  const frame = new Uint8Array(14);
  const view = new DataView(frame.buffer);
  frame[0] = FRAME_MAGIC;
  frame[1] = FrameType.End;
  view.setUint32(2, tag >>> 0, false);
  view.setUint32(6, crc32 >>> 0, false);
  view.setUint32(10, totalBytes >>> 0, false);
  return frame;
}

export function encodeAckFrame(
  tag: number,
  status: AckStatusCode,
  crc32: number,
): Uint8Array {
  const frame = new Uint8Array(11);
  const view = new DataView(frame.buffer);
  frame[0] = FRAME_MAGIC;
  frame[1] = FrameType.Ack;
  view.setUint32(2, tag >>> 0, false);
  frame[6] = status;
  view.setUint32(7, crc32 >>> 0, false);
  return frame;
}

/** Decode a single incoming BLE packet into a typed frame. */
export function decodeFrame(packet: Uint8Array): DecodedFrame {
  if (packet.length < 6 || packet[0] !== FRAME_MAGIC) {
    throw new Error('Invalid BLE frame magic or truncated header');
  }
  const type = packet[1];
  const view = new DataView(
    packet.buffer,
    packet.byteOffset,
    packet.byteLength,
  );
  const tag = view.getUint32(2, false);

  switch (type) {
    case FrameType.HeaderPart: {
      if (packet.length < FRAME_HEADER_OVERHEAD) {
        throw new Error('Truncated HeaderPart frame');
      }
      return {
        type: FrameType.HeaderPart,
        tag,
        partIndex: view.getUint16(6, false),
        totalParts: view.getUint16(8, false),
        slice: packet.slice(FRAME_HEADER_OVERHEAD),
      };
    }
    case FrameType.DataChunk: {
      if (packet.length < FRAME_HEADER_OVERHEAD) {
        throw new Error('Truncated DataChunk frame');
      }
      return {
        type: FrameType.DataChunk,
        tag,
        chunkIndex: view.getUint32(6, false),
        data: packet.slice(FRAME_HEADER_OVERHEAD),
      };
    }
    case FrameType.End: {
      if (packet.length < 14) {
        throw new Error('Truncated End frame');
      }
      return {
        type: FrameType.End,
        tag,
        crc32: view.getUint32(6, false),
        totalBytes: view.getUint32(10, false),
      };
    }
    case FrameType.Ack: {
      if (packet.length < 11) {
        throw new Error('Truncated Ack frame');
      }
      return {
        type: FrameType.Ack,
        tag,
        status: packet[6] as AckStatusCode,
        crc32: view.getUint32(7, false),
      };
    }
    default:
      throw new Error(`Unknown BLE frame type: ${String(type)}`);
  }
}

export interface ReassemblyProgress {
  meta: TransferHeaderMeta | null;
  chunksReceived: number;
  totalChunks: number;
  bytesReceived: number;
  totalBytes: number;
}

/** Stateful reassembler for incoming framed BLE transfers. */
export class TransferReassembler {
  private tag: number | null = null;
  private headerParts = new Map<number, Uint8Array>();
  private totalHeaderParts = 0;
  private meta: TransferHeaderMeta | null = null;
  private chunks = new Map<number, Uint8Array>();
  private bytesReceived = 0;

  getProgress(): ReassemblyProgress {
    return {
      meta: this.meta,
      chunksReceived: this.chunks.size,
      totalChunks: this.meta?.totalChunks ?? 0,
      bytesReceived: this.bytesReceived,
      totalBytes: this.meta?.totalBytes ?? 0,
    };
  }

  /**
   * Feed a decoded frame. Returns a completed, checksum-verified payload when
   * the End frame passes all checks, or null if more frames are needed.
   */
  pushPacket(packet: Uint8Array): ReassembledPayload | null {
    const frame = decodeFrame(packet);

    if (this.tag === null) {
      this.tag = frame.tag;
    } else if (frame.tag !== this.tag) {
      throw new Error('Received frame for mismatched transfer tag');
    }

    if (frame.type === FrameType.HeaderPart) {
      if (this.totalHeaderParts === 0) {
        this.totalHeaderParts = frame.totalParts;
      } else if (frame.totalParts !== this.totalHeaderParts) {
        throw new Error('Inconsistent header part count');
      }
      this.headerParts.set(frame.partIndex, frame.slice);
      if (this.headerParts.size === this.totalHeaderParts && this.meta === null) {
        this.meta = this.assembleMeta();
      }
      return null;
    }

    if (frame.type === FrameType.DataChunk) {
      if (!this.meta) {
        throw new Error('Received data chunk before transfer header completed');
      }
      if (frame.chunkIndex >= this.meta.totalChunks) {
        throw new Error(`Out-of-range chunk index ${frame.chunkIndex}`);
      }
      const existing = this.chunks.get(frame.chunkIndex);
      if (!existing) {
        this.chunks.set(frame.chunkIndex, frame.data);
        this.bytesReceived += frame.data.length;
      }
      return null;
    }

    if (frame.type === FrameType.End) {
      if (!this.meta) {
        throw new Error('Received End frame without transfer header');
      }
      if (this.chunks.size !== this.meta.totalChunks) {
        throw new Error(
          `Missing chunks: received ${this.chunks.size} of ${this.meta.totalChunks}`,
        );
      }
      if (
        frame.totalBytes !== this.meta.totalBytes ||
        this.bytesReceived !== this.meta.totalBytes
      ) {
        throw new Error(
          `Byte length mismatch: expected ${this.meta.totalBytes}, got ${this.bytesReceived}`,
        );
      }

      const assembled = new Uint8Array(this.meta.totalBytes);
      let offset = 0;
      for (let i = 0; i < this.meta.totalChunks; i += 1) {
        const chunk = this.chunks.get(i);
        if (!chunk) {
          throw new Error(`Missing chunk index ${i}`);
        }
        assembled.set(chunk, offset);
        offset += chunk.length;
      }

      const actualCrc = computeCrc32(assembled);
      if (actualCrc !== this.meta.crc32 || actualCrc !== frame.crc32) {
        throw new Error(
          `CRC32 mismatch: expected ${this.meta.crc32.toString(16)}, got ${actualCrc.toString(16)}`,
        );
      }

      return {
        meta: this.meta,
        bytes: assembled,
        crc32: actualCrc,
      };
    }

    return null;
  }

  private assembleMeta(): TransferHeaderMeta {
    let totalLen = 0;
    const ordered: Uint8Array[] = [];
    for (let i = 0; i < this.totalHeaderParts; i += 1) {
      const part = this.headerParts.get(i);
      if (!part) {
        throw new Error(`Missing header part ${i}`);
      }
      ordered.push(part);
      totalLen += part.length;
    }
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    for (const part of ordered) {
      merged.set(part, offset);
      offset += part.length;
    }
    const parsed = JSON.parse(textDecoder.decode(merged)) as TransferHeaderMeta;
    if (
      !parsed.transferId ||
      (parsed.payloadType !== 'text' && parsed.payloadType !== 'image')
    ) {
      throw new Error('Malformed transfer metadata header');
    }
    return parsed;
  }
}
