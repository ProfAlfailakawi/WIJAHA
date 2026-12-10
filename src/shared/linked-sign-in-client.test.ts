import test from 'node:test';
import assert from 'node:assert/strict';
import { identitySurface, parseIdentityReturn, takeStoredTicket } from './linked-sign-in-client.ts';
import { IDENTITY_TICKET_STORAGE_KEY } from './linked-sign-in.ts';

test('surface: browser shows the buttons; iPhone 17.4+ sheet; Android, old iPhone and the Mac app hide them', () => {
  assert.equal(identitySurface({ capacitorNative: false, iosSheetBridge: false, macShell: false }), 'web');
  assert.equal(identitySurface({ capacitorNative: true, iosSheetBridge: true, macShell: false }), 'ios-sheet');
  assert.equal(identitySurface({ capacitorNative: true, iosSheetBridge: false, macShell: false }), 'none');
  assert.equal(identitySurface({ capacitorNative: false, iosSheetBridge: false, macShell: true }), 'none');
  assert.equal(identitySurface({ capacitorNative: false, iosSheetBridge: true, macShell: true }), 'none');
});

test('return params: only known outcomes and providers are read', () => {
  assert.deepEqual(parseIdentityReturn('?idp=not-linked&provider=google'), { outcome: 'not-linked', provider: 'google', kind: 'signin' });
  assert.deepEqual(parseIdentityReturn('?idp=continue&provider=apple&kind=link'), { outcome: 'continue', provider: 'apple', kind: 'link' });
  assert.deepEqual(parseIdentityReturn('?idp=linked&provider=evil'), { outcome: 'linked', provider: null, kind: 'signin' });
  assert.equal(parseIdentityReturn('?idp=<script>'), null);
  assert.equal(parseIdentityReturn('?q=x'), null);
});

test('stored ticket is read once, then gone; malformed tickets are ignored', () => {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    removeItem: (k: string) => void map.delete(k),
  };
  const ticket = 'T'.repeat(43);
  map.set(IDENTITY_TICKET_STORAGE_KEY, JSON.stringify({ ticket, kind: 'link', provider: 'apple' }));
  assert.deepEqual(takeStoredTicket(storage), { ticket, kind: 'link', provider: 'apple' });
  assert.equal(takeStoredTicket(storage), null);
  map.set(IDENTITY_TICKET_STORAGE_KEY, JSON.stringify({ ticket: 'short', kind: 'signin', provider: 'google' }));
  assert.equal(takeStoredTicket(storage), null);
  map.set(IDENTITY_TICKET_STORAGE_KEY, '{not json');
  assert.equal(takeStoredTicket(storage), null);
  assert.equal(takeStoredTicket(null), null);
});
