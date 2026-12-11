import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEAD_LINK_OUTCOMES,
  LINKED_PROVIDERS_STORAGE_KEY,
  forgetLinkedProvider,
  identitySurface,
  linkSectionView,
  parseIdentityReturn,
  readLinkedProviders,
  rememberLinkedProvider,
  setLinkedProviders,
  signInButtonsFor,
  takeStoredTicket,
} from './linked-sign-in-client.ts';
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

const memoryStorage = () => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
  };
};
const bothOn = { apple: true, google: true };

test('sign-in buttons: shown only when the server enables the provider AND this device has it in wijaha.linkedProviders', () => {
  assert.equal(LINKED_PROVIDERS_STORAGE_KEY, 'wijaha.linkedProviders');
  const storage = memoryStorage();
  // no flag → no buttons, whatever the server says
  assert.deepEqual(signInButtonsFor(bothOn, readLinkedProviders(storage)), []);
  assert.deepEqual(signInButtonsFor(bothOn, readLinkedProviders(null)), [], 'storage unavailable');
  // flag but server off → no button
  rememberLinkedProvider('google', storage);
  assert.deepEqual(signInButtonsFor({ apple: false, google: false }, readLinkedProviders(storage)), []);
  assert.deepEqual(signInButtonsFor({}, readLinkedProviders(storage)), []);
  // flag + server on → that button only
  assert.deepEqual(signInButtonsFor(bothOn, readLinkedProviders(storage)), ['google']);
  assert.deepEqual(signInButtonsFor({ apple: true, google: false }, readLinkedProviders(storage)), [], 'server switch wins');
  // both flagged, one enabled
  rememberLinkedProvider('apple', storage);
  rememberLinkedProvider('apple', storage);
  assert.deepEqual(readLinkedProviders(storage), ['apple', 'google'], 'no duplicates, fixed order');
  assert.deepEqual(signInButtonsFor({ apple: true, google: false }, readLinkedProviders(storage)), ['apple']);
  assert.deepEqual(signInButtonsFor(bothOn, readLinkedProviders(storage)), ['apple', 'google']);
});

test('device flag: unlink or a dead link removes the provider; an empty list removes the key', () => {
  const storage = memoryStorage();
  setLinkedProviders(['apple', 'google'], storage);
  forgetLinkedProvider('google', storage);
  assert.deepEqual(signInButtonsFor(bothOn, readLinkedProviders(storage)), ['apple']);
  forgetLinkedProvider('apple', storage);
  assert.equal(storage.map.has(LINKED_PROVIDERS_STORAGE_KEY), false, 'flag removed, not left as []');
  setLinkedProviders(['google'], storage);
  setLinkedProviders([], storage);
  assert.equal(storage.map.has(LINKED_PROVIDERS_STORAGE_KEY), false, 'links list came back empty');
  for (const outcome of ['not-linked', 'linked-elsewhere', 'inactive', 'admin-excluded', 'demo'] as const)
    assert.ok(DEAD_LINK_OUTCOMES.includes(outcome), outcome);
  for (const outcome of ['cancelled', 'expired', 'too-many', 'failed', 'unavailable'] as const)
    assert.ok(!DEAD_LINK_OUTCOMES.includes(outcome), `${outcome} keeps the flag`);
});

test('device flag holds provider names only: never an id, email, sub or token; tampered values are dropped', () => {
  const storage = memoryStorage();
  setLinkedProviders(['google', 'a@b.example', 'sub-123', 'T'.repeat(43), 'apple', 'evil'], storage);
  assert.equal(storage.map.get(LINKED_PROVIDERS_STORAGE_KEY), JSON.stringify(['apple', 'google']));
  storage.map.set(LINKED_PROVIDERS_STORAGE_KEY, JSON.stringify([{ provider: 'google', sub: 'x' }, 'google', 'x@y.z']));
  assert.deepEqual(readLinkedProviders(storage), ['google']);
  storage.map.set(LINKED_PROVIDERS_STORAGE_KEY, '{broken');
  assert.deepEqual(readLinkedProviders(storage), []);
  storage.map.set(LINKED_PROVIDERS_STORAGE_KEY, '"google"');
  assert.deepEqual(readLinkedProviders(storage), [], 'not an array');
});

test('link section: non-linkable accounts (admin, platform admin, refused roles, demo) see nothing: no card, no disabled card', () => {
  const refused = [
    { available: false, linkable: false, reason: 'admin-excluded', providers: bothOn, links: [] },
    { available: false, linkable: false, reason: 'demo', providers: bothOn, links: [] },
    { available: false, linkable: false, reason: 'inactive', providers: bothOn, links: [] },
    { linkable: false },
    { reason: 'admin-excluded' }, // older server without the linkable field
  ];
  for (const response of refused)
    for (const surface of ['web', 'ios-sheet', 'none'] as const)
      for (const linked of [[], ['google']] as const)
        assert.deepEqual(
          linkSectionView({ loading: false, response, enabled: bothOn, linked, surface, hasMessage: true }),
          { mode: 'hidden' },
          JSON.stringify({ response, surface, linked }),
        );
  assert.deepEqual(linkSectionView({ loading: false, response: null, enabled: bothOn, linked: [], surface: 'web' }), { mode: 'hidden' }, 'signed out / failed');
  assert.deepEqual(linkSectionView({ loading: true, response: { linkable: true }, enabled: bothOn, linked: [], surface: 'web' }), { mode: 'hidden' }, 'no flash while loading');
});

test('link section: linkable accounts get rows with a working action only', () => {
  const ok = { available: true, linkable: true };
  assert.deepEqual(linkSectionView({ loading: false, response: ok, enabled: bothOn, linked: ['google'], surface: 'web' }), {
    mode: 'full', rows: [{ provider: 'apple', action: 'link' }, { provider: 'google', action: 'unlink' }], shellNote: false,
  });
  assert.deepEqual(linkSectionView({ loading: false, response: ok, enabled: { google: true }, linked: [], surface: 'ios-sheet' }), {
    mode: 'full', rows: [{ provider: 'google', action: 'link' }], shellNote: false,
  });
  assert.deepEqual(linkSectionView({ loading: false, response: ok, enabled: {}, linked: [], surface: 'web' }), { mode: 'hidden' }, 'feature off');
  // Android / Mac: no Link rows; existing links can still be removed
  assert.deepEqual(linkSectionView({ loading: false, response: ok, enabled: bothOn, linked: ['apple'], surface: 'none' }), {
    mode: 'full', rows: [{ provider: 'apple', action: 'unlink' }], shellNote: true,
  });
  // foreign host: no new links from here
  assert.deepEqual(linkSectionView({ loading: false, response: { linkable: true, available: false }, enabled: bothOn, linked: [], surface: 'web' }), { mode: 'hidden' });
});
