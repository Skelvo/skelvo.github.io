import Foundation
import Security

/// Clé RSA 1024 bits générée en mémoire au lancement de l'appli.
///
/// Dans sa réponse CLIENT_INFO, le téléphone envoie :
///  - `pubkey`        : sa clé publique au format X.509 (SubjectPublicKeyInfo DER) en base64 ;
///  - `encryptedHUID` : l'identifiant de la moto (HUID) « chiffré avec la clé privée », c'est-à-dire
///                      une signature RSA PKCS#1 v1.5 brute (sans DigestInfo), en base64.
/// La moto vérifie avec la clé publique.
final class RsaIdentity {
    static let shared = RsaIdentity()

    private let privateKey: SecKey?
    let publicKeyBase64: String

    private init() {
        let attrs: [String: Any] = [
            kSecAttrKeyType as String: kSecAttrKeyTypeRSA,
            kSecAttrKeySizeInBits as String: 1024,
        ]
        var error: Unmanaged<CFError>?
        guard let priv = SecKeyCreateRandomKey(attrs as CFDictionary, &error),
              let pub = SecKeyCopyPublicKey(priv),
              let pkcs1 = SecKeyCopyExternalRepresentation(pub, &error) as Data? else {
            privateKey = nil
            publicKeyBase64 = ""
            log("[rsa] échec de génération de clé : \(String(describing: error?.takeRetainedValue()))")
            return
        }
        privateKey = priv
        publicKeyBase64 = RsaIdentity.wrapInSpki(pkcs1).base64EncodedString()
    }

    /// Signature PKCS#1 v1.5 « brute » : équivalent de Java `RSA/ECB/PKCS1Padding` en mode
    /// chiffrement avec une clé privée.
    func signHuid(_ huid: String) -> String {
        guard let key = privateKey else { return "" }
        var error: Unmanaged<CFError>?
        guard let sig = SecKeyCreateSignature(key, .rsaSignatureDigestPKCS1v15Raw,
                                              Data(huid.utf8) as CFData, &error) as Data? else {
            log("[rsa] échec de signature : \(String(describing: error?.takeRetainedValue()))")
            return ""
        }
        return sig.base64EncodedString()
    }

    // iOS exporte la clé publique en PKCS#1 (RSAPublicKey) ; on l'enveloppe en X.509 SubjectPublicKeyInfo.
    private static func wrapInSpki(_ pkcs1: Data) -> Data {
        let algorithmId: [UInt8] = [0x30, 0x0D, 0x06, 0x09, 0x2A, 0x86, 0x48, 0x86, 0xF7, 0x0D, 0x01, 0x01, 0x01, 0x05, 0x00]
        var bitString: [UInt8] = [0x03] + derLength(pkcs1.count + 1) + [0x00]
        bitString.append(contentsOf: pkcs1)
        var out: [UInt8] = [0x30] + derLength(algorithmId.count + bitString.count)
        out.append(contentsOf: algorithmId)
        out.append(contentsOf: bitString)
        return Data(out)
    }

    private static func derLength(_ n: Int) -> [UInt8] {
        if n < 0x80 { return [UInt8(n)] }
        var bytes: [UInt8] = []
        var v = n
        while v > 0 {
            bytes.insert(UInt8(v & 0xFF), at: 0)
            v >>= 8
        }
        return [0x80 | UInt8(bytes.count)] + bytes
    }
}
