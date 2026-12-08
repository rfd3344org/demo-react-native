# Development Task Breakdown

**Status:** Draft Updated (Pending Sign-Off on `OQ-A`–`OQ-C`)  
**Date:** 2026-12-08  
**Skill Applied:** `plan-development-task-breakdown`

---

## 1. Delivery Phases

- **Phase 0 — Architecture Confirmation & Spikes** (`TASK-001` – `TASK-002`)
- **Phase 1 — App Foundation, Persistence & Framing Protocol** (`TASK-003` – `TASK-005`)
- **Phase 2 — Bluetooth Link, Text/Image Send & Receive + PC Companion** (`TASK-006` – `TASK-010`)
- **Phase 3 — In-App Review UI, Actions & Device QA** (`TASK-011` – `TASK-014`)

---

## 2. Dependency Diagram

```mermaid
flowchart LR
  T001["TASK-001: Expo Prebuild & BLE Spike"] --> T003["TASK-003: App Scaffold & Permissions"]
  T002["TASK-002: PC-Phone GATT Role Spike"] --> T009["TASK-009: Receive Text & Images"]
  T002 --> T010["TASK-010: PC Companion Peer"]
  T003 --> T004["TASK-004: SQLite & Image Storage"]
  T003 --> T006["TASK-006: BLE Readiness & Connect"]
  T005["TASK-005: Text/Image Framing Protocol"] --> T008["TASK-008: Send Text & Images"]
  T005 --> T009
  T005 --> T010
  T006 --> T008
  T006 --> T009
  T004 --> T008
  T004 --> T009
  T004 --> T011["TASK-011: Review List & Filters"]
  T011 --> T012["TASK-012: Detail Text & Image View"]
  T012 --> T013["TASK-013: Export, Re-send & Delete"]
  T008 --> T014["TASK-014: Physical Device QA"]
  T009 --> T014
  T010 --> T014
```

---

## 3. Task Breakdown

### Phase 0 — Spikes

#### TASK-001 — Verify Expo Dev Build & BLE Library Prebuild
- **Objective:** Confirm Expo Development Build compiles with selected BLE library (`react-native-ble-manager` / `react-native-ble-plx`), `expo-sqlite`, `expo-image-picker`, and `expo-image-manipulator`.
- **Linked:** `FR-001`, `FR-002`, `NFR-005`
- **Dependencies:** `OQ-C` (platform priority)
- **Completion Criteria:** Clean `expo prebuild` and native build on target platform(s).
- **Complexity / Priority:** S / Must

#### TASK-002 — Prototype PC ↔ Phone BLE Role & Throughput
- **Objective:** Confirm Option A (Phone = Central + PC Peripheral) vs Option B (Phone = Peripheral + PC Central/Web Bluetooth) by transferring 1 KB text and a 200 KB JPEG between PC and physical phone.
- **Linked:** `FR-003`, `FR-004`, `FR-014`, `NFR-002`
- **Dependencies:** `OQ-A`, `TASK-001`
- **Completion Criteria:** Verified two-way chunk transfer timing, MTU behavior, and reliable disconnect recovery.
- **Complexity / Priority:** M / Must

---

### Phase 1 — Foundation, Storage & Framing

#### TASK-003 — Scaffold App Navigation & OS Bluetooth Permissions
- **Objective:** Initialize Expo TypeScript app with `Transfer`, `Review`, and `Settings` tabs plus iOS/Android Bluetooth & photo-library permissions.
- **Linked:** `US-001`, `FR-001`, `FR-002`, `NFR-005`
- **Dependencies:** `TASK-001`
- **Verification:** `tsc --noEmit` passes; generated native manifests contain required permissions.
- **Complexity / Priority:** M / Must

#### TASK-004 — Build SQLite Metadata Repository & Image File Vault
- **Objective:** Persist transfer metadata (`text` and `image` types, direction, peer, status, checksum) in SQLite and store image binaries under `documentDirectory/transfers/images/`.
- **Linked:** `US-006`, `US-007`, `US-009`, `FR-009`, `NFR-003`, `BR-003`
- **Dependencies:** `TASK-003`
- **Verification:** Unit tests for insert, filter (`All/Received/Sent/Text/Images`), search, restart persistence, and cascading delete (DB + image file).
- **Complexity / Priority:** M / Must

#### TASK-005 — Build Chunked Text & Image Framing Protocol
- **Objective:** Implement pure TypeScript framing encoder/decoder supporting `text` (UTF-8) and `image` (binary + MIME/dimensions metadata) with sequence numbers and CRC32/SHA-256 verification.
- **Linked:** `US-004`, `US-005`, `US-006`, `FR-007`, `FR-008`, `NFR-001`
- **Dependencies:** None (parallelizable)
- **Verification:** Unit tests covering 0-byte edge case, single-chunk text, multi-chunk image, out-of-order frames, truncated stream, and checksum mismatch.
- **Complexity / Priority:** M / Must

---

