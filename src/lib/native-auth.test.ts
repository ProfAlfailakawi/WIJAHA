import test from 'node:test';
import assert from 'node:assert/strict';
import { isMacAppShell, isWindowsAppShell, nativeReturnUrl, startMacAppSignIn, startWindowsAppSignIn } from './native-auth.ts';

const mac = (sent: unknown[]) => ({
  __wijahaAppleShell: 'macos',
  webkit: { messageHandlers: { wijahaMac: { postMessage: (m: unknown) => void sent.push(m) } } },
});

const windows = (sent: string[]) => ({
  __wijahaWindowsShell: true,
  chrome: { webview: { postMessage: (m: string) => void sent.push(m) } },
});

test('the Mac app is recognised only with both its flag and its message handler', () => {
  assert.equal(isMacAppShell(mac([])), true);
  assert.equal(isMacAppShell({ __wijahaAppleShell: 'macos' }), false);
  assert.equal(isMacAppShell({ webkit: mac([]).webkit }), false);
  assert.equal(isMacAppShell(undefined), false);
  assert.equal(isMacAppShell(), false);
});

test('Mac sign-in posts one message to the app and nothing elsewhere', () => {
  const sent: unknown[] = [];
  assert.equal(startMacAppSignIn(mac(sent)), true);
  assert.deepEqual(sent, [{ kind: 'signIn', provider: 'google' }]);
  assert.equal(startMacAppSignIn({}), false);
  assert.equal(startMacAppSignIn(), false);
});

test('a throwing handler never breaks the page', () => {
  const bad = { __wijahaAppleShell: 'macos', webkit: { messageHandlers: { wijahaMac: { postMessage: () => { throw new Error('x'); } } } } };
  assert.equal(startMacAppSignIn(bad), false);
});

test('Windows sign-in sends a serialized string the WebView2 host can read', () => {
  const sent: string[] = [];
  assert.equal(isWindowsAppShell(windows(sent)), true);
  assert.equal(isWindowsAppShell({ __wijahaWindowsShell: true }), false);
  assert.equal(startWindowsAppSignIn(windows(sent)), true);
  assert.deepEqual(sent, ['{"type":"wijaha-google-signin"}']);
  assert.equal(startWindowsAppSignIn({}), false);
  assert.equal(startWindowsAppSignIn(), false);
});

test('native callbacks accept the registered Windows protocol and retain loopback compatibility', () => {
  assert.equal(nativeReturnUrl('wijaha-windows://auth'), 'wijaha-windows://auth');
  assert.equal(nativeReturnUrl('wijaha-windows://auth/'), 'wijaha-windows://auth');
  assert.equal(nativeReturnUrl('http://127.0.0.1:43210/'), 'http://127.0.0.1:43210');
  assert.equal(nativeReturnUrl(''), 'wijaha://auth');
  assert.equal(nativeReturnUrl('https://attacker.example/callback'), 'wijaha://auth');
  assert.equal(nativeReturnUrl('wijaha-windows://auth.evil'), 'wijaha://auth');
  assert.equal(nativeReturnUrl('wijaha-windows://user@auth'), 'wijaha://auth');
  assert.equal(nativeReturnUrl('wijaha-windows://auth:1234'), 'wijaha://auth');
  assert.equal(nativeReturnUrl('wijaha-windows://auth/?next=https://attacker.example'), 'wijaha://auth');
});
