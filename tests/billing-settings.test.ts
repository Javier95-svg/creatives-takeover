import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Paying users must be able to cancel from their account (Terms 7.7). Until
// 2026-12-17 the portal code existed but no page showed it.

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const settings = read('../src/pages/DashboardSettingsPage.tsx');
const card = read('../src/components/settings/BillingSettingsCard.tsx');
const hook = read('../src/hooks/useSubscription.ts');
const portal = read('../supabase/functions/customer-portal/index.ts');

test('Settings shows the Plan & billing card', () => {
  assert.match(settings, /import \{ BillingSettingsCard \} from '@\/components\/settings\/BillingSettingsCard'/);
  assert.match(settings, /<BillingSettingsCard \/>/);
});

test('paying users get Manage subscription, which opens the billing portal', () => {
  assert.match(card, /paying \? \(/);
  assert.match(card, /Manage subscription/);
  assert.match(card, /await openCustomerPortal\(\)/);
  assert.match(card, /result === 'no_customer'/);
  assert.match(card, /mailto:\$\{SUPPORT_EMAIL\}/);
  assert.match(card, /continues until the end of the\s+current billing period/);
});

test('the portal opens in the same tab, so no pop-up blocker can stop it', () => {
  assert.match(hook, /window\.location\.assign\(data\.url\)/);
  assert.doesNotMatch(hook, /window\.open\(data\.url/);
  assert.match(hook, /body\?\.code === 'NO_STRIPE_CUSTOMER'/);
});

test('the portal returns to Settings, sets itself up and allows cancelling at period end', () => {
  assert.match(portal, /const RETURN_PATH = "\/dashboard\/settings"/);
  assert.match(portal, /return_url: returnUrl/);
  assert.match(portal, /ALLOWED_ORIGIN\.test\(requestOrigin\)/);
  assert.match(portal, /subscription_cancel: \{\s+enabled: true,\s+mode: "at_period_end"/);
  assert.match(portal, /code: "NO_STRIPE_CUSTOMER"/);
});

test('the payment success page points to the billing card', () => {
  assert.match(read('../src/pages/SubscriptionSuccess.tsx'), /<Link to="\/dashboard\/settings">Manage<\/Link>/);
});
