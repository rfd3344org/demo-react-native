import {
  AppSettings,
  PayloadType,
  TransferDirection,
  TransferRecord,
  TransferStatus,
} from '../types/transfer';

export interface TransferFilter {
  direction?: TransferDirection | 'all';
  payloadType?: PayloadType | 'all';
  status?: TransferStatus | 'all';
  search?: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  optimizeImagesForBle: true,
  requireIncomingApproval: false,
  scanTimeoutSeconds: 20,
  useDemoLoopback: false,
};

export interface TransferRepository {
  init(): Promise<void>;
  insert(record: TransferRecord): Promise<void>;
  updateStatus(
    id: string,
    updates: Partial<
      Pick<
        TransferRecord,
        'status' | 'checksumVerified' | 'errorMessage' | 'completedAt' | 'localUri'
      >
    >,
  ): Promise<void>;
  getById(id: string): Promise<TransferRecord | null>;
  list(filter?: TransferFilter): Promise<TransferRecord[]>;
  delete(id: string): Promise<void>;
  clearAll(): Promise<void>;
  getSettings(): Promise<AppSettings>;
  saveSettings(settings: AppSettings): Promise<void>;
}

/** Pure filter/sort helper reused by repository implementations. */
export function filterTransferRecords(
  records: readonly TransferRecord[],
  filter?: TransferFilter,
): TransferRecord[] {
  const query = filter?.search?.trim().toLowerCase() ?? '';
  return records
    .filter((item) => {
      if (
        filter?.direction &&
        filter.direction !== 'all' &&
        item.direction !== filter.direction
      ) {
        return false;
      }
      if (
        filter?.payloadType &&
        filter.payloadType !== 'all' &&
        item.payloadType !== filter.payloadType
      ) {
        return false;
      }
      if (
        filter?.status &&
        filter.status !== 'all' &&
        item.status !== filter.status
      ) {
        return false;
      }
      if (query.length > 0) {
        const haystack = [
          item.title,
          item.peerName,
          item.textContent ?? '',
          item.mimeType ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

export class InMemoryTransferRepository implements TransferRepository {
  private records = new Map<string, TransferRecord>();
  private settings: AppSettings = { ...DEFAULT_APP_SETTINGS };

  constructor(private readonly onDeleteUri?: (uri: string) => Promise<void>) {}

  async init(): Promise<void> {}

  async insert(record: TransferRecord): Promise<void> {
    this.records.set(record.id, { ...record });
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
    const existing = this.records.get(id);
    if (!existing) {
      return;
    }
    this.records.set(id, { ...existing, ...updates });
  }

  async getById(id: string): Promise<TransferRecord | null> {
    const found = this.records.get(id);
    return found ? { ...found } : null;
  }

  async list(filter?: TransferFilter): Promise<TransferRecord[]> {
    return filterTransferRecords(Array.from(this.records.values()), filter);
  }

  async delete(id: string): Promise<void> {
    const existing = this.records.get(id);
    if (existing?.localUri && this.onDeleteUri) {
      await this.onDeleteUri(existing.localUri);
    }
    this.records.delete(id);
  }

  async clearAll(): Promise<void> {
    for (const item of this.records.values()) {
      if (item.localUri && this.onDeleteUri) {
        await this.onDeleteUri(item.localUri);
      }
    }
    this.records.clear();
  }

  async getSettings(): Promise<AppSettings> {
    return { ...this.settings };
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    this.settings = { ...settings };
  }
}
