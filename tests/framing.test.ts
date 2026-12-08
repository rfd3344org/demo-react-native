import { describe, expect, it } from 'vitest';
import { computeCrc32 } from '../src/protocol/crc32';
import {
  DEFAULT_ATT_PAYLOAD_BYTES,
  FrameType,
  MIN_ATT_PAYLOAD_BYTES,
  TransferReassembler,
  encodeTransferFrames,
} from '../src/protocol/framing';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

describe('CRC32', () => {
  it('computes standard IEEE CRC32 for known vectors', () => {
    expect(computeCrc32(encoder.encode('123456789'))).toBe(0xcbf43926);
    expect(computeCrc32(new Uint8Array(0))).toBe(0x00000000);
  });
});

describe('BLE Framing & Reassembly', () => {
  it('round-trips plain text across minimum 20-byte ATT MTU (splitting header & chunks)', () => {
    const text =
      'PC to Phone Bluetooth transfer test with multi-part JSON header & UTF-8 text: ✓🚀';
    const bytes = encoder.encode(text);

    const encoded = encodeTransferFrames({
      transferId: 'tx_min_mtu',
      payloadType: 'text',
      title: 'Greeting from PC',
      bytes,
      attPayloadBytes: MIN_ATT_PAYLOAD_BYTES,
      mimeType: 'text/plain',
    });

    for (const frame of encoded.frames) {
      expect(frame.length).toBeLessThanOrEqual(MIN_ATT_PAYLOAD_BYTES);
    }

    const reassembler = new TransferReassembler();
    let result = null;
    for (const frame of encoded.frames) {
      result = reassembler.pushPacket(frame);
    }

    expect(result).not.toBeNull();
    expect(decoder.decode(result!.bytes)).toBe(text);
    expect(result!.meta.payloadType).toBe('text');
  });

  it('round-trips multi-chunk image binary bytes with dimensions and mimeType', () => {
    const imageBytes = new Uint8Array(15_000);
    for (let i = 0; i < imageBytes.length; i += 1) {
      imageBytes[i] = (i * 31) & 0xff;
    }

    const encoded = encodeTransferFrames({
      transferId: 'img_001',
      payloadType: 'image',
      title: 'screenshot.jpg',
      bytes: imageBytes,
      attPayloadBytes: DEFAULT_ATT_PAYLOAD_BYTES,
      mimeType: 'image/jpeg',
      width: 1280,
      height: 720,
    });

    const reassembler = new TransferReassembler();
    let result = null;
    for (const frame of encoded.frames) {
      result = reassembler.pushPacket(frame);
    }

    expect(result).not.toBeNull();
    expect(result!.meta.width).toBe(1280);
    expect(result!.meta.height).toBe(720);
    expect(result!.meta.mimeType).toBe('image/jpeg');
    expect(result!.bytes).toEqual(imageBytes);
  });

  it('handles zero-byte payload cleanly', () => {
    const encoded = encodeTransferFrames({
      transferId: 'empty_0',
      payloadType: 'text',
      title: 'Empty',
      bytes: new Uint8Array(0),
    });

    const reassembler = new TransferReassembler();
    let result = null;
    for (const frame of encoded.frames) {
      result = reassembler.pushPacket(frame);
    }
    expect(result?.bytes.length).toBe(0);
    expect(result?.crc32).toBe(0);
  });

  it('rejects transfers with a missing chunk', () => {
    const bytes = encoder.encode('A'.repeat(600));
    const encoded = encodeTransferFrames({
      transferId: 'missing_chunk',
      payloadType: 'text',
      title: 'Truncated',
      bytes,
      attPayloadBytes: 100,
    });

    const framesWithoutChunk2 = encoded.frames.filter((_, idx) => idx !== 2);
    const reassembler = new TransferReassembler();
    expect(() => {
      for (const frame of framesWithoutChunk2) {
        reassembler.pushPacket(frame);
      }
    }).toThrow(/Missing chunks/i);
  });

  it('rejects transfers when a payload byte is corrupted (CRC32 mismatch)', () => {
    const bytes = encoder.encode('Important sensitive token: ABC-123-XYZ');
    const encoded = encodeTransferFrames({
      transferId: 'corrupt_crc',
      payloadType: 'text',
      title: 'Token',
      bytes,
      attPayloadBytes: 100,
    });

    // Flip 1 bit in the first DataChunk frame
    let flipped = false;
    const corruptedFrames = encoded.frames.map((frame) => {
      if (!flipped && frame[1] === FrameType.DataChunk) {
        flipped = true;
        const clone = new Uint8Array(frame);
        clone[clone.length - 1] = (clone[clone.length - 1] ?? 0) ^ 0xff;
        return clone;
      }
      return frame;
    });
    expect(flipped).toBe(true);

    const reassembler = new TransferReassembler();
    expect(() => {
      for (const frame of corruptedFrames) {
        reassembler.pushPacket(frame);
      }
    }).toThrow(/CRC32 mismatch/i);
  });
});
