import Foundation

/// Trame du plan de contrôle (port 10922 et sonde 10930).
///
/// En-tête de 16 octets, little-endian :
///   0  cmd       UInt32
///   4  totalLen  UInt32  = 16 + taille du contenu
///   8  magic     UInt32  = cmd XOR totalLen (contrôle d'intégrité)
///   12 réservé   UInt32  = 0
/// puis le contenu (souvent du JSON).
struct PxcFrame {
    static let headerSize = 16

    let cmd: UInt32
    let payload: Data

    init(_ cmd: UInt32, _ payload: Data = Data()) {
        self.cmd = cmd
        self.payload = payload
    }

    init(_ cmd: UInt32, json: [String: Any]) {
        let data = (try? JSONSerialization.data(withJSONObject: json, options: [])) ?? Data()
        self.init(cmd, data)
    }

    func encoded() -> Data {
        let total = UInt32(PxcFrame.headerSize + payload.count)
        var d = Data(capacity: Int(total))
        d.appendLE(cmd)
        d.appendLE(total)
        d.appendLE(cmd ^ total)
        d.appendLE(UInt32(0))
        d.append(payload)
        return d
    }

    enum HeaderError: Error, CustomStringConvertible {
        case badMagic(cmd: UInt32, total: UInt32, magic: UInt32)
        case badLength(UInt32)

        var description: String {
            switch self {
            case let .badMagic(cmd, total, magic):
                return "magic invalide cmd=\(hex32(cmd)) len=\(total) magic=\(hex32(magic))"
            case let .badLength(l):
                return "longueur invalide \(l)"
            }
        }
    }

    /// Décode l'en-tête ; renvoie la commande et la taille du contenu qui suit.
    static func parseHeader(_ h: Data) throws -> (cmd: UInt32, payloadLength: Int) {
        let cmd = h.u32LE(at: 0)
        let total = h.u32LE(at: 4)
        let magic = h.u32LE(at: 8)
        guard cmd ^ total == magic else { throw HeaderError.badMagic(cmd: cmd, total: total, magic: magic) }
        guard total >= UInt32(headerSize), total < 4_000_000 else { throw HeaderError.badLength(total) }
        return (cmd, Int(total) - headerSize)
    }
}

/// Commandes du plan de contrôle connues. Convention du protocole : la réponse à `cmd` est `cmd + 1`.
enum Cmd {
    static let channelCarCtrl: UInt32   = 0x10000      // la moto choisit le canal CAR_CTRL → 0x10001
    static let channelCarData: UInt32   = 0x20000      // la moto choisit le canal CAR_DATA → 0x20001
    static let clientInfo: UInt32       = 0x10010      // infos de la moto (JSON) → 0x10011 avec nos infos
    static let clientInfoReply: UInt32  = 0x10011
    static let mediaFeatureCfg: UInt32  = 0x10020
    static let otaFtpInfo: UInt32       = 0x103a0      // on se contente d'acquitter, on n'y touche jamais
    static let checkSn: UInt32          = 0x103e0      // → 0x103e1 puis 0x201c0
    static let checkSnAck: UInt32       = 0x103e1
    static let checkSnResult: UInt32    = 0x201c0      // la moto acquitte avec 0x201c1
    static let querySpeed: UInt32       = 0x10690      // → 0x10691
    static let logReport: UInt32        = 0x10780
    static let screenTouch: UInt32      = 0x30040
    static let heartbeat: UInt32        = 0x70000000   // dans les deux sens → 0x70000001
    static let heartbeatAck: UInt32     = 0x70000001
    static let probe: UInt32            = 0x70000010   // téléphone → moto:10930
    static let probeAck: UInt32         = 0x70000011   // {"status":true}

    static func name(_ c: UInt32) -> String {
        switch c {
        case channelCarCtrl: return "CHANNEL_CAR_CTRL"
        case channelCarData: return "CHANNEL_CAR_DATA"
        case clientInfo: return "CLIENT_INFO"
        case mediaFeatureCfg: return "MEDIA_FEATURE_CFG"
        case otaFtpInfo: return "OTA_FTP_INFO"
        case checkSn: return "CHECK_SN"
        case checkSnResult + 1: return "CHECK_SN_RESULT_ACK"
        case querySpeed: return "QUERY_SPEED"
        case logReport: return "LOG_REPORT"
        case screenTouch: return "SCREEN_TOUCH"
        case heartbeat: return "HEARTBEAT"
        case heartbeatAck: return "HEARTBEAT_ACK"
        case probeAck: return "PROBE_ACK"
        default: return "?"
        }
    }
}

/// Requêtes du plan média (ports 10921 et 10920). En-tête de 8 octets, little-endian :
///   0 cmdType Int16 | 2 cmdLen UInt16 | 4 token Int32, puis le corps.
enum MediaCmd {
    static let configCapture: Int = 16          // → 17
    static let touch: Int = 32
    static let getVersion: Int = 48             // → 49
    static let heartbeat: Int = 64              // → 65
    static let configCaptureExtend: Int = 96    // → 97 {"state":0}
    static let dataStart: Int = 112             // → 113, démarre la vidéo
    static let dataNext: Int = 114              // la moto réclame une image (port 10920)
    static let startH264: Int = 128             // → 129

    static func header(_ cmdType: Int, length: Int, token: Int32 = 0) -> Data {
        var d = Data(capacity: 8)
        d.appendLE(Int16(truncatingIfNeeded: cmdType))
        d.appendLE(UInt16(truncatingIfNeeded: length))
        d.appendLE(token)
        return d
    }

    static func reply(_ cmdType: Int, _ body: Data = Data()) -> Data {
        var d = header(cmdType, length: body.count)
        d.append(body)
        return d
    }
}
