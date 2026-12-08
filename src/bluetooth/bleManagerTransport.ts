import {
  EventSubscription,
  NativeModules,
  Platform,
  TurboModuleRegistry,
} from 'react-native';
import type BleManagerType from 'react-native-ble-manager';
import type { BleState } from 'react-native-ble-manager';
import {
  DEFAULT_ATT_PAYLOAD_BYTES,
  normalizeAttPayloadSize,
} from '../protocol/framing';
import {
  BluetoothAdapterState,
  DiscoveredDevice,
} from '../types/transfer';
import {
  BLE_CONNECT_TIMEOUT_MS,
  BLE_RX_CHAR_UUID,
  BLE_SERVICE_UUID,
  BLE_TX_CHAR_UUID,
} from './constants';
import { requestBluetoothPermissions } from './permissions';
import { BluetoothTransport, TransportCallbacks } from './transport';

function hasNativeBleModule(): boolean {
  if (Platform.OS === 'web') {
    return false;
  }
  if (NativeModules?.BleManager) {
    return true;
  }
  try {
    return Boolean(TurboModuleRegistry?.get?.('BleManager'));
  } catch {
    return false;
  }
}

function loadBleManager(): typeof BleManagerType | null {
  if (!hasNativeBleModule()) {
    return null;
  }
  try {
    // Only require react-native-ble-manager after verifying the native module
    // exists so its constructor never throws "BleManagerModule not found".
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-ble-manager') as {
      default?: typeof BleManagerType;
    };
    return mod.default ?? null;
  } catch {
    return null;
  }
}

function mapBleState(state: BleState | string): BluetoothAdapterState {
  switch (state) {
    case 'on':
      return 'PoweredOn';
    case 'off':
    case 'turning_off':
      return 'PoweredOff';
    case 'unauthorized':
      return 'Unauthorized';
    case 'unsupported':
      return 'Unsupported';
    case 'resetting':
    case 'turning_on':
      return 'Resetting';
    default:
      return 'Unknown';
  }
}

export class BleManagerTransport implements BluetoothTransport {
  readonly mode = 'ble' as const;
  private callbacks: TransportCallbacks = {};
  private subscriptions: EventSubscription[] = [];
  private attPayloadBytes = DEFAULT_ATT_PAYLOAD_BYTES;
  private ble: typeof BleManagerType | null = null;

  isNativeAvailable(): boolean {
    return this.ble !== null || loadBleManager() !== null;
  }

  async initialize(
    callbacks: TransportCallbacks,
  ): Promise<BluetoothAdapterState> {
    this.callbacks = callbacks;
    this.clearSubscriptions();

    const ble = loadBleManager();
    this.ble = ble;
    if (!ble) {
      this.callbacks.onAdapterState?.('Unsupported');
      return 'Unsupported';
    }

    const perm = await requestBluetoothPermissions();
    if (perm !== 'granted') {
      this.callbacks.onAdapterState?.('Unauthorized');
      return 'Unauthorized';
    }

    try {
      await ble.start({ showAlert: false });
    } catch {
      this.ble = null;
      this.callbacks.onAdapterState?.('Unsupported');
      return 'Unsupported';
    }

    this.subscriptions.push(
      ble.onDidUpdateState(({ state }) => {
        this.callbacks.onAdapterState?.(mapBleState(state));
      }),
      ble.onDiscoverPeripheral((peripheral) => {
        this.callbacks.onDeviceDiscovered?.({
          id: peripheral.id,
          name:
            peripheral.name ||
            peripheral.advertising?.localName ||
            `BLE Device (${peripheral.id.slice(-5)})`,
          rssi: typeof peripheral.rssi === 'number' ? peripheral.rssi : null,
          serviceUuids: peripheral.advertising?.serviceUUIDs,
        });
      }),
      ble.onStopScan(() => {
        this.callbacks.onScanStopped?.();
      }),
      ble.onDisconnectPeripheral((event) => {
        this.callbacks.onDisconnected?.(event.peripheral, 'Peer disconnected');
      }),
      ble.onDidUpdateValueForCharacteristic((event) => {
        if (
          event.characteristic.toUpperCase() === BLE_TX_CHAR_UUID.toUpperCase() &&
          Array.isArray(event.value)
        ) {
          this.callbacks.onPacketReceived?.(new Uint8Array(event.value));
        }
      }),
    );

    try {
      const state = await ble.checkState();
      const mapped = mapBleState(state);
      this.callbacks.onAdapterState?.(mapped);
      return mapped;
    } catch {
      this.callbacks.onAdapterState?.('Unsupported');
      return 'Unsupported';
    }
  }

