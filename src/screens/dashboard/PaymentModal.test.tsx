import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PaymentModal, type PaymentModalProps } from './PaymentModal';
import { CREDIT_PACKAGES } from './helpers';

function render(overrides: Partial<PaymentModalProps>) {
  const props: PaymentModalProps = {
    onContinue: () => {},
    creditModalStep: 'package',
    selectedPkgId: 'standard',
    setSelectedPkgId: () => {},
    selectedPkg: CREDIT_PACKAGES[2],
    paymentError: '',
    setPaymentError: () => {},
    closeBuyCreditsModal: () => {},
    ...overrides,
  };
  return renderToStaticMarkup(createElement(PaymentModal, props));
}

test('the package step lists the packages and continues to payment', () => {
  const html = render({ creditModalStep: 'package' });
  for (const pkg of CREDIT_PACKAGES) assert.match(html, new RegExp(`${pkg.credits} <span`));
  assert.match(html, /Continue to Payment/);
  assert.match(html, /Selected: <strong[^>]*>\d+ Credits<\/strong>/);
});

test('the buy window has no receipt form, reference field, file upload or payment method form', () => {
  for (const step of ['package', 'processing'] as const) {
    const html = render({ creditModalStep: step });
    assert.doesNotMatch(html, /type="file"/);
    assert.doesNotMatch(html, /Reference number/);
    assert.doesNotMatch(html, /Receipt/);
    assert.doesNotMatch(html, /Bank transfer/);
    assert.doesNotMatch(html, /GCash/);
    assert.doesNotMatch(html, /card/i);
  }
});

test('a failed checkout start is shown in an alert on the package step', () => {
  const html = render({ creditModalStep: 'package', paymentError: 'Your session has ended. Sign in again.' });
  assert.match(html, /role="alert"[^>]*>Your session has ended\. Sign in again\./);
});

test('while the checkout opens, the window says so and states that no money is charged', () => {
  const html = render({ creditModalStep: 'processing' });
  assert.match(html, /Opening checkout/);
  assert.match(html, /Test mode: no real money is charged\./);
  assert.doesNotMatch(html, /Continue to Payment/);
});
