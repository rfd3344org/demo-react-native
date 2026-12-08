# User Stories

**Status:** Draft Updated (Pending Stakeholder Sign-Off)  
**Date:** 2026-12-08  
**Skill Applied:** `plan-user-story-creation`

---

## Epics

1. **Epic 1 — Bluetooth Readiness & PC Pairing/Connection** (`US-001` – `US-003`)
2. **Epic 2 — Sending Plain Text & Images to PC** (`US-004` – `US-005`)
3. **Epic 3 — Receiving & Reviewing Text & Images on Phone** (`US-006` – `US-010`)

---

## Stories

### US-001 — Check Bluetooth Readiness and Permissions
**Priority:** Must | **Linked:** FR-001, FR-002, NFR-005  
As a phone user, I want the app to verify Bluetooth state and guide me through granting permissions so that I can connect to my PC reliably.

**Acceptance Criteria**
- Given Bluetooth is off, when I open the Transfer screen, then a banner explains Bluetooth is off with a button to open system settings.
- Given permissions are not yet granted, when I start scanning/connecting, then the OS permission dialog appears.
- Given permissions are permanently denied, when I attempt a Bluetooth action, then an explanation and an "Open App Settings" button appear.

---

### US-002 — Discover and Connect to PC Peer
**Priority:** Must | **Linked:** FR-003, FR-004, NFR-004  
As a phone user, I want to discover and connect to my PC over Bluetooth and see connection status and negotiated MTU so that I know the link is ready.

**Acceptance Criteria**
- Given the PC peer is active and advertising, when I tap "Scan", then the PC appears in the discovered list with name and signal strength (RSSI), and scanning auto-stops after timeout.
- Given I tap "Connect" on the PC entry, when GATT service discovery completes, then the UI shows "Connected" and displays the PC name.
- Given the PC disconnects unexpectedly, when the link drops, then the UI updates to "Disconnected" and aborts any active transfer cleanly.

---

### US-003 — PC Companion Peer Session
**Priority:** Must | **Linked:** FR-014, OQ-A  
As a user at my PC, I want a lightweight PC companion (or browser tool, per `OQ-A`) so that my PC can send plain text/images to the phone and receive them back.

**Acceptance Criteria**
- Given the PC tool is running, when I send text or an image file from PC to the connected phone, then chunks transmit according to the shared GATT framing protocol.
- Given the phone sends text or an image to the PC, when all chunks arrive and pass checksum, then the PC displays the text or saves the received image.

---

### US-004 — Send Plain Text to PC
**Priority:** Must | **Linked:** FR-005, FR-007, FR-009, NFR-001  
As a phone user, I want to type or paste plain text and send it to my connected PC so that I can move notes, links, or snippets offline.

**Acceptance Criteria**
- Given an active PC connection and non-empty text input, when I tap "Send Text", then the UTF-8 payload is chunked, transmitted with live progress, and confirmed complete.
- Given empty/whitespace-only text, when I view the Send button, then sending is disabled or shows validation feedback.
- Given transmission succeeds, when complete, then a `sent` text record is persisted in local history.

---

### US-005 — Pick, Optionally Compress, and Send Image to PC
**Priority:** Must | **Linked:** FR-006, FR-007, FR-009, NFR-002, BR-004  
As a phone user, I want to pick an image, see its size (with a fast-BLE compression option), and send it to my PC with progress so that photos transfer reliably without stalling.

**Acceptance Criteria**
- Given an active PC connection, when I pick an image from my library, then I see a thumbnail preview, original dimensions/byte size, and toggle for "Compress for fast Bluetooth transfer".
- Given the prepared image exceeds 1 MB, when I tap Send, then a clear warning notes estimated BLE transfer time and asks to proceed or compress.
- Given transmission completes and passes checksum acknowledgement, when done, then the image is saved in app storage and recorded in Review history.

---

### US-006 — Receive Plain Text and Images from PC
**Priority:** Must | **Linked:** FR-008, FR-009, NFR-001, NFR-003  
As a phone user, I want incoming text and images from my PC to be reassembled, verified, and saved in the app so that I can inspect them anytime.

**Acceptance Criteria**
- Given the PC sends a valid text payload, when all frames arrive and checksum matches, then the text is saved to SQLite and surfaces as newly received.
- Given the PC sends a valid image payload, when all frames arrive and checksum matches, then the image bytes are written to `transfers/images/`, verified, and linked to a new SQLite record.
- Given a chunk is missing or checksum fails, when transfer ends, then the corrupted payload is rejected with an error notice and not saved as `completed`.

---

### US-007 — Browse, Filter, and Search Transferred Data (Review List)
**Priority:** Must | **Linked:** FR-010, FR-009  
As a phone user, I want to filter and search all sent and received text and images so that I can quickly find what I transferred.

**Acceptance Criteria**
- Given stored transfers exist, when I open the Review tab, then items appear newest-first showing direction (`Sent`/`Received`), type (`Text` snippet or `Image` thumbnail), peer name, size, timestamp, and status.
- Given I filter by `Received`, `Sent`, `Text`, or `Images`, or type in Search, when applied, then only matching items appear.

---

### US-008 — Inspect Plain Text & Images in Detail Review View
**Priority:** Must | **Linked:** FR-011  
As a phone user, I want to open any transferred item to read the full text (and copy it) or view the transferred image alongside its transfer metadata.

**Acceptance Criteria**
- Given I tap a `text` record, when Detail View opens, then I see the complete selectable text, a "Copy Text" button, peer name, byte size, checksum status, and timestamps.
- Given I tap an `image` record, when Detail View opens, then I see the rendered image preview, dimensions, file format, byte size, checksum status, and timestamps.

---

### US-009 — Export, Re-send, or Delete Reviewed Items
**Priority:** Should | **Linked:** FR-012, BR-003  
As a phone user, I want to export/save reviewed images or text, re-send an item to my PC, or delete old items to free space.

**Acceptance Criteria**
- Given I tap "Export / Share" on an image or text record, when triggered, then the OS share sheet opens with the text or image file.
- Given I tap "Delete" and confirm, when deleted, then both the SQLite row and any stored image file are removed from disk.

---

### US-010 — Optional Pre-Save Approval for Incoming PC Transfers
**Priority:** Should | **Linked:** FR-013, A-1  
As a phone user, I want an optional setting to approve or reject incoming transfers before keeping them so that unwanted transfers aren't stored automatically.

**Acceptance Criteria**
- Given "Require approval before saving" is enabled in Settings, when a PC transfer finishes arriving, then a preview card (`text` snippet or `image` thumbnail) lets me tap "Save" or "Discard".
- Given I tap "Discard", when discarded, then the temporary payload is deleted cleanly.
