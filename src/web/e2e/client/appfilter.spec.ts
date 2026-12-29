import type { Page } from "@playwright/test";
import { makeApiKey, signedJson } from "../support/api";
import { uniqueSlug } from "../support/categories";
import {
  insertAlias,
  insertApp,
  insertCategory,
  insertUser,
  linkCategory,
  markAppDeleted,
  removeApps,
  removeCategories,
  removeTestUser,
  setAppVisibility,
  userByUsername,
} from "../support/db";
import { expect, test as base, waitForHydration } from "../support/pages";
import { accounts } from "../support/settings";

type Data = { stamp: string; slug: string; category: number; parent: { id: number; slug: string }; game: string; bare: string };

// Titles share a stamp, so a search for it shows only these apps. The deleted
// app and the other publisher's app must never show.
const test = base.extend<{ data: Data }>({
  data: [
    async ({}, provide) => {
      const stamp = `h${Date.now().toString(36).slice(-8)}`;
      const client = await userByUsername(accounts.client.username);
      const other = await insertUser(`e2er${stamp}`);
      const game = await insertApp(client.id, `${stamp} Game`);
      const bare = await insertApp(client.id, `${stamp} Bare`);
      const gone = await insertApp(client.id, `${stamp} Gone`);
      await insertApp(other, `${stamp} Theirs`);
      const slug = uniqueSlug();
      const parent = { id: await insertCategory(`${slug}-p`, `${slug}-p`), slug: `${slug}-p` };
      const category = await insertCategory(slug, slug, undefined, 0, parent.id);
      await linkCategory(game, category);
      await setAppVisibility(bare, "secret");
      await markAppDeleted(gone);
      await insertAlias(`${stamp}al`, bare);
      await provide({ stamp, slug, category, parent, game, bare });
      await removeApps([game, bare, gone]);
      await removeTestUser(other);
      await removeCategories([category, parent.id]);
    },
    { timeout: 30_000 },
  ],
});

async function expectApps(page: Page, ids: string[]): Promise<void> {
  await expect(page.getByTestId(/^app-[0-9a-z]{6}$/)).toHaveCount(ids.length);
  for (const id of ids) {
    await expect(page.getByTestId(`app-${id}`), id).toBeVisible();
  }
}

test("a publisher searches and filters their own live apps", async ({ page, data }) => {
  await page.goto("/publish");
  await waitForHydration(page.getByTestId("apps-q"));
  await expect(page.getByTestId("apps-owner")).toHaveCount(0);
  await expect(page.getByTestId("apps-status")).toHaveCount(0);

  for (const [text, ids] of [
    [data.stamp.toUpperCase(), [data.game, data.bare]],
    [data.game, [data.game]],
    [`${data.stamp}al`, [data.bare]],
    [`${data.stamp}%`, []],
  ] as [string, string[]][]) {
    await page.getByTestId("apps-q").fill(text);
    await page.getByTestId("apps-search").click();
    await expect(page).toHaveURL((url) => url.pathname === "/publish" && url.searchParams.get("q") === text);
    await expectApps(page, ids);
  }
  await expect(page.getByTestId("apps-empty")).toBeVisible();

  // The text is typed but not sent: the change of a list takes it along.
  await page.getByTestId("apps-q").fill(data.stamp);
  await page.getByTestId("apps-category").selectOption(data.slug);
  await expectApps(page, [data.game]);
  await page.getByTestId("apps-category").selectOption("_none");
  await expectApps(page, [data.bare]);
  await page.getByTestId("apps-category").selectOption(data.parent.slug);
  await expectApps(page, [data.game]);
  await page.getByTestId("apps-category").selectOption("_none");
  await expectApps(page, [data.bare]);
  await page.getByTestId("apps-visibility").selectOption("listed");
  await expectApps(page, []);
  await page.goBack();
  await expect(page.getByTestId("apps-visibility")).toHaveValue("");
  await expectApps(page, [data.bare]);

  await page.goto(`/publish?q=${data.stamp}&status=all`);
  await expectApps(page, [data.game, data.bare]);
});

test("GET /api/apps takes the same filters", async ({ page, data }) => {
  const key = await makeApiKey(page);
  for (const [query, ids] of [
    ["", [data.bare, data.game]],
    [`&category=${data.category}`, [data.game]],
    [`&category=${data.parent.id}`, [data.game]],
    ["&category=_none", [data.bare]],
    ["&visibility=secret", [data.bare]],
    [`&visibility=secret&category=${data.category}`, []],
  ] as [string, string[]][]) {
    const { status, body } = await signedJson(page.request, key, "GET", `/api/apps?q=${data.stamp}${query}`);
    expect(status, query).toBe(200);
    expect((body.apps as { id: string }[]).map(({ id }) => id), query).toEqual(ids);
  }
});
