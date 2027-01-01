import { randomUUID } from "node:crypto";
import { expect, test as base } from "../support/adminmcp";
import { uniqueSlug } from "../support/categories";
import {
  acceptCurrentTerms,
  allFeatureRows,
  appCategoryIds,
  appRow,
  categoryBySlug,
  featureRow,
  featureRows,
  insertClientLog,
  insertDotOverride,
  dotOverrideNames,
  insertDownloadDays,
  insertFeature,
  insertRelease,
  linkCategory,
  markAppDeleted,
  motdRows,
  publishedFeatureIds,
  removeCategories,
  removeClientLog,
  removeMotds,
  removeReservedName,
  reservedNameRows,
  restoreFeature,
  restoreTerms,
  setFeaturesPublished,
  setFeaturePublishAt,
  setTermsPublishAt,
  termsRows,
  termsSnapshot,
  type FeatureRow,
} from "../support/db";
import { settings } from "../support/settings";

// The tools of /mcp/admin for categories, reserved names, features, terms, messages and statistics.
// What a test changes for the whole site, a fixture puts back, also after a failure.

const test = base.extend<{ keptFeature: FeatureRow; keptTerms: number; noMotds: void; categoryIds: number[]; reserved: string }>({
  // The setup's feature, the only live one.
  keptFeature: [
    async ({}, provide) => {
      const [first] = await featureRows(settings.testApp);
      const row = await featureRow(first.id);
      if (!row) throw new Error("The setup's feature of the test app is missing.");
      try {
        await provide(row);
      } finally {
        await restoreFeature(row);
      }
    },
    { timeout: 30_000 },
  ],
  keptTerms: [
    async ({}, provide) => {
      const snapshot = await termsSnapshot();
      try {
        await provide(snapshot.lastId);
      } finally {
        await restoreTerms(snapshot);
      }
    },
    { timeout: 30_000 },
  ],
  noMotds: [
    async ({}, provide) => {
      await removeMotds();
      try {
        await provide();
      } finally {
        await removeMotds();
      }
    },
    { timeout: 30_000 },
  ],
  categoryIds: [
    async ({}, provide) => {
      const ids: number[] = [];
      try {
        await provide(ids);
      } finally {
        await removeCategories(ids);
      }
    },
    { timeout: 30_000 },
  ],
  reserved: [
    async ({}, provide) => {
      const name = `e2e${randomUUID().slice(0, 8)}`;
      try {
        await provide(name);
      } finally {
        await removeReservedName("dot", name);
        await removeReservedName("core", name);
      }
    },
    { timeout: 30_000 },
  ],
});

const DAY = 24 * 60 * 60 * 1000;
// Whole seconds, as the database keeps them.
const inDays = (days: number) => new Date(Math.floor((Date.now() + days * DAY) / 1000) * 1000);

function expectNow(date: Date | null | undefined): void {
  expect(Math.abs((date?.getTime() ?? 0) - Date.now())).toBeLessThan(60_000);
}

