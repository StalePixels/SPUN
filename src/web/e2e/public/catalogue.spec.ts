import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Locator } from "@playwright/test";
import {
  insertAlias,
  insertApp,
  insertRelease,
  insertUser,
  liveCategorySlugs,
  removeTestUser,
  releaseTime,
  setReleaseCreatedAt,
  setReleaseDate,
} from "../support/db";
import { formatDay, pathname, releaseFile, todayUtc } from "../support/pages";
import { catalogueRow, expect, test } from "../support/publisher";
import { accounts, settings } from "../support/settings";

const client = accounts.client;

// The client may have only one test app live at a time (the default app limit),
// so each case uses the app of the one before it, or a new one after a delete.
test("a published app shows in the catalogue with its latest version; apps that are not public do not", async ({
  page,
  publisher,
}) => {
  const expectNotPublic = async (id: string) => {
    expect(await catalogueRow(page, id), id).toBeNull();
    expect((await page.goto(`/catalogue/${id}`))?.status(), id).toBe(404);
  };

  const shown = await publisher.create("Shown");
  await publisher.upload(shown, "1.0", 1);
  await publisher.upload(shown, "1.1", 2);
  const row = await catalogueRow(page, shown);
  expect(row, "the published app is in the catalogue").not.toBeNull();
  await expect(row!.getByTestId("catalogue-version")).toHaveText("1.1");
  await expect(row!.getByTestId("catalogue-publisher")).toHaveText(client.username);
  await expect(row!.getByTestId("catalogue-date")).toHaveText(formatDay(todayUtc()));
  await row!.click();
  await expect(page).toHaveURL((url) => url.pathname === `/catalogue/${shown}`);

  await publisher.deleteApp(shown);
  await expectNotPublic(shown);

  const hidden = await publisher.create("NoRelease");
  await expectNotPublic(hidden);
  await publisher.upload(hidden, "1.0", 1);
  await publisher.deleteRelease(hidden, 1);
  await expectNotPublic(hidden);
});

test("the app page lists the live releases, and not the deleted ones", async ({ page, publisher }) => {
  const id = await publisher.create("Releases", "Public description");
  await publisher.upload(id, "1.0", 1);
  await publisher.upload(id, "1.1", 2);
  await publisher.upload(id, "1.2", 3);
  await publisher.deleteRelease(id, 2);

  await page.goto(`/catalogue/${id}`);
  await expect(page.getByTestId("public-app-publisher")).toHaveText(client.username);
  await expect(page.getByTestId("public-app-description")).toHaveText("Public description");
  await expect(page.getByTestId("public-app-version")).toHaveText("1.2");
  const listed = await page.getByTestId(/^public-release-\d+$/).evaluateAll((items) =>
    items.map((item) => item.getAttribute("data-testid")),
  );
  expect(listed).toEqual(["public-release-3", "public-release-1"]);
});

// The image loaded, at the Next's pixel size.
async function naturalWidth(image: Locator): Promise<number> {
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete)).toBe(true);
  return image.evaluate((element: HTMLImageElement) => element.naturalWidth);
}

test("an app with no main screenshot shows the placeholder in the catalogue and on its page", async ({
  page,
  publisher,
}) => {
  const id = await publisher.create("Placeholder");
  await publisher.upload(id, "1.0", 1);

  let row = await catalogueRow(page, id);
  expect(await naturalWidth(row!.getByTestId("catalogue-placeholder"))).toBe(320);
  await expect(row!.getByTestId("catalogue-placeholder")).toHaveAttribute("src", "/placeholder.png");
  await expect(row!.getByTestId("catalogue-screenshot")).toHaveCount(0);
  await page.goto(`/catalogue/${id}`);
  expect(await naturalWidth(page.getByTestId("public-screenshot-placeholder"))).toBe(320);
  await expect(page.getByTestId("public-screenshot-placeholder")).toHaveAttribute("src", "/placeholder.png");
  await expect(page.getByTestId(/^public-screenshot-\d$/)).toHaveCount(0);

  await publisher.uploadScreenshot(id, 2);
  await page.goto(`/catalogue/${id}`);
  await expect(page.getByTestId("public-screenshot-placeholder")).toBeVisible();
  expect(await naturalWidth(page.getByTestId("public-screenshot-2"))).toBe(320);
  await expect(page.getByTestId("public-screenshot-1")).toHaveCount(0);
  row = await catalogueRow(page, id);
  await expect(row!.getByTestId("catalogue-placeholder")).toBeVisible();
  await expect(row!.getByTestId("catalogue-screenshot")).toHaveCount(0);

  await publisher.uploadScreenshot(id, 1);
  row = await catalogueRow(page, id);
  await expect(row!.getByTestId("catalogue-screenshot")).toBeVisible();
  await expect(row!.getByTestId("catalogue-placeholder")).toHaveCount(0);
  await page.goto(`/catalogue/${id}`);
  expect(await naturalWidth(page.getByTestId("public-screenshot-1"))).toBe(320);
  await expect(page.getByTestId("public-screenshot-2")).toBeVisible();
  await expect(page.getByTestId("public-screenshot-placeholder")).toHaveCount(0);
});