  destroy(): void {
    this.clearSubscriptions();
  }

  async startScan(seconds: number, filterByAppService = true): Promise<void> {
    if (!this.ble) {
      throw new Error('Bluetooth is unavailable in this environment');
    }
    const perm = await requestBluetoothPermissions();
    if (perm !== 'granted') {
      throw new Error('Bluetooth permission denied');
    }
    await this.ble.scan({
      serviceUUIDs: filterByAppService ? [BLE_SERVICE_UUID] : [],
      seconds,
      allowDuplicates: false,
    });
  }

  async stopScan(): Promise<void> {
    if (!this.ble) {
      return;
    }
    await this.ble.stopScan();
  }

  async connect(device: DiscoveredDevice): Promise<number> {
    if (!this.ble) {
      throw new Error('Bluetooth is unavailable in this environment');
    }
    const ble = this.ble;
    await this.withTimeout(
      ble.connect(device.id),
      BLE_CONNECT_TIMEOUT_MS,
      'Bluetooth connection timed out',
    );

    await ble.retrieveServices(device.id, [BLE_SERVICE_UUID]);

    let negotiatedPayload = DEFAULT_ATT_PAYLOAD_BYTES;
    if (Platform.OS === 'android') {
      try {
        const mtu = await ble.requestMTU(device.id, 512);
        negotiatedPayload = normalizeAttPayloadSize(mtu - 3);
      } catch {
        negotiatedPayload = DEFAULT_ATT_PAYLOAD_BYTES;
      }
    } else {
      try {
        const maxLen = await ble.getMaximumWriteValueLengthForWithResponse(
          device.id,
        );
        if (maxLen > 0) {
          negotiatedPayload = normalizeAttPayloadSize(maxLen);
        }
      } catch {
        negotiatedPayload = DEFAULT_ATT_PAYLOAD_BYTES;
      }
    }

    this.attPayloadBytes = negotiatedPayload;

    await ble.startNotification(
      device.id,
      BLE_SERVICE_UUID,
      BLE_TX_CHAR_UUID,
    );

    this.callbacks.onConnected?.(device, this.attPayloadBytes);
    return this.attPayloadBytes;
  }

  async disconnect(deviceId: string): Promise<void> {
    if (!this.ble) {
      return;
    }
    try {
      await this.ble.stopNotification(
        deviceId,
        BLE_SERVICE_UUID,
        BLE_TX_CHAR_UUID,
      );
    } catch {
      // Ignore if already disconnected
    }
    await this.ble.disconnect(deviceId, true);
    this.callbacks.onDisconnected?.(deviceId);
  }

  async writePacket(deviceId: string, packet: Uint8Array): Promise<void> {
    if (!this.ble) {
      throw new Error('Bluetooth is unavailable in this environment');
    }
    const bytes = Array.from(packet);
    await this.ble.write(
      deviceId,
      BLE_SERVICE_UUID,
      BLE_RX_CHAR_UUID,
      bytes,
      this.attPayloadBytes,
    );
  }

  private clearSubscriptions(): void {
    for (const sub of this.subscriptions) {
      sub.remove();
    }
    this.subscriptions = [];
  }

  private async withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
    message: string,
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(message)), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
