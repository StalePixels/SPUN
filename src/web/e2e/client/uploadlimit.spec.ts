import { randomBytes } from "node:crypto";
import { statSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { makeApiKey, signedFetch, type ApiKey } from "../support/api";
import { releaseRow, screenshotRows, setUserUploadLimit, userByUsername } from "../support/db";
import { readyNxi } from "../support/images";
import { clickHydrated, expect, test, uploadRelease, waitForHydration } from "../support/pages";
import { clearUploadCount, setUploadCount, uploadsPerHour } from "../support/redis";
import { accounts, settings } from "../support/settings";
import { makeZip, sampleEntries, tempFiles } from "../support/zips";

const client = accounts.client;

async function apiRelease(page: Page, key: ApiKey, appId: string, version: string) {
  const response = await signedFetch(page.request, key, `/api/apps/${appId}/releases`, {
    method: "POST",
    multipart: { version, file: { name: "game.zip", mimeType: "application/zip", buffer: makeZip(sampleEntries()) } },
  });
  return { status: response.status(), retryAfter: response.headers()["retry-after"], body: await response.json() };
}

async function apiScreenshot(page: Page, key: ApiKey, appId: string, slot: number) {
  const response = await signedFetch(page.request, key, `/api/apps/${appId}/screenshots/${slot}`, {
    method: "PUT",
    multipart: { file: { name: "shot.nxi", mimeType: "application/octet-stream", buffer: readyNxi() } },
  });
  return { status: response.status(), body: await response.json() };
}

test("one upload limit for each user: the web forms and every key count together, and each refusal is upload.tooMany", async ({
  page,
  apps,
}) => {
  const files = tempFiles();
  const user = await userByUsername(client.username);
  const keyA = await makeApiKey(page);
  const keyB = await makeApiKey(page);
  const id = await apps.create("Upload limit");
  const tooMany = { error: { code: "upload.tooMany", max: uploadsPerHour, wait: expect.any(Number) } };
  try {
    await setUploadCount(user.id, uploadsPerHour - 3);

    await page.goto(`/publish/apps/${id}`);
    await uploadRelease(page, { version: "1.0", file: files.write("one.zip", makeZip(sampleEntries())) });
    await expect(page).toHaveURL(new RegExp(`/publish/apps/${id}/releases/1$`));
    expect((await apiRelease(page, keyA, id, "2.0")).status).toBe(201);
    expect((await apiScreenshot(page, keyB, id, 1)).status).toBe(200);

    const refused = await apiRelease(page, keyA, id, "3.0");
    expect(refused).toMatchObject({ status: 429, body: tooMany });
    expect(Number(refused.retryAfter)).toBeGreaterThan(0);
    expect(await apiScreenshot(page, keyB, id, 2)).toEqual({ status: 429, body: tooMany });

    await page.goto(`/publish/apps/${id}`);
    await uploadRelease(page, { version: "4.0", file: files.write("four.zip", makeZip(sampleEntries())) });
    await expect(page.getByTestId("form-error").first()).toHaveAttribute("data-error", "upload.tooMany");
    await page.goto(`/publish/apps/${id}/screenshots`);
    await waitForHydration(page.getByTestId("screenshot-upload-3"));
    await page.getByTestId("screenshot-file-3").setInputFiles(files.write("shot.nxi", readyNxi()));
    await clickHydrated(page.getByTestId("screenshot-upload-3"));
    await expect(page.getByTestId("screenshot-slot-3").getByTestId("form-error")).toHaveAttribute(
      "data-error",
      "upload.tooMany",
    );

    expect(await releaseRow(id, 3)).toBeUndefined();
    expect((await screenshotRows(id)).map((row) => row.slot)).toEqual([1]);
  } finally {
    await clearUploadCount(user.id);
    files.remove();
  }
});

// Next cuts a body off at 10 MB before src/proxy.ts, unless next.config.ts sets proxyClientMaxBodySize.
test("a release of more than 10 MB arrives whole, from the web form and the API", async ({ page, apps }) => {
  const files = tempFiles();
  const user = await userByUsername(client.username);
  const zip = makeZip([...sampleEntries(), { name: "large.bin", data: randomBytes(12 * 1024 * 1024) }]);
  expect(zip.length).toBeGreaterThan(11 * 1024 * 1024);
  const stored = (serial: number) => statSync(path.join(settings.dataDir, client.username, `${id}-000${serial}.zip`)).size;
  const id = await apps.create("Large upload");
  try {
    await setUserUploadLimit(user.id, 20);
    const key = await makeApiKey(page);
    await page.goto(`/publish/apps/${id}`);
    await uploadRelease(page, { version: "1.0", file: files.write("large.zip", zip) });
    await expect(page).toHaveURL(new RegExp(`/publish/apps/${id}/releases/1$`), { timeout: 30_000 });
    const response = await signedFetch(page.request, key, `/api/apps/${id}/releases`, {
      method: "POST",
      multipart: { version: "2.0", file: { name: "large.zip", mimeType: "application/zip", buffer: zip } },
    });
    expect(response.status()).toBe(201);
    expect(stored(1)).toBeGreaterThan(11 * 1024 * 1024);
    expect(stored(2)).toBe(stored(1));
  } finally {
    await setUserUploadLimit(user.id, null);
    await clearUploadCount(user.id);
    files.remove();
  }
});
