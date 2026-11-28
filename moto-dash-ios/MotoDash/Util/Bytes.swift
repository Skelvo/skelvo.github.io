import Foundation

// Petits utilitaires little-endian. Toutes les trames du TFT sont en little-endian.

extension Data {
    mutating func appendLE(_ v: UInt32) {
        append(contentsOf: [UInt8(v & 0xFF), UInt8((v >> 8) & 0xFF), UInt8((v >> 16) & 0xFF), UInt8((v >> 24) & 0xFF)])
    }

    mutating func appendLE(_ v: UInt16) {
        append(contentsOf: [UInt8(v & 0xFF), UInt8((v >> 8) & 0xFF)])
    }

    mutating func appendLE(_ v: Int32) { appendLE(UInt32(bitPattern: v)) }
    mutating func appendLE(_ v: Int16) { appendLE(UInt16(bitPattern: v)) }

    /// Lit un UInt32 little-endian à `offset` (relatif au début de la Data, même si c'est une tranche).
    func u32LE(at offset: Int) -> UInt32 {
        let b = startIndex + offset
        return UInt32(self[b]) | UInt32(self[b + 1]) << 8 | UInt32(self[b + 2]) << 16 | UInt32(self[b + 3]) << 24
    }

    func u16LE(at offset: Int) -> UInt16 {
        let b = startIndex + offset
        return UInt16(self[b]) | UInt16(self[b + 1]) << 8
    }

    func i32LE(at offset: Int) -> Int32 { Int32(bitPattern: u32LE(at: offset)) }

    var hexPreview: String {
        prefix(48).map { String(format: "%02x", $0) }.joined(separator: " ") + (count > 48 ? " …" : "")
    }

    /// Le contenu en texte UTF-8 si c'en est, sinon un aperçu hexadécimal.
    var textOrHex: String {
        if isEmpty { return "" }
        if let s = String(data: self, encoding: .utf8) { return s }
        return "<\(count) o> " + hexPreview
    }
}

func hex32(_ v: UInt32) -> String { "0x" + String(v, radix: 16) }
