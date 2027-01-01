import { existsSync } from "node:fs";
import { expect, test, type AdminTools } from "../support/adminmcp";
import {
  aliasRow,
  appCategoryIds,
  appMinCore,
  appRow,
  coreOverrideNames,
  dependsOf,
  dotOverrideNames,
  firstLiveCategoryId,
  insertAlias,
  insertCategory,
  insertRelease,
  linkCategory,
  markAppDeleted,
  markCategoryDeleted,
  releaseRow,
  releaseTime,
  removeCategories,
  setAppVisibility,
  setReleaseDepends,
  userRow,
} from "../support/db";
import { uniqueSlug } from "../support/categories";
import { binFile, releaseFile, uniqueTitle } from "../support/pages";
import { makeZip, sampleEntries } from "../support/zips";

// The tools of /mcp/admin for apps and releases, on apps of other users.

const uniqueAlias = () => `e2e${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`.slice(0, 16);

// A release with a zip, through the one-time URL.
async function release(tools: AdminTools, id: string, version: string): Promise<void> {
  const { url } = await tools.ok<{ url: string }>("admin_upload_release", { id, version });
  const form = new FormData();
  form.set("file", new File([new Uint8Array(makeZip(sampleEntries()))], "game.zip"));
  expect((await fetch(url, { method: "POST", body: form })).status).toBe(201);
}

test("the app list filters by every field, and an app is read with all its parts", async ({ tools, people }) => {
  const owner = await people.user();
  const id = await people.app(owner, "Read me", { released: true });
  const needed = await people.app(owner, "Needed", { released: true });
  const needs = await people.app(owner, "Needs");
  const gone = await people.app(owner, "Gone");
  await markAppDeleted(gone);
  await setAppVisibility(needed, "secret");
  const alias = uniqueAlias();
  await insertAlias(alias, id);
  await tools.ok("admin_set_depends", { id, depends: [needed] });
  await tools.ok("admin_set_depends", { id: needs, depends: [id] });
  const category = await firstLiveCategoryId();

  type List = { apps: { id: string }[]; more: boolean; page: number; filter: Record<string, string> };
  const ids = async (args: Record<string, unknown>) =>
    (await tools.ok<List>("admin_list_apps", args)).apps.map((app) => app.id).sort();
  const own = { owner: owner.username.toLowerCase() };
  expect(await ids(own)).toEqual([id, needed, needs].sort());
  expect(await ids({ ...own, status: "deleted" })).toEqual([gone]);
  expect(await ids({ ...own, status: "all", category })).toEqual([id, needed, needs, gone].sort());
  expect(await ids({ ...own, category: "_none" })).toEqual([]);
  expect(await ids({ ...own, visibility: "secret" })).toEqual([needed]);
  expect(await ids({ q: alias })).toEqual([id]);
  const second = await tools.ok<List>("admin_list_apps", { ...own, page: 2 });
  expect(second).toMatchObject({ apps: [], more: false, page: 2, filter: { owner: owner.username, status: "live" } });

  const app = await appRow(id);
  expect(await tools.ok("admin_get_app", { id: id.toUpperCase() })).toMatchObject({
    id,
    title: app.title,
    ownerId: owner.id,
    owner: owner.username,
    visibility: "listed",
    minCore: null,
    deletedAt: null,
    categories: [{ id: category }],
    aliases: [alias],
    dotOverrides: [],
    coreOverrides: [],
    depends: [{ id: needed }],
    neededBy: [{ id: needs, deleted: false }],
    releases: [{ serial: 1, version: "1.0", deletedAt: null }],
    screenshots: [],
  });
  expect(await tools.ok("admin_get_app", { id: gone })).toMatchObject({ id: gone, deletedAt: expect.any(String) });
});

