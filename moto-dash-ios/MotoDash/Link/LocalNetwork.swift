import Foundation
import Darwin

/// Adresse IPv4 de l'iPhone sur le Wi-Fi (en0) et adresse supposée de la moto.
/// Le réseau de la moto n'a pas de route par défaut exploitable : la moto est l'hôte « .1 » du sous-réseau
/// (ex. 192.168.0.1 en mode point d'accès, 192.168.49.1 en Wi-Fi Direct).
struct WifiAddress {
    let ip: String
    let prefixLength: Int
    let gateway: String

    static func current() -> WifiAddress? {
        var ifaddrPtr: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&ifaddrPtr) == 0, let first = ifaddrPtr else { return nil }
        defer { freeifaddrs(ifaddrPtr) }

        var ptr: UnsafeMutablePointer<ifaddrs>? = first
        while let ifa = ptr {
            defer { ptr = ifa.pointee.ifa_next }
            let name = String(cString: ifa.pointee.ifa_name)
            guard name == "en0",
                  let addr = ifa.pointee.ifa_addr, addr.pointee.sa_family == UInt8(AF_INET),
                  let mask = ifa.pointee.ifa_netmask else { continue }

            let ipBE = addr.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { $0.pointee.sin_addr.s_addr }
            let maskBE = mask.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { $0.pointee.sin_addr.s_addr }
            let ipHost = UInt32(bigEndian: ipBE)
            let maskHost = UInt32(bigEndian: maskBE)
            let gwHost = (ipHost & maskHost) | 1
            guard gwHost != ipHost else { continue }
            return WifiAddress(ip: dotted(ipHost), prefixLength: maskHost.nonzeroBitCount, gateway: dotted(gwHost))
        }
        return nil
    }

    private static func dotted(_ v: UInt32) -> String {
        "\((v >> 24) & 0xFF).\((v >> 16) & 0xFF).\((v >> 8) & 0xFF).\(v & 0xFF)"
    }
}
