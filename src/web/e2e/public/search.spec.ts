import { listedAppIds } from "../support/categories";
import { insertApp, insertRelease, setAppTags } from "../support/db";
import { pathname } from "../support/pages";
import { expect, test } from "../support/searchData";

test("a search finds an app by a word in its title or its description, and not a deleted app", async ({
  page,
  data,
}) => {
  await page.goto("/catalogue");
  await page.getByTestId("catalogue-search-input").fill(data.titleWord);
  await page.getByTestId("catalogue-search-submit").click();
  await expect(page).toHaveURL((url) => url.pathname === "/catalogue" && url.searchParams.get("q") === data.titleWord);
  await expect(page.getByTestId("catalogue-search-input")).toHaveValue(data.titleWord);
  const found = await page
    .getByTestId(/^catalogue-app-/)
    .evaluateAll((rows) => rows.map((row) => (row.getAttribute("data-testid") ?? "").replace("catalogue-app-", "")));
  expect(found).toEqual([data.inOne.id, data.inTwo.id]);

  expect(await listedAppIds(page, `/catalogue?q=${data.titleWord.toUpperCase()}`), "the search ignores case").toEqual([
    data.inOne.id,
    data.inTwo.id,
  ]);
  expect(await listedAppIds(page, `/catalogue?q=${data.descriptionWord}`)).toEqual([data.inOne.id]);
});

test("a search on a category page finds only apps in that category", async ({ page, data }) => {
  await page.goto(`/catalogue/${data.two.slug}`);
  await page.getByTestId("catalogue-search-input").fill(data.titleWord);
  await page.getByTestId("catalogue-search-submit").click();
  await expect(page).toHaveURL((url) => url.searchParams.get("q") === data.titleWord);
  expect(pathname(page)).toBe(`/catalogue/${data.two.slug}`);

  expect(await listedAppIds(page, `/catalogue/${data.two.slug}?q=${data.titleWord}`)).toEqual([data.inTwo.id]);
  expect(await listedAppIds(page, `/catalogue/${data.one.slug}?q=${data.titleWord}`)).toEqual([data.inOne.id]);
  expect(await listedAppIds(page, `/catalogue/${data.two.slug}?q=${data.descriptionWord}`)).toEqual([]);
});

test("a search with tags finds the apps that match every term, in any order", async ({ page, data }) => {
  const { tag, titleWord, inOne, inTwo } = data;
  const both = [inOne.id, inTwo.id];
  for (const [text, ids] of [
    [tag, both],
    [tag.slice(1), both],
    [tag.toUpperCase(), both],
    [`${tag}-classic`, [inTwo.id]],
    [`#2 ${tag}`, [inOne.id]],
    [`${tag} #2`, [inOne.id]],
    [`#2, ${tag}`, [inOne.id]],
    [`${tag}#2-player`, [inOne.id]],
    [`${tag} ${titleWord}`, both],
    [`${titleWord} A ${tag}`, [inOne.id]],
    [`${tag} #no-such-tag`, []],
  ] as [string, string[]][]) {
    expect(await listedAppIds(page, `/catalogue?q=${encodeURIComponent(text)}`), text).toEqual(ids);
  }

  await page.goto("/catalogue");
  await page.getByTestId("catalogue-search-input").fill(`#2 ${tag}`);
  await page.getByTestId("catalogue-search-submit").click();
  await expect(page).toHaveURL((url) => url.searchParams.get("q") === `#2 ${tag}` && url.hash === "");
  await expect(page.getByTestId(`catalogue-app-${inOne.id}`)).toBeVisible();
  await expect(page.getByTestId(`catalogue-app-${inTwo.id}`)).toHaveCount(0);
});

test("each tag on the app page links to a search for it, and an app with no tags has no block", async ({ page, data }) => {
  await page.goto(`/catalogue/${data.inOne.id}`);
  const links = page.getByTestId("public-app-tags").getByRole("link");
  await expect(links).toHaveText(["#2-player", data.tag]);
  await links.last().click();
  await expect(page).toHaveURL((url) => url.pathname === "/catalogue" && url.searchParams.get("q") === data.tag);
  await expect(page.getByTestId(`catalogue-app-${data.inTwo.id}`)).toBeVisible();

  await setAppTags(data.inOne.id, "");
  await page.goto(`/catalogue/${data.inOne.id}`);
  await expect(page.getByTestId("public-app-title")).toBeVisible();
  await expect(page.getByTestId("public-app-tags")).toHaveCount(0);
});

test("the pages of a tag search keep the tag", async ({ page, data }) => {
  for (let i = 0; i < 20; i++) {
    const id = await insertApp(data.owner.id, `E2E ${data.titleWord} P${i}`);
    await insertRelease(id, 1, "1.0");
    await setAppTags(id, data.tag);
  }
  const search = `/catalogue?q=${encodeURIComponent(data.tag)}`;
  expect(await listedAppIds(page, search)).toHaveLength(22);
  await page.goto(search);
  await page.getByTestId("catalogue-next").click();
  await expect(page).toHaveURL((url) => url.searchParams.get("q") === data.tag && url.searchParams.get("page") === "2");
  await expect(page.getByTestId(/^catalogue-app-/)).toHaveCount(2);
  await page.getByTestId("catalogue-previous").click();
  await expect(page).toHaveURL((url) => url.searchParams.get("q") === data.tag && !url.searchParams.has("page"));
  await expect(page.getByTestId(/^catalogue-app-/)).toHaveCount(20);
});