test("an app update keeps every field left out, and clears only what it is told to", async ({ tools, people }) => {
  const owner = await people.user();
  const id = await people.app(owner, "Partial");
  const made: number[] = [];
  try {
    const deleted = await insertCategory(uniqueSlug(), "E2E deleted");
    made.push(deleted);
    await linkCategory(id, deleted);
    await markCategoryDeleted(deleted);
    const other = await insertCategory(uniqueSlug(), "E2E other");
    made.push(other);
    const first = await firstLiveCategoryId();

    const title = uniqueTitle("Changed");
    await tools.ok("admin_update_app", {
      id,
      title,
      description: "One\r\nTwo",
      tags: "RTS, 2-player",
      installDir: "apps\\mine\\",
      minCore: "3.01.10",
      visibility: "secret",
    });
    const full = {
      ...(await appRow(id)),
      user_id: owner.id,
      title,
      description: "One\nTwo",
      tags: "#rts #2-player",
      install_dir: "/apps/mine",
      visibility: "secret",
    };
    const state = async () => ({ row: await appRow(id), core: await appMinCore(id), categories: await appCategoryIds(id) });
    const before = { row: full, core: 0x03010a, categories: [first, deleted].sort((a, b) => a - b) };
    expect(await state()).toEqual(before);

    await tools.ok("admin_update_app", { id });
    expect(await state()).toEqual(before);
    await tools.ok("admin_update_app", { id, description: "" });
    expect(await state()).toEqual({ ...before, row: { ...full, description: "" } });
    await tools.ok("admin_update_app", { id, categories: [other] });
    expect((await state()).categories).toEqual([deleted, other].sort((a, b) => a - b));
    expect((await state()).row).toEqual({ ...full, description: "" });
    await tools.ok("admin_update_app", { id, minCore: null, tags: "" });
    expect(await state()).toMatchObject({ core: null, row: { tags: "", visibility: "secret", title } });

    const kept = await state();
    for (const [args, code] of [
      [{ title: "" }, "title.length"],
      [{ title: "New", installDir: "" }, "installDir.missing"],
      [{ installDir: "/dot/x" }, "installDir.banned"],
      [{ minCore: "3.1" }, "minCore.format"],
      [{ tags: "a_b" }, "tags.invalidCharacters"],
      [{ categories: [] }, "category.missing"],
      [{ categories: [deleted] }, "category.missing"],
      [{ visibility: "hidden" }, "visibility.unknown"],
    ] as const) {
      await tools.refused("admin_update_app", { id, ...args }, code);
    }
    expect(await state()).toEqual(kept);
  } finally {
    await removeCategories(made);
  }
});

test("an app is deleted, restored and moved with its files", async ({ tools, people }) => {
  const [owner, next] = [await people.user(), await people.user()];
  const id = await people.app(owner, "Moves");
  await release(tools, id, "1.0");

  await tools.ok("admin_delete_app", { id });
  const deleted = (await appRow(id)).deleted_at;
  expect(deleted).not.toBeNull();
  expect([existsSync(releaseFile(owner.username, id, 1)), existsSync(binFile(id, 1))]).toEqual([false, true]);
  await tools.ok("admin_delete_app", { id });
  expect((await appRow(id)).deleted_at).toEqual(deleted);
  await tools.refused("admin_revalidate_app", { id }, "app.notFound");

  await tools.ok("admin_restore_app", { id });
  expect((await appRow(id)).deleted_at).toBeNull();
  expect([existsSync(releaseFile(owner.username, id, 1)), existsSync(binFile(id, 1))]).toEqual([true, false]);
  await tools.ok("admin_restore_app", { id });
  expect((await appRow(id)).deleted_at).toBeNull();

  await tools.refused("admin_move_app", { id, userId: "no-such-user" }, "user.notFound");
  await tools.ok("admin_move_app", { id, userId: next.id });
  expect((await appRow(id)).user_id).toBe(next.id);
  expect([existsSync(releaseFile(owner.username, id, 1)), existsSync(releaseFile(next.username, id, 1))]).toEqual([false, true]);
  expect((await userRow(owner.id)).username).toBe(owner.username);

  expect(await tools.ok("admin_revalidate_app", { id })).toEqual({
    app: null,
    releases: [{ serial: 1, version: "1.0", error: null }],
  });
});

