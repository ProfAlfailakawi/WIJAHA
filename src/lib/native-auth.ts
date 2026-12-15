// Google sign-in for the Capacitor app wrappers (Android/iOS).
// Google refuses OAuth inside embedded WebViews, so inside the app we open
// /auth/native in the system browser and get the session back through a deep link
// (wijaha://auth?code=...). The verifier never leaves the app; the browser only sees
// its SHA-256 challenge, so an intercepted code is useless on its own.

type CapPlugin = Record<string, (...args: unknown[]) => Promise<unknown>>;
type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  Plugins?: Record<string, CapPlugin & { addListener?: (e: string, cb: (d: { url?: string }) => void) => unknown }>;
};

type WindowsShellWindow = {
  __wijahaWindowsShell?: boolean;
  chrome?: { webview?: { postMessage: (message: string) => void } };
};

const VERIFIER_KEY = 'wijaha_native_verifier';
export const NATIVE_RETURN_URL = 'wijaha://auth';

/** Accept only the native callback URLs supported by the desktop and mobile apps. */
export function nativeReturnUrl(requested: string): string {
  if (!requested) return NATIVE_RETURN_URL;
  try {
    const callback = new URL(requested);
    if (callback.protocol === 'wijaha-windows:' && callback.hostname === 'auth' &&
        callback.port === '' && (callback.pathname === '' || callback.pathname === '/') &&
        !callback.username && !callback.password && !callback.search && !callback.hash) {
      return 'wijaha-windows://auth';
    }
    // Keep the existing loopback callback available to already-installed Windows builds.
    if (callback.protocol === 'http:' && callback.hostname === '127.0.0.1' &&
        callback.port.length > 0 && callback.pathname === '/' && !callback.username && !callback.password) {
      return callback.toString().replace(/\/$/, '');
    }
  } catch {
    // Invalid callback values fall back to the native mobile protocol.
  }
  return NATIVE_RETURN_URL;
}

function cap(): CapacitorGlobal | undefined {
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

export function isNativeApp(): boolean {
  try {
    return Boolean(cap()?.isNativePlatform?.());
  } catch {
    return false;
  }
}

function base64url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  arr.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(digest);
}

export async function startNativeGoogleSignIn(): Promise<boolean> {
  const browser = cap()?.Plugins?.Browser;
  if (!browser?.open) return false;
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  try {
    localStorage.setItem(VERIFIER_KEY, verifier);
  } catch {
    return false;
  }
  const challenge = await challengeFor(verifier);
  await browser.open({ url: `${location.origin}/auth/native?challenge=${challenge}` });
  return true;
}

function completeFromUrl(url: string | undefined): void {
  if (!url || !url.startsWith(NATIVE_RETURN_URL)) return;
  const code = new URL(url.replace(/^wijaha:\/\//, 'https://app/')).searchParams.get('code') || '';
  let verifier = '';
  try {
    verifier = localStorage.getItem(VERIFIER_KEY) || '';
    localStorage.removeItem(VERIFIER_KEY);
  } catch {
    /* storage unavailable */
  }
  void cap()?.Plugins?.Browser?.close?.().catch(() => undefined);
  if (!code || !verifier) return;
  location.href = `/api/auth/native-exchange?code=${encodeURIComponent(code)}&verifier=${encodeURIComponent(verifier)}`;
}

let listening = false;
export function listenForNativeSignIn(): void {
  if (listening || !isNativeApp()) return;
  const app = cap()?.Plugins?.App;
  if (!app?.addListener) return;
  listening = true;
  app.addListener('appUrlOpen', (data) => completeFromUrl(data?.url));
}

// ---------------------------------------------------------------------------
// The Mac app (apple/macos) is not Capacitor. It announces itself before the page loads
// (`window.__wijahaAppleShell = 'macos'`) and offers one message handler, `wijahaMac`.
// Google sign-in there runs in ASWebAuthenticationSession (the system's own browser sheet)
// against the same /auth/native handoff, and the app loads /api/auth/native-exchange itself:
// the verifier is created and kept in Swift, the page never sees it.
type MacWindow = {
  __wijahaAppleShell?: unknown;
  webkit?: { messageHandlers?: { wijahaMac?: { postMessage: (msg: unknown) => void } } };
};

function macWindow(): MacWindow | undefined {
  return typeof window === 'undefined' ? undefined : (window as unknown as MacWindow);
}

export function isMacAppShell(win: MacWindow | undefined = macWindow()): boolean {
  try {
    return win?.__wijahaAppleShell === 'macos' && typeof win.webkit?.messageHandlers?.wijahaMac?.postMessage === 'function';
  } catch {
    return false;
  }
}

function windowsWindow(): WindowsShellWindow | undefined {
  return typeof window === 'undefined' ? undefined : window as unknown as WindowsShellWindow;
}

export function isWindowsAppShell(win: WindowsShellWindow | undefined = windowsWindow()): boolean {
  try {
    return win?.__wijahaWindowsShell === true && typeof win.chrome?.webview?.postMessage === 'function';
  } catch {
    return false;
  }
}

/** Starts the Windows system-browser flow; the host keeps the PKCE verifier. */
export function startWindowsAppSignIn(win: WindowsShellWindow | undefined = windowsWindow()): boolean {
  if (!isWindowsAppShell(win)) return false;
  try {
    // The WinUI host reads this with TryGetWebMessageAsString, so send a string.
    win!.chrome!.webview!.postMessage(JSON.stringify({ type: 'wijaha-google-signin' }));
    return true;
  } catch {
    return false;
  }
}

/** Asks the Mac app to run Google sign-in natively. False when not inside the Mac app. */
export function startMacAppSignIn(win: MacWindow | undefined = macWindow()): boolean {
  if (!isMacAppShell(win)) return false;
  try {
    win!.webkit!.messageHandlers!.wijahaMac!.postMessage({ kind: 'signIn', provider: 'google' });
    return true;
  } catch {
    return false;
  }
}
