import type { Page } from "@playwright/test";
import { motdRows, removeMotds } from "./db";
import { clickHydrated, expect, test as base, waitForHydration } from "./pages";

// Every test starts and ends with no message at all: `.spun` opens a public one over its screen, and the
// client's MAME tests use this database. A fixture has its own timeout, so the end also runs after a failure.
export const test = base.extend<{ noMotds: void }>({
  noMotds: [
    async ({}, provide) => {
      await removeMotds();
      await provide();
      await removeMotds();
    },
    { auto: true, timeout: 30_000 },
  ],
});

export type MotdIntent = "save" | "publish";

export async function submitMotd(page: Page, text: string | null, intent: MotdIntent): Promise<void> {
  await waitForHydration(page.getByTestId("motd-text"));
  if (text !== null) await page.getByTestId("motd-text").fill(text);
  await clickHydrated(page.getByTestId(`motd-${intent}`));
}

export async function newMotd(page: Page, text: string, intent: MotdIntent): Promise<number> {
  await page.goto("/admin/motd/new");
  await submitMotd(page, text, intent);
  await expect(page).toHaveURL(/\/admin\/motd$/);
  return (await motdRows()).at(-1)!.id;
}

export async function changeMotd(page: Page, id: number, text: string | null, intent: MotdIntent): Promise<void> {
  await page.goto(`/admin/motd/${id}`);
  await submitMotd(page, text, intent);
  await expect(page).toHaveURL(/\/admin\/motd$/);
}

export async function unpublishMotd(page: Page, id: number): Promise<void> {
  await page.goto(`/admin/motd/${id}`);
  await clickHydrated(page.getByTestId("motd-unpublish"));
  await expect(page).toHaveURL(/\/admin\/motd$/);
}
