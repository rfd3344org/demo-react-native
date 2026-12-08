# Requirements Analysis

**Status:** Draft Updated (Pending Stakeholder Sign-Off)  
**Date:** 2026-12-08  
**Skill Applied:** `plan-requirements-analysis`

---

## 1. Purpose and Scope

Defines functional and non-functional requirements for **PC ↔ Phone Bluetooth transfer and in-app review of plain text and images**, aligned with [project-overview.md](./project-overview.md).

**Prioritisation Scheme:** MoSCoW (`Must`, `Should`, `Could`, `Won't`).

---

## 2. Functional Requirements

| ID | Requirement | Priority | Rationale | Source |
| --- | --- | --- | --- | --- |
| FR-001 | The system shall monitor and display the device Bluetooth adapter state (`PoweredOn`, `PoweredOff`, `Unauthorized`, `Unsupported`). | Must | Prevents silent failures when Bluetooth is off. | OBJ-1, OBJ-4 |
| FR-002 | The system shall request and handle iOS and Android runtime Bluetooth/location permissions with Settings deep-links when denied. | Must | OS enforces runtime permission gates. | OBJ-1, OBJ-4 |
| FR-003 | The system shall discover nearby PC Bluetooth peers (scanning in Central mode, or advertising discoverably if Phone-as-Peripheral is chosen in `OQ-A`). | Must | Required to establish the PC ↔ Phone link. | OBJ-1 |
| FR-004 | The system shall connect, disconnect, and display live connection state and negotiated MTU with the PC peer. | Must | Connection visibility and MTU awareness control chunking speed. | OBJ-1, OBJ-4 |
| FR-005 | The system shall allow composing/pasting plain text (UTF-8) to send to the connected PC. | Must | Core plain-text outbound flow. | OBJ-2 |
| FR-006 | The system shall allow picking an image from the device photo library (or camera/files) and optionally compressing/resizing it before sending over BLE, displaying estimated size and warning above a configurable threshold (e.g., 1 MB). | Must | Raw phone photos (3–8 MB) are slow over BLE; compression makes image transfer practical. | OBJ-2, OBJ-4 |
| FR-007 | The system shall segment text and image payloads into framed BLE packets with sequence numbers and CRC32/SHA-256 verification, showing live progress (percentage, bytes, elapsed/ETA). | Must | BLE MTU limits (~20–512B) require reliable chunking and feedback. | OBJ-2, OBJ-4 |
| FR-008 | The system shall receive incoming plain text and image frames from the PC peer, reassemble chunks, verify checksum integrity, and store valid payloads locally. | Must | Core inbound PC → Phone transfer. | OBJ-3 |
| FR-009 | The system shall persist all completed and failed transfer metadata in SQLite and store image binaries in the app's private document directory (`transfers/images/`). | Must | Ensures text and images survive app restarts without bloating SQLite with large blobs. | OBJ-3 |
| FR-010 | The system shall provide a **Review** screen listing stored items with filters (`All`, `Received`, `Sent`, `Text`, `Images`) and text search by content snippet, filename, or PC peer name. | Must | Core in-app review experience. | OBJ-3 |
| FR-011 | The system shall provide a **Detail Review** screen rendering full plain text (with one-tap Copy) and inline zoomable/viewable image previews along with peer, byte size, checksum status, and timestamps. | Must | Lets users read text and inspect images directly inside the app. | OBJ-3 |
| FR-012 | The system shall allow exporting/saving reviewed images to the device gallery/Files (via OS share sheet / media library), re-sending stored items to a connected PC, and deleting items (cleaning up DB row + image file). | Should | Completes practical lifecycle after reviewing transferred text/images. | OBJ-3 |
| FR-013 | The system shall support an optional Settings toggle to require explicit **Accept / Reject** review before finalizing incoming transfers. | Should | Accommodates interactive pre-save review preference. | OBJ-3, A-1 |
| FR-014 | A lightweight PC companion utility (or Web Bluetooth client, per `OQ-A`) shall implement the matching BLE GATT framing protocol to send/receive text and images with the phone app. | Must | Required to exercise and deliver PC ↔ Phone transfers end-to-end. | OBJ-1..OBJ-3 |

---

## 3. Non-Functional Requirements

| ID | Requirement | Metric / Verification Target | Priority |
| --- | --- | --- | --- |
| NFR-001 | **Data Integrity:** Corrupted, truncated, or out-of-order text/image transfers must be rejected. | 100% of simulated missing-chunk or bad-checksum test cases fail integrity check and never appear as `completed`. | Must |
| NFR-002 | **Memory & UI Responsiveness:** Image/text chunking must not freeze UI interactions or crash the JS heap. | Sending/receiving a 500 KB image keeps UI progress responsive and completes without OOM on target devices. | Must |
| NFR-003 | **Persistence:** Saved text and images survive app force-close and relaunch. | All stored records and image URIs remain valid and renderable after restart. | Must |
| NFR-004 | **Scan Hygiene:** Active BLE scan stops automatically after timeout (e.g., 20s) or screen exit. | Scan timer verified by unit test and lifecycle hook. | Must |
| NFR-005 | **OS Compatibility:** Supports iOS 15+ and Android 12+ (`BLUETOOTH_SCAN` / `BLUETOOTH_CONNECT`, plus `BLUETOOTH_ADVERTISE` if Peripheral) and Android 10–11 location fallback. | Verified in generated manifests and permission state tests. | Must |
| NFR-006 | **Actionable Errors:** Mid-transfer disconnects, oversized images, and permission blocks show clear user messages. | Every error state maps to a human-readable recovery hint. | Should |
| NFR-007 | **Offline Local-Only Privacy:** No cloud or internet calls are made for transfers or storage. | Zero external network traffic during transfer/review flows. | Must |

---

## 4. Business Rules & Data Schema

- **BR-001:** Transfers require adapter `PoweredOn` and granted permissions.
- **BR-002:** `payloadType` is strictly `'text' | 'image'` for MVP; images store `localUri`, `width`, `height`, `mimeType` (`image/jpeg`, `image/png`, `image/webp`).
- **BR-003:** Deleting a record removes both the SQLite row and any corresponding file in `documentDirectory/transfers/images/`.
- **BR-004:** Images above `1 MB` (after optional compression) display a BLE transfer duration warning before starting.

---

## 5. Traceability Matrix

| Objective | Linked Functional Requirements |
| --- | --- |
| OBJ-1 (PC ↔ Phone Link) | FR-001, FR-002, FR-003, FR-004, FR-014 |
| OBJ-2 (Send Text & Images) | FR-005, FR-006, FR-007 |
| OBJ-3 (Receive & Review Text & Images) | FR-008, FR-009, FR-010, FR-011, FR-012, FR-013 |
| OBJ-4 (Resilience & BLE Limits) | FR-001, FR-002, FR-006, FR-007, NFR-001..NFR-006 |

---

## 6. Review / Approval Status

- **Status:** Draft Updated — Pending stakeholder confirmation of `OQ-A`–`OQ-C`.
