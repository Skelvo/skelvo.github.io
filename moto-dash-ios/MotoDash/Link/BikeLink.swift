import Foundation
import Network
import UIKit

/// Le lien avec le TFT. Résumé du protocole (détails dans docs/PROTOCOLE.md) :
///
///  1. L'iPhone est sur le Wi-Fi de la moto ; la moto est l'hôte « .1 ».
///  2. L'iPhone ouvre des serveurs TCP sur 10920 (données vidéo), 10921 (contrôle vidéo), 10922 (contrôle).
///  3. Il se présente une fois à la moto sur moto:10930 (« sonde »), puis ferme.
///  4. La moto se connecte EN RETOUR sur nos ports et mène la poignée de main.
///  5. Elle réclame ensuite les images une par une sur 10920.
///
/// Toute la logique tourne sur une seule file série (`queue`), donc pas de verrou.
final class BikeLink: ObservableObject {
    enum State: Equatable {
        case idle
        case noWifi
        case listening
        case probing(attempt: Int)
        case waitingForBike
        case handshaking
        case streaming
        case failed(String)

        var label: String {
            switch self {
            case .idle: return "Arrêté"
            case .noWifi: return "Pas de Wi-Fi : rejoins d'abord le réseau de la moto"
            case .listening: return "Ouverture des ports…"
            case .probing(let n): return "Recherche de la moto (essai \(n))…"
            case .waitingForBike: return "Moto trouvée, elle se connecte…"
            case .handshaking: return "Poignée de main en cours…"
            case .streaming: return "Image envoyée au TFT"
            case .failed(let why): return "Échec : \(why)"
            }
        }
    }

    // Ports fixes du protocole.
    static let portData: UInt16 = 10920
    static let portMediaCtrl: UInt16 = 10921
    static let portControl: UInt16 = 10922
    static let portProbe: UInt16 = 10930

    /// Identité présentée à la moto. Ce sont les valeurs de l'appli officielle Android, vérifiées sur
    /// moto par OpenCFLink : la moto ne connaît pas d'autre client, on se présente donc pareil.
    static let presentedPackage = "com.cfmoto.cfmotointernational"
    static let presentedOs = "Android"

    @Published private(set) var state: State = .idle
    @Published private(set) var framesSent = 0
    @Published private(set) var bikeName = ""
    @Published private(set) var canvasLabel = ""

    var quality: VideoQuality = .low
    var message = "Salut Axoo"

    private let queue = DispatchQueue(label: "motodash.link")
    private var running = false
    private var listeners: [UInt16: NWListener] = [:]
    private var readyPorts = Set<UInt16>()
    private var connections: [ObjectIdentifier: Connection] = [:]
    private var gateway: String?
    private var probeInFlight = false
    private var probeAccepted = false
    private var probeAttempts = 0
    private let maxProbeAttempts = 40          // ~2 min, puis on abandonne pour ne pas vider la batterie
    private let phoneUuid = UUID().uuidString
    private var lastBikeHeartbeat = Date.distantPast
    private var unknownCounts: [UInt32: Int] = [:]

    // Vidéo
    private var canvasWidth = 720
    private var canvasHeight = 704
    private var encoder: TestPatternEncoder?
    private var frameQueue: [Data] = []
    private var awaitingKeyframe = true
    private var pendingPull: Connection?
    private var sentCount = 0
    private var resyncs = 0

    // MARK: - Démarrage / arrêt

    func start() {
        queue.async { self.startOnQueue() }
    }

    func stop() {
        queue.async {
            log("[lien] arrêt demandé")
            self.teardown()
            self.setState(.idle)
        }
    }

    private func startOnQueue() {
        guard !running else { return }
        guard let wifi = WifiAddress.current() else {
            log("[réseau] aucune adresse IPv4 sur le Wi-Fi (en0). Rejoins le réseau de la moto dans Réglages → Wi-Fi.")
            setState(.noWifi)
            return
        }
        running = true
        probeAccepted = false
        probeAttempts = 0
        gateway = wifi.gateway
        sentCount = 0
        publish { $0.framesSent = 0 }
        log("[réseau] iPhone \(wifi.ip)/\(wifi.prefixLength) → moto supposée en \(wifi.gateway)")
        setState(.listening)
        for port in [Self.portData, Self.portMediaCtrl, Self.portControl] {
            openListener(port)
        }
    }

    private func teardown() {
        running = false
        probeInFlight = false
        listeners.values.forEach { $0.cancel() }
        listeners.removeAll()
        readyPorts.removeAll()
        connections.values.forEach { $0.cancel() }
        connections.removeAll()
        stopVideo()
    }

