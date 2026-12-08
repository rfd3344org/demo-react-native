export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  const value = bytes / 1024 ** idx;
  return `${idx === 0 ? value : value.toFixed(1)} ${units[idx]}`;
}

export function estimateBleSeconds(bytes: number): number {
  const conservativeBytesPerSec = 20 * 1024; // ~20 KB/s typical cross-device BLE
  return Math.max(1, Math.ceil(bytes / conservativeBytesPerSec));
}

export function formatTimestamp(epochMs: number): string {
  const date = new Date(epochMs);
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildTextTitle(text: string): string {
  const firstLine = text.trim().split(/\r?\n/)[0]?.trim() ?? '';
  if (!firstLine) {
    return 'Plain Text';
  }
  return firstLine.length > 42 ? `${firstLine.slice(0, 42)}...` : firstLine;
}
