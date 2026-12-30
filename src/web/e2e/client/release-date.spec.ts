import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import {
  appCategoryIds,
  appRow,
  categoryBySlug,
  insertAlias,
  liveCategorySlugs,
  releaseRow,
  releaseTime,
  setReleaseDate,
} from "../support/db";
import { makeApiKey, signedJson } from "../support/api";
import { clickHydrated, expect, localInput, test, uploadRelease, waitForHydration } from "../support/pages";
import { catalogueRow } from "../support/publisher";
import { accounts } from "../support/settings";
import { spun } from "../support/spunServer";
import { makeZip, sampleEntries, tempFiles } from "../support/zips";

const HOUR = 3_600_000;

let files: ReturnType<typeof tempFiles>;
let visitor: Page;

test.beforeEach(async ({ browser }) => {
  files = tempFiles();
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  visitor = await context.newPage();
});
test.afterEach(async () => {
  files.remove();
  await visitor.context().close();
});

// The full minute, as the form has no seconds.
function minuteFromNow(ms: number): Date {
  const date = new Date(Date.now() + ms);
  date.setSeconds(0, 0);
  return date;
}

const inColumn = (date: Date) => date.toISOString().slice(0, 19).replace("T", " ");

async function upload(page: Page, appId: string, version: string, serial: number, releaseDate?: Date) {
  await page.goto(`/publish/apps/${appId}`);
  await uploadRelease(page, {
    version,
    releaseDate: releaseDate && localInput(releaseDate),
    file: files.write(`${version}.zip`, makeZip(sampleEntries())),
  });
  await expect(page).toHaveURL(new RegExp(`/publish/apps/${appId}/releases/${serial}$`));
}

async function inSpunList(appId: string): Promise<boolean> {
  for (let n = 1; ; n++) {
    const reply = await spun(`SPLIST ${n}`);
    if (reply.error !== null) throw new Error(reply.error);
    if (reply.apps.includes(appId)) return true;
    if (n >= reply.pages) return false;
  }
}

async function categorySlugOf(appId: string): Promise<string> {
  const ids = await appCategoryIds(appId);
  for (const slug of await liveCategorySlugs()) {
    const row = await categoryBySlug(slug);
    if (row && ids.includes(row.id)) return slug;
  }
  throw new Error(`App ${appId} has no live category.`);
}

// Every place an anonymous visitor or a Next can find the app, and if it is there.
async function places(appId: string, alias: string): Promise<Record<string, boolean>> {
  const { title } = await appRow(appId);
  const slug = await categorySlugOf(appId);
  const query = encodeURIComponent(title);
  const ok = async (path: string) => (await visitor.request.get(path)).ok();
  const names = async (path: string) => (await (await visitor.request.get(path)).text()).includes(`/catalogue/${appId}`);
  const finds = async (command: string) => {
    const reply = await spun(command);
    return reply.error === null && reply.apps.includes(appId);
  };
  return {
    catalogue: (await catalogueRow(visitor, appId)) !== null,
    search: await names(`/catalogue?q=${query}`),
    category: await names(`/catalogue/${slug}?q=${query}`),
    page: await ok(`/catalogue/${appId}`),
    download: await ok(`/catalogue/${appId}/download`),
    card: await ok(`/catalogue/${appId}/card.png`),
    alias: await ok(`/get/${alias}`),
    markdown: await ok(`/catalogue/${appId}.md`),
    markdownSearch: await names(`/catalogue.md?q=${query}`),
    SPLIST: await inSpunList(appId),
    SPFIND: await finds(`SPFIND 1 ${title}`),
    SPCAT: await finds(`SPCAT ${slug} 1 ${title}`),
    SPINFO: (await spun(`SPINFO ${appId}`)).error === null,
    SPINFO_alias: (await spun(`SPINFO ${alias}`)).error === null,
    SPCLOG: (await spun(`SPCLOG ${appId} 1`)).error === null,
    SPDEPS: (await spun(`SPDEPS ${appId} 1`)).error === null,
  };
}

const all = (found: Record<string, boolean>, value: boolean) =>
  Object.fromEntries(Object.keys(found).map((place) => [place, value]));