    // MARK: - Serveurs TCP

    private func openListener(_ port: UInt16) {
        let params = NWParameters.tcp
        params.requiredInterfaceType = .wifi
        params.allowLocalEndpointReuse = true
        guard let nwPort = NWEndpoint.Port(rawValue: port),
              let listener = try? NWListener(using: params, on: nwPort) else {
            log("[:\(port)] impossible d'ouvrir le port")
            fail("port \(port) indisponible")
            return
        }
        listener.stateUpdateHandler = { [weak self] st in self?.listenerStateChanged(port, st) }
        listener.newConnectionHandler = { [weak self] c in self?.accept(c, port: port) }
        listener.start(queue: queue)
        listeners[port] = listener
    }

    private func listenerStateChanged(_ port: UInt16, _ st: NWListener.State) {
        switch st {
        case .ready:
            readyPorts.insert(port)
            log("[:\(port)] en écoute")
            if readyPorts.count == 3 { probe() }
        case .failed(let error):
            log("[:\(port)] écoute impossible : \(error)")
            fail("écoute \(port) : \(error.localizedDescription)")
        case .waiting(let error):
            log("[:\(port)] en attente : \(error) (autorise « Réseau local » dans Réglages → MotoDash)")
        default:
            break
        }
    }

    private func accept(_ nw: NWConnection, port: UInt16) {
        let conn = Connection(nw, port: port, tag: ":\(port)")
        connections[conn.id] = conn
        log("[:\(port)] <<< la moto se connecte depuis \(nw.endpoint)")
        nw.stateUpdateHandler = { [weak self, weak conn] st in
            guard let self, let conn else { return }
            switch st {
            case .ready:
                if port == Self.portControl {
                    self.setState(.handshaking)
                    self.startControlHeartbeat(conn)
                    self.readControl(conn)
                } else {
                    self.readMedia(conn)
                }
            case .failed(let error):
                log("[\(conn.tag)] connexion en échec : \(error)")
                self.closed(conn)
            case .cancelled:
                self.closed(conn)
            default:
                break
            }
        }
        nw.start(queue: queue)
    }

    private func closed(_ conn: Connection) {
        guard connections.removeValue(forKey: conn.id) != nil else { return }
        conn.cancel()
        log("[\(conn.tag)] fermée")
        if pendingPull === conn { pendingPull = nil }
        guard running else { return }

        let controlLeft = connections.values.contains { $0.port == Self.portControl }
        if conn.port == Self.portControl && !controlLeft {
            // La moto a coupé (contact coupé, délai dépassé…) : on repart à zéro et on la recherche.
            log("[lien] la moto a fermé la session → nouvelle recherche dans 3 s")
            connections.values.forEach { $0.cancel() }
            connections.removeAll()
            stopVideo()
            probeAccepted = false
            probeAttempts = 0
            queue.asyncAfter(deadline: .now() + 3) { [weak self] in self?.probe() }
        }
    }

    // MARK: - Sonde (moto:10930)

    private func probe() {
        guard running, !probeAccepted, !probeInFlight, let gw = gateway else { return }
        probeAttempts += 1
        if probeAttempts > maxProbeAttempts {
            log("[sonde] pas de réponse après \(maxProbeAttempts) essais, abandon")
            teardown()
            setState(.failed("moto introuvable"))
            return
        }
        probeInFlight = true
        setState(.probing(attempt: probeAttempts))

        let params = NWParameters.tcp
        params.requiredInterfaceType = .wifi
        let nw = NWConnection(host: NWEndpoint.Host(gw), port: NWEndpoint.Port(rawValue: Self.portProbe)!, using: params)
        let conn = Connection(nw, port: Self.portProbe, tag: "sonde")
        var finished = false

        let finish: (Bool) -> Void = { [weak self] accepted in
            guard let self, !finished else { return }
            finished = true
            conn.cancel()
            self.probeInFlight = false
            guard self.running else { return }
            if accepted {
                self.probeAccepted = true
                self.setState(.waitingForBike)
                // Si la moto ne se connecte pas en retour, on recommence.
                self.queue.asyncAfter(deadline: .now() + 10) { [weak self] in
                    guard let self, self.running else { return }
                    if !self.connections.values.contains(where: { $0.port == Self.portControl }) {
                        log("[sonde] la moto n'est pas revenue vers nous en 10 s, nouvel essai")
                        self.probeAccepted = false
                        self.probe()
                    }
                }
            } else {
                self.queue.asyncAfter(deadline: .now() + 3) { [weak self] in self?.probe() }
            }
        }

        nw.stateUpdateHandler = { [weak self] st in
            guard let self else { return }
            switch st {
            case .ready:
                let hello: [String: Any] = ["phoneType": Self.presentedOs, "packageName": Self.presentedPackage]
                log("[sonde] → \(gw):\(Self.portProbe) PROBE \(hex32(Cmd.probe))")
                conn.send(PxcFrame(Cmd.probe, json: hello).encoded())
                self.readOneControlFrame(conn) { frame in
                    guard let frame else {
                        log("[sonde] la moto a fermé sans répondre")
                        finish(false)
                        return
                    }
                    let body = frame.payload.textOrHex
                    log("[sonde] ← \(hex32(frame.cmd)) \(body)")
                    if frame.cmd == Cmd.probeAck && body.contains("true") {
                        log("[sonde] *** acceptée : la moto va se connecter à nos ports ***")
                        finish(true)
                    } else {
                        log("[sonde] refusée")
                        finish(false)
                    }
                }
            case .failed(let error), .waiting(let error):
                log("[sonde] \(gw):\(Self.portProbe) injoignable : \(error)")
                finish(false)
            default:
                break
            }
        }
        nw.start(queue: queue)
        queue.asyncAfter(deadline: .now() + 5) {
            if !finished { log("[sonde] délai dépassé") }
            finish(false)
        }
    }

