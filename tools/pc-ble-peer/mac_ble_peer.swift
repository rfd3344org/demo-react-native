#!/usr/bin/env swift

import Foundation
import CoreBluetooth

let SERVICE_UUID = CBUUID(string: "7B520001-3B58-4D4B-9C43-6A2C4A010001")
let RX_CHAR_UUID = CBUUID(string: "7B520002-3B58-4D4B-9C43-6A2C4A010001")
let TX_CHAR_UUID = CBUUID(string: "7B520003-3B58-4D4B-9C43-6A2C4A010001")

let FRAME_MAGIC: UInt8 = 0xB7
let FRAME_HEADER_PART: UInt8 = 0x01
let FRAME_DATA_CHUNK: UInt8 = 0x02
let FRAME_END: UInt8 = 0x03
let FRAME_ACK: UInt8 = 0x04

let ACK_OK: UInt8 = 0x00
let ACK_CRC_ERR: UInt8 = 0x01

func crc32(_ data: Data) -> UInt32 {
    var crc: UInt32 = 0xFFFFFFFF
    for byte in data {
        crc ^= UInt32(byte)
        for _ in 0..<8 {
            crc = (crc & 1) != 0 ? (0xEDB88320 ^ (crc >> 1)) : (crc >> 1)
        }
    }
    return crc ^ 0xFFFFFFFF
}

func readUInt32BE(_ data: Data, offset: Int) -> UInt32 {
    return (UInt32(data[offset]) << 24)
        | (UInt32(data[offset + 1]) << 16)
        | (UInt32(data[offset + 2]) << 8)
        | UInt32(data[offset + 3])
}

func readUInt16BE(_ data: Data, offset: Int) -> UInt16 {
    return (UInt16(data[offset]) << 8) | UInt16(data[offset + 1])
}

func appendUInt32BE(_ data: inout Data, _ val: UInt32) {
    data.append(UInt8((val >> 24) & 0xFF))
    data.append(UInt8((val >> 16) & 0xFF))
    data.append(UInt8((val >> 8) & 0xFF))
    data.append(UInt8(val & 0xFF))
}

func appendUInt16BE(_ data: inout Data, _ val: UInt16) {
    data.append(UInt8((val >> 8) & 0xFF))
    data.append(UInt8(val & 0xFF))
}

struct TransferMeta: Codable {
    let transferId: String
    let payloadType: String
    let title: String
    let totalBytes: UInt32
    let totalChunks: UInt32
    let crc32: UInt32
    let mimeType: String?
    let width: Int?
    let height: Int?
}

final class IncomingSession {
    var tag: UInt32?
    var totalHeaderParts: Int = 0
    var headerParts: [Int: Data] = [:]
    var meta: TransferMeta?
    var chunks: [Int: Data] = [:]
    var bytesReceived: Int = 0
}

final class PcBlePeer: NSObject, CBPeripheralManagerDelegate {
    private var peripheralManager: CBPeripheralManager!
    private var rxChar: CBMutableCharacteristic!
    private var txChar: CBMutableCharacteristic!
    private var subscribedCentrals: [CBCentral] = []
    private var incoming = IncomingSession()
    private var outboundQueue: [Data] = []
    private let outputDir: URL

    override init() {
        let cwd = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
        self.outputDir = cwd.appendingPathComponent("pc-received", isDirectory: true)
        try? FileManager.default.createDirectory(at: outputDir, withIntermediateDirectories: true)
        super.init()
        self.peripheralManager = CBPeripheralManager(delegate: self, queue: DispatchQueue.main)
    }

