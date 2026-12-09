import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceText, commerceVisible, followCheckoutUrl, isAppleNativeShell, isCommercePath } from './appleNativeShell.ts';

const cap = (native: boolean, platform: string) => ({
  Capacitor: { isNativePlatform: () => native, getPlatform: () => platform },
});

test('iOS Capacitor shell is detected', () => {
  assert.equal(isAppleNativeShell(cap(true, 'ios')), true);
});

test('browser, Android, web Capacitor and missing window are not the iOS app', () => {
  assert.equal(isAppleNativeShell(undefined), false);
  assert.equal(isAppleNativeShell({}), false);
  assert.equal(isAppleNativeShell(cap(false, 'web')), false);
  assert.equal(isAppleNativeShell(cap(true, 'android')), false);
  assert.equal(isAppleNativeShell({ Capacitor: {} }), false);
});

test('a throwing Capacitor object never breaks the page', () => {
  const bad = { Capacitor: { isNativePlatform: () => { throw new Error('x'); } } };
  assert.equal(isAppleNativeShell(bad), false);
});

test('outside the app (node has no window) commerce stays visible by default', () => {
  assert.equal(isAppleNativeShell(), false);
  assert.equal(commerceVisible(), true);
});

test('commerce is hidden inside the iOS app only', () => {
  assert.equal(commerceVisible(false), true);
  assert.equal(commerceVisible(true), false);
});

test('external checkout is followed on the web only, and only over https', () => {
  assert.equal(followCheckoutUrl('https://checkout.stripe.com/c/x', false), true);
  assert.equal(followCheckoutUrl('https://checkout.stripe.com/c/x', true), false);
  assert.equal(followCheckoutUrl('http://evil.example', false), false);
  assert.equal(followCheckoutUrl(undefined, false), false);
});

test('neutral text replaces commercial text inside the iOS app only', () => {
  assert.equal(commerceText('الأسعار', 'الحساب', false), 'الأسعار');
  assert.equal(commerceText('الأسعار', 'الحساب', true), 'الحساب');
  assert.equal(commerceText('web', 'native'), 'web');
});

test('the pricing route is recognised, nothing else is', () => {
  assert.equal(isCommercePath('/pricing'), true);
  assert.equal(isCommercePath('/pricing?plan=pro'), true);
  assert.equal(isCommercePath('/pricing/x'), true);
  assert.equal(isCommercePath('/pricingfoo'), false);
  assert.equal(isCommercePath('/account'), false);
});

test('commerce surfaces stay guarded by commerceVisible in the source (App Store 3.1.1)', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const account = read('../pages/PricingAndAccountPages.tsx');
  assert.match(account, /commerceVisible\(\) && state\.entitlements\?\.planId !== 'free'/); // cancel-subscription button
  assert.match(account, /commerceVisible\(\) \? \[\{ to: '\/pricing'/); // account links list
  assert.match(account, /if \(!commerceVisible\(\)\) \{\s*return \(\s*<AppShell>[\s\S]*?native-plan-notice/); // /pricing page
  assert.match(read('../components/layout/AppShell.tsx'), /commerceVisible\(\) \? \(\[\['\/pricing'/); // page-title table
  assert.match(read('../pages/StaticTrustPages.tsx'), /commerceText\('الباقات المدفوعة متاحة على الموقع فقط/); // terms subscription text
});

test('the Mac app (window.__wijahaAppleShell = "macos") hides commerce like the iOS app', () => {
  assert.equal(isAppleNativeShell({ __wijahaAppleShell: 'macos' }), true);
  assert.equal(isAppleNativeShell({ __wijahaAppleShell: 'ios' }), false);
  assert.equal(isAppleNativeShell({ __wijahaAppleShell: true }), false);
});
