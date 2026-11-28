import SwiftUI

@main
struct MotoDashApp: App {
    @StateObject private var link = BikeLink()

    init() {
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "?"
        log("MotoDash \(version) démarré")
        _ = RsaIdentity.shared   // génère la clé tout de suite (quelques ms) plutôt qu'en pleine poignée de main
    }

    var body: some Scene {
        WindowGroup {
            TabView {
                ConnectView(link: link)
                    .tabItem { Label("Moto", systemImage: "gauge.with.dots.needle.67percent") }
                LogsView()
                    .tabItem { Label("Logs", systemImage: "doc.text.magnifyingglass") }
            }
            .onAppear {
                // L'écran ne doit pas se verrouiller : iOS coupe le réseau d'une appli en arrière-plan.
                UIApplication.shared.isIdleTimerDisabled = true
            }
        }
    }
}
