import type { Page } from "@playwright/test";
import {
  categoryBySlug,
  insertAlias,
  insertApp,
  insertCategory,
  insertUser,
  linkCategory,
  markAppDeleted,
  removeCategories,
  removeTestUser,
  setCategoryParent,
  setAppVisibility,
} from "../support/db";
import { uniqueSlug } from "../support/categories";
import { test as base, expect, waitForHydration } from "../support/pages";

type Data = { stamp: string; slug: string; owner: string; other: string; game: string; bare: string; gone: string; theirs: string };

// Titles share a stamp, so a search for it shows only these apps.
const test = base.extend<{ data: Data }>({
  data: [
    async ({}, provide) => {
      const stamp = `f${Date.now().toString(36).slice(-8)}`;
      const [owner, other] = [`e2eo${stamp}`, `e2ep${stamp}`];
      const users = [await insertUser(owner), await insertUser(other)];
      const game = await insertApp(users[0], `${stamp} Game`);
      const bare = await insertApp(users[0], `${stamp} Bare`);
      const gone = await insertApp(users[0], `${stamp} Gone`);
      const theirs = await insertApp(users[1], `${stamp} Theirs`);
      const slug = uniqueSlug();
      const category = await insertCategory(slug, slug);
      await linkCategory(game, category);
      await setAppVisibility(bare, "secret");
      await markAppDeleted(gone);
      await insertAlias(`${stamp}al`, theirs);
      await provide({ stamp, slug, owner, other, game, bare, gone, theirs });
      for (const id of users) {
        await removeTestUser(id);
      }
      await removeCategories([category]);
    },
    { timeout: 30_000 },
  ],
});

async function expectApps(page: Page, ids: string[]): Promise<void> {
  const rows = page.getByTestId(/^admin-app-[0-9a-z]{6}$/);
  await expect(rows).toHaveCount(ids.length);
  for (const id of ids) {
    await expect(page.getByTestId(`admin-app-${id}`), id).toBeVisible();
  }
}

test("search finds a title, an app id and an alias", async ({ page, data }) => {
  await page.goto("/admin/apps");
  await waitForHydration(page.getByTestId("apps-q"));
  for (const [text, ids] of [
    [data.stamp.toUpperCase(), [data.game, data.bare, data.theirs]],
    [`${data.stamp} ga`, [data.game]],
    [data.bare, [data.bare]],
    [`${data.stamp}al`, [data.theirs]],
    [`${data.stamp}%`, []],
  ] as [string, string[]][]) {
    await page.getByTestId("apps-q").fill(text);
    await page.getByTestId("apps-search").click();
    await expect(page).toHaveURL((url) => url.searchParams.get("q") === text);
    await expectApps(page, ids);
  }
  await expect(page.getByTestId("admin-apps-empty")).toBeVisible();
});

test("the filters work together, keep the search, and Back undoes them", async ({ page, data }) => {
  await page.goto("/admin/apps");
  await waitForHydration(page.getByTestId("apps-q"));
  // The text is typed but not sent: the change of a list takes it along.
  await page.getByTestId("apps-q").fill(data.stamp);
  await page.getByTestId("apps-owner").selectOption(data.owner);
  await expectApps(page, [data.game, data.bare]);

  await page.getByTestId("apps-status").selectOption("all");
  await expectApps(page, [data.game, data.bare, data.gone]);
  await page.getByTestId("apps-status").selectOption("deleted");
  await expectApps(page, [data.gone]);
  await page.goBack();
  await expect(page.getByTestId("apps-status")).toHaveValue("all");
  await expectApps(page, [data.game, data.bare, data.gone]);

  await page.getByTestId("apps-visibility").selectOption("secret");
  await expectApps(page, [data.bare]);
  await page.getByTestId("apps-visibility").selectOption("");
  await expectApps(page, [data.game, data.bare, data.gone]);

  await page.getByTestId("apps-category").selectOption("_none");
  await expectApps(page, [data.bare, data.gone]);
  await page.getByTestId("apps-category").selectOption(data.slug);
  await expectApps(page, [data.game]);
  await expect(page.getByTestId("admin-app-categories")).toHaveText(data.slug);

  const parentSlug = `${data.slug}-p`;
  const parent = await insertCategory(parentSlug, parentSlug);
  try {
    await setCategoryParent((await categoryBySlug(data.slug))!.id, parent);
    await page.reload();
    await waitForHydration(page.getByTestId("apps-category"));
    await page.getByTestId("apps-category").selectOption(parentSlug);
    await expect(page).toHaveURL((url) => url.searchParams.get("category") === parentSlug);
    await expectApps(page, [data.game]);
  } finally {
    await removeCategories([parent]);
  }
});

test("an owner's name and app count open that owner's apps", async ({ page, data }) => {
  await page.goto(`/admin/apps?q=${data.game}`);
  await page.getByTestId("admin-app-owner-link").click();
  await expect(page.getByTestId("apps-owner")).toHaveValue(data.owner);

  await page.goto("/admin/users");
  await page.getByRole("row").filter({ hasText: data.other }).getByTestId("user-apps").click();
  await expect(page.getByTestId("apps-owner")).toHaveValue(data.other);
  await expectApps(page, [data.theirs]);
});

test("the list has 50 apps to a page, and the pages keep the filters", async ({ page }) => {
  const stamp = `g${Date.now().toString(36).slice(-8)}`;
  const user = await insertUser(`e2eq${stamp}`);
  try {
    const ids: string[] = [];
    for (let i = 10; i < 61; i++) {
      ids.push(await insertApp(user, `${stamp} ${i}`));
    }
    await page.goto(`/admin/apps?q=${stamp}`);
    await expectApps(page, ids.slice(0, 50));
    await page.getByTestId("admin-apps-next").click();
    await expectApps(page, ids.slice(50));
    await expect(page.getByTestId("admin-apps-next")).toHaveCount(0);
    await page.getByTestId("admin-apps-previous").click();
    await expectApps(page, ids.slice(0, 50));
  } finally {
    await removeTestUser(user);
  }
});
