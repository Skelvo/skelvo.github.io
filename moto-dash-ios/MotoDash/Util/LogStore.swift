import Foundation
import UIKit

/// Journal de l'appli. Thread-safe : on peut appeler `log` depuis n'importe quelle file.
/// L'écran Logs l'affiche, et le bouton « Copier » met tout le texte dans le presse-papiers.
final class LogStore: ObservableObject {
    static let shared = LogStore()

    @Published private(set) var lines: [String] = []
    private let maxLines = 3000
    private let formatter: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "HH:mm:ss.SSS"
        return f
    }()

    func log(_ message: String) {
        let line = "\(formatter.string(from: Date())) \(message)"
        #if DEBUG
        print(line)
        #endif
        DispatchQueue.main.async {
            self.lines.append(line)
            if self.lines.count > self.maxLines {
                self.lines.removeFirst(self.lines.count - self.maxLines)
            }
        }
    }

    func clear() {
        DispatchQueue.main.async { self.lines.removeAll() }
    }

    var fullText: String {
        let info = Bundle.main.infoDictionary
        let version = (info?["CFBundleShortVersionString"] as? String) ?? "?"
        let device = UIDevice.current
        let header = "MotoDash \(version) — \(device.model) iOS \(device.systemVersion)\n"
        return header + lines.joined(separator: "\n")
    }

    func copyToClipboard() {
        UIPasteboard.general.string = fullText
    }
}

func log(_ message: String) { LogStore.shared.log(message) }