test("categories are added, changed field by field, deleted and restored", async ({ tools, people, categoryIds }) => {
  const [slug, subSlug] = [uniqueSlug(), `x${uniqueSlug()}`.slice(0, 16)];
  const { id: top } = await tools.ok<{ id: number }>("admin_add_category", { slug, name: "E2E top", installDir: "e2e\\top", specificity: 3 });
  categoryIds.push(top);
  const { id: sub } = await tools.ok<{ id: number }>("admin_add_category", { slug: subSlug, name: "E2E sub", parent: top });
  categoryIds.push(sub);
  const topRow = { id: top, parent_id: null, slug, name: "E2E top", install_dir: "/e2e/top", specificity: 3, deleted_at: null };
  const subRow = { id: sub, parent_id: top, slug: subSlug, name: "E2E sub", install_dir: "", specificity: 0, deleted_at: null };
  expect(await categoryBySlug(slug)).toEqual(topRow);
  expect(await categoryBySlug(subSlug)).toEqual(subRow);

  await tools.ok("admin_update_category", { id: top });
  await tools.ok("admin_update_category", { id: top, name: "E2E renamed" });
  expect(await categoryBySlug(slug)).toEqual({ ...topRow, name: "E2E renamed" });
  await tools.ok("admin_update_category", { id: sub, specificity: 9 });
  expect(await categoryBySlug(subSlug)).toEqual({ ...subRow, specificity: 9 });
  await tools.refused("admin_update_category", { id: sub, parent: null }, "installDir.missing");
  await tools.refused("admin_update_category", { id: sub, slug }, "category.taken");
  await tools.refused("admin_update_category", { id: top, installDir: "" }, "installDir.missing");
  await tools.refused("admin_update_category", { id: top, slug: "admin" }, "category.reserved");
  await tools.refused("admin_update_category", { id: top, parent: top }, "category.parent");
  await tools.refused("admin_add_category", { slug, name: "Again", installDir: "/x" }, "category.taken");
  await tools.refused("admin_add_category", { slug: uniqueSlug(), name: "No directory" }, "installDir.missing");
  await tools.refused("admin_add_category", { slug: uniqueSlug(), name: "X", installDir: "/x", specificity: 1.5 }, "category.specificity");
  expect(await categoryBySlug(subSlug)).toEqual({ ...subRow, specificity: 9 });

  const app = await people.app(await people.user(), "In the category");
  await linkCategory(app, sub);
  await tools.refused("admin_delete_category", { id: top }, "category.hasSubcategories");
  await tools.ok("admin_delete_category", { id: sub });
  const deleted = (await categoryBySlug(subSlug))?.deleted_at;
  expect(deleted).not.toBeNull();
  expect(await appCategoryIds(app)).toContain(sub);
  await tools.ok("admin_delete_category", { id: sub });
  expect((await categoryBySlug(subSlug))?.deleted_at).toEqual(deleted);
  await tools.ok("admin_delete_category", { id: top });
  await tools.refused("admin_restore_category", { id: sub }, "category.parent");
  await tools.ok("admin_restore_category", { id: top });
  await tools.ok("admin_restore_category", { id: sub });
  await tools.ok("admin_restore_category", { id: sub });
  expect((await categoryBySlug(subSlug))?.deleted_at).toBeNull();

  const { categories } = await tools.ok<{ categories: { id: number }[] }>("admin_list_categories");
  expect(categories.find(({ id }) => id === sub)).toEqual({
    id: sub,
    parent: top,
    slug: subSlug,
    name: "E2E sub",
    installDir: "",
    specificity: 9,
    deletedAt: null,
  });
  for (const tool of ["admin_update_category", "admin_delete_category", "admin_restore_category"]) {
    await tools.refused(tool, { id: 999_999_999 }, "category.notFound");
  }
});

test("names are reserved and freed, and the overrides stay", async ({ tools, people, reserved }) => {
  const app = await people.app(await people.user(), "Override");
  await insertDotOverride(app, reserved);
  for (const kind of ["dot", "core"] as const) {
    await tools.ok("admin_add_reserved_name", { kind, name: reserved });
    expect(await reservedNameRows(kind)).toContain(reserved);
    await tools.refused("admin_add_reserved_name", { kind, name: reserved.toUpperCase() }, "reservedName.taken");
    await tools.refused("admin_add_reserved_name", { kind, name: "a/b" }, `${kind}Name.invalidCharacters`);
    const { names, builtIn } = await tools.ok<Record<"names" | "builtIn", Record<string, string[]>>>("admin_list_reserved_names");
    expect(names).toEqual({ dot: await reservedNameRows("dot"), core: await reservedNameRows("core") });
    expect(builtIn.dot).toContain("spun");
    await tools.ok("admin_remove_reserved_name", { kind, name: reserved });
    expect(await reservedNameRows(kind)).not.toContain(reserved);
    await tools.refused("admin_remove_reserved_name", { kind, name: reserved }, "reservedName.notFound");
  }
  await tools.refused("admin_remove_reserved_name", { kind: "dot", name: "spun" }, "reservedName.notFound");
  expect(await dotOverrideNames(app)).toEqual([reserved]);
});

type Features = { liveId: number | null; features: { id: number }[] };