    // MARK: - Plan de contrôle (10922)

    private func readOneControlFrame(_ conn: Connection, _ done: @escaping (PxcFrame?) -> Void) {
        conn.readExactly(PxcFrame.headerSize) { header in
            guard let header else { done(nil); return }
            do {
                let (cmd, length) = try PxcFrame.parseHeader(header)
                conn.readExactly(length) { payload in
                    guard let payload else { done(nil); return }
                    done(PxcFrame(cmd, payload))
                }
            } catch {
                log("[\(conn.tag)] trame illisible : \(error)")
                done(nil)
            }
        }
    }

    private func readControl(_ conn: Connection) {
        readOneControlFrame(conn) { [weak self] frame in
            guard let self else { return }
            guard let frame else {
                self.closed(conn)
                return
            }
            self.handleControl(frame, on: conn)
            self.readControl(conn)
        }
    }

    private func handleControl(_ f: PxcFrame, on conn: Connection) {
        let tag = conn.tag
        switch f.cmd {
        case Cmd.channelCarCtrl, Cmd.channelCarData:
            log("[\(tag)] la moto ouvre le canal \(Cmd.name(f.cmd)) → \(hex32(f.cmd + 1))")
            conn.send(PxcFrame(f.cmd + 1).encoded())

        case Cmd.clientInfo:
            onClientInfo(f, conn)

        case Cmd.querySpeed:
            log("[\(tag)] QUERY_SPEED \(f.payload.textOrHex) → \(hex32(f.cmd + 1))")
            conn.send(PxcFrame(f.cmd + 1).encoded())

        case Cmd.checkSn:
            log("[\(tag)] CHECK_SN \(f.payload.textOrHex)")
            let sn = (jsonObject(f.payload)?["sn"] as? String) ?? ""
            conn.send(PxcFrame(Cmd.checkSnAck).encoded())
            let result: [String: Any] = ["isOk": true, "errCode": 0, "errMsg": "", "id": sn, "client_set": "easy_conn"]
            log("[\(tag)] → CHECK_SN_RESULT \(result)")
            conn.send(PxcFrame(Cmd.checkSnResult, json: result).encoded())

        case Cmd.heartbeat:
            lastBikeHeartbeat = Date()
            conn.send(PxcFrame(Cmd.heartbeatAck).encoded())

        case Cmd.heartbeatAck, Cmd.checkSnResult + 1:
            break

        default:
            // Le TFT de la 800NK envoie une rafale de notifications après CHECK_SN et n'ouvre la vidéo
            // que si on acquitte chacune. Règle du protocole : réponse = cmd + 1, vide.
            let n = (unknownCounts[f.cmd] ?? 0) + 1
            unknownCounts[f.cmd] = n
            if n <= 3 || n % 50 == 0 {
                let body = f.cmd == Cmd.otaFtpInfo ? "<masqué>" : f.payload.textOrHex
                log("[\(tag)] \(hex32(f.cmd)) \(Cmd.name(f.cmd)) (x\(n)) \(body) → ack \(hex32(f.cmd + 1))")
            }
            conn.send(PxcFrame(f.cmd + 1).encoded())
        }
    }