test("aliases and overrides are added, moved and removed", async ({ tools, people }) => {
  const owner = await people.user();
  const [id, other] = [await people.app(owner, "Names"), await people.app(owner, "Other")];
  const alias = uniqueAlias();
  await tools.ok("admin_add_alias", { id, alias: alias.toUpperCase() });
  expect(await aliasRow(alias)).toEqual({ alias, app_id: id });
  await tools.refused("admin_add_alias", { id: other, alias }, "alias.taken");
  await tools.refused("admin_add_alias", { id, alias: other }, "alias.isAppId");
  await tools.refused("admin_add_alias", { id, alias: "featured" }, "alias.reserved");
  await tools.refused("admin_move_alias", { id: other, alias, target: id }, "alias.notFound");
  await tools.refused("admin_move_alias", { id, alias, target: "zz" }, "app.notFound");
  await tools.ok("admin_move_alias", { id, alias, target: other });
  expect(await aliasRow(alias)).toEqual({ alias, app_id: other });
  await tools.refused("admin_remove_alias", { id, alias }, "alias.notFound");
  await tools.ok("admin_remove_alias", { id: other, alias });
  expect(await aliasRow(alias)).toBeUndefined();

  for (const [kind, names] of [
    ["dot", dotOverrideNames],
    ["core", coreOverrideNames],
  ] as const) {
    await tools.ok("admin_add_override", { id, kind, name: "LS" });
    expect(await names(id)).toEqual(["ls"]);
    await tools.refused("admin_add_override", { id, kind, name: "ls" }, `${kind}Override.taken`);
    await tools.refused("admin_add_override", { id, kind, name: "a/b" }, `${kind}Name.invalidCharacters`);
    await tools.refused("admin_remove_override", { id: other, kind, name: "ls" }, `${kind}Override.notFound`);
    await tools.ok("admin_remove_override", { id, kind, name: "ls" });
    expect(await names(id)).toEqual([]);
  }
});

test("dependencies are searched as the owner does, and set as a whole", async ({ tools, people }) => {
  const [owner, stranger] = [await people.user(), await people.user()];
  const id = await people.app(owner, "Depends");
  const mine = await people.app(owner, "Secret mine", { released: true });
  const theirs = await people.app(stranger, "Secret theirs", { released: true });
  const gone = await people.app(owner, "Gone");
  await markAppDeleted(gone);
  for (const app of [mine, theirs]) {
    await setAppVisibility(app, "secret");
  }
  const found = async (q: string) =>
    (await tools.ok<{ apps: { id: string }[] }>("admin_search_depends", { id, q })).apps.map((app) => app.id);
  expect(await found((await appRow(mine)).title)).toEqual([mine]);
  expect(await found((await appRow(theirs)).title)).toEqual([]);
  expect(await found(theirs)).toEqual([theirs]);

  await tools.ok("admin_set_depends", { id, depends: [theirs.toUpperCase(), mine, mine] });
  const both = [mine, theirs].sort();
  expect(await dependsOf(id)).toEqual(both);
  await tools.refused("admin_set_depends", { id, depends: [gone] }, "depends.unknown");
  await tools.refused("admin_set_depends", { id, depends: [id] }, "depends.self");
  expect(await dependsOf(id)).toEqual(both);
  await tools.ok("admin_set_depends", { id, depends: [] });
  expect(await dependsOf(id)).toEqual([]);
});