test("a feature goes from draft to live and back, and keeps what an update leaves out", async ({ tools, people, keptFeature }) => {
  const owner = await people.user();
  const app = await people.app(owner, "Featured", { released: true });
  const { id } = await tools.ok<{ id: number }>("admin_create_feature", { appId: app, article: "One\r\n**two**" });
  const draft = { id, app_id: app, article: "One\n**two**", published: 0, publish_at: null, deleted_at: null };
  expect(await featureRow(id)).toMatchObject(draft);
  const live = async () => (await tools.ok<Features>("admin_list_features")).liveId;
  expect(await live()).toBe(keptFeature.id);

  const future = inDays(2);
  await tools.ok("admin_update_feature", { id, publishAt: future.toISOString() });
  expect(await featureRow(id)).toMatchObject({ ...draft, publish_at: future });
  await tools.ok("admin_update_feature", { id, article: "New" });
  expect(await featureRow(id)).toMatchObject({ article: "New", article_html: "<p>New</p>\n", published: 0, publish_at: future });
  await tools.ok("admin_update_feature", { id });
  await tools.ok("admin_publish_feature", { id });
  expect(await featureRow(id)).toMatchObject({ article: "New", published: 1, publish_at: future });
  expect(await live()).toBe(keptFeature.id);
  await tools.ok("admin_update_feature", { id, article: "Scheduled" });
  expect(await featureRow(id)).toMatchObject({ article: "Scheduled", published: 1, publish_at: future });

  await tools.ok("admin_publish_feature", { id, publishAt: "" });
  expectNow((await featureRow(id))?.publish_at);
  expect(await live()).toBe(id);
  // An earlier time, so that a change to now would show.
  await setFeaturePublishAt(id, -3600);
  const hourAgo = (await featureRow(id))?.publish_at;
  await tools.ok("admin_update_feature", { id, article: "Live" });
  expect(await featureRow(id)).toMatchObject({ article: "Live", published: 1, publish_at: hourAgo });
  await tools.ok("admin_unpublish_feature", { id });
  expect(await featureRow(id)).toMatchObject({ article: "Live", published: 0, publish_at: hourAgo });
  await tools.ok("admin_publish_feature", { id });
  expect(await featureRow(id)).toMatchObject({ published: 1, publish_at: hourAgo });
  await tools.ok("admin_update_feature", { id, publishAt: null });
  expectNow((await featureRow(id))?.publish_at);
  expect(await tools.ok("admin_get_feature", { id })).toMatchObject({ id, appId: app, article: "Live", published: true, appPublic: true });

  await tools.refused("admin_update_feature", { id, article: "" }, "feature.articleLength");
  await tools.refused("admin_update_feature", { id, publishAt: "soon" }, "feature.publishInvalid");
  await tools.refused("admin_publish_feature", { id, publishAt: inDays(-1).toISOString() }, "feature.publishPast");

  // While it is the only live one, it stays live.
  const others = (await publishedFeatureIds()).filter((other) => other !== id);
  await setFeaturesPublished(others, false);
  try {
    await tools.refused("admin_unpublish_feature", { id }, "feature.lastLive");
    await tools.refused("admin_delete_feature", { id }, "feature.lastLive");
    await tools.refused("admin_update_feature", { id, publishAt: future.toISOString() }, "feature.lastLive");
    await tools.ok("admin_update_feature", { id, article: "Only" });
    expect(await featureRow(id)).toMatchObject({ article: "Only", published: 1, deleted_at: null });
  } finally {
    await setFeaturesPublished(others, true);
  }

  await tools.ok("admin_delete_feature", { id });
  expect((await featureRow(id))?.deleted_at).not.toBeNull();
  for (const tool of ["admin_get_feature", "admin_update_feature", "admin_publish_feature", "admin_unpublish_feature", "admin_delete_feature"]) {
    await tools.refused(tool, { id }, "feature.notFound");
  }
  expect(await tools.ok("admin_get_last_article", { id: app })).toMatchObject({ id: app, appPublic: true, article: "Only" });
});

test("the apps to feature are found, and a draft of a bad app or text is refused", async ({ tools, people }) => {
  const owner = await people.user();
  const app = await people.app(owner, "Find me", { released: true });
  const quiet = await people.app(owner, "No release");
  const gone = await people.app(owner, "Gone");
  await insertFeature(quiet, "Older", { updatedSecondsAgo: 60 });
  await markAppDeleted(gone);
  const found = async (id: string) =>
    (await tools.ok<{ apps: object[] }>("admin_search_feature_apps", { q: (await appRow(id)).title })).apps;
  expect(await found(app)).toEqual([expect.objectContaining({ id: app, owner: owner.username, appPublic: true })]);
  expect(await found(quiet)).toEqual([expect.objectContaining({ id: quiet, appPublic: false })]);
  expect(await found(gone)).toEqual([]);
  expect(await tools.ok("admin_search_feature_apps", { q: " " })).toEqual({ apps: [] });
  expect(await tools.ok("admin_get_last_article", { id: quiet })).toMatchObject({ article: "Older" });
  expect(await tools.ok("admin_get_last_article", { id: app })).toMatchObject({ article: null });

  await tools.refused("admin_create_feature", { appId: app, article: "" }, "feature.articleLength");
  await tools.refused("admin_create_feature", { appId: app, article: "x", publishAt: inDays(-1).toISOString() }, "feature.publishPast");
  for (const id of [gone, "zzzzzz", "not-an-id"]) {
    await tools.refused("admin_create_feature", { appId: id, article: "x" }, "app.notFound");
    await tools.refused("admin_get_last_article", { id }, "app.notFound");
  }
  expect(await allFeatureRows(app)).toEqual([]);
});

