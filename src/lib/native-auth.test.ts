import test from 'node:test';
import assert from 'node:assert/strict';
import { isMacAppShell, startMacAppSignIn } from './native-auth.ts';

const mac = (sent: unknown[]) => ({
  __wijahaAppleShell: 'macos',
  webkit: { messageHandlers: { wijahaMac: { postMessage: (m: unknown) => void sent.push(m) } } },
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
