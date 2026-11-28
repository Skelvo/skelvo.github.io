import SwiftUI

/// Écran principal : QR de la moto, aide pour rejoindre son Wi-Fi, démarrage du lien.
struct ConnectView: View {
    @ObservedObject var link: BikeLink
    @AppStorage("qrRaw") private var qrRaw = ""
    @AppStorage("quality") private var qualityRaw = VideoQuality.low.rawValue
    @AppStorage("message") private var message = "Salut Axoo"
    @State private var showScanner = false
    @State private var manualEntry = ""
    @State private var passwordCopied = false

    private var qr: QrInfo? { QrInfo.parse(qrRaw) }
    private var isRunning: Bool {
        switch link.state {
        case .idle, .noWifi, .failed: return false
        default: return true
        }
    }

    var body: some View {
        NavigationView {
            Form {
                Section("État") {
                    Label(link.state.label, systemImage: stateIcon)
                        .foregroundColor(stateColor)
                    if !link.bikeName.isEmpty { LabeledRow("Moto", link.bikeName) }
                    if !link.canvasLabel.isEmpty { LabeledRow("Écran", link.canvasLabel) }
                    if link.framesSent > 0 { LabeledRow("Images envoyées", "\(link.framesSent)") }
                    Button(isRunning ? "Arrêter" : "Se connecter à la moto") {
                        if isRunning {
                            link.stop()
                        } else {
                            link.quality = VideoQuality(rawValue: qualityRaw) ?? .low
                            link.message = message
                            link.start()
                        }
                    }
                    .font(.headline)
                }

                Section {
                    if let qr {
                        LabeledRow("Réseau", qr.ssid)
                        HStack {
                            Text("Mot de passe")
                            Spacer()
                            Text(qr.password).font(.system(.body, design: .monospaced))
                            Button(passwordCopied ? "Copié ✓" : "Copier") {
                                UIPasteboard.general.string = qr.password
                                passwordCopied = true
                            }
                            .buttonStyle(.borderless)
                        }
                        if let model = qr.modelId { LabeledRow("Modèle (QR)", model) }
                        LabeledRow("Modes", [qr.supportsAp ? "point d'accès" : nil, qr.supportsP2p ? "Wi-Fi Direct" : nil]
                            .compactMap { $0 }.joined(separator: " + "))
                        Text("Va dans Réglages → Wi-Fi, choisis « \(qr.ssid) » et colle le mot de passe. Reviens ici puis appuie sur « Se connecter ».")
                            .font(.footnote)
                            .foregroundColor(.secondary)
                    } else {
                        Text("Aucun QR enregistré. Ouvre le menu de connexion téléphone sur le TFT et scanne le QR code.")
                            .font(.footnote)
                            .foregroundColor(.secondary)
                    }
                    Button("Scanner le QR du TFT") { showScanner = true }
                    TextField("…ou colle le texte du QR ici", text: $manualEntry)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .onSubmit(saveManual)
                    if !manualEntry.isEmpty {
                        Button("Enregistrer ce QR", action: saveManual)
                    }
                } header: {
                    Text("QR code de la moto")
                }

                Section {
                    Picker("Qualité d'image", selection: $qualityRaw) {
                        ForEach(VideoQuality.allCases) { q in Text(q.label).tag(q.rawValue) }
                    }
                    TextField("Texte de la mire", text: $message)
                } header: {
                    Text("Mire de test (v0.2)")
                } footer: {
                    Text("Si la musique hache dans le casque, baisse la qualité : Wi-Fi et Bluetooth partagent la même bande radio. Réglages pris en compte à la prochaine connexion.")
                }

                Section {
                    Text("Tests uniquement moto à l'arrêt. Garde l'appli ouverte et l'iPhone déverrouillé : l'écran reste allumé tant que l'appli est affichée.")
                        .font(.footnote)
                        .foregroundColor(.secondary)
                }
            }
            .navigationTitle("MotoDash")
            .sheet(isPresented: $showScanner) {
                ZStack(alignment: .bottom) {
                    QrScannerView { code in
                        handleScanned(code)
                        showScanner = false
                    }
                    .ignoresSafeArea()
                    Button("Annuler") { showScanner = false }
                        .buttonStyle(.borderedProminent)
                        .padding(.bottom, 40)
                }
            }
        }
        .navigationViewStyle(.stack)
    }

    private func handleScanned(_ code: String) {
        log("[qr] lu : \(code)")
        if QrInfo.parse(code) != nil {
            qrRaw = code
        } else {
            log("[qr] format inattendu (pas de ssid/pwd) — envoie cette ligne pour analyse")
        }
    }

    private func saveManual() {
        let text = manualEntry.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        handleScanned(text)
        manualEntry = ""
    }

    private var stateIcon: String {
        switch link.state {
        case .streaming: return "checkmark.circle.fill"
        case .failed, .noWifi: return "exclamationmark.triangle.fill"
        case .idle: return "pause.circle"
        default: return "antenna.radiowaves.left.and.right"
        }
    }

    private var stateColor: Color {
        switch link.state {
        case .streaming: return .green
        case .failed, .noWifi: return .red
        case .idle: return .secondary
        default: return .orange
        }
    }
}

private struct LabeledRow: View {
    let title: String
    let value: String
    init(_ title: String, _ value: String) {
        self.title = title
        self.value = value
    }
    var body: some View {
        HStack {
            Text(title)
            Spacer()
            Text(value).foregroundColor(.secondary).multilineTextAlignment(.trailing)
        }
    }
}
