import { insertCategory, linkCategory, liveCategoriesInOrder, removeCategories } from "../support/db";
import { test, expect } from "../support/searchData";
import { spun, type SpunReply } from "../support/spunServer";

// SPCATS and SPCAT against the e2e SPUNServer and its real MariaDB.
// The data comes from the searchData fixture.

function ok(reply: SpunReply) {
  if (reply.error !== null) throw new Error(`Server said ${reply.error}`);
  return reply;
}

test("SPCATS lists every live category, sub-categories after their parent, and none that is deleted", async ({ data }) => {
  const want = await liveCategoriesInOrder();
  const got = [];
  let page = 1;
  for (;;) {
    const reply = ok(await spun(`SPCATS ${page}`));
    expect(reply.total).toBe(want.length);
    expect(reply.page).toBe(page);
    expect(reply.categories.length).toBeLessThanOrEqual(20);
    got.push(...reply.categories);
    if (page >= reply.pages) break;
    page += 1;
  }
  expect(got).toEqual(want);
  const slugs = got.map((category) => category.slug);
  expect(slugs).toContain(data.one.slug);
  expect(slugs).toContain(data.two.slug);
  expect(slugs).not.toContain(data.gone.slug);
  const seeded = ["apps", "basic", "demos", "games", "music", "other", "systool"];
  expect(slugs.filter((slug) => seeded.includes(slug))).toEqual(seeded);
});

test("SPCATS with no page is page 1, and a bad page is an error", async () => {
  const first = ok(await spun("SPCATS"));
  expect(first.page).toBe(1);
  expect(ok(await spun("SPCATS 1")).categories).toEqual(first.categories);
  const bad = await spun("SPCATS x");
  expect(bad.error).toMatch(/_ERROR/);
});

test("SPCAT lists the public apps of one category only", async ({ data }) => {
  const one = ok(await spun(`SPCAT ${data.one.slug} 1`));
  expect(one.apps).toEqual([data.inOne.id]);
  expect(one.total).toBe(1);
  expect(one.pages).toBe(1);
  const two = ok(await spun(`SPCAT ${data.two.slug} 1`));
  expect(two.apps).toEqual([data.inTwo.id]);
});

test("SPCAT with text searches inside the category", async ({ data }) => {
  const title = ok(await spun(`SPCAT ${data.one.slug} 1 ${data.titleWord}`));
  expect(title.apps).toEqual([data.inOne.id]);
  const description = ok(await spun(`SPCAT ${data.one.slug} 1 ${data.descriptionWord}`));
  expect(description.apps).toEqual([data.inOne.id]);
  const other = ok(await spun(`SPCAT ${data.two.slug} 1 ${data.descriptionWord}`));
  expect(other.apps).toEqual([]);
  expect(other.total).toBe(0);
  const inTwo = ok(await spun(`SPCAT ${data.two.slug} 1 ${data.titleWord}`));
  expect(inTwo.apps).toEqual([data.inTwo.id]);
});

test("SPCAT gives an error for an unknown, deleted or malformed slug and for a bad page", async ({ data }) => {
  for (const command of [
    "SPCAT no-such-cat 1",
    `SPCAT ${data.gone.slug} 1`,
    "SPCAT BAD_SLUG 1",
    `SPCAT ${data.one.slug}`,
    `SPCAT ${data.one.slug} x`,
    "SPCAT",
  ]) {
    const reply = await spun(command);
    expect(reply.error, command).toMatch(/_ERROR/);
  }
});

test("SPCATS lists a sub-category with its parent only when it has an app, and SPCAT of the parent includes its apps", async ({ data }) => {
  const slug = `${data.one.slug.slice(0, 14)}-s`;
  const sub = await insertCategory(slug, "E2E Sub", undefined, 0, data.one.id);
  const everything = async () => {
    const listed = [];
    for (let page = 1, pages = 1; page <= pages; page++) {
      const reply = ok(await spun(`SPCATS ${page}`));
      pages = reply.pages;
      listed.push(...reply.categories);
      expect(reply.total).toBeGreaterThanOrEqual(listed.length);
    }
    return listed;
  };
  try {
    // With no app it is not in the list, and its parent is.
    const without = await everything();
    expect(without).toEqual((await liveCategoriesInOrder()).filter((category) => category.slug !== slug));
    expect(without.map((category) => category.slug)).toContain(data.one.slug);

    await linkCategory(data.inOne.id, sub);
    await linkCategory(data.inTwo.id, sub);
    const listed = await everything();
    expect(listed).toEqual(await liveCategoriesInOrder());
    expect(listed).toContainEqual({ slug, name: "E2E Sub", parent: data.one.slug });

    const both = [data.inOne.id, data.inTwo.id].sort();
    const parent = ok(await spun(`SPCAT ${data.one.slug} 1`));
    expect([...parent.apps].sort()).toEqual(both);
    expect(parent.total).toBe(2);
    expect([...ok(await spun(`SPCAT ${slug} 1`)).apps].sort()).toEqual(both);
  } finally {
    await removeCategories([sub]);
  }
});

test("SPFIND and SPCAT need every tag and text of the search, as the web does", async ({ data }) => {
  expect(ok(await spun(`SPFIND 1 ${data.tag}`)).apps).toEqual([data.inOne.id, data.inTwo.id]);
  expect(ok(await spun(`SPFIND 1 #2 ${data.tag}`)).apps).toEqual([data.inOne.id]);
  expect(ok(await spun(`SPFIND 1 ${data.tag} #2`)).apps).toEqual([data.inOne.id]);
  expect(ok(await spun(`SPCAT ${data.two.slug} 1 ${data.titleWord} ${data.tag}`)).apps).toEqual([data.inTwo.id]);
  expect(ok(await spun(`SPCAT ${data.two.slug} 1 #2 ${data.tag}`)).apps).toEqual([]);
});
