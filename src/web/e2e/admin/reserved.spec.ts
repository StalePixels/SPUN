import { rmSync } from "node:fs";
import path from "node:path";
import {
  coreOverrideNames,
  dotOverrideNames,
  firstLiveCategoryId,
  insertApp,
  insertCoreOverride,
  insertDotOverride,
  insertUser,
  linkCategory,
  releaseRow,
  removeReservedName,
  removeTestUser,
  reservedNameRows,
  userRow,
} from "../support/db";
import { clickHydrated, test as base, expect, removeBinFiles, uniqueTitle, uploadRelease } from "../support/pages";
import { settings } from "../support/settings";
import { makeZip, sampleEntries, tempFiles } from "../support/zips";

// Each test reserves names of its own, so the seeded names and other tests are not touched.
// At the end those names go, and so do the users and apps the test inserted.
type Made = { name(): string; app(): Promise<string> };

const test = base.extend<{ made: Made }>({
  made: [
    async ({}, provide) => {
      const names: string[] = [];
      const users: string[] = [];
      const apps: string[] = [];
      await provide({
        name() {
          const name = `e2e${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`.slice(0, 16);
          names.push(name);
          return name;
        },
        async app() {
          const owner = await insertUser(`E2E-${Date.now().toString(36)}`.slice(0, 16));
          users.push(owner);
          const id = await insertApp(owner, uniqueTitle("Reserved"));
          await linkCategory(id, await firstLiveCategoryId());
          apps.push(id);
          return id;
        },
      });
      for (const name of names) {
        await removeReservedName("dot", name);
        await removeReservedName("core", name);
      }
      removeBinFiles(apps);
      for (const id of users) {
        const username = (await userRow(id))?.username;
        if (username) {
          rmSync(path.join(settings.dataDir, username), { recursive: true, force: true });
        }
        await removeTestUser(id);
      }
    },
    { timeout: 30_000 },
  ],
});

let files: ReturnType<typeof tempFiles>;
test.beforeEach(() => {
  files = tempFiles();
});
test.afterEach(() => {
  files.remove();
});

test("the admin page links to the reserved names, which list the seeded names and SPUN's own", async ({ page }) => {
  await page.goto("/admin");
  await clickHydrated(page.getByTestId("admin-link-reserved"));
  await expect(page).toHaveURL(/\/admin\/reserved$/);
  const dot = page.getByTestId("reserved-dot");
  const core = page.getByTestId("reserved-core");
  await expect(dot.getByTestId("reserved-dot-LS")).toBeVisible();
  await expect(core.getByTestId("reserved-core-next")).toBeVisible();
  for (const name of ["spun", "spunzip"]) {
    const row = dot.getByTestId(`reserved-dot-${name}`);
    await expect(row.getByTestId("reserved-built-in"), name).toBeVisible();
    await expect(row.getByTestId("reserved-remove"), `${name} cannot be removed`).toHaveCount(0);
  }
  await expect(dot.getByTestId("reserved-dot-LS").getByTestId("reserved-remove")).toBeVisible();
});

test("an admin reserves a dot name, is refused bad names and repeats, and removes it", async ({ page, made }) => {
  const name = made.name();
  const dot = page.getByTestId("reserved-dot");
  const add = dot.getByTestId("reserved-dot-add");

  async function reserve(input: string) {
    await add.getByTestId("reserved-add-name").fill(input);
    await clickHydrated(add.getByTestId("reserved-add-submit"));
  }

  await page.goto("/admin/reserved");
  await reserve(name);
  await expect(add.getByTestId("form-saved")).toBeVisible();
  expect(await reservedNameRows("dot")).toContain(name);
  expect(await reservedNameRows("core"), "a dot name is not a core name").not.toContain(name);
  await expect(dot.getByTestId(`reserved-dot-${name}`)).toBeVisible();

  // Each code differs from the one before, so each wait sees its own submit.
  for (const [input, code] of [
    [name.toUpperCase(), "reservedName.taken"],
    [`${name}.`, "dotName.nameEnd"],
    ["Spun", "reservedName.taken"],
    ["dot/x", "dotName.invalidCharacters"],
    ["ls", "reservedName.taken"],
    ["a".repeat(17), "dotName.length"],
  ]) {
    await reserve(input);
    await expect(add.getByTestId("form-error"), input).toHaveAttribute("data-error", code);
  }

  await clickHydrated(dot.getByTestId(`reserved-dot-${name}`).getByTestId("reserved-remove"));
  await expect(dot.getByTestId(`reserved-dot-${name}`)).toHaveCount(0);
  expect(await reservedNameRows("dot"), "a removed name leaves no row").not.toContain(name);
});