test("the download is the latest zip from the data directory; a deleted app gives 404", async ({
  page,
  publisher,
}) => {
  const id = await publisher.create("Download");
  await publisher.upload(id, "1.0", 1);
  await publisher.upload(id, "2.0", 2);

  await page.goto(`/catalogue/${id}`);
  await expect(page.getByTestId("public-app-download")).toHaveAttribute("href", `/catalogue/${id}/download`);

  // The button first offers the .spun command; a ticked box skips that from then on.
  await page.getByTestId("public-app-download").click();
  await expect(page.getByTestId("download-modal")).toBeVisible();
  await expect(page.getByTestId("download-modal-command")).toHaveText(
    `.nbnget /dot/spun : ../spun get spun : .spun get ${id}`,
  );
  await page.getByTestId("download-modal-hide").check();
  const fromModal = page.waitForEvent("download");
  await page.getByTestId("download-modal-zip").click();
  expect((await fromModal).suggestedFilename()).toBe(`${id}-0002.zip`);
  await expect(page.getByTestId("download-modal")).toBeHidden();

  await page.reload();
  const direct = page.waitForEvent("download");
  await page.getByTestId("public-app-download").click();
  expect((await direct).suggestedFilename()).toBe(`${id}-0002.zip`);
  await expect(page.getByTestId("download-modal")).toBeHidden();

  const response = await page.request.get(`/catalogue/${id}/download`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/zip");
  expect(response.headers()["content-disposition"]).toBe(`attachment; filename="${id}-0002.zip"`);
  expect(Buffer.compare(await response.body(), readFileSync(releaseFile(client.username, id, 2)))).toBe(0);

  await publisher.deleteApp(id);
  expect((await page.request.get(`/catalogue/${id}/download`)).status()).toBe(404);
});

test("/publish sends an anonymous user to the front page, where the navbar has Log in", async ({ page }) => {
  await page.goto("/publish");
  expect(pathname(page)).toBe("/");
  const navbar = page.getByTestId("navbar");
  await expect(navbar.getByTestId("nav-login")).toBeVisible();
  await expect(navbar.getByTestId("nav-publish")).toHaveCount(0);
  await expect(navbar.getByTestId("nav-logout")).toHaveCount(0);
});

test("the home page links to the zip of the app that the alias spun points to, only while it has a release", async ({
  page,
  publisher,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("get-spun")).toHaveCount(0);
  await page.getByTestId("home-catalogue").click();
  await expect(page).toHaveURL((url) => url.pathname === "/catalogue");
  await expect(page.getByTestId("catalogue-heading")).toBeVisible();

  const id = await publisher.create("Spun");
  await publisher.upload(id, "1.0", 1);
  await insertAlias("spun", id);

  await page.goto("/");
  await expect(page.getByTestId("get-spun-download")).toHaveAttribute("href", `/catalogue/${id}/download`);
  await expect(page.getByTestId("get-spun-nbnget")).toContainText(".nbnget /dot/spun : ../spun get spun");
  const response = await page.request.get(`/catalogue/${id}/download`);
  expect(response.status()).toBe(200);
  expect(Buffer.compare(await response.body(), readFileSync(releaseFile(client.username, id, 1)))).toBe(0);

  const [slug] = await liveCategorySlugs();
  await page.goto(`/catalogue/${slug}`);
  await expect(page.getByTestId("catalogue-heading")).toBeVisible();
  await expect(page.getByTestId("get-spun")).toHaveCount(0);

  await publisher.deleteRelease(id, 1);
  await page.goto("/");
  await expect(page.getByTestId("get-spun")).toHaveCount(0);
});

test("/publish/new and /publish/docs send an anonymous user to the front page", async ({ page }) => {
  for (const path of ["/publish/new", "/publish/docs"]) {
    await page.goto(path);
    expect(pathname(page), path).toBe("/");
    await expect(page.getByTestId("publish-menu"), path).toHaveCount(0);
  }
});

test("/get/<alias or id> sends to the app page for a public app only, and is not permanent", async ({ page, publisher }) => {
  const id = await publisher.create("Get");
  const alias = `get${randomBytes(4).toString("hex")}`;
  const statusOf = async (name: string) => (await page.request.get(`/get/${name}`, { maxRedirects: 0 })).status();

  expect(await statusOf(id), "an app with no release is not public").toBe(404);
  await publisher.upload(id, "1.0", 1);
  await insertAlias(alias, id);
  for (const name of [id, id.toUpperCase(), alias, alias.toUpperCase()]) {
    const response = await page.request.get(`/get/${name}`, { maxRedirects: 0 });
    expect(response.status(), name).toBe(307);
    expect(new URL(response.headers()["location"], "http://x").pathname, name).toBe(`/catalogue/${id}`);
  }
  await page.goto(`/get/${alias}`);
  await expect(page.getByTestId("public-app-title")).toBeVisible();

  expect(await statusOf(`no${randomBytes(4).toString("hex")}`)).toBe(404);
  await publisher.deleteRelease(id, 1);
  expect(await statusOf(alias)).toBe(404);
  expect(await statusOf(id)).toBe(404);
});

// The setup's feature of the test app is the live one.
test("/catalogue/featured and /get/featured send to the live feature's app, and are not permanent", async ({ page }) => {
  for (const path of ["/catalogue/featured", "/get/featured"]) {
    const response = await page.request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(307);
    expect(new URL(response.headers()["location"], "http://x").pathname, path).toBe(`/catalogue/${settings.testApp}`);
  }
  await page.goto("/catalogue/featured");
  expect(pathname(page)).toBe(`/catalogue/${settings.testApp}`);
  await expect(page.getByTestId("public-app-title")).toBeVisible();
});

test("the navbar brand goes to the front page and Catalogue to the catalogue", async ({ page }) => {
  await page.goto("/catalogue");
  const navbar = page.getByTestId("navbar");
  await navbar.getByTestId("nav-brand").click();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await navbar.getByTestId("nav-catalogue").click();
  await expect(page).toHaveURL((url) => url.pathname === "/catalogue");
  await expect(page.getByTestId("catalogue-heading")).toBeVisible();
});

test("releases on the same day list newest upload first, not in title order", async ({ page }) => {
  const userId = await insertUser(`e2eo${Date.now().toString(36).slice(-8)}`);
  try {
    const older = await insertApp(userId, `AAA order ${randomBytes(3).toString("hex")}`);
    const newer = await insertApp(userId, `ZZZ order ${randomBytes(3).toString("hex")}`);
    await insertRelease(older, 1, "1.0");
    await insertRelease(newer, 1, "1.0");
    // One date, now, so the two are the first rows and their upload times decide.
    await setReleaseDate(older, 1, await releaseTime(newer, 1));
    await setReleaseCreatedAt(older, 1, "2037-01-01 00:00:01");
    await setReleaseCreatedAt(newer, 1, "2037-01-01 00:00:02");

    await page.goto("/catalogue");
    const ids = await page
      .locator('[data-testid^="catalogue-app-"]')
      .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-testid")));
    const at = (id: string) => ids.indexOf(`catalogue-app-${id}`);
    expect(at(newer), "the newer upload is on the first page").toBeGreaterThanOrEqual(0);
    expect(at(newer)).toBeLessThan(at(older));
  } finally {
    await removeTestUser(userId);
  }
});
