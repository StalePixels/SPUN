import { test as base } from "@playwright/test";
import { makeApiKey, signedJson } from "../support/api";
import { appCategoryIds, insertCategory, removeApps, removeCategories } from "../support/db";
import { listedAppIds, uniqueSlug } from "../support/categories";
import {
  clickHydrated,
  createApp,
  expect,
  pathname,
  skipAppFormChecks,
  uniqueTitle,
  uploadRelease,
} from "../support/pages";
import { makeZip, sampleEntries, tempFiles } from "../support/zips";

// The test's categories and app exist only for this test and are removed
// outright at the end.
type Fixture = {
  category(parentId?: number): Promise<{ id: number; slug: string }>;
  app(title: string, slugs: string[]): Promise<string>;
};

const test = base.extend<{ made: Fixture }>({
  made: [
    async ({ page }, provide) => {
      const categories: number[] = [];
      const apps: string[] = [];
      await provide({
        async category(parentId) {
          const slug = uniqueSlug();
          const id = await insertCategory(slug, `E2E ${slug}`, `/e2e/${slug}`, 1, parentId);
          categories.push(id);
          return { id, slug };
        },
        async app(title, slugs) {
          const id = await createApp(page, title, "", slugs);
          apps.push(id);
          return id;
        },
      });
      await removeApps(apps);
      await removeCategories(categories);
    },
    { timeout: 30_000 },
  ],
});

test("an app needs a category; with two, it shows on both category pages and not on a third", async ({
  page,
  made,
}) => {
  const first = await made.category();
  const second = await made.category();
  const third = await made.category();

  await page.goto("/publish/new");
  await skipAppFormChecks(page);
  await page.getByTestId("app-title").fill(uniqueTitle("NoCategory"));
  await clickHydrated(page.getByTestId("app-submit"));
  await expect(page.getByTestId("form-error")).toHaveAttribute("data-error", "category.missing");
  expect(pathname(page)).toBe("/publish/new");

  const id = await made.app(uniqueTitle("TwoCategories"), [first.slug, second.slug]);
  expect(await appCategoryIds(id)).toEqual([first.id, second.id]);

  const files = tempFiles();
  try {
    await uploadRelease(page, { version: "1.0", file: files.write("app.zip", makeZip(sampleEntries())) });
    await expect(page).toHaveURL(new RegExp(`/publish/apps/${id}/releases/1$`));
  } finally {
    files.remove();
  }

  expect(await listedAppIds(page, `/catalogue/${first.slug}`)).toEqual([id]);
  expect(await listedAppIds(page, `/catalogue/${second.slug}`)).toEqual([id]);
  expect(await listedAppIds(page, `/catalogue/${third.slug}`)).toEqual([]);

  await page.goto(`/catalogue/${id}`);
  await expect(page.getByTestId(`public-app-category-${first.slug}`)).toBeVisible();
  await expect(page.getByTestId(`public-app-category-${second.slug}`)).toBeVisible();
  await expect(page.getByTestId(`public-app-category-${third.slug}`)).toHaveCount(0);
});

test("a sub-category alone is enough for an app, and the API gives its parent", async ({ page, made }) => {
  const parent = await made.category();
  const sub = await made.category(parent.id);
  const id = await made.app(uniqueTitle("SubCategory"), [sub.slug]);
  expect(await appCategoryIds(id)).toEqual([sub.id]);
  await page.goto(`/publish/apps/${id}/details`);
  await expect(page.getByTestId(`app-category-${sub.slug}`)).toBeChecked();
  await expect(page.getByTestId(`app-category-${parent.slug}`)).not.toBeChecked();

  const key = await makeApiKey(page);
  const { body } = await signedJson(page.request, key, "GET", "/api/categories");
  const listed = body.categories as { id: number; parent: number | null }[];
  const at = listed.findIndex((category) => category.id === parent.id);
  expect(listed[at]).toEqual({ id: parent.id, name: `E2E ${parent.slug}`, parent: null });
  expect(listed[at + 1]).toEqual({ id: sub.id, name: `E2E ${sub.slug}`, parent: parent.id });
});
