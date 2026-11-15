import { expect, test } from '@playwright/test';
import {
  expectNoHorizontalScroll,
  expectTouchTargets,
  login,
  openNav,
} from './helpers';

// Seeded HD fee: 120,000 in full, or 135,000 as 15,000 down + 6 monthly payments.
// Tharushi (002) paid only the down payment; Dilini (003) paid in full; Kavindi (001)
// also takes Beautician. Other specs may enrol Dilini elsewhere, so her HD number is checked.

test('admin sees who is behind with their fees', async ({ page }) => {
  await login(page, 'admin');
  await openNav(page, 'Payments');
  await page.getByRole('button', { name: /^Overdue/ }).click();
  await expect(
    page.getByText('Tharushi Nethmini Fernando').filter({ visible: true }),
  ).toBeVisible();
  const dilini = page
    .getByText('WINT/HD/2026/01/003', { exact: true })
    .filter({ visible: true });
  await expect(dilini).toHaveCount(0);
  await page.getByRole('button', { name: /^Paid up/ }).click();
  await expect(dilini).toBeVisible();
});

test('admin records, voids and re-plans a payment', async ({
  page,
}, testInfo) => {
  // Each project works on its own student, so they can run in parallel.
  const registrationNo =
    testInfo.project.name === 'mobile'
      ? 'WINT/HD/2026/01/028'
      : 'WINT/HD/2026/01/029';
  await login(page, 'admin');
  await openNav(page, 'Payments');
  await page.getByLabel('Search students').fill(registrationNo);
  await page
    .getByText(registrationNo, { exact: true })
    .filter({ visible: true })
    .click();
  const account = page.getByTestId(`fee-account-${registrationNo}`);
  await expect(account.getByText('Schedule')).toBeVisible();

  // A payment typed wrongly, then voided: it stays in the history, crossed out.
  await account.getByRole('button', { name: 'Record payment' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Amount received (LKR)').fill('5000');
  await form.getByLabel('Reference (optional)').fill('Typo test');
  await form.getByRole('button', { name: 'Record payment' }).click();
  const recorded = page.getByText(/Payment recorded. Receipt (RCPT-\S+)/);
  await expect(recorded).toBeVisible();
  const receiptNo = /RCPT-\S+/.exec((await recorded.textContent())!)![0];
  await account
    .getByRole('button', { name: `Void payment ${receiptNo}` })
    .click();
  await page.getByRole('dialog').getByLabel('Reason').fill('Wrong amount');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Void payment' })
    .click();
  await expect(
    account.getByText(/Voided by Academy Admin: Wrong amount/),
  ).toBeVisible();

  // Switch to paying in full with a discount: 120,000 − 10,000.
  await account.getByRole('button', { name: 'Plan & discount' }).click();
  const plan = page.getByRole('dialog');
  await plan.getByRole('radio', { name: /Pay in full/ }).check();
  await plan.getByLabel('Discount (LKR, optional)').fill('10000');
  await plan.getByLabel('Reason for the discount').fill('Sibling');
  await plan.getByRole('button', { name: 'Save' }).click();
  await expect(account.getByText('Pay in full')).toBeVisible();
  await expect(account.getByText('(Sibling)')).toBeVisible();
  await expect(account.getByText('LKR 110,000').first()).toBeVisible();
});

test('changing an intake fee asks about enrolled students', async ({
  page,
}) => {
  await login(page, 'admin');
  await openNav(page, 'Courses');
  await page
    .getByRole('main')
    .getByText('Hair Dressing')
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole('tab', { name: /Intakes/ }).click();
  await expect(page.getByTestId('batch-fee').first()).toContainText(
    'LKR 120,000',
  );
  await page.getByRole('button', { name: 'Edit' }).last().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Apply the new fee to')).toHaveCount(0);
  await dialog.getByLabel('Pay in full (LKR)').fill('125000');
  await expect(dialog.getByText('Apply the new fee to')).toBeVisible();
  await expect(
    dialog.getByRole('radio', { name: /enrolled students/ }),
  ).toBeVisible();
  // Leave the shared seed data as it is.
  await dialog.getByRole('button', { name: 'Cancel' }).click();
});

test('a student sees what they owe for each course', async ({ page }) => {
  await login(page, 'WINT/HD/2026/01/001');
  await openNav(page, 'Payments');
  await expect(
    page.getByRole('heading', { name: 'Hair Dressing', exact: false }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: /Beautician/ })).toBeVisible();
  await expect(page.getByText('Payments received').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Void/ })).toHaveCount(0);
});

test.describe('small phone (360px)', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('payment pages fit and are easy to tap', async ({ page }) => {
    await login(page, 'admin');
    await openNav(page, 'Payments');
    await expect(page.getByText('Still to collect')).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);

    await page
      .getByText('Kavindi Sewwandi Silva')
      .filter({ visible: true })
      .first()
      .click();
    await expect(
      page.getByTestId('fee-account-WINT/HD/2026/01/001'),
    ).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
    await page
      .getByTestId('fee-account-WINT/HD/2026/01/001')
      .getByRole('button', { name: 'Record payment' })
      .click();
    await expectNoHorizontalScroll(page);
  });
});
