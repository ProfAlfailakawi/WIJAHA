import AppKit
import AuthenticationServices

/// Google sign-in on the Mac through the system's own authentication sheet (Google refuses OAuth inside an embedded
/// web view, which is why the page's popup could never work here). The flow is the iPhone app's server-side handoff:
/// see WMacAuthLogic. The result is a URL the window's web view loads to receive its session cookie.
@MainActor
final class WMacSignIn: NSObject, ASWebAuthenticationPresentationContextProviding {
    enum Outcome { case exchange(URL), cancelled, failed }

    private var session: ASWebAuthenticationSession?
    private weak var anchor: NSWindow?
    var isRunning: Bool { session != nil }

    func start(base: URL, anchor: NSWindow?, completion: @escaping @MainActor (Outcome) -> Void) {
        guard session == nil else { return }
        let verifier = WMacAuthLogic.newVerifier()
        guard let url = WMacAuthLogic.startURL(base: base, challenge: WMacAuthLogic.challenge(for: verifier)) else {
            completion(.failed); return
        }
        self.anchor = anchor
        let s = ASWebAuthenticationSession(url: url, callbackURLScheme: WMacAuthLogic.callbackScheme) { [weak self] callback, error in
            Task { @MainActor in
                self?.session = nil
                if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin { completion(.cancelled); return }
                guard error == nil, let code = WMacAuthLogic.code(fromCallback: callback),
                      let exchange = WMacAuthLogic.exchangeURL(base: base, code: code, verifier: verifier) else { completion(.failed); return }
                completion(.exchange(exchange))
            }
        }
        // The person's browser may already be signed in to Google: no need to type it again.
        s.prefersEphemeralWebBrowserSession = false
        s.presentationContextProvider = self
        session = s
        if !s.start() { session = nil; completion(.failed) }
    }

    func cancel() { session?.cancel(); session = nil }

    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated { anchor ?? NSApp.keyWindow ?? NSApp.windows.first ?? ASPresentationAnchor() }
    }
}
