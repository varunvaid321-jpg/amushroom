import SwiftUI
import UIKit
import WebKit
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        OrangutanyBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Native polish on top of the Capacitor web view: edge-swipe back/forward like Safari,
/// pull-to-refresh, brand background behind the page while it loads.
final class OrangutanyBridgeViewController: CAPBridgeViewController {
    private let refresh = UIRefreshControl()
    private let brand = UIColor(red: 14 / 255, green: 26 / 255, blue: 14 / 255, alpha: 1) // #0e1a0e

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        view.backgroundColor = brand
        guard let webView = webView else { return }
        webView.isOpaque = false
        webView.backgroundColor = brand
        webView.scrollView.backgroundColor = brand
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsLinkPreview = false
        refresh.tintColor = UIColor(red: 200 / 255, green: 149 / 255, blue: 108 / 255, alpha: 1) // #c8956c
        refresh.addTarget(self, action: #selector(reloadPage), for: .valueChanged)
        webView.scrollView.refreshControl = refresh
    }

    @objc private func reloadPage() {
        webView?.reload()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in
            self?.refresh.endRefreshing()
        }
    }
}