### Phase 2 — Bluetooth Link, Transfers & PC Peer

#### TASK-006 — Implement Bluetooth Readiness, Scan & Connection Manager
- **Objective:** Handle runtime permissions, live adapter state, auto-timed scan, connect/disconnect, negotiated MTU reporting, and a loopback mock transport for Simulator UI testing.
- **Linked:** `US-001`, `US-002`, `FR-001`–`FR-004`, `NFR-004`
- **Dependencies:** `TASK-003`
- **Verification:** Unit tests for permission/connection state machine + physical device scan/connect test.
- **Complexity / Priority:** M / Must

#### TASK-007 — Implement Image Picker & BLE Optimization Helper
- **Objective:** Integrate image picker (`expo-image-picker`) and optional BLE resize/compression (`expo-image-manipulator`), showing original vs compressed size and >1 MB warning (`BR-004`).
- **Linked:** `US-005`, `FR-006`, `BR-004`
- **Dependencies:** `TASK-003`
- **Verification:** Unit/component tests for size warning threshold and compression toggle.
- **Complexity / Priority:** S / Must

#### TASK-008 — Implement Send Text & Send Image Flows
- **Objective:** Build Transfer screen compose-text and picked-image send flows streaming chunks over BLE with progress bar, cancellation/disconnect handling, and persistence to `TASK-004`.
- **Linked:** `US-004`, `US-005`, `FR-005`–`FR-007`, `FR-009`, `NFR-002`
- **Dependencies:** `TASK-004`, `TASK-005`, `TASK-006`, `TASK-007`
- **Verification:** Mock-transport integration test + physical PC ↔ phone send test.
- **Complexity / Priority:** M / Must

#### TASK-009 — Implement Receive, Reassemble & Save Flow (Text & Images)
- **Objective:** Listen for incoming BLE frames from PC, reassemble and verify checksum via `TASK-005`, persist text to SQLite or image to `transfers/images/`, and support optional pre-save approval toggle (`US-010`).
- **Linked:** `US-006`, `US-010`, `FR-008`, `FR-009`, `FR-013`, `NFR-001`
- **Dependencies:** `TASK-002`, `TASK-004`, `TASK-005`, `TASK-006`
- **Verification:** Integration tests for valid/corrupted text & image streams + physical receive test.
- **Complexity / Priority:** M–L / Must

#### TASK-010 — Build PC Companion Peer Tool
- **Objective:** Build the matching PC-side companion (CLI/script or Web Bluetooth page per `OQ-A`) to send plain text or image files to the phone and receive/save text & images sent from the phone.
- **Linked:** `US-003`, `FR-014`
- **Dependencies:** `TASK-002`, `TASK-005`
- **Verification:** End-to-end text and image round-trip between PC and phone.
- **Complexity / Priority:** M / Must

---

### Phase 3 — Review Experience & QA

#### TASK-011 — Build Review List Screen (Filters, Search & Thumbnails)
- **Objective:** Display newest-first transfer history with direction & type badges, text snippets, image thumbnails, filters (`All`, `Received`, `Sent`, `Text`, `Images`), and search.
- **Linked:** `US-007`, `FR-010`
- **Dependencies:** `TASK-004`
- **Verification:** Component tests for filters, search, and empty state.
- **Complexity / Priority:** S–M / Must

#### TASK-012 — Build Detail Review Screen (Text Reader & Image Viewer)
- **Objective:** Render full selectable plain text (with Copy button) or inline image preview with dimensions, format, byte size, peer name, checksum badge, and timestamps.
- **Linked:** `US-008`, `FR-011`
- **Dependencies:** `TASK-011`
- **Verification:** Component tests for text detail and image detail rendering.
- **Complexity / Priority:** S / Must

#### TASK-013 — Add Export/Share, Re-send & Delete Actions
- **Objective:** Wire OS Share Sheet export (for text & images), Re-send to connected PC, and confirmed Delete cleaning up SQLite + image file.
- **Linked:** `US-009`, `FR-012`, `BR-003`
- **Dependencies:** `TASK-008`, `TASK-012`
- **Verification:** Tests for delete cleanup and disconnected re-send guard.
- **Complexity / Priority:** S / Should

#### TASK-014 — End-to-End Physical Device QA
- **Objective:** Verify full PC ↔ phone workflows on real hardware (permissions, scan timeout, send text, send compressed/original image, receive text/image, restart persistence, mid-transfer disconnect, corrupted checksum).
- **Linked:** `OBJ-1`–`OBJ-4`, `NFR-001`–`NFR-007`
- **Dependencies:** `TASK-008`, `TASK-009`, `TASK-010`, `TASK-013`
- **Verification:** All automated tests + `tsc --noEmit` pass + physical device checklist signed off.
- **Complexity / Priority:** M / Must

---

## 4. Definition of Done

- Acceptance criteria met, `tsc --noEmit` and automated tests pass without skipped assertions, and physical Bluetooth round-trip verified for both plain text and images.
