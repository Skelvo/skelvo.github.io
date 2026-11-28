import Foundation
import Network

/// Une connexion TCP avec lecture « exactement N octets », utilisée pour les deux formats de trames.
final class Connection {
    let nw: NWConnection
    let port: UInt16
    let tag: String
    var heartbeatTimer: DispatchSourceTimer?
    private(set) var isClosed = false

    init(_ nw: NWConnection, port: UInt16, tag: String) {
        self.nw = nw
        self.port = port
        self.tag = tag
    }

    var id: ObjectIdentifier { ObjectIdentifier(self) }

    /// Lit exactement `count` octets ; `nil` si la connexion se ferme ou échoue avant.
    func readExactly(_ count: Int, _ done: @escaping (Data?) -> Void) {
        if count == 0 { done(Data()); return }
        nw.receive(minimumIncompleteLength: count, maximumLength: count) { data, _, _, error in
            if let data, data.count == count, error == nil {
                done(data)
            } else {
                done(nil)
            }
        }
    }

    func send(_ data: Data) {
        guard !isClosed else { return }
        nw.send(content: data, completion: .contentProcessed { [tag] error in
            if let error { log("[\(tag)] erreur d'envoi : \(error)") }
        })
    }

    func cancel() {
        guard !isClosed else { return }
        isClosed = true
        heartbeatTimer?.cancel()
        heartbeatTimer = nil
        nw.cancel()
    }
}
