import { randomBytes } from "node:crypto";
import { test as base, expect } from "@playwright/test";
import {
  categoryBySlug,
  insertApp,
  insertAppWithId,
  insertCategory,
  insertRelease,
  insertUser,
  linkCategory,
  markCategoryDeleted,
  removeCategories,
  removeTestUser,
  setCategoryParent,
} from "../support/db";
import { uniqueSlug } from "../support/categories";
import { clickHydrated, uniqueTitle, waitForHydration } from "../support/pages";

// Every category that a test makes, in the UI or in the database, is removed
// at the end with its app links; so is every user (with their apps) it inserts.
type Made = { slug(): string; category(parentId?: number): Promise<{ id: number; slug: string }>; user(): Promise<string> };

const test = base.extend<{ made: Made }>({
  made: [
    async ({}, provide) => {
      const slugs: string[] = [];
      const users: string[] = [];
      await provide({
        slug() {
          const slug = uniqueSlug();
          slugs.push(slug);
          return slug;
        },
        async category(parentId) {
          const slug = uniqueSlug();
          slugs.push(slug);
          return { id: await insertCategory(slug, `E2E ${slug}`, undefined, 0, parentId), slug };
        },
        async user() {
          const id = await insertUser(`E2E-${Date.now().toString(36)}`.slice(0, 16));
          users.push(id);
          return id;
        },
      });
      for (const id of users) {
        await removeTestUser(id);
      }
      const rows = await Promise.all(slugs.map(categoryBySlug));
      await removeCategories(rows.flatMap((row) => (row ? [row.id] : [])));
    },
    { timeout: 30_000 },
  ],
});

test("an admin adds, edits, deletes and restores a category; reserved slugs and an app id form are refused", async ({ page, made }) => {
  const slug = made.slug();
  await page.goto("/admin/categories");
  const add = page.getByTestId("category-add");
  // A form action clears the fields after each submit, so each one fills them all.
  const fillAdd = async (slugValue: string, installDir = "/e2e/added", specificity = "3") => {
    await add.getByTestId("category-slug").fill(slugValue);
    await add.getByTestId("category-name").fill("E2E Added");
    await add.getByTestId("category-install-dir").fill(installDir);
    await add.getByTestId("category-specificity").fill(specificity);
    await clickHydrated(add.getByTestId("category-submit"));
  };
  await fillAdd("publish");
  await expect(add.getByTestId("form-error")).toHaveAttribute("data-error", "category.reserved");
  expect(await categoryBySlug("publish")).toBeUndefined();

  await fillAdd("abc123");
  await expect(add.getByTestId("form-error")).toHaveAttribute("data-error", "category.appIdForm");
  expect(await categoryBySlug("abc123")).toBeUndefined();

  await fillAdd("featured");
  await expect(add.getByTestId("form-error")).toHaveAttribute("data-error", "category.reserved");
  expect(await categoryBySlug("featured")).toBeUndefined();

  await fillAdd(slug, "/e2e/added", "-1");
  await expect(add.getByTestId("form-error")).toHaveAttribute("data-error", "category.specificity");
  expect(await categoryBySlug(slug)).toBeUndefined();

  await fillAdd(slug, "/sys/e2e");
  await expect(add.getByTestId("form-error")).toHaveAttribute("data-error", "installDir.banned");
  expect(await categoryBySlug(slug)).toBeUndefined();

  await fillAdd(slug, "e2e\\added\\");
  await expect(add.getByTestId("form-saved")).toBeVisible();
  const added = await categoryBySlug(slug);
  expect(added).toMatchObject({ name: "E2E Added", install_dir: "/e2e/added", specificity: 3, deleted_at: null });

  const edited = made.slug();
  const card = page.getByTestId(`admin-category-${added!.id}`);
  await card.getByTestId("category-slug").fill(edited);
  await card.getByTestId("category-name").fill("E2E Edited");
  await card.getByTestId("category-install-dir").fill("/e2e/edited");
  await card.getByTestId("category-specificity").fill("0");
  await clickHydrated(card.getByTestId("category-submit"));
  await expect(card.getByTestId("form-saved")).toBeVisible();
  expect(await categoryBySlug(slug)).toBeUndefined();
  expect(await categoryBySlug(edited)).toMatchObject({
    id: added!.id,
    name: "E2E Edited",
    install_dir: "/e2e/edited",
    specificity: 0,
  });
  expect((await page.goto(`/catalogue/${edited}`))?.status()).toBe(200);
  expect((await page.goto(`/catalogue/${slug}`))?.status()).toBe(404);

  await page.goto("/admin/categories");
  await clickHydrated(card.getByTestId("category-delete"));
  await expect(card.getByTestId("category-deleted")).toBeVisible();
  expect((await categoryBySlug(edited))?.deleted_at).not.toBeNull();

  await clickHydrated(card.getByTestId("category-restore"));
  await expect(card.getByTestId("category-deleted")).toHaveCount(0);
  expect((await categoryBySlug(edited))?.deleted_at).toBeNull();
});

