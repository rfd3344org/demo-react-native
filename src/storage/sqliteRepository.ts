import * as SQLite from 'expo-sqlite';
import {
  AppSettings,
  PayloadType,
  TransferDirection,
  TransferRecord,
  TransferStatus,
} from '../types/transfer';
import { ImageVault } from './imageVault';
import {
  DEFAULT_APP_SETTINGS,
  TransferFilter,
  TransferRepository,
  filterTransferRecords,
} from './transferRepository';

interface TransferRow {
  id: string;
  direction: TransferDirection;
  peer_id: string;
  peer_name: string;
  payload_type: PayloadType;
  title: string;
  text_content: string | null;
  local_uri: string | null;
  mime_type: string | null;
  width: number | null;
  height: number | null;
  byte_size: number;
  crc32: number;
  checksum_verified: number;
  status: TransferStatus;
  error_message: string | null;
  created_at: number;
  completed_at: number | null;
}

function rowToRecord(row: TransferRow): TransferRecord {
  return {
    id: row.id,
    direction: row.direction,
    peerId: row.peer_id,
    peerName: row.peer_name,
    payloadType: row.payload_type,
    title: row.title,
    textContent: row.text_content,
    localUri: row.local_uri,
    mimeType: row.mime_type,
    width: row.width,
    height: row.height,
    byteSize: row.byte_size,
    crc32: row.crc32 >>> 0,
    checksumVerified: row.checksum_verified === 1,
    status: row.status,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

export class SqliteTransferRepository implements TransferRepository {
  private db: SQLite.SQLiteDatabase | null = null;
  private initPromise: Promise<void> | null = null;

  constructor(
    private readonly imageVault: ImageVault,
    private readonly dbName = 'bt_share_review.db',
  ) {}

  async init(): Promise<void> {
    if (this.db) {
      return;
    }
    if (this.initPromise) {
      return this.initPromise;
    }
    this.initPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(this.dbName);
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS transfers (
          id TEXT PRIMARY KEY NOT NULL,
          direction TEXT NOT NULL,
          peer_id TEXT NOT NULL,
          peer_name TEXT NOT NULL,
          payload_type TEXT NOT NULL,
          title TEXT NOT NULL,
          text_content TEXT,
          local_uri TEXT,
          mime_type TEXT,
          width INTEGER,
          height INTEGER,
          byte_size INTEGER NOT NULL,
          crc32 INTEGER NOT NULL,
          checksum_verified INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL,
          error_message TEXT,
          created_at INTEGER NOT NULL,
          completed_at INTEGER
        );
        CREATE INDEX IF NOT EXISTS idx_transfers_created_at ON transfers(created_at DESC);
        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `);
      this.db = db;
    })();
    return this.initPromise;
  }

  private async getDb(): Promise<SQLite.SQLiteDatabase> {
    await this.init();
    if (!this.db) {
      throw new Error('SQLite database failed to initialize');
    }
    return this.db;
  }

  async insert(record: TransferRecord): Promise<void> {
    const db = await this.getDb();
    await db.runAsync(
      `INSERT INTO transfers (
        id, direction, peer_id, peer_name, payload_type, title, text_content,
        local_uri, mime_type, width, height, byte_size, crc32,
        checksum_verified, status, error_message, created_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      record.id,
      record.direction,
      record.peerId,
      record.peerName,
      record.payloadType,
      record.title,
      record.textContent,
      record.localUri,
      record.mimeType,
      record.width,
      record.height,
      record.byteSize,
      record.crc32,
      record.checksumVerified ? 1 : 0,
      record.status,
      record.errorMessage,
      record.createdAt,
      record.completedAt,
    );
  }

  async updateStatus(
    id: string,
    updates: Partial<
      Pick<
        TransferRecord,
        'status' | 'checksumVerified' | 'errorMessage' | 'completedAt' | 'localUri'
      >
    >,
  ): Promise<void> {
    const db = await this.getDb();
    const sets: string[] = [];
    const params: SQLite.SQLiteBindValue[] = [];

    if (updates.status !== undefined) {
      sets.push('status = ?');
      params.push(updates.status);
    }
    if (updates.checksumVerified !== undefined) {
      sets.push('checksum_verified = ?');
      params.push(updates.checksumVerified ? 1 : 0);
    }
    if (updates.errorMessage !== undefined) {
      sets.push('error_message = ?');
      params.push(updates.errorMessage);
    }
    if (updates.completedAt !== undefined) {
      sets.push('completed_at = ?');
      params.push(updates.completedAt);
    }
    if (updates.localUri !== undefined) {
      sets.push('local_uri = ?');
      params.push(updates.localUri);
    }

    if (sets.length === 0) {
      return;
    }

    params.push(id);
    await db.runAsync(
      `UPDATE transfers SET ${sets.join(', ')} WHERE id = ?`,
      ...params,
    );
  }

  async getById(id: string): Promise<TransferRecord | null> {
    const db = await this.getDb();
    const row = await db.getFirstAsync<TransferRow>(
      'SELECT * FROM transfers WHERE id = ?',
      id,
    );
    return row ? rowToRecord(row) : null;
  }

  async list(filter?: TransferFilter): Promise<TransferRecord[]> {
    const db = await this.getDb();
    const rows = await db.getAllAsync<TransferRow>(
      'SELECT * FROM transfers ORDER BY created_at DESC',
    );
    return filterTransferRecords(rows.map(rowToRecord), filter);
  }

  async delete(id: string): Promise<void> {
    const db = await this.getDb();
    const existing = await this.getById(id);
    if (existing?.localUri) {
      await this.imageVault.deleteImage(existing.localUri);
    }
    await db.runAsync('DELETE FROM transfers WHERE id = ?', id);
  }

  async clearAll(): Promise<void> {
    const existing = await this.list();
    for (const item of existing) {
      if (item.localUri) {
        await this.imageVault.deleteImage(item.localUri);
      }
    }
    const db = await this.getDb();
    await db.runAsync('DELETE FROM transfers');
  }

  async getSettings(): Promise<AppSettings> {
    const db = await this.getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM app_settings WHERE key = ?',
      'preferences',
    );
    if (!row) {
      return { ...DEFAULT_APP_SETTINGS };
    }
    try {
      const parsed = JSON.parse(row.value) as Partial<AppSettings>;
      return { ...DEFAULT_APP_SETTINGS, ...parsed };
    } catch {
      return { ...DEFAULT_APP_SETTINGS };
    }
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    const db = await this.getDb();
    await db.runAsync(
      `INSERT INTO app_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      'preferences',
      JSON.stringify(settings),
    );
  }
}