test("an app with only a future release is in no public place, its publisher sees it, and it comes out at its time", async ({
  page,
  apps,
}) => {
  const id = await apps.create("Future");
  const alias = `e2e-${randomBytes(4).toString("hex")}`;
  await insertAlias(alias, id);
  const at = minuteFromNow(26 * HOUR);
  await upload(page, id, "1.0", 1, at);

  expect(await releaseTime(id, 1)).toBe(inColumn(at));
  const time = page.getByTestId("release-time");
  await expect(page.getByTestId("release-scheduled")).toBeVisible();
  await expect(time).toHaveAttribute("datetime", at.toISOString().replace(".000Z", "Z"));
  await page.goto(`/publish/apps/${id}`);
  await expect(page.getByTestId("release-1").getByTestId("release-scheduled")).toBeVisible();
  await expect(page.getByTestId("release-1").getByTestId("release-time")).toBeVisible();

  const before = await places(id, alias);
  expect(before).toEqual(all(before, false));

  await setReleaseDate(id, 1, inColumn(new Date(Date.now() - 60_000)));
  const after = await places(id, alias);
  expect(after).toEqual(all(after, true));
  await page.reload();
  await expect(page.getByTestId("release-1")).toBeVisible();
  await expect(page.getByTestId("release-scheduled")).toHaveCount(0);
});

test("a future update is not offered before its time, and its version is taken", async ({ page, apps }) => {
  const id = await apps.create("Update");
  await upload(page, id, "1.0", 1);
  await upload(page, id, "1.1", 2, minuteFromNow(26 * HOUR));

  const offered = async () => {
    await visitor.goto(`/catalogue/${id}`);
    const download = await visitor.request.get(`/catalogue/${id}/download`);
    const info = await spun(`SPINFO ${id}`);
    const markdown = await (await visitor.request.get(`/catalogue/${id}.md`)).text();
    return {
      version: await visitor.getByTestId("public-app-version").textContent(),
      releases: await visitor.getByTestId(/^public-release-\d+$/).count(),
      file: /filename="([^"]+)"/.exec(download.headers()["content-disposition"])?.[1],
      markdown: markdown.includes("### Version 1.1"),
      info: info.error === null ? info.total : info.error,
      changelog: (await spun(`SPCLOG ${id} 2`)).error,
      depends: (await spun(`SPDEPS ${id} 2`)).error,
    };
  };
  expect(await offered()).toEqual({
    version: "1.0",
    releases: 1,
    file: `${id}-0001.zip`,
    markdown: false,
    info: 1,
    changelog: "NoRelease_ERROR",
    depends: "NoRelease_ERROR",
  });

  await page.goto(`/publish/apps/${id}`);
  await uploadRelease(page, { version: "1.1", file: files.write("again.zip", makeZip(sampleEntries())) });
  await expect(page.getByTestId("form-error")).toHaveAttribute("data-error", "version.taken");
  expect(await releaseRow(id, 3)).toBeUndefined();

  await setReleaseDate(id, 2, inColumn(new Date(Date.now() - 60_000)));
  expect(await offered()).toEqual({
    version: "1.1",
    releases: 2,
    file: `${id}-0002.zip`,
    markdown: true,
    info: 2,
    changelog: null,
    depends: null,
  });
});

test("while a release waits, no release can come out before it: not an upload and not a republish", async ({ page, apps }) => {
  const id = await apps.create("Waits");
  await upload(page, id, "1.0", 1);
  const at = minuteFromNow(26 * HOUR);
  await upload(page, id, "1.1", 2, at);

  const refused = async (releaseDate?: Date) => {
    await page.goto(`/publish/apps/${id}`);
    await uploadRelease(page, {
      version: "1.2",
      releaseDate: releaseDate && localInput(releaseDate),
      file: files.write("early.zip", makeZip(sampleEntries())),
    });
    await expect(page.getByTestId("form-error")).toHaveAttribute("data-error", "release.waiting");
    expect(await releaseRow(id, 3)).toBeUndefined();
  };
  await refused();
  await refused(minuteFromNow(2 * HOUR));

  await page.goto(`/publish/apps/${id}`);
  await page.getByTestId("republish-version").fill("1.3");
  await clickHydrated(page.getByTestId("republish-submit"));
  await expect(page.getByTestId("form-error")).toHaveAttribute("data-error", "release.waiting");
  expect(await releaseRow(id, 3)).toBeUndefined();

  await upload(page, id, "1.2", 3, at);
  expect(await releaseTime(id, 3)).toBe(inColumn(at));
});