    private func onClientInfo(_ f: PxcFrame, _ conn: Connection) {
        let info = jsonObject(f.payload) ?? [:]
        log("[\(conn.tag)] *** CLIENT_INFO de la moto *** \(f.payload.textOrHex)")
        let huid = (info["HUID"] as? String) ?? (info["huid"] as? String) ?? ""
        let name = (info["HUName"] as? String) ?? ""
        let sdk = (info["sdkVersion"] as? String) ?? ""
        let newGen = !sdk.isEmpty && !sdk.hasPrefix("0.")
        publish { $0.bikeName = [name, info["version_name"] as? String].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ") }

        var reply: [String: Any] = [
            "pxcVersion": "1.0.2",
            "phoneUUID": phoneUuid,
            "phoneBrand": "Apple",
            "phoneModel": Self.deviceModel(),
            "phoneOsVersion": "35",
            "phoneOs": Self.presentedOs,
            "package": Self.presentedPackage,
            "versionCode": 126,
            "token": 0,
            "pubkey": RsaIdentity.shared.publicKeyBase64,
            "encryptedHUID": huid.isEmpty ? "" : RsaIdentity.shared.signHuid(huid),
            "bluetoothName": "MotoDash",
            "supportH264IFrame": true,
            "supportFunction": newGen ? 128 : 0,
            "appVersionFingerPrint": "motodash-ios",
        ]
        if newGen { reply["supportScreenTouch"] = true }
        log("[\(conn.tag)] HUID=\(huid.isEmpty ? "?" : huid) sdk=\(sdk) → CLIENT_INFO (supportFunction=\(newGen ? 128 : 0))")
        conn.send(PxcFrame(Cmd.clientInfoReply, json: reply).encoded())
    }

    /// Battement de cœur côté téléphone : certains TFT n'en envoient jamais et coupent après ~7 s de
    /// silence. On en envoie un toutes les 2 s tant que la moto ne le fait pas elle-même.
    private func startControlHeartbeat(_ conn: Connection) {
        let t = DispatchSource.makeTimerSource(queue: queue)
        var sent = 0
        t.schedule(deadline: .now() + 2, repeating: 2)
        t.setEventHandler { [weak self, weak conn] in
            guard let self, let conn, !conn.isClosed else { return }
            if Date().timeIntervalSince(self.lastBikeHeartbeat) > 3 {
                conn.send(PxcFrame(Cmd.heartbeat).encoded())
                sent += 1
                if sent <= 2 { log("[\(conn.tag)] → battement de cœur \(hex32(Cmd.heartbeat)) (#\(sent))") }
            }
        }
        t.resume()
        conn.heartbeatTimer = t
    }

    // MARK: - Plan média (10921 contrôle vidéo, 10920 données vidéo)

    private func readMedia(_ conn: Connection) {
        conn.readExactly(8) { [weak self] header in
            guard let self else { return }
            guard let header else { self.closed(conn); return }
            let cmdType = Int(Int16(bitPattern: header.u16LE(at: 0)))
            let length = Int(header.u16LE(at: 2))
            conn.readExactly(length) { [weak self] body in
                guard let self else { return }
                guard let body else { self.closed(conn); return }
                self.handleMedia(cmdType, body, on: conn)
                self.readMedia(conn)
            }
        }
    }

    private func handleMedia(_ cmdType: Int, _ body: Data, on conn: Connection) {
        let tag = conn.tag
        switch cmdType {
        case MediaCmd.configCapture:
            let w = body.count >= 2 ? Int(body.u16LE(at: 0)) : 0
            let h = body.count >= 4 ? Int(body.u16LE(at: 2)) : 0
            let fps = body.count >= 8 ? Int(body.i32LE(at: 4)) : 0
            let wantEncoder = body.count >= 12 ? Int(body.i32LE(at: 8)) : 2
            let ext: UInt8 = body.count >= 30 ? body[body.startIndex + 29] : 0
            log("[\(tag)] CONFIG_CAPTURE demandé \(w)×\(h) @\(fps) encodeur=\(wantEncoder) ext=\(ext)")
            if w > 0 && h > 0 {
                canvasWidth = w & ~15
                canvasHeight = h & ~15
            }
            let canvas = "\(canvasWidth)×\(canvasHeight)"
            publish { $0.canvasLabel = canvas }
            var rly = Data()
            rly.appendLE(Int32(wantEncoder == 0 ? 2 : wantEncoder))
            rly.appendLE(UInt16(canvasWidth))
            rly.appendLE(UInt16(canvasHeight))
            rly.append(ext)
            log("[\(tag)] → RLY_CONFIG_CAPTURE \(canvas)")
            conn.send(MediaCmd.reply(MediaCmd.configCapture + 1, rly))

        case MediaCmd.getVersion:
            var v = Data()
            v.appendLE(Int32(3))
            v.appendLE(Int32(1))
            conn.send(MediaCmd.reply(MediaCmd.getVersion + 1, v))

        case MediaCmd.heartbeat:
            conn.send(MediaCmd.reply(MediaCmd.heartbeat + 1))

        case MediaCmd.configCaptureExtend:
            log("[\(tag)] CONFIG_CAPTURE_EXTEND \(body.textOrHex) → {\"state\":0}")
            conn.send(MediaCmd.reply(MediaCmd.configCaptureExtend + 1, Data("{\"state\":0}".utf8)))

        case MediaCmd.startH264:
            log("[\(tag)] START_H264 → 129")
            conn.send(MediaCmd.reply(MediaCmd.startH264 + 1))

        case MediaCmd.dataStart:
            log("[\(tag)] *** DATA_START : la moto veut la vidéo ***")
            startVideo()
            conn.send(MediaCmd.reply(MediaCmd.dataStart + 1))
            setState(.streaming)

        case MediaCmd.dataNext:
            if !frameQueue.isEmpty {
                sendFrame(frameQueue.removeFirst(), on: conn)
            } else {
                pendingPull = conn
            }

        case MediaCmd.touch:
            guard body.count >= 8 else { return }
            let action = Int(body.u16LE(at: 0))
            let x = Int(body.u16LE(at: 2))
            let y = Int(body.i32LE(at: 4))
            let name = action == 2 ? "APPUI" : action == 1 ? "RELÂCHE" : action == 3 ? "GLISSE" : "action \(action)"
            if action != 3 { log("[\(tag)] TACTILE \(name) x=\(x) y=\(y)") }

        default:
            log("[\(tag)] média cmdType=\(cmdType) len=\(body.count) \(body.hexPreview)")
        }
    }

    // MARK: - Vidéo

    private func startVideo() {
        frameQueue.removeAll()
        awaitingKeyframe = true
        if let encoder {
            encoder.requestKeyframe()
            return
        }
        let enc = TestPatternEncoder(width: canvasWidth, height: canvasHeight, fps: 24, quality: quality, message: message)
        enc.onFrame = { [weak self] data, isKey in
            self?.queue.async { self?.enqueue(data, isKey: isKey) }
        }
        encoder = enc
        enc.start()
    }

    private func stopVideo() {
        encoder?.stop()
        encoder = nil
        frameQueue.removeAll()
        pendingPull = nil
    }

    private func enqueue(_ frame: Data, isKey: Bool) {
        guard encoder != nil else { return }
        if awaitingKeyframe {
            guard isKey else { return }       // la moto doit commencer sur une image clé (SPS+PPS+IDR)
            awaitingKeyframe = false
        }
        if let pull = pendingPull {
            pendingPull = nil
            sendFrame(frame, on: pull)
            return
        }
        frameQueue.append(frame)
        if frameQueue.count > 6 {
            // La moto prend du retard : on jette tout et on repart sur une image clé, sinon écran vert.
            frameQueue.removeAll()
            awaitingKeyframe = true
            encoder?.requestKeyframe()
            resyncs += 1
            if resyncs <= 3 || resyncs % 30 == 0 { log("[vidéo] moto en retard → resynchro #\(resyncs)") }
        }
    }

    /// Réponse à REQ_RV_DATA_NEXT : envoyée BRUTE, sans en-tête média : [taille UInt32 LE][unité Annex B].
    private func sendFrame(_ frame: Data, on conn: Connection) {
        var d = Data(capacity: frame.count + 4)
        d.appendLE(UInt32(frame.count))
        d.append(frame)
        conn.send(d)
        sentCount += 1
        if sentCount <= 3 || sentCount % 240 == 0 {
            log("[\(conn.tag)] image #\(sentCount) envoyée (\(frame.count) o)")
        }
        if sentCount % 12 == 0 {
            let n = sentCount
            publish { $0.framesSent = n }
        }
    }

    // MARK: - Utilitaires

    private func fail(_ why: String) {
        teardown()
        setState(.failed(why))
    }

    private func setState(_ s: State) {
        DispatchQueue.main.async { if self.state != s { self.state = s } }
    }

    private func publish(_ change: @escaping (BikeLink) -> Void) {
        DispatchQueue.main.async { change(self) }
    }

    private func jsonObject(_ data: Data) -> [String: Any]? {
        (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    private static func deviceModel() -> String {
        var info = utsname()
        uname(&info)
        return withUnsafeBytes(of: info.machine) { raw in
            String(decoding: raw.prefix { $0 != 0 }, as: UTF8.self)
        }
    }
}