test("after a category delete, its URL gives not found and the app page does not list it", async ({ page, made }) => {
  const kept = await made.category();
  const gone = await made.category();
  const owner = await made.user();
  const appId = await insertApp(owner, uniqueTitle("CatDelete"));
  await insertRelease(appId, 1, "1.0");
  await linkCategory(appId, kept.id);
  await linkCategory(appId, gone.id);

  await page.goto(`/catalogue/${appId}`);
  await expect(page.getByTestId(`public-app-category-${gone.slug}`)).toBeVisible();
  expect((await page.goto(`/catalogue/${gone.slug}`))?.status()).toBe(200);

  await page.goto("/admin/categories");
  const card = page.getByTestId(`admin-category-${gone.id}`);
  await clickHydrated(card.getByTestId("category-delete"));
  await expect(card.getByTestId("category-deleted")).toBeVisible();

  expect((await page.goto(`/catalogue/${gone.slug}`))?.status()).toBe(404);
  await page.goto(`/catalogue/${appId}`);
  await expect(page.getByTestId(`public-app-category-${kept.slug}`)).toBeVisible();
  await expect(page.getByTestId(`public-app-category-${gone.slug}`)).toHaveCount(0);
});

test("an admin adds a sub-category and changes its parent; the list offers only valid parents", async ({ page, made }) => {
  const [first, second, gone] = [await made.category(), await made.category(), await made.category()];
  await markCategoryDeleted(gone.id);
  const slug = made.slug();
  await page.goto("/admin/categories");
  const add = page.getByTestId("category-add");
  await add.getByTestId("category-slug").fill(slug);
  await add.getByTestId("category-name").fill("E2E Sub");
  await add.getByTestId("category-install-dir").fill("/e2e/sub");
  await add.getByTestId("category-parent").selectOption(String(first.id));
  await clickHydrated(add.getByTestId("category-submit"));
  await expect(add.getByTestId("form-saved")).toBeVisible();
  const sub = (await categoryBySlug(slug))!;
  expect(sub.parent_id).toBe(first.id);

  const values = (id: number) =>
    page
      .getByTestId(`admin-category-${id}`)
      .getByTestId("category-parent")
      .locator("option")
      .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
  const card = page.getByTestId(`admin-category-${sub.id}`);
  await expect(card.getByTestId("category-parent")).toHaveValue(String(first.id));
  const offered = await values(sub.id);
  expect(offered).toEqual(expect.arrayContaining(["", String(first.id), String(second.id)]));
  expect(offered).not.toContain(String(sub.id));
  expect(offered).not.toContain(String(gone.id));
  expect(await values(second.id)).not.toContain(String(sub.id));
  expect(await values(first.id), "a category with sub-categories cannot get a parent").toEqual([""]);

  await card.getByTestId("category-parent").selectOption(String(second.id));
  await clickHydrated(card.getByTestId("category-submit"));
  await expect(card.getByTestId("form-saved")).toBeVisible();
  expect((await categoryBySlug(slug))?.parent_id).toBe(second.id);
  // The saved parent shows without a reload, so a second save cannot undo it.
  await expect(card.getByTestId("category-parent")).toHaveValue(String(second.id));

  await card.getByTestId("category-parent").selectOption("");
  await clickHydrated(card.getByTestId("category-submit"));
  await expect.poll(async () => (await categoryBySlug(slug))?.parent_id).toBeNull();
});

