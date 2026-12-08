import { PermissionsAndroid, Platform } from 'react-native';

export type PermissionOutcome = 'granted' | 'denied' | 'never_ask_again';

export async function requestBluetoothPermissions(): Promise<PermissionOutcome> {
  if (Platform.OS !== 'android') {
    return 'granted';
  }

  const apiLevel =
    typeof Platform.Version === 'number'
      ? Platform.Version
      : parseInt(String(Platform.Version), 10);

  if (apiLevel >= 31) {
    const result = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
    ]);
    const scan = result[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN];
    const connect = result[PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT];
    if (
      scan === PermissionsAndroid.RESULTS.GRANTED &&
      connect === PermissionsAndroid.RESULTS.GRANTED
    ) {
      return 'granted';
    }
    if (
      scan === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ||
      connect === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
    ) {
      return 'never_ask_again';
    }
    return 'denied';
  }

  const location = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
  );
  if (location === PermissionsAndroid.RESULTS.GRANTED) {
    return 'granted';
  }
  if (location === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
    return 'never_ask_again';
  }
  return 'denied';
}