test("an admin reserves a core name, is refused bad names and repeats, and removes it", async ({ page, made }) => {
  const name = made.name();
  const core = page.getByTestId("reserved-core");
  const add = core.getByTestId("reserved-core-add");

  async function reserve(input: string) {
    await add.getByTestId("reserved-add-name").fill(input);
    await clickHydrated(add.getByTestId("reserved-add-submit"));
  }

  await page.goto("/admin/reserved");
  await reserve(name);
  await expect(add.getByTestId("form-saved")).toBeVisible();
  expect(await reservedNameRows("core")).toContain(name);
  await expect(core.getByTestId(`reserved-core-${name}`)).toBeVisible();

  for (const [input, code] of [
    ["NEXT", "reservedName.taken"],
    [`${name} .`, "coreName.nameEnd"],
    [name, "reservedName.taken"],
    ["a\\b", "coreName.invalidCharacters"],
  ]) {
    await reserve(input);
    await expect(add.getByTestId("form-error"), input).toHaveAttribute("data-error", code);
  }

  await clickHydrated(core.getByTestId(`reserved-core-${name}`).getByTestId("reserved-remove"));
  await expect(core.getByTestId(`reserved-core-${name}`)).toHaveCount(0);
  expect(await reservedNameRows("core")).not.toContain(name);
});

test("an upload is refused while a name is reserved and accepted after its removal; overrides stay", async ({ page, made }) => {
  const name = made.name();
  const id = await made.app();
  const other = await made.app();
  const fresh = await made.app();
  const zip = (label: string) =>
    files.write(
      `${label}.zip`,
      makeZip([
        ...sampleEntries(),
        { name: `${name.toUpperCase()}.dot`, data: Buffer.from("a") },
        { name: `${name}.core/core.bit`, data: Buffer.from("b") },
      ]),
    );

  await page.goto(`/admin/apps/${id}`);
  await uploadRelease(page, { version: "1.0", file: zip("free") });
  await expect(page).toHaveURL(new RegExp(`/admin/apps/${id}/releases/1$`));

  await page.goto("/admin/reserved");
  for (const kind of ["dot", "core"]) {
    const add = page.getByTestId(`reserved-${kind}-add`);
    await add.getByTestId("reserved-add-name").fill(name);
    await clickHydrated(add.getByTestId("reserved-add-submit"));
    await expect(page.getByTestId(`reserved-${kind}-${name}`)).toBeVisible();
  }
  expect(await releaseRow(id, 1), "a release made before the name was reserved stays").toMatchObject({ deleted_at: null });

  await page.goto(`/admin/apps/${id}`);
  await uploadRelease(page, { version: "2.0", file: zip("dot") });
  await expect(page.getByTestId("form-error").first()).toHaveAttribute("data-error", "file.dotCommandTaken");
  await expect(page.getByTestId("form-error").first()).toContainText(name.toUpperCase());
  expect(await releaseRow(id, 2)).toBeUndefined();

  await insertDotOverride(id, name);
  await uploadRelease(page, { version: "2.0", file: zip("core") });
  await expect(page.getByTestId("form-error").first()).toHaveAttribute("data-error", "file.coreNameTaken");
  expect(await releaseRow(id, 2)).toBeUndefined();

  await insertCoreOverride(id, name);
  await insertDotOverride(other, name);
  await insertCoreOverride(other, name);
  await page.goto("/admin/reserved");
  for (const kind of ["dot", "core"]) {
    await clickHydrated(page.getByTestId(`reserved-${kind}-${name}`).getByTestId("reserved-remove"));
    await expect(page.getByTestId(`reserved-${kind}-${name}`)).toHaveCount(0);
  }
  expect(await dotOverrideNames(other), "removing a reserved name leaves its overrides").toEqual([name]);
  expect(await coreOverrideNames(other)).toEqual([name]);

  await page.goto(`/admin/apps/${fresh}`);
  await uploadRelease(page, { version: "1.0", file: zip("after") });
  await expect(page).toHaveURL(new RegExp(`/admin/apps/${fresh}/releases/1$`));
});
