# MVP Scope Definition

**Status:** Draft Updated (Pending Stakeholder Sign-Off)  
**Date:** 2026-12-08  
**Skill Applied:** `plan-mvp-scope-definition`

---

## 1. MVP Objective and Hypothesis

- **Objective:** Deliver a working cross-platform React Native app + matching PC peer for **PC ↔ Phone Bluetooth transfer of plain text and images**, with persistent in-app storage and a dedicated **Review** UI.
- **Hypothesis:** Focusing on plain text and compressed/size-aware images over BLE GATT (with checksum verification and inline text/image review) makes Bluetooth transfer reliable and fast enough for everyday PC-to-phone snippets and screenshots without Wi-Fi or cloud accounts.

---

## 2. Primary End-to-End MVP Journey

1. Launch phone app → grant Bluetooth permissions (`US-001`).
2. Scan & connect to PC peer (or enable Receive Mode if Peripheral architecture is chosen) (`US-002`, `US-003`).
3. **Send:** Type plain text (`US-004`) or pick an image with optional BLE compression (`US-005`) → send to PC with progress.
4. **Receive:** Receive text or image sent from PC → verify checksum & store locally (`US-006`).
5. **Review:** Open Review tab → filter (`All / Received / Sent / Text / Images`), search, read/copy text, or inspect received/sent images (`US-007`, `US-008`).

---

## 3. Scope Breakdown (MoSCoW)

### Must Have (MVP Core)
- `US-001` — Bluetooth readiness & OS permissions (`FR-001`, `FR-002`, `NFR-005`)
- `US-002` — Discover & connect to PC peer (`FR-003`, `FR-004`, `NFR-004`)
- `US-003` — Lightweight PC companion tool implementing shared GATT framing (`FR-014`)
- `US-004` — Send plain text (`FR-005`, `FR-007`, `FR-009`)
- `US-005` — Pick, optionally compress, and send image (`FR-006`, `FR-007`, `FR-009`, `BR-004`)
- `US-006` — Receive, reassemble, verify checksum & persist text/images (`FR-008`, `FR-009`, `NFR-001`, `NFR-003`)
- `US-007` & `US-008` — Review list + Detail text/image inspector (`FR-010`, `FR-011`)

### Should Have
- `US-009` — Export/Share to Photos/Files, Re-send, Delete (`FR-012`, `BR-003`)
- `US-010` — Optional "Accept / Reject before saving" review toggle (`FR-013`)

### Could Have Later
- Batch multi-image queue
- Auto-reconnect to last known PC
- Payload encryption (session key / ECDH)
- Optional local Wi-Fi upgrade when sending huge (>5 MB) original photos

### Out of Scope / Explicit Exclusions (Won't for MVP)
- Cloud sync, accounts, or internet relay
- Video, audio, or arbitrary large (>10 MB) files over BLE
- Classic Bluetooth SPP on iOS (Apple MFi restriction)

---

## 4. Critical Dependencies & Trade-Offs

- **Architecture Dependency (`OQ-A`):**
  - *Recommended Default:* **Phone = BLE Central (`react-native-ble-manager`) + Included PC BLE Peripheral companion** (avoids custom Swift/Kotlin GATT Server native code on the phone).
  - *Alternative:* **Phone = Custom BLE Peripheral Expo Module + Chrome Web Bluetooth on PC** (zero PC install, higher native mobile complexity).
- **Image Speed vs. Fidelity Trade-Off:** Raw camera photos (3–8 MB) over BLE take roughly 1–6+ minutes depending on MTU and device; providing a one-tap "Fast BLE Optimize" (e.g., max 1280px JPEG ~100–250 KB, ~3–20s) keeps UX snappy while still letting users choose Original with a warning.

---

## 5. Approval Status

- **Status:** Draft Updated — Pending sign-off on `OQ-A`–`OQ-C`.
