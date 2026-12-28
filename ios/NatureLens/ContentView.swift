import SwiftUI
import WebKit

struct ContentView: View {
    @StateObject private var session = ShellSession()

    var body: some View {
        Group {
            if let url = session.startURL {
                NatureWebView(url: url)
                    .ignoresSafeArea()
            } else if let message = session.errorMessage {
                VStack(spacing: 12) {
                    Text("Nature Lens")
                        .font(.title2.weight(.semibold))
                    Text(message)
                        .font(.body)
                        .multilineTextAlignment(.center)
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 24)
                }
            } else {
                ProgressView("관찰 화면을 준비하고 있어요…")
            }
        }
        .task { session.start() }
    }
}

@MainActor
final class ShellSession: ObservableObject {
    @Published var startURL: URL?
    @Published var errorMessage: String?

    private var server: LocalWebServer?

    func start() {
        guard startURL == nil, errorMessage == nil else { return }
        guard let root = Bundle.main.url(forResource: "Web", withExtension: nil) else {
            errorMessage = "앱에 웹 화면 파일이 없습니다. ios/scripts/copy-web.sh 를 먼저 실행하세요."
            return
        }
        do {
            let server = LocalWebServer(root: root)
            let port = try server.start()
            self.server = server
            startURL = URL(string: "http://127.0.0.1:\(port)/mobile/")
        } catch {
            errorMessage = "로컬 화면 서버를 시작하지 못했습니다."
        }
    }
}

struct NatureWebView: UIViewRepresentable {
    let url: URL

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 0.16, green: 0.27, blue: 0.22, alpha: 1)
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}
}
