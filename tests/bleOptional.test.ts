import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: { OS: 'ios', Version: 18 },
  NativeModules: {},
  TurboModuleRegistry: {
    get: vi.fn(() => null),
  },
  PermissionsAndroid: {
    PERMISSIONS: {},
    RESULTS: {},
    requestMultiple: vi.fn(),
    request: vi.fn(),
  },
}));

vi.mock('react-native-ble-manager', () => {
  throw new Error('BleManagerModule not found');
});

import { BleManagerTransport } from '../src/bluetooth/bleManagerTransport';

describe('Optional Bluetooth graceful fallback', () => {
  it('returns Unsupported without throwing when native BleManager module is unavailable', async () => {
    const states: string[] = [];
    const transport = new BleManagerTransport();

    expect(transport.isNativeAvailable()).toBe(false);

    const state = await transport.initialize({
      onAdapterState: (s) => states.push(s),
    });

    expect(state).toBe('Unsupported');
    expect(states).toContain('Unsupported');
    await expect(transport.stopScan()).resolves.toBeUndefined();
    await expect(transport.startScan(10)).rejects.toThrow(/unavailable/i);
  });
});
