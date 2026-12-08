# Project Overview

**Status:** Draft Updated (Pending Stakeholder Sign-Off)  
**Date:** 2026-12-08  
**Skill Applied:** `plan-project-discovery`

---

## 1. Project Summary

Build a cross-platform React Native mobile application that exchanges **plain text** and **images** between a **PC and a phone over Bluetooth**, allowing the phone user to **send** text/images to the PC, **receive** text/images from the PC, and **review** transferred items inside the app.

---

## 2. Problem Statement and Opportunity

Users often want to move snippets of text (links, notes, JSON, credentials/tokens) or images (screenshots, photos) directly between their computer and phone over Bluetooth without cloud drives, messaging apps, cables, or shared Wi-Fi. A dedicated Bluetooth transfer + in-app review app keeps transfers offline, immediate, and persistently inspectable on the phone.

---

## 3. Objectives and Success Measures

| ID | Objective | Success Measure (Observable Target) |
| --- | --- | --- |
| OBJ-1 | Connect phone and PC reliably over Bluetooth | User can discover, pair/connect between the phone app and PC on physical iOS/Android hardware. |
| OBJ-2 | Send plain text and images from phone to PC | User can compose text or pick an image on the phone and complete chunked transfer with progress and checksum verification. |
| OBJ-3 | Receive and review plain text and images on phone | Incoming text and images from the PC are reassembled, saved locally, and viewable (text reader + image viewer + metadata) in the Review tab across restarts. |
| OBJ-4 | Handle BLE bandwidth & OS constraints gracefully | Clear permission prompts, optional image compression for fast BLE transfer, disconnect recovery, and size warnings. |

---

## 4. Target Users and Stakeholders

- **Primary User:** Individual moving plain text and images offline between their PC (macOS/Windows/Linux) and mobile phone (iOS/Android).
- **PC Peer Side:** Desktop/laptop running either a lightweight companion script/CLI (when phone is BLE Central) or Web Bluetooth / BLE Central client (when phone is BLE Peripheral) — see [feasibility-analysis.md](./feasibility-analysis.md).
- **Project Stakeholder / Owner:** User approving scope and architectural direction.

---

## 5. High-Level User Needs & Workflows

1. **Permissions & Readiness:** User grants Bluetooth/nearby permissions and checks adapter status.
2. **Connect Phone & PC:** Phone connects to the PC peer (or becomes discoverable for the PC).
3. **Send Text or Image:** User types/pastes plain text or picks an image (with optional resize/compression for BLE speed), sends it, and tracks progress.
4. **Receive from PC:** App receives chunked text or image payloads from the PC, validates checksum, and persists locally.
5. **Review Data In-App:** User browses Sent & Received history, views full plain text (with copy action) or renders received/sent images inline, checks metadata, and exports or deletes items.

---

## 6. Scope Boundaries

### In Scope
- Cross-platform React Native app (Expo Development Build, TypeScript)
- Bluetooth readiness, runtime permissions, scan/connect lifecycle
- Chunked BLE framing with CRC32/SHA-256 verification for **plain text (UTF-8)** and **images (JPEG/PNG/WebP)**
- Optional client-side image compression/resize before BLE send to keep transfer times practical
- Local persistent storage (`SQLite` + private app filesystem for image files)
- **Review** tab: filter (`All / Received / Sent`, `Text / Images`), search, inline text & image preview, copy text, OS share/export, re-send, delete
- Lightweight PC-side reference companion tool (or Web Bluetooth page) required to verify end-to-end PC ↔ phone transfers

### Out of Scope (For Initial Release)
- Cloud sync, user accounts, or internet transfer
- Video, audio, or arbitrary large multi-dozen-MB archive transfers over BLE
- Background OS-killed silent image transfers
- Classic Bluetooth SPP on iOS (blocked by Apple MFi)

---

## 7. Constraints & Assumptions

### Confirmed Decisions
- **Peer Topology:** **PC ↔ Phone** over Bluetooth.
- **Payloads:** **Plain text** and **images**.

### Working Assumptions (Defaulted Pending Confirmation)
- **A-1 (Review Behavior):** Incoming items auto-save to local storage for review in the Review tab, with an optional Settings toggle for "Require Accept/Reject before saving".
- **A-2 (Platforms & Framework):** **Expo Development Build** targeting both **iOS and Android** (Android testable locally right away; local iOS native builds require installing CocoaPods `pod` or using EAS Build).
- **A-3 (BLE Role Split):** Recommended default is **Phone = BLE Central (`react-native-ble-manager`) + included lightweight PC BLE Peripheral companion**, unless browser-only Web Bluetooth on PC (Phone = BLE Peripheral) is preferred.

---

## 8. Remaining Open Questions

1. **OQ-A (PC Side Setup):** Should the PC side use a small included **PC companion script/app** (lets the phone use standard BLE Central with zero custom Swift/Kotlin native modules), OR must the PC work from a **browser (Chrome Web Bluetooth)** with zero install on the PC (requires custom Swift/Kotlin BLE Peripheral module on the phone)?
2. **OQ-B (Image Size Handling):** Should we offer automatic image compression (e.g., max 1280px / JPEG 80% for ~5–15s BLE transfer) alongside an "Original quality" option with a duration warning?
3. **OQ-C (Platform Priority):** Target **both iOS and Android** from day one, or **Android first** while `pod` isn't installed locally?

---

## 9. Approval Status

- **Status:** Draft Updated — Ready for final sign-off on `OQ-A`–`OQ-C`.
