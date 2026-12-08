# PC BLE Peer Companion (`mac_ble_peer.swift`)

Lightweight macOS CoreBluetooth (`CBPeripheralManager`) GATT Server that advertises the app's Bluetooth service so your phone app can connect, send plain text or images to your Mac, and receive plain text or images from your Mac.

## Run on macOS

```bash
swift tools/pc-ble-peer/mac_ble_peer.swift
```

Once running:
1. Open **BT Share & Review** on your physical iPhone or Android device (with **Demo Loopback** turned off in Settings).
2. Tap **Scan for PC** and connect to your Mac.
3. In the Mac terminal, send data to the phone:
   * `text Hello from my Mac!`
   * `image ~/Desktop/screenshot.png`
4. Any text or images sent from the phone appear in the terminal or are saved under `./pc-received/`.
