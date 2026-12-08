# Technical Feasibility Analysis

**Status:** Draft Updated (Pending Decision on `OQ-A`–`OQ-C`)  
**Date:** 2026-12-08  
**Skill Applied:** `plan-technical-feasibility-analysis`

---

## 1. Executive Assessment

**Assessment:** **Feasible with conditions**

Exchanging **plain text and images** between a **PC and a phone** via Bluetooth in React Native is technically feasible, with **much lower risk** if the **phone acts as BLE Central** and the **PC acts as the BLE Peripheral (GATT Server)** via a lightweight companion script:
1. **Runtime:** Requires **Expo Development Build (`expo prebuild`)** or **Bare React Native CLI** (Expo Go does not support native Bluetooth).
2. **BLE Role Split (`OQ-A`):**
   - **Recommended Option A (Phone = Central, PC = Peripheral):** Phone uses maintained `react-native-ble-manager` (`13.0.3`) or `react-native-ble-plx` (`3.5.1`) — zero custom Swift/Kotlin GATT Server needed. PC runs a small companion tool acting as GATT Server.
   - **Alternative Option B (Phone = Peripheral, PC = Browser Web Bluetooth):** Allows Chrome on PC to connect directly without installing a PC script, **but** requires building/maintaining a custom Swift (`CBPeripheralManager`) + Kotlin (`BluetoothGattServer`) Expo native module because `react-native-ble-peripheral` (`2.0.1`) has been unmaintained since May 2022 (`2022-05-14`).
3. **Image Throughput Reality:** BLE GATT practical throughput is ~15–80 KB/s (sometimes ~10 KB/s on older devices/small MTU). Text (~1 KB) is near-instant (<0.2s), compressed screenshots/images (~100–250 KB) take ~2–20s, while uncompressed 4 MB camera photos can take minutes. Client-side image resizing/compression (`expo-image-manipulator`) makes image UX practical.

---

## 2. Inputs & Observed Environment Facts

- **Confirmed Scope:** PC ↔ Phone Bluetooth; plain text + images; in-app storage & review.
- **Host Environment (observed):** macOS `arm64`, `node v22.23.1`, `npm 10.9.8`, `xcodebuild` present, `adb` present, **`pod` (CocoaPods) missing**.
- **Verified Package Versions (`npm view` on 2026-12-08):**
  - `expo`: `58.1.1` / `react-native`: `0.88.2`
  - `react-native-ble-manager`: `13.0.3` (updated `2026-12-01`)
  - `react-native-ble-plx`: `3.5.1` (updated `2026-02-18`)
  - `@config-plugins/react-native-ble-plx`: `7.0.0` (peerDependency `expo: ^49`)
  - `react-native-ble-peripheral`: `2.0.1` (last modified `2022-05-14` — unmaintained)
  - `react-native-bluetooth-classic`: `1.73.0-rc.17` (iOS blocked for non-MFi SPP)

---

## 3. Architecture Comparison for PC ↔ Phone BLE

| Architecture Option | Mobile BLE Role | PC Side | Pros | Cons / Risks |
| --- | --- | --- | --- | --- |
| **Option A (Recommended): Phone = Central, PC = Peripheral** | Central (`react-native-ble-manager` / `ble-plx`) | Lightweight PC companion script (e.g., macOS/Node/Python BLE GATT Server) | Uses actively maintained RN BLE library; no custom Swift/Kotlin native module; supports iOS & Android uniformly. | Requires running the companion tool on the PC (note: Windows/Linux/macOS peripheral libraries vary by OS BLE stack). |
| **Option B: Phone = Peripheral, PC = Central** | Peripheral (Custom Expo Swift + Kotlin module) | Chrome Web Bluetooth page or simple PC Central script | Zero-install Chrome Web Bluetooth UI on PC; PC discovers phone easily. | Requires writing & maintaining custom Swift `CBPeripheralManager` + Kotlin `BluetoothGattServer`; Web Bluetooth is Chrome/Edge-only (not Safari/Firefox). |

> **Important Note on Option A (PC Peripheral on macOS/Windows/Linux):**
> On macOS, a small native Swift CLI (using `CoreBluetooth` `CBPeripheralManager`) or Python `bless` can advertise a GATT service, whereas some cross-platform Node peripheral packages struggle on Apple Silicon macOS. Conversely, in **Option B**, PC Central via Chrome Web Bluetooth or Python `bleak` works reliably across macOS, Windows, and Linux! **Verifying PC OS + Peripheral vs Central in Spike `TASK-001`/`TASK-002` is essential.**

---

## 4. Image & Text Transfer Engineering Considerations

1. **Chunking & Flow Control:**
   - Negotiate MTU on connection (`requestMTU` on Android up to 512; iOS negotiates automatically ~185 bytes).
   - Send header frame: `{ magic, transferId, type: 'text' | 'image', mimeType, fileName, width, height, totalBytes, chunkCount, crc32 }`.
   - Stream chunks using Write-With-Response (reliable, auto-paced) or paced Write-Without-Response + explicit chunk-window ACKs.
   - Send end frame + verify `totalBytes` and `crc32`/`sha256` before marking complete.
2. **Image Compression (`expo-image-manipulator`):**
   - Provide an optional "Optimize for Bluetooth" toggle (e.g., max edge `1280px`, JPEG quality `0.8`, reducing a 4 MB photo to ~120–250 KB) so transfers complete in seconds rather than minutes.
   - Still allow "Original" with a clear estimated-time warning (`BR-004`).
3. **Storage Separation:**
   - Plain text stored directly in SQLite (`content_text`) + preview snippet.
   - Images saved as files under `FileSystem.documentDirectory + 'transfers/images/<id>.<ext>'` with metadata (`localUri`, `width`, `height`, `mimeType`, `byteSize`) in SQLite (`FR-009`).

---

## 5. Risk Register

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| R-1 | PC OS peripheral advertising quirks (e.g. macOS/Windows GATT Server permissions/libraries) | Medium | High | Spike `TASK-002` tests real PC ↔ phone transfer early; fall back to Option B (Phone Peripheral + PC Central) if PC peripheral proves brittle on target OS. |
| R-2 | Large uncompressed images (4–10 MB) time out or take minutes over BLE | High | High | Default "Optimize for BLE" resize/compression (`expo-image-manipulator`) + warning above 1 MB (`BR-004`). |
| R-3 | iOS Simulator cannot run Bluetooth hardware | High | Medium | Build a clean `BluetoothTransport` interface with a Loopback/Mock transport so UI, chunking, SQLite, and Review screens can be tested in Simulator & unit tests before real-device testing. |
| R-4 | Missing CocoaPods (`pod`) blocks local iOS native build | High | Medium | Install CocoaPods (`brew install cocoapods`) for local iOS builds, or validate Android first / use EAS Build. |

---

## 6. Recommended Spikes Before Full Build

1. **`TASK-001`:** Verify Expo Dev Build (`expo prebuild`) + `react-native-ble-manager` (or `ble-plx`) + `expo-sqlite` + `expo-image-picker` + `expo-image-manipulator`.
2. **`TASK-002`:** Validate PC ↔ Phone BLE GATT round-trip (1 KB text + 200 KB JPEG image) on your target PC OS (macOS confirmed here) and physical phone.