test("a terms version is drafted, scheduled, unpublished, deleted and published", async ({ tools, admin, keptTerms }) => {
  const termsRow = async (id: number) => (await termsRows()).find((row) => row.id === id);
  const { id } = await tools.ok<{ id: number }>("admin_create_terms", { text: "One\r\n**two**" });
  expect(id).toBeGreaterThan(keptTerms);
  expect(await termsRow(id)).toMatchObject({ text: "One\n**two**", published: 0, publish_at: null, deleted_at: null });
  const future = inDays(2);
  await tools.ok("admin_publish_terms", { id, publishAt: future.toISOString() });
  await tools.ok("admin_update_terms", { id, text: "Scheduled" });
  expect(await termsRow(id)).toMatchObject({ text: "Scheduled", text_html: "<p>Scheduled</p>\n", published: 1, publish_at: future });
  type List = { currentId: number; terms: { id: number; state: string }[] };
  const stateOf = async (one: number) => (await tools.ok<List>("admin_list_terms")).terms.find((row) => row.id === one)?.state;
  expect(await stateOf(id)).toBe("scheduled");

  await tools.ok("admin_unpublish_terms", { id });
  expect(await termsRow(id)).toMatchObject({ text: "Scheduled", published: 0, publish_at: future });
  const later = inDays(3);
  await tools.ok("admin_update_terms", { id, publishAt: later.toISOString() });
  expect(await termsRow(id)).toMatchObject({ text: "Scheduled", published: 0, publish_at: later });
  await tools.ok("admin_update_terms", { id });
  expect(await tools.ok("admin_get_terms", { id })).toMatchObject({ id, text: "Scheduled", published: false, publishAt: later.toISOString() });
  await tools.ok("admin_update_terms", { id, publishAt: null });
  expect(await termsRow(id)).toMatchObject({ text: "Scheduled", published: 0, publish_at: null });
  await tools.refused("admin_update_terms", { id, text: "" }, "terms.textLength");
  await tools.refused("admin_publish_terms", { id, publishAt: inDays(-1).toISOString() }, "feature.publishPast");

  const { id: extra } = await tools.ok<{ id: number }>("admin_create_terms", { text: "Extra", publishAt: future.toISOString() });
  expect(await termsRow(extra)).toMatchObject({ published: 0, publish_at: future });
  await tools.ok("admin_delete_terms", { id: extra });
  expect((await termsRow(extra))?.deleted_at).not.toBeNull();
  for (const tool of ["admin_get_terms", "admin_update_terms", "admin_publish_terms", "admin_unpublish_terms", "admin_delete_terms"]) {
    await tools.refused(tool, { id: extra }, "terms.notFound");
  }

  // Live now: the admin must accept it before the next call.
  await tools.ok("admin_publish_terms", { id });
  expect(await termsRow(id)).toMatchObject({ text: "Scheduled", published: 1 });
  expectNow((await termsRow(id))?.publish_at);
  await expect(tools.call("admin_list_terms")).rejects.toThrow();
  await acceptCurrentTerms(admin.id);
  expect(await tools.ok<List>("admin_list_terms")).toMatchObject({ currentId: id });
  const kept = await termsRow(id);
  for (const tool of ["admin_update_terms", "admin_publish_terms", "admin_unpublish_terms", "admin_delete_terms"]) {
    await tools.refused(tool, { id }, "terms.live");
  }
  await setTermsPublishAt(id, -60);
  await tools.refused("admin_update_terms", { id, text: "Changed" }, "terms.live");
  expect(await termsRow(id)).toMatchObject({ text: kept?.text, published: 1, deleted_at: null });
});

