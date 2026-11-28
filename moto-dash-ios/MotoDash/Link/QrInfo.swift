import Foundation

/// Contenu du QR code affiché par le TFT. C'est une URL dont la requête porte les paramètres, par ex. :
///   http://…/_sdk?modelid=37426&sn=xxxx&action=9&ssid=XXXX&pwd=XXXX&auth=wpa2-psk&mac=…&name=XXXX
/// `sn` change à chaque affichage et ne sert pas. `ssid` / `pwd` sont stables.
struct QrInfo: Equatable {
    let raw: String
    let ssid: String
    let password: String
    let auth: String?
    let name: String?
    let modelId: String?
    let action: Int

    var supportsAp: Bool { action & 0b11 != 0 }
    var supportsP2p: Bool { action & 0b1000 != 0 }

    static func parse(_ raw: String) -> QrInfo? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let comps = URLComponents(string: trimmed), let items = comps.queryItems else { return nil }
        func value(_ key: String) -> String? {
            items.first { $0.name.lowercased() == key }?.value
        }
        guard let ssid = value("ssid"), let pwd = value("pwd") else { return nil }
        return QrInfo(
            raw: trimmed,
            ssid: ssid,
            password: pwd,
            auth: value("auth"),
            name: value("name"),
            modelId: value("modelid"),
            action: Int(value("action") ?? "") ?? 0
        )
    }
}
