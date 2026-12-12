import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PaymentModal, type PaymentModalProps } from './PaymentModal';
import { CREDIT_PACKAGES } from './helpers';

function render(overrides: Partial<PaymentModalProps>) {
  const props: PaymentModalProps = {
    handleProofSubmit: async () => {},
    creditBalance: 12,
    creditModalStep: 'payment',
    setCreditModalStep: () => {},
    selectedPkgId: 'standard',
    setSelectedPkgId: () => {},
    selectedPkg: CREDIT_PACKAGES[2],
    receiptRef: 'CHK-9',
    receiptTime: new Date('2026-12-12T02:00:00Z'),
    receiptAmount: 500,
    paymentError: '',
    setPaymentError: () => {},
    purchasedCredits: 5,
    closeBuyCreditsModal: () => {},
    ...overrides,
  };
  return renderToStaticMarkup(createElement(PaymentModal, props));
}

test('the payment step offers GCash and bank transfer, and no card', () => {
  const html = render({ creditModalStep: 'payment' });
  assert.match(html, /GCash/);
  assert.match(html, /Bank transfer/);
  assert.doesNotMatch(html, /card/i);
  assert.doesNotMatch(html, /CVC/i);
  assert.match(html, /Reference number \(required\)/);
});

test('the package step has no card option either', () => {
  const html = render({ creditModalStep: 'package' });
  assert.doesNotMatch(html, /card/i);
});

test('a refused purchase shows the server message in an alert', () => {
  const html = render({ creditModalStep: 'payment', paymentError: 'That reference number was already used.' });
  assert.match(html, /role="alert"[^>]*>That reference number was already used\./);
});

test('success says how many credits were added and the new balance', () => {
  const html = render({ creditModalStep: 'success', purchasedCredits: 5, creditBalance: 17 });
  assert.match(html, />5 credits added</);
  assert.match(html, />17 Scan Credits</);
});
