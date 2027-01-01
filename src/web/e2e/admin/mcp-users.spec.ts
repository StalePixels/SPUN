import { existsSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { connectAdminTools, expect, openAs, test as base, uniqueUsername, type AdminTools } from "../support/adminmcp";
import {
  appRow,
  defaultAppLimit,
  insertIpRule,
  insertOldIpRefusal,
  insertSession,
  ipRefusalRows,
  ipRuleRows,
  removeIpRows,
  sessionCount,
  setDefaultAppLimit,
  setUserAdmin,
  userLimits,
  userRow,
} from "../support/db";
import { binFile, clickHydrated, releaseFile } from "../support/pages";
import { clearRateCount, setRateCount } from "../support/redis";
import { settings } from "../support/settings";
import { makeZip, sampleEntries } from "../support/zips";

// The tools of /mcp/admin for users, settings and IP addresses.

// Documentation addresses: the CMS believes X-Forwarded-For, so no rule is for a real one.
const OWN = "198.51.100.20";

const test = base.extend<{ addressTools: AdminTools; keptDefault: void }>({
  addressTools: [
    async ({ admin }, provide) => {
      await removeIpRows();
      const tools = await connectAdminTools(admin.page, "addresses", { "X-Forwarded-For": OWN });
      try {
        await provide(tools);
      } finally {
        await tools.client.close();
        await removeIpRows();
      }
    },
    { timeout: 30_000 },
  ],
  keptDefault: [
    async ({}, provide) => {
      const value = await defaultAppLimit();
      try {
        await provide();
      } finally {
        await setDefaultAppLimit(value);
      }
    },
    { timeout: 30_000 },
  ],
});

test("the user tools read a user and change only the limits they are given", async ({ tools, people }) => {
  const user = await people.user();
  const app = await people.app(user, "Counted");
  const { users } = await tools.ok<{ users: { id: string }[] }>("admin_list_users");
  expect(users.find(({ id }) => id === user.id)).toMatchObject({ username: user.username, isAdmin: false, appCount: 1 });

  await tools.ok("admin_update_user", { id: user.id, appLimit: 4, uploadLimitMb: 10, requestsPerMinute: 11, uploadsPerHour: 0 });
  const all = { is_admin: 0, app_limit: 4, upload_limit_mb: 10, requests_per_minute: 11, uploads_per_hour: 0 };
  expect(await userLimits(user.id)).toEqual(all);
  await tools.ok("admin_update_user", { id: user.id });
  expect(await userLimits(user.id)).toEqual(all);
  await tools.ok("admin_update_user", { id: user.id, requestsPerMinute: 12 });
  expect(await userLimits(user.id)).toEqual({ ...all, requests_per_minute: 12 });
  await tools.ok("admin_update_user", { id: user.id, uploadLimitMb: null });
  expect(await userLimits(user.id)).toEqual({ ...all, requests_per_minute: 12, upload_limit_mb: null });
  expect(await tools.ok("admin_get_user", { id: user.id })).toMatchObject({
    id: user.id,
    username: user.username,
    appLimit: 4,
    uploadLimitMb: null,
    requestsPerMinute: 12,
    uploadsPerHour: 0,
    isAdmin: false,
    disabledAt: null,
    defaults: { uploadLimitMb: 4 },
  });

  const before = await userLimits(user.id);
  await tools.refused("admin_update_user", { id: user.id, appLimit: 9, uploadLimitMb: 81 }, "uploadLimit.range");
  await tools.refused("admin_update_user", { id: user.id, appLimit: -1 }, "limit.notNumber");
  await tools.refused("admin_update_user", { id: user.id, uploadsPerHour: 1.5 }, "limit.notNumber");
  expect(await userLimits(user.id)).toEqual(before);
  expect((await appRow(app)).deleted_at).toBeNull();
});

test("no input makes a user an admin", async ({ tools, people, admin }) => {
  const user = await people.user();
  for (const args of [{ isAdmin: true }, { is_admin: true }, { appLimit: 3, isAdmin: true }]) {
    const result = await tools.client.callTool({ name: "admin_update_user", arguments: { id: user.id, ...args } });
    expect(result.isError, JSON.stringify(args)).toBe(true);
    expect(JSON.stringify(result.content), "the answer names the field").toMatch(/is_?admin/i);
  }
  expect(await userLimits(user.id)).toMatchObject({ is_admin: 0, app_limit: null });
  await tools.ok("admin_update_user", { id: admin.id, appLimit: 3 });
  expect(await userLimits(admin.id)).toMatchObject({ is_admin: 1, app_limit: 3 });
});

test("a rename moves the user's directory, and bad and taken names are refused", async ({ tools, people, playwright }) => {
  const user = await people.user();
  const other = await people.user();
  const app = await people.app(user, "Renamed");
  const bare = await playwright.request.newContext();
  const { url } = await tools.ok<{ url: string }>("admin_upload_release", { id: app, version: "1.0" });
  const file = { name: "game.zip", mimeType: "application/zip", buffer: makeZip(sampleEntries()) };
  expect((await bare.post(url, { multipart: { file } })).status()).toBe(201);
  await bare.dispose();

  await tools.refused("admin_rename_user", { id: user.id, username: "short" }, "username.length");
  await tools.refused("admin_rename_user", { id: user.id, username: "bad name!" }, "username.invalidCharacters");
  await tools.refused("admin_rename_user", { id: user.id, username: other.username.toLowerCase() }, "username.taken");
  expect((await userRow(user.id)).username).toBe(user.username);

  const renamed = uniqueUsername();
  await tools.ok("admin_rename_user", { id: user.id, username: renamed });
  expect((await userRow(user.id)).username).toBe(renamed);
  expect(existsSync(releaseFile(renamed, app, 1))).toBe(true);
  expect(existsSync(path.join(settings.dataDir, user.username))).toBe(false);
});

test("disable, enable and delete change a normal user", async ({ tools, people }) => {
  const user = await people.user();
  const app = await people.app(user, "Goes too", { released: true });
  await insertSession(user.id);
  await tools.ok("admin_disable_user", { id: user.id });
  const disabled = (await userRow(user.id)).disabled_at;
  expect(disabled).not.toBeNull();
  expect(await sessionCount(user.id)).toBe(0);
  expect((await appRow(app)).deleted_at).toBeNull();
  await tools.ok("admin_disable_user", { id: user.id });
  expect((await userRow(user.id)).disabled_at).toEqual(disabled);

  await tools.ok("admin_enable_user", { id: user.id });
  expect((await userRow(user.id)).disabled_at).toBeNull();

  await insertSession(user.id);
  await tools.ok("admin_delete_user", { id: user.id });
  expect((await userRow(user.id)).disabled_at).not.toBeNull();
  expect(await sessionCount(user.id)).toBe(0);
  expect((await appRow(app)).deleted_at).not.toBeNull();
  expect(existsSync(binFile(app, 1))).toBe(false);
});

async function clickOnUser(page: Page, userId: string, button: string, confirm?: string): Promise<void> {
  await page.goto(`/admin/users/${userId}`);
  await clickHydrated(page.getByTestId(button));
  if (confirm) {
    await page.getByTestId(confirm).click();
  }
}

test("enable, disable and delete of an admin are refused over MCP, and work on the web", async ({ tools, admin, people }) => {
  const other = await people.user(true);
  const app = await people.app(other, "Stays");
  for (const target of [other, admin]) {
    for (const tool of ["admin_disable_user", "admin_delete_user", "admin_enable_user"]) {
      await tools.refused(tool, { id: target.id }, "admin.webOnly");
      expect((await userRow(target.id)).disabled_at, tool).toBeNull();
    }
  }
  expect((await appRow(app)).deleted_at).toBeNull();

  const { page } = admin;
  await clickOnUser(page, other.id, "user-disable");
  await expect(page.getByTestId("user-enable")).toBeVisible();
  const disabled = (await userRow(other.id)).disabled_at;
  expect(disabled).not.toBeNull();
  await tools.refused("admin_enable_user", { id: other.id }, "admin.webOnly");
  expect((await userRow(other.id)).disabled_at).toEqual(disabled);
  await clickOnUser(page, other.id, "user-enable");
  await expect(page.getByTestId("user-disable")).toBeVisible();
  expect((await userRow(other.id)).disabled_at).toBeNull();
  await clickOnUser(page, other.id, "delete-user", "delete-user-confirm");
  await expect(page.getByTestId("user-enable")).toBeVisible();
  expect((await userRow(other.id)).disabled_at).not.toBeNull();
  expect((await appRow(app)).deleted_at).not.toBeNull();
  expect((await userLimits(other.id)).is_admin).toBe(1);

  // Once the web has taken the right away, the tools work on the user.
  await setUserAdmin(other.id, false);
  await tools.ok("admin_enable_user", { id: other.id });
  expect((await userRow(other.id)).disabled_at).toBeNull();
});

test("a user who does not exist is not found", async ({ tools }) => {
  const id = "no-such-user";
  for (const tool of ["admin_get_user", "admin_update_user", "admin_disable_user", "admin_enable_user", "admin_delete_user"]) {
    await tools.refused(tool, { id }, "user.notFound");
  }
  await tools.refused("admin_rename_user", { id, username: uniqueUsername() }, "user.notFound");
});

test("the default app limit is read, set and cleared", async ({ tools, keptDefault }) => {
  void keptDefault;
  await tools.ok("admin_set_default_app_limit", { limit: 7 });
  expect(await defaultAppLimit()).toBe("7");
  expect(await tools.ok("admin_get_settings")).toEqual({ defaultAppLimit: 7 });
  await tools.refused("admin_set_default_app_limit", { limit: -2 }, "limit.notNumber");
  expect(await defaultAppLimit()).toBe("7");
  await tools.ok("admin_set_default_app_limit", { limit: null });
  expect(await defaultAppLimit()).toBeNull();
  expect(await tools.ok("admin_get_settings")).toEqual({ defaultAppLimit: null });
});

type Rules = { ownAddress: string; ownAction: string | null; rules: { id: number; network: string; action: string }[] };

test("IP rules are added, changed and removed, and none can deny the client's own address", async ({ addressTools: tools, admin }) => {
  await tools.ok("admin_add_ip_rule", { network: "203.0.113.77/24", action: "deny", note: " Scanner " });
  await tools.ok("admin_set_address_rule", { address: "203.0.113.9", action: "deny" });
  await tools.ok("admin_set_address_rule", { address: "203.0.113.9", action: "allow" });
  const added = [
    { network: "203.0.113.0/24", action: "deny", note: "Scanner", added_by: admin.id },
    { network: "203.0.113.9", action: "allow", note: "", added_by: admin.id },
  ];
  expect(await ipRuleRows()).toEqual(added);

  await tools.refused("admin_add_ip_rule", { network: "nonsense", action: "deny" }, "addressRule.invalid");
  await tools.refused("admin_add_ip_rule", { network: "203.0.113.0/24", action: "allow" }, "addressRule.taken");
  await tools.refused("admin_add_ip_rule", { network: "192.0.2.1", action: "deny", note: "n".repeat(65) }, "addressRule.noteLength");
  await tools.refused("admin_set_address_rule", { address: "203.0.113.0/24", action: "deny" }, "addressRule.invalid");
  await tools.refused("admin_add_ip_rule", { network: OWN, action: "deny" }, "addressRule.own");
  await tools.refused("admin_add_ip_rule", { network: "198.51.100.0/24", action: "deny" }, "addressRule.own");
  await tools.refused("admin_set_address_rule", { address: OWN, action: "deny" }, "addressRule.own");
  expect(await ipRuleRows()).toEqual(added);

  const listed = await tools.ok<Rules>("admin_list_ip_rules");
  expect(listed).toMatchObject({ ownAddress: OWN, ownAction: null });
  expect(listed.rules.map(({ network }) => network)).toEqual(["203.0.113.9", "203.0.113.0/24"]);
  await tools.ok("admin_remove_ip_rule", { id: listed.rules[0].id });
  expect(await ipRuleRows()).toEqual(added.slice(0, 1));
  await tools.refused("admin_remove_ip_rule", { id: listed.rules[0].id }, "addressRule.notFound");

  // The rule that keeps the own address out of a denied range.
  await insertIpRule(OWN, "allow", admin.id);
  await insertIpRule("198.51.100.0/24", "deny", admin.id);
  const guarded = await tools.ok<Rules>("admin_list_ip_rules");
  expect(guarded.ownAction).toBe("allow");
  const own = guarded.rules.find(({ network }) => network === OWN);
  await tools.refused("admin_remove_ip_rule", { id: own?.id }, "addressRule.own");
  expect((await ipRuleRows()).map(({ network }) => network)).toContain(OWN);
});

test("a rule that another page removed already is no error on the web", async ({ addressTools, admin, browser }) => {
  void addressTools;
  await insertIpRule("203.0.113.0/24", "allow", admin.id);
  const second = await openAs(browser, admin.id);
  try {
    for (const page of [admin.page, second]) {
      await page.goto("/admin/addresses");
      await expect(page.getByTestId("rule-203.0.113.0/24")).toBeVisible();
    }
    for (const page of [admin.page, second]) {
      await clickHydrated(page.getByTestId("rule-203.0.113.0/24").getByTestId("rule-remove"));
      await expect(page.getByTestId("rules-none")).toBeVisible();
      await expect(page.getByTestId("form-error")).toHaveCount(0);
    }
  } finally {
    await second.context().close();
  }
});

test("refusals are listed and cleared, with the count of the limit", async ({ addressTools: tools }) => {
  const address = "203.0.113.50";
  await insertOldIpRefusal(address, 1);
  const { refusals } = await tools.ok<{ refusals: unknown[] }>("admin_list_ip_refusals");
  expect(refusals).toEqual([expect.objectContaining({ address, limit: "api", refusals: 1, action: null, limited: false })]);
  await tools.refused("admin_clear_ip_refusal", { address, limit: "total" }, "ipRefusal.notFound");
  await tools.refused("admin_clear_ip_refusal", { address: "x", limit: "api" }, "addressRule.invalid");
  await tools.ok("admin_clear_ip_refusal", { address: `::ffff:${address}`, limit: "api" });
  expect(await ipRefusalRows()).toEqual([]);
  await tools.refused("admin_clear_ip_refusal", { address, limit: "api" }, "ipRefusal.notFound");

  // A count with no row yet is a refusal to clear too.
  await setRateCount(`oauth:${address}`, 5);
  try {
    await tools.ok("admin_clear_ip_refusal", { address, limit: "oauth" });
  } finally {
    await clearRateCount(`oauth:${address}`);
  }
});
