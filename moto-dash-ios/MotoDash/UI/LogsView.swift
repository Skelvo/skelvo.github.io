import SwiftUI

/// Écran Logs : tout ce que fait le lien avec la moto. « Copier » met tout dans le presse-papiers
/// pour le coller dans la conversation.
struct LogsView: View {
    @ObservedObject var store = LogStore.shared
    @State private var copied = false

    var body: some View {
        NavigationView {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 2) {
                        ForEach(Array(store.lines.enumerated()), id: \.offset) { index, line in
                            Text(line)
                                .font(.system(size: 11, design: .monospaced))
                                .textSelection(.enabled)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .id(index)
                        }
                    }
                    .padding(.horizontal, 8)
                }
                .onChange(of: store.lines.count) { count in
                    if count > 0 { proxy.scrollTo(count - 1, anchor: .bottom) }
                }
            }
            .navigationTitle("Logs")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Effacer", role: .destructive) { store.clear() }
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(copied ? "Copié ✓" : "Copier") {
                        store.copyToClipboard()
                        copied = true
                        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { copied = false }
                    }
                }
            }
        }
        .navigationViewStyle(.stack)
    }
}
