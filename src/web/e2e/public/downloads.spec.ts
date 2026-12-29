import { setAppDownloads } from "../support/db";
import { catalogueRow } from "../support/publisher";
import { expect, test } from "../support/searchData";

test("the app page and the catalogue row show the app id", async ({ page, data }) => {
  const id = data.inOne.id;

  await page.goto(`/catalogue/${id}`);
  await expect(page.getByTestId("public-app-id")).toHaveText(id);

  const row = await catalogueRow(page, id);
  expect(row, "the app is in the catalogue").not.toBeNull();
  await expect(row!.getByTestId("catalogue-id")).toHaveText(id);
});

// The number is set straight in the database: the web does not count its own downloads.
test("the app's Markdown copy shows the download total", async ({ page, data }) => {
  const id = data.inOne.id;
  await setAppDownloads(id, 4321);

  const markdown = await (await page.request.get(`/catalogue/${id}.md`)).text();
  expect(markdown).toMatch(/\b4321\b/);
});