test("a sub-category with no install directory suggests its parent's; a top-level category must have one", async ({ page, made }) => {
  const parent = await made.category();
  const slug = made.slug();
  await page.goto("/admin/categories");
  const add = page.getByTestId("category-add");
  const fillAdd = async (parentId: string) => {
    await add.getByTestId("category-slug").fill(slug);
    await add.getByTestId("category-name").fill("E2E No directory");
    await add.getByTestId("category-install-dir").fill("");
    await add.getByTestId("category-parent").selectOption(parentId);
    await clickHydrated(add.getByTestId("category-submit"));
  };
  await fillAdd("");
  await expect(add.getByTestId("form-error")).toHaveAttribute("data-error", "installDir.missing");
  expect(await categoryBySlug(slug)).toBeUndefined();

  await fillAdd(String(parent.id));
  await expect(add.getByTestId("form-saved")).toBeVisible();
  expect(await categoryBySlug(slug)).toMatchObject({ parent_id: parent.id, install_dir: "" });

  // An app with a directory of its own gets no suggestion.
  const appId = await insertAppWithId(randomBytes(3).toString("hex"), await made.user(), uniqueTitle("NoDir"));
  await page.goto(`/admin/apps/${appId}/details`);
  await waitForHydration(page.getByTestId("app-submit"));
  await page.getByTestId("app-title").fill("No Dir");
  await page.getByTestId(`app-category-${slug}`).check();
  await expect(page.getByTestId("app-install-dir")).toHaveValue(`/e2e/${parent.slug}/no-dir`);
});

test("a parent that stopped being valid after the page opened is refused, for a new and for a stored category", async ({
  page,
  made,
}) => {
  const [top, parent, child] = [await made.category(), await made.category(), await made.category()];
  const slug = made.slug();
  await page.goto("/admin/categories");
  const add = page.getByTestId("category-add");
  await add.getByTestId("category-slug").fill(slug);
  await add.getByTestId("category-name").fill("E2E Refused");
  await add.getByTestId("category-install-dir").fill("/e2e/refused");
  await add.getByTestId("category-parent").selectOption(String(parent.id));
  await markCategoryDeleted(parent.id);
  await clickHydrated(add.getByTestId("category-submit"));
  await expect(add.getByTestId("form-error")).toHaveAttribute("data-error", "category.parent");
  expect(await categoryBySlug(slug)).toBeUndefined();

  const card = page.getByTestId(`admin-category-${top.id}`);
  await card.getByTestId("category-parent").selectOption(String(parent.id));
  await clickHydrated(card.getByTestId("category-submit"));
  await expect(card.getByTestId("form-error")).toHaveAttribute("data-error", "category.parent");

  const other = await made.category();
  await page.reload();
  await card.getByTestId("category-parent").selectOption(String(other.id));
  await setCategoryParent(child.id, top.id);
  await clickHydrated(card.getByTestId("category-submit"));
  await expect(card.getByTestId("form-error")).toHaveAttribute("data-error", "category.hasSubcategories");
  expect((await categoryBySlug(top.slug))?.parent_id).toBeNull();
});

test("a category with live sub-categories is not deleted, and a sub-category is not restored under a bad parent", async ({
  page,
  made,
}) => {
  const [top, parent] = [await made.category(), await made.category()];
  const sub = await made.category(parent.id);
  await page.goto("/admin/categories");
  const status = (id: number) => page.getByTestId(`admin-category-${id}`).getByTestId("category-status");

  await clickHydrated(status(parent.id).getByTestId("category-delete"));
  await expect(status(parent.id).getByTestId("form-error")).toHaveAttribute("data-error", "category.hasSubcategories");
  expect((await categoryBySlug(parent.slug))?.deleted_at).toBeNull();

  await clickHydrated(status(sub.id).getByTestId("category-delete"));
  await expect(status(sub.id).getByTestId("category-restore")).toBeVisible();
  await clickHydrated(status(parent.id).getByTestId("category-delete"));
  await expect(status(parent.id).getByTestId("category-restore")).toBeVisible();

  await clickHydrated(status(sub.id).getByTestId("category-restore"));
  await expect(status(sub.id).getByTestId("form-error")).toHaveAttribute("data-error", "category.parent");
  expect((await categoryBySlug(sub.slug))?.deleted_at).not.toBeNull();

  await clickHydrated(status(parent.id).getByTestId("category-restore"));
  await expect(status(parent.id).getByTestId("category-delete")).toBeVisible();
  await setCategoryParent(parent.id, top.id);
  await page.reload();
  await clickHydrated(status(sub.id).getByTestId("category-restore"));
  await expect(status(sub.id).getByTestId("form-error")).toHaveAttribute("data-error", "category.parent");

  await setCategoryParent(parent.id, null);
  await clickHydrated(status(sub.id).getByTestId("category-restore"));
  await expect(status(sub.id).getByTestId("category-delete")).toBeVisible();
  expect((await categoryBySlug(sub.slug))?.deleted_at).toBeNull();
});