test("the publisher moves the date of a release that waits, puts it out, and then the date is fixed", async ({ page, apps }) => {
  const id = await apps.create("Move");
  await upload(page, id, "1.0", 1, minuteFromNow(26 * HOUR));
  const card = page.getByTestId("release-date-card");
  const set = async (value: string) => {
    await waitForHydration(card.getByTestId("release-date-submit"));
    await card.getByTestId("release-date-edit").fill(value);
    await card.getByTestId("release-date-submit").click();
  };
  const at = minuteFromNow(50 * HOUR);
  await set(localInput(at));
  await expect.poll(() => releaseTime(id, 1)).toBe(inColumn(at));
  await expect(page.getByTestId("release-time")).toHaveAttribute("datetime", at.toISOString().replace(".000Z", "Z"));

  // 1.1 waits longer. Neither may pass the other.
  const later = minuteFromNow(74 * HOUR);
  await upload(page, id, "1.1", 2, later);
  await set(localInput(minuteFromNow(3 * HOUR)));
  await expect(card.getByTestId("form-error")).toHaveAttribute("data-error", "release.waiting");
  await page.goto(`/publish/apps/${id}/releases/1`);
  await set(localInput(minuteFromNow(98 * HOUR)));
  await expect(card.getByTestId("form-error")).toHaveAttribute("data-error", "release.newerFirst");
  expect([await releaseTime(id, 1), await releaseTime(id, 2)]).toEqual([inColumn(at), inColumn(later)]);

  await set("");
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId("release-scheduled")).toHaveCount(0);
  expect((await visitor.request.get(`/catalogue/${id}`)).ok()).toBe(true);

  const key = await makeApiKey(page);
  const put = (serial: number, body: unknown) => signedJson(page.request, key, "PUT", `/api/apps/${id}/releases/${serial}/date`, body);
  const code = async (serial: number, body: unknown) => ((await put(serial, body)).body.error as { code: string }).code;
  expect(await code(1, { releaseDate: "2090-01-01" })).toBe("release.isOut");
  expect(await code(2, {})).toBe("releaseDate.invalid");
  expect(await code(3, { releaseDate: "" })).toBe("release.notFound");
  expect(await releaseTime(id, 2)).toBe(inColumn(later));
  expect((await put(2, { releaseDate: "2090-01-01T10:00:00Z" })).status).toBe(200);
  expect(await releaseTime(id, 2)).toBe("2090-01-01 10:00:00");
});

test.describe("in another time zone", () => {
  test.use({ timezoneId: "Pacific/Auckland" });

  test("the form's time is the browser's, stored in UTC and shown in the browser's zone", async ({ page, apps }) => {
    const id = await apps.create("Zone");
    await page.goto(`/publish/apps/${id}`);
    // The offset is the one of the date in the field: New Zealand has summer time in January.
    for (const [date, offset] of [["2090-01-01T09:15", 13], ["2090-07-01T09:15", 12]]) {
      await waitForHydration(page.getByTestId("upload-date"));
      await page.getByTestId("upload-date").fill(String(date));
      await expect(page.getByTestId("time-zone")).toHaveText(`Time zone: Pacific/Auckland (GMT+${offset}).`);
    }
    await uploadRelease(page, {
      version: "1.0",
      releaseDate: "2090-07-01T09:15",
      file: files.write("zone.zip", makeZip(sampleEntries())),
    });
    await expect(page).toHaveURL(new RegExp(`/publish/apps/${id}/releases/1$`));
    expect(await releaseTime(id, 1)).toBe("2090-06-30 21:15:00");
    await expect(page.getByTestId("release-time")).toHaveText("1 Jul 2090, 09:15");
    await expect(page.getByTestId("release-file")).toHaveText(`/${accounts.client.username}/${id}-0001.zip`);
  });
});
