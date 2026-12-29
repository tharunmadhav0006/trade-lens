import SwiftUI
import Capacitor
import WebKit

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            CapacitorView()
                .ignoresSafeArea()
                .onOpenURL { url in
                    SceneDelegateProxy.shared.handle(openURL: url)
                    forwardFileToWebView(url: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }

    private func forwardFileToWebView(url: URL) {
        let accessed = url.startAccessingSecurityScopedResource()
        defer {
            if accessed { url.stopAccessingSecurityScopedResource() }
        }
        guard let data = try? Data(contentsOf: url) else { return }
        let fileName = url.lastPathComponent.isEmpty ? "groww_report.xlsx" : url.lastPathComponent
        let b64 = data.base64EncodedString()
        let mime = fileName.lowercased().hasSuffix(".csv")
            ? "text/csv"
            : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

        let escName = fileName.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "'", with: "\\'")
        let js = "(function(){var p={fileName:'\(escName)',base64:'\(b64)',mimeType:'\(mime)'};if(window.__tlReceiveSharedFile){window.__tlReceiveSharedFile(p.fileName,p.base64,p.mimeType);}else{window.__tlPendingSharedFile=p;}})();"

        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
            if let window = UIApplication.shared.connectedScenes
                .compactMap({ $0 as? UIWindowScene })
                .flatMap({ $0.windows })
                .first(where: { $0.isKeyWindow }),
               let wv = findWebView(in: window.rootViewController?.view) {
                wv.evaluateJavaScript(js, completionHandler: nil)
            }
        }
    }

    private func findWebView(in view: UIView?) -> WKWebView? {
        guard let view = view else { return nil }
        if let wv = view as? WKWebView { return wv }
        for sub in view.subviews {
            if let found = findWebView(in: sub) { return found }
        }
        return nil
    }
}