    func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
        if peripheral.state == .poweredOn {
            rxChar = CBMutableCharacteristic(
                type: RX_CHAR_UUID,
                properties: [.write, .writeWithoutResponse],
                value: nil,
                permissions: [.writeable]
            )
            txChar = CBMutableCharacteristic(
                type: TX_CHAR_UUID,
                properties: [.notify],
                value: nil,
                permissions: [.readable]
            )
            let service = CBMutableService(type: SERVICE_UUID, primary: true)
            service.characteristics = [rxChar, txChar]
            peripheralManager.add(service)
        } else {
            print("[BLE] State changed: \(peripheral.state.rawValue)")
        }
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, didAdd service: CBService, error: Error?) {
        if let error = error {
            print("[BLE] Failed to add service: \(error)")
            return
        }
        let name = Host.current().localizedName ?? "Mac BLE Peer"
        peripheralManager.startAdvertising([
            CBAdvertisementDataServiceUUIDsKey: [SERVICE_UUID],
            CBAdvertisementDataLocalNameKey: name
        ])
        print("[BLE] Advertising as '\(name)' (Service \(SERVICE_UUID.uuidString))")
        print("[BLE] Commands:  text <message>  |  image <path>  |  quit")
        startStdinReader()
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, didSubscribeTo characteristic: CBCharacteristic) {
        if !subscribedCentrals.contains(where: { $0.identifier == central.identifier }) {
            subscribedCentrals.append(central)
        }
        print("\n[BLE] Phone connected & subscribed (max update len: \(central.maximumUpdateValueLength) bytes)")
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, didUnsubscribeFrom characteristic: CBCharacteristic) {
        subscribedCentrals.removeAll { $0.identifier == central.identifier }
        print("\n[BLE] Phone disconnected")
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, didReceiveWrite requests: [CBATTRequest]) {
        for req in requests {
            guard let data = req.value else { continue }
            handleIncomingPacket(data)
            peripheral.respond(to: req, withResult: .success)
        }
    }

    func peripheralManagerIsReady(toUpdateSubscribers peripheral: CBPeripheralManager) {
        drainOutboundQueue()
    }

    private func handleIncomingPacket(_ packet: Data) {
        guard packet.count >= 6, packet[0] == FRAME_MAGIC else { return }
        let type = packet[1]
        let tag = readUInt32BE(packet, offset: 2)

        if type == FRAME_ACK, packet.count >= 11 {
            let status = packet[6]
            print("[BLE] Phone ACK status=\(status == ACK_OK ? "OK" : "ERROR(\(status))")")
            return
        }

        if type == FRAME_HEADER_PART, packet.count >= 10 {
            let partIdx = Int(readUInt16BE(packet, offset: 6))
            let totalParts = Int(readUInt16BE(packet, offset: 8))
            if partIdx == 0 {
                incoming = IncomingSession()
                incoming.tag = tag
                incoming.totalHeaderParts = totalParts
            }
            incoming.headerParts[partIdx] = packet.subdata(in: 10..<packet.count)
            if incoming.headerParts.count == totalParts {
                var merged = Data()
                for i in 0..<totalParts {
                    if let part = incoming.headerParts[i] { merged.append(part) }
                }
                incoming.meta = try? JSONDecoder().decode(TransferMeta.self, from: merged)
                if let m = incoming.meta {
                    print("[BLE] Receiving \(m.payloadType) '\(m.title)' (\(m.totalBytes) bytes)...")
                }
            }
            return
        }

        if type == FRAME_DATA_CHUNK, packet.count >= 10 {
            let chunkIdx = Int(readUInt32BE(packet, offset: 6))
            let slice = packet.subdata(in: 10..<packet.count)
            if incoming.chunks[chunkIdx] == nil {
                incoming.chunks[chunkIdx] = slice
                incoming.bytesReceived += slice.count
            }
            return
        }

        if type == FRAME_END, packet.count >= 14 {
            guard let meta = incoming.meta else {
                sendAck(tag: tag, status: ACK_CRC_ERR, crc: 0)
                return
            }
            var assembled = Data()
            for i in 0..<Int(meta.totalChunks) {
                guard let chunk = incoming.chunks[i] else {
                    print("[BLE] Missing chunk \(i)")
                    sendAck(tag: tag, status: ACK_CRC_ERR, crc: 0)
                    return
                }
                assembled.append(chunk)
            }
            let actualCrc = crc32(assembled)
            guard actualCrc == meta.crc32, assembled.count == Int(meta.totalBytes) else {
                print("[BLE] CRC32 mismatch!")
                sendAck(tag: tag, status: ACK_CRC_ERR, crc: actualCrc)
                return
            }

            if meta.payloadType == "text", let text = String(data: assembled, encoding: .utf8) {
                print("\n--- RECEIVED TEXT (\(meta.totalBytes) B) ---")
                print(text)
                print("---------------------------------------")
            } else {
                let ext = meta.mimeType == "image/png" ? "png" : "jpg"
                let outFile = outputDir.appendingPathComponent("\(meta.transferId).\(ext)")
                try? assembled.write(to: outFile)
                print("\n[BLE] Saved received image to \(outFile.path)")
            }
            sendAck(tag: tag, status: ACK_OK, crc: actualCrc)
        }
    }

    private func sendAck(tag: UInt32, status: UInt8, crc: UInt32) {
        var frame = Data([FRAME_MAGIC, FRAME_ACK])
        appendUInt32BE(&frame, tag)
        frame.append(status)
        appendUInt32BE(&frame, crc)
        enqueueOutbound(frame)
    }

    func sendText(_ text: String) {
        guard let data = text.data(using: .utf8) else { return }
        let title = String(text.prefix(40))
        sendPayload(type: "text", title: title, bytes: data, mimeType: "text/plain")
    }

    func sendImage(atPath path: String) {
        let expanded = NSString(string: path).expandingTildeInPath
        let url = URL(fileURLWithPath: expanded)
        guard let data = try? Data(contentsOf: url) else {
            print("[ERR] Could not read file at \(expanded)")
            return
        }
        let mime = url.pathExtension.lowercased() == "png" ? "image/png" : "image/jpeg"
        sendPayload(type: "image", title: url.lastPathComponent, bytes: data, mimeType: mime)
    }

    private func sendPayload(type: String, title: String, bytes: Data, mimeType: String) {
        guard let central = subscribedCentrals.first else {
            print("[ERR] No connected phone subscribed yet.")
            return
        }
        let attLen = max(20, min(500, central.maximumUpdateValueLength))
        let maxChunk = max(10, attLen - 10)
        let transferId = "mac_\(Int(Date().timeIntervalSince1970 * 1000))"
        let tag = crc32(Data(transferId.utf8))
        let totalChunks = bytes.isEmpty ? 0 : Int(ceil(Double(bytes.count) / Double(maxChunk)))
        let sum = crc32(bytes)

        let meta = TransferMeta(
            transferId: transferId,
            payloadType: type,
            title: title,
            totalBytes: UInt32(bytes.count),
            totalChunks: UInt32(totalChunks),
            crc32: sum,
            mimeType: mimeType,
            width: nil,
            height: nil
        )
        guard let metaBytes = try? JSONEncoder().encode(meta) else { return }
        let headerParts = max(1, Int(ceil(Double(metaBytes.count) / Double(maxChunk))))
        for p in 0..<headerParts {
            let start = p * maxChunk
            let end = min(metaBytes.count, start + maxChunk)
            var frame = Data([FRAME_MAGIC, FRAME_HEADER_PART])
            appendUInt32BE(&frame, tag)
            appendUInt16BE(&frame, UInt16(p))
            appendUInt16BE(&frame, UInt16(headerParts))
            frame.append(metaBytes.subdata(in: start..<end))
            outboundQueue.append(frame)
        }
        for c in 0..<totalChunks {
            let start = c * maxChunk
            let end = min(bytes.count, start + maxChunk)
            var frame = Data([FRAME_MAGIC, FRAME_DATA_CHUNK])
            appendUInt32BE(&frame, tag)
            appendUInt32BE(&frame, UInt32(c))
            frame.append(bytes.subdata(in: start..<end))
            outboundQueue.append(frame)
        }
        var endFrame = Data([FRAME_MAGIC, FRAME_END])
        appendUInt32BE(&endFrame, tag)
        appendUInt32BE(&endFrame, sum)
        appendUInt32BE(&endFrame, UInt32(bytes.count))
        outboundQueue.append(endFrame)

        print("[BLE] Sending \(type) '\(title)' (\(bytes.count) B, \(totalChunks) chunks)...")
        drainOutboundQueue()
    }

    private func enqueueOutbound(_ data: Data) {
        outboundQueue.append(data)
        drainOutboundQueue()
    }

    private func drainOutboundQueue() {
        while !outboundQueue.isEmpty {
            let frame = outboundQueue[0]
            let ok = peripheralManager.updateValue(frame, for: txChar, onSubscribedCentrals: nil)
            if !ok {
                return // Wait for peripheralManagerIsReady(toUpdateSubscribers:)
            }
            outboundQueue.removeFirst()
        }
    }

    private func startStdinReader() {
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            while let line = readLine(strippingNewline: true) {
                let trimmed = line.trimmingCharacters(in: .whitespaces)
                if trimmed == "quit" || trimmed == "exit" {
                    exit(0)
                } else if trimmed.hasPrefix("text ") {
                    let msg = String(trimmed.dropFirst(5))
                    DispatchQueue.main.async { self?.sendText(msg) }
                } else if trimmed.hasPrefix("image ") {
                    let path = String(trimmed.dropFirst(6)).trimmingCharacters(in: .whitespaces)
                    DispatchQueue.main.async { self?.sendImage(atPath: path) }
                } else if !trimmed.isEmpty {
                    print("Usage: text <message> | image <file_path> | quit")
                }
            }
        }
    }
}

let peer = PcBlePeer()
RunLoop.main.run()