test("a release update keeps every field left out; delete and restore move the zip", async ({ tools, people }) => {
  const owner = await people.user();
  const id = await people.app(owner, "Release", { released: true });
  const needed = await people.app(owner, "Needed");
  await release(tools, id, "2.0");
  await setReleaseDepends(id, 2, [needed]);
  await insertRelease(id, 3, "3.0");

  await tools.ok("admin_update_release", { id, serial: 2, version: "2.1", releaseDate: "2026-01-02T03:04:05Z", changelog: "One\r\nTwo" });
  const row = { version: "2.1", release_date: "2026-01-02", changelog: "One\nTwo", deleted_at: null };
  expect(await releaseRow(id, 2)).toEqual(row);
  expect(await releaseTime(id, 2)).toBe("2026-01-02 03:04:05");
  await tools.ok("admin_update_release", { id, serial: "2" });
  await tools.ok("admin_update_release", { id, serial: 2, version: "2.2" });
  expect(await releaseRow(id, 2)).toEqual({ ...row, version: "2.2" });
  expect(await releaseTime(id, 2)).toBe("2026-01-02 03:04:05");
  await tools.ok("admin_update_release", { id, serial: 2, releaseDate: "2999-01-01" });
  expect(await releaseRow(id, 2)).toEqual({ ...row, version: "2.2", release_date: "2999-01-01" });
  await tools.ok("admin_update_release", { id, serial: 2, changelog: null });
  expect((await releaseRow(id, 2)).changelog).toBeNull();
  await tools.ok("admin_update_release", { id, serial: 2, releaseDate: "" });
  const seconds = Date.now() - Date.parse(`${(await releaseTime(id, 2)).replace(" ", "T")}Z`);
  expect(Math.abs(seconds)).toBeLessThan(60_000);

  const kept = await releaseRow(id, 2);
  await tools.refused("admin_update_release", { id, serial: 2, version: "3.0" }, "version.taken");
  await tools.refused("admin_update_release", { id, serial: 2, version: "" }, "version.length");
  await tools.refused("admin_update_release", { id, serial: 2, version: "9", releaseDate: "soon" }, "releaseDate.invalid");
  await tools.refused("admin_update_release", { id, serial: 2, changelog: "\t" }, "changelog.invalidCharacters");
  expect(await releaseRow(id, 2)).toEqual(kept);

  expect(await tools.ok("admin_get_release", { id, serial: 2 })).toMatchObject({
    appTitle: (await appRow(id)).title,
    serial: 2,
    version: "2.2",
    changelog: null,
    deletedAt: null,
    path: `/${owner.username}/${id}-0002.zip`,
    depends: [needed],
  });

  await tools.ok("admin_delete_release", { id, serial: 2 });
  const { deleted_at: deleted } = await releaseRow(id, 2);
  expect(deleted).not.toBeNull();
  expect([existsSync(releaseFile(owner.username, id, 2)), existsSync(binFile(id, 2))]).toEqual([false, true]);
  await tools.ok("admin_delete_release", { id, serial: 2 });
  expect((await releaseRow(id, 2)).deleted_at).toEqual(deleted);
  await tools.ok("admin_restore_release", { id, serial: 2 });
  expect((await releaseRow(id, 2)).deleted_at).toBeNull();
  expect([existsSync(releaseFile(owner.username, id, 2)), existsSync(binFile(id, 2))]).toEqual([true, false]);
  await tools.ok("admin_restore_release", { id, serial: 2 });
});

test("an app or a release that does not exist is not found", async ({ tools, people }) => {
  const owner = await people.user();
  const id = await people.app(owner, "No releases");
  const extra: Record<string, Record<string, unknown>> = {
    admin_move_app: { userId: owner.id },
    admin_add_alias: { alias: uniqueAlias() },
    admin_move_alias: { alias: "x", target: id },
    admin_remove_alias: { alias: "x" },
    admin_add_override: { kind: "dot", name: "x" },
    admin_remove_override: { kind: "core", name: "x" },
    admin_search_depends: { q: "x" },
    admin_set_depends: { depends: [] },
  };
  for (const tool of ["admin_get_app", "admin_update_app", "admin_delete_app", "admin_restore_app", "admin_revalidate_app", ...Object.keys(extra)]) {
    for (const bad of ["zzzzzz", "not-an-id"]) {
      await tools.refused(tool, { id: bad, ...extra[tool] }, "app.notFound");
    }
  }
  for (const tool of ["admin_get_release", "admin_update_release", "admin_delete_release", "admin_restore_release"]) {
    await tools.refused(tool, { id: "zzzzzz", serial: 1 }, "app.notFound");
    for (const serial of [1, 0, "x"]) {
      await tools.refused(tool, { id, serial }, "release.notFound");
    }
  }
});
