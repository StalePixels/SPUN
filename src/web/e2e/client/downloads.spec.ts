import type { Page } from "@playwright/test";
import { makeApiKey, signedJson } from "../support/api";
import {
  appDownloads,
  downloadDaysOf,
  insertApp,
  insertDownloadDays,
  insertRelease,
  insertUser,
  markAppDeleted,
  removeApps,
  removeTestUser,
  userByUsername,
} from "../support/db";
import { expect, test as base, uniqueTitle, uploadRelease, waitForHydration } from "../support/pages";
import { accounts } from "../support/settings";
import { spunGet } from "../support/spunServer";
import { makeZip, sampleEntries, tempFiles } from "../support/zips";

type Data = { one: string; two: string; gone: string; other: string; titles: Record<string, string> };

// Two live apps and a deleted one of the client, and one of another publisher.
const test = base.extend<{ data: Data }>({
  data: [
    async ({}, provide) => {
      const client = await userByUsername(accounts.client.username);
      const otherUser = await insertUser(`e2es${Date.now().toString(36).slice(-8)}`);
      const titles: Record<string, string> = {};
      const app = async (userId: string, label: string) => {
        const title = uniqueTitle(label);
        const id = await insertApp(userId, title);
        titles[id] = title;
        await insertRelease(id, 1, "1.0");
        return id;
      };
      const one = await app(client.id, "Stats one");
      const two = await app(client.id, "Stats two");
      const gone = await app(client.id, "Stats gone");
      const other = await app(otherUser, "Stats other");
      await insertRelease(one, 2, "2.0");
      await markAppDeleted(gone);
      await insertDownloadDays([
        { appId: one, serial: 1, daysAgo: 0, downloads: 3 },
        { appId: one, serial: 2, daysAgo: 0, downloads: 4 },
        { appId: one, serial: 1, daysAgo: 1, downloads: 5 },
        { appId: one, serial: 1, daysAgo: 40, downloads: 10 },
        { appId: two, serial: 1, daysAgo: 200, downloads: 6 },
        { appId: gone, serial: 1, daysAgo: 0, downloads: 7 },
        { appId: other, serial: 1, daysAgo: 0, downloads: 8 },
      ]);
      await provide({ one, two, gone, other, titles });
      await removeApps([one, two, gone]);
      await removeTestUser(otherUser);
    },
    { timeout: 30_000 },
  ],
});

const total = (page: Page, value: string) => page.getByTestId(`stats-total-${value}`);

test("a publisher sees the downloads of their own live apps only, by app and by version", async ({ page, data }) => {
  await page.goto("/publish/downloads");
  await expect(total(page, data.one)).toHaveText("22");
  for (const id of [data.two, data.gone, data.other]) {
    await expect(total(page, id), id).toHaveCount(0);
  }

  await waitForHydration(page.getByTestId("stats-range-365"));
  await page.getByTestId("stats-range-365").click();
  await expect(page).toHaveURL(/range=365/);
  await expect(total(page, data.two)).toHaveText("6");

  await page.getByTestId("stats-range-30").click();
  await expect(page).toHaveURL(/range=30/);
  await expect(total(page, data.one)).toHaveText("12");

  await page.getByTestId("downloads-app").selectOption(data.one);
  await expect(page).toHaveURL(new RegExp(`app=${data.one}`));
  await expect(page.getByTestId("stats-row")).toHaveCount(2);
  await expect(total(page, "1.0")).toHaveText("8");
  await expect(total(page, "2.0")).toHaveText("4");

  await page.getByTestId("downloads-app").selectOption(data.two);
  await expect(page.getByTestId("stats-empty")).toBeVisible();

  for (const id of [data.gone, data.other, "nope"]) {
    expect((await page.goto(`/publish/downloads?app=${id}`))?.status(), id).toBe(404);
  }
});

test("GET /api/downloads gives the same numbers", async ({ page, data }) => {
  const key = await makeApiKey(page);
  const get = (query: string) => signedJson(page.request, key, "GET", `/api/downloads${query}`);

  const all = await get("?range=30");
  expect(all.status).toBe(200);
  const days = all.body.days as string[];
  expect(days).toHaveLength(30);
  const rows = all.body.apps as { id: string; title: string; total: number; counts: number[] }[];
  const one = rows.find((row) => row.id === data.one);
  expect(one).toMatchObject({ title: data.titles[data.one], total: 12 });
  expect(one?.counts).toHaveLength(30);
  expect(one?.counts.slice(-2)).toEqual([5, 7]);
  expect(rows.map((row) => row.id)).not.toContain(data.gone);
  expect(rows.map((row) => row.id)).not.toContain(data.other);

  const byVersion = await get(`?app=${data.one.toUpperCase()}`);
  expect(byVersion.body).toMatchObject({
    range: 90,
    app: data.one,
    versions: [
      { version: "1.0", total: 18 },
      { version: "2.0", total: 4 },
    ],
  });

  for (const id of [data.gone, data.other, "nope"]) {
    expect(await get(`?app=${id}`), id).toEqual({ status: 404, body: { error: { code: "app.notFound" } } });
  }
});

test("SPUNServer counts each completed download for its release and day", async ({ page, apps }) => {
  const id = await apps.create("Counted");
  const files = tempFiles();
  try {
    for (const version of ["1.0", "2.0"]) {
      await page.goto(`/publish/apps/${id}`);
      await uploadRelease(page, { version, file: files.write(`${version}.zip`, makeZip(sampleEntries())) });
      await expect(page).toHaveURL(/\/releases\/\d+$/);
    }
  } finally {
    files.remove();
  }
  const zip = (serial: number) => `${accounts.client.username}/${id}-000${serial}.zip`;
  // At once, so that the downloads of one app also write its rows at the same time.
  expect(await Promise.all([1, 1, 1, 2].map((serial) => spunGet(zip(serial))))).toEqual([true, true, true, true]);
  await expect.poll(() => appDownloads(id)).toBe(4);
  expect(await downloadDaysOf(id)).toEqual([
    { today: 1, serial: 1, downloads: 3 },
    { today: 1, serial: 2, downloads: 1 },
  ]);
});
