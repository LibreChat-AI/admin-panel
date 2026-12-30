import { test, expect } from '@playwright/test';
import { LIVE, MOCK_FIXTURES_SKIP_REASON } from './live';

test.describe('Projects of a person', () => {
  test.skip(LIVE, MOCK_FIXTURES_SKIP_REASON);
  test.describe.configure({ mode: 'serial' });

  test('hands a project to one of its members', async ({ page }) => {
    await page.goto('/access?tab=projects');
    await page.waitForLoadState('networkidle');
    await page.getByRole('combobox').fill('Bob');
    await page.getByRole('option', { name: /Bob Martinez/ }).click();

    const dialog = page.getByRole('dialog');
    const list = page.getByRole('region', { name: 'Projects' });
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await expect(list.getByRole('listitem').filter({ hasText: 'Personal notes' })).toContainText(
      'No members to hand over to',
    );

    await list.getByRole('button', { name: 'Hand over Website relaunch' }).click();
    await expect(dialog.getByRole('radio')).toHaveCount(2);

    await dialog.getByRole('radio', { name: 'Carol Nguyen' }).check();
    await dialog.getByRole('button', { name: 'Make owner' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(
      'Carol Nguyen already has as many projects as allowed.',
    );

    await dialog.getByRole('radio', { name: 'Alice Chen' }).check();
    await dialog.getByRole('button', { name: 'Make owner' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expect(page.getByRole('combobox')).toBeFocused();
  });

  test('deletes a project after asking', async ({ page }) => {
    await page.goto('/access?tab=projects');
    await page.waitForLoadState('networkidle');
    await page.getByRole('combobox').fill('Bob');
    await page.getByRole('option', { name: /Bob Martinez/ }).click();
    const list = page.getByRole('region', { name: 'Projects' });
    await list.getByRole('button', { name: 'Delete Quarterly report' }).click();
    const confirm = page.getByRole('dialog', { name: 'Delete project' });
    await expect(confirm).toContainText('1 person or group loses it');
    await confirm.getByRole('button', { name: 'Delete' }).click();
    await expect(list.getByText('Quarterly report')).toHaveCount(0);
    await expect(page.getByRole('combobox')).toBeFocused();
  });
});
