import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEmailPayload } from './provider.ts';

test('email payload: Resend endpoint gets the Resend shape', () => {
  assert.deepEqual(
    buildEmailPayload('https://api.resend.com/emails', 'WIJAHA <wijaha@skygateeducation.com>', 'a@example.com', 'S', 'T'),
    { from: 'WIJAHA <wijaha@skygateeducation.com>', to: ['a@example.com'], reply_to: 'info@skygateeducation.com', subject: 'S', text: 'T' },
  );
});

test('email payload: other gateways keep the legacy shape', () => {
  assert.deepEqual(
    buildEmailPayload('https://mail.example.com/send', 'x@y.z', 'a@example.com', 'S', 'T'),
    { from: 'x@y.z', to: 'a@example.com', subject: 'S', textBody: 'T' },
  );
  assert.equal((buildEmailPayload('not a url', 'x@y.z', 'a@example.com', 'S', 'T') as { textBody?: string }).textBody, 'T');
});
