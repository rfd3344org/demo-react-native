import { describe, expect, it } from 'vitest';
import {
  DEMO_PC_DEVICE,
  LoopbackBluetoothTransport,
} from '../src/bluetooth/loopbackTransport';
import { BluetoothTransferClient } from '../src/bluetooth/transferClient';
import { DEFAULT_ATT_PAYLOAD_BYTES } from '../src/protocol/framing';
import { ImageVault } from '../src/storage/imageVault';
import {
  DEFAULT_APP_SETTINGS,
  InMemoryTransferRepository,
} from '../src/storage/transferRepository';
import { AppSettings, TransferRecord } from '../src/types/transfer';

class MockImageVault implements ImageVault {
  files = new Map<string, Uint8Array>();

  async saveImageBytes(
    transferId: string,
    bytes: Uint8Array,
    mimeType?: string | null,
  ): Promise<string> {
    const ext = mimeType === 'image/png' ? 'png' : 'jpg';
    const uri = `mock://transfers/images/${transferId}.${ext}`;
    this.files.set(uri, new Uint8Array(bytes));
    return uri;
  }

  async readImageBytes(localUri: string): Promise<Uint8Array> {
    const found = this.files.get(localUri);
    if (!found) {
      throw new Error(`Missing mock image ${localUri}`);
    }
    return found;
  }

  async deleteImage(localUri: string): Promise<void> {
    this.files.delete(localUri);
  }
}

const encoder = new TextEncoder();

async function createTestHarness(initialSettings?: Partial<AppSettings>) {
  const vault = new MockImageVault();
  const deletedUris: string[] = [];
  const repo = new InMemoryTransferRepository(async (uri) => {
    deletedUris.push(uri);
    await vault.deleteImage(uri);
  });
  let settings: AppSettings = { ...DEFAULT_APP_SETTINGS, ...initialSettings };
  const transport = new LoopbackBluetoothTransport();
  const changed: TransferRecord[] = [];
  const errors: string[] = [];

  const client = new BluetoothTransferClient(
    transport,
    repo,
    vault,
    () => settings,
    {
      onRecordChanged: (rec) => changed.push(rec),
      onError: (err) => errors.push(err),
    },
  );

  await transport.initialize({
    onPacketReceived: (packet) => {
      void client.handleIncomingPacket(packet, DEMO_PC_DEVICE);
    },
  });
  await transport.connect(DEMO_PC_DEVICE);

  return {
    vault,
    repo,
    transport,
    client,
    changed,
    errors,
    deletedUris,
    setSettings: (next: Partial<AppSettings>) => {
      settings = { ...settings, ...next };
    },
  };
}

describe('BluetoothTransferClient & Repository Integration', () => {
  it('sends plain text and stores a verified sent record', async () => {
    const { client, repo } = await createTestHarness();
    const record = await client.sendPayload(
      DEMO_PC_DEVICE,
      DEFAULT_ATT_PAYLOAD_BYTES,
      {
        payloadType: 'text',
        title: 'API Key Note',
        bytes: encoder.encode('Hello PC from Phone'),
        textContent: 'Hello PC from Phone',
        mimeType: 'text/plain',
      },
    );

    expect(record.status).toBe('completed');
    expect(record.checksumVerified).toBe(true);
    expect(record.direction).toBe('sent');

    const stored = await repo.getById(record.id);
    expect(stored?.textContent).toBe('Hello PC from Phone');
  });

  it('receives an image from PC, saves bytes to ImageVault, and removes file on delete', async () => {
    const { transport, repo, vault, deletedUris } = await createTestHarness();
    const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);

    await transport.simulateIncomingFromPc({
      payloadType: 'image',
      title: 'pc_capture.png',
      bytes: fakePng,
      mimeType: 'image/png',
      width: 640,
      height: 480,
    });

    // Wait briefly for async handleIncomingPacket handler
    await new Promise((r) => setTimeout(r, 30));

    const all = await repo.list({ direction: 'received', payloadType: 'image' });
    expect(all).toHaveLength(1);
    const saved = all[0]!;
    expect(saved.status).toBe('completed');
    expect(saved.localUri).toBeTruthy();
    expect(await vault.readImageBytes(saved.localUri!)).toEqual(fakePng);

    await repo.delete(saved.id);
    expect(deletedUris).toContain(saved.localUri!);
    expect(await repo.list()).toHaveLength(0);
  });

  it('holds incoming PC transfer as pending_review when requireIncomingApproval is enabled', async () => {
    const { transport, repo } = await createTestHarness({
      requireIncomingApproval: true,
    });

    await transport.simulateIncomingFromPc({
      payloadType: 'text',
      title: 'Incoming Secret',
      bytes: encoder.encode('Review me before saving'),
    });

    await new Promise((r) => setTimeout(r, 30));

    const pending = await repo.list({ status: 'pending_review' });
    expect(pending).toHaveLength(1);
    expect(pending[0]?.textContent).toBe('Review me before saving');

    await repo.updateStatus(pending[0]!.id, {
      status: 'completed',
      completedAt: Date.now(),
    });
    const completed = await repo.list({ status: 'completed' });
    expect(completed).toHaveLength(1);
  });

  it('filters and searches records accurately', async () => {
    const { client, transport, repo } = await createTestHarness();

    await client.sendPayload(DEMO_PC_DEVICE, DEFAULT_ATT_PAYLOAD_BYTES, {
      payloadType: 'text',
      title: 'Shopping list',
      bytes: encoder.encode('Milk and eggs'),
      textContent: 'Milk and eggs',
    });

    await transport.simulateIncomingFromPc({
      payloadType: 'text',
      title: 'Server URL',
      bytes: encoder.encode('https://internal.local:8080'),
    });

    await new Promise((r) => setTimeout(r, 30));

    expect(await repo.list({ direction: 'sent' })).toHaveLength(1);
    expect(await repo.list({ direction: 'received' })).toHaveLength(1);
    expect(await repo.list({ search: 'milk' })).toHaveLength(1);
    expect(await repo.list({ search: 'internal.local' })).toHaveLength(1);
    expect(await repo.list({ search: 'nonexistent' })).toHaveLength(0);
  });
});