test("a message of the day is drafted, published, changed and unpublished", async ({ tools, noMotds }) => {
  void noMotds;
  const { id } = await tools.ok<{ id: number }>("admin_create_motd", { text: "Hello\r\n\u00a9" });
  expect(await motdRows()).toEqual([{ id, serial: null, text: "Hello\n\u00a9", published: 0, published_at: null }]);
  await tools.ok("admin_publish_motd", { id });
  const [published] = await motdRows();
  expect(published).toMatchObject({ serial: 1, text: "Hello\n\u00a9", published: 1 });
  expectNow(published.published_at);
  await tools.ok("admin_update_motd", { id, text: "Changed" });
  expect(await motdRows()).toEqual([{ ...published, text: "Changed" }]);
  await tools.ok("admin_unpublish_motd", { id });
  expect(await motdRows()).toEqual([{ ...published, text: "Changed", published: 0 }]);
  await tools.ok("admin_publish_motd", { id });
  expect(await motdRows()).toEqual([{ ...published, text: "Changed" }]);

  await tools.refused("admin_create_motd", { text: "" }, "motd.length");
  await tools.refused("admin_update_motd", { id, text: "a^b" }, "motd.invalidCharacters");
  const { id: draft } = await tools.ok<{ id: number }>("admin_create_motd", { text: "Draft" });
  const { motds } = await tools.ok<{ motds: { id: number; state: string }[] }>("admin_list_motds");
  expect(motds.map((motd) => [motd.id, motd.state])).toEqual([
    [draft, "draft"],
    [id, "public"],
  ]);
  expect(await tools.ok("admin_get_motd", { id })).toMatchObject({ id, serial: 1, text: "Changed", published: true });
  await tools.refused("admin_get_motd", { id: 999_999_999 }, "motd.notFound");
  await tools.refused("admin_update_motd", { id: 999_999_999, text: "x" }, "motd.notFound");
  await tools.refused("admin_publish_motd", { id: 999_999_999 }, "motd.notFound");
  await tools.refused("admin_unpublish_motd", { id: 999_999_999 }, "motd.notFound");
});

type Stats = { keys: string[]; key: string; measure: string; range: number; days: string[]; values: { value: string; total: number; counts: number[] }[] };

test("client statistics and downloads are counted for each day", async ({ tools, people }) => {
  const key = `e2e${randomUUID().slice(0, 8)}`;
  const row = (daysAgo: number, address: string, value: string) => ({ daysAgo, connectionId: randomUUID(), address, name: key, value });
  await insertClientLog([row(1, "10.0.0.1", "1.0"), row(1, "10.0.0.1", "1.0"), row(1, "10.0.0.2", "2.0"), row(40, "10.0.0.3", "1.0")]);
  try {
    const stats = await tools.ok<Stats>("admin_get_client_stats", { key, range: 30, measure: "connections" });
    expect(stats).toMatchObject({ key, measure: "connections", range: 30 });
    expect(stats.keys).toContain(key);
    expect(stats.days).toHaveLength(30);
    expect(stats.values.map(({ value, total }) => [value, total])).toEqual([["1.0", 2], ["2.0", 1]]);
    expect(stats.values[0].counts.reduce((sum, n) => sum + n, 0)).toBe(2);
    const addresses = await tools.ok<Stats>("admin_get_client_stats", { key });
    expect(addresses).toMatchObject({ measure: "addresses", range: 90 });
    expect(addresses.values.map(({ value, total }) => [value, total])).toEqual([["1.0", 2], ["2.0", 1]]);
  } finally {
    await removeClientLog([key]);
  }

  const owner = await people.user();
  const app = await people.app(owner, "Counted");
  const none = await people.app(owner, "Never");
  await insertRelease(app, 1, "1.0");
  await insertRelease(app, 2, "2.0");
  await insertDownloadDays([
    { appId: app, serial: 1, daysAgo: 1, downloads: 3 },
    { appId: app, serial: 2, daysAgo: 0, downloads: 4 },
  ]);
  const all = await tools.ok<{ apps: { id: string; total: number; title: string }[] }>("admin_get_downloads");
  expect(all.apps.find(({ id }) => id === app)).toMatchObject({ total: 7, title: `${(await appRow(app)).title} (${owner.username})` });
  const one = await tools.ok<{ app: string; versions: { version: string; total: number }[] }>("admin_get_downloads", { app, range: 30 });
  expect(one.app).toBe(app);
  expect(one.versions.map(({ version, total }) => [version, total])).toEqual([["2.0", 4], ["1.0", 3]]);
  await tools.refused("admin_get_downloads", { app: none }, "app.notFound");
});
