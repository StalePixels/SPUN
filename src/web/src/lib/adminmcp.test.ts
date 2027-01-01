import { drizzle } from "drizzle-orm/mysql-proxy";
import { isHTTPAccessFallbackError } from "next/dist/client/components/http-access-fallback/http-access-fallback";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS_TOKEN_PREFIX, tokenHash } from "./oauth";

// requireAdmin() and the whole of /mcp/admin, on a database that is a map of users. Each query is
// known by its SQL and its parameters.
type User = { username: string | null; isAdmin: boolean; disabled: boolean; acceptedTermsId: number | null };

const fake = vi.hoisted(() => ({
  users: new Map<string, unknown>(),
  session: null as { user: { id: string; username: string | null; acceptedTermsId: number | null } } | null,
  termsId: null as number | null,
  // Runs before each query of a user's admin right inside a request.
  beforeCheck: async (userId: string) => void userId,
  // What each query of the user list belongs to.
  lists: [] as (string | undefined)[],
  // Each update, as its SQL.
  updates: [] as string[],
}));
const users = fake.users as Map<string, User>;

const IN_AN_HOUR = new Date(Date.now() + 3_600_000).toISOString().slice(0, 19).replace("T", " ");
const token = (userId: string) => `${ACCESS_TOKEN_PREFIX}${userId}`;

async function answer(sql: string, params: unknown[]): Promise<unknown[][]> {
  if (sql.includes("from `oauth_grants`")) {
    const found = [...users].find(([id]) => tokenHash(token(id)) === params[0]);
    if (!found) return [];
    const [id, user] = found;
    // The columns of findGrant(), in its order.
    return [[`grant-${id}`, "client", 1, id, user.username, user.isAdmin ? 1 : 0, user.disabled ? IN_AN_HOUR : null, null, IN_AN_HOUR, user.acceptedTermsId, null]];
  }
  // adminGetUser(), the only query with the email: the target of a tool.
  if (sql.includes("`email`")) {
    const user = users.get(String(params[0]));
    return user ? [[params[0], user.username, null, IN_AN_HOUR, null, null, null, null, user.isAdmin ? 1 : 0, null]] : [];
  }
  if (sql.includes("group by")) {
    fake.lists.push(adminMcpCaller());
    return [];
  }
  if (sql.includes("`disabled_at` is null")) {
    const id = String(params[0]);
    await fake.beforeCheck(id);
    const user = users.get(id);
    return user && user.isAdmin && !user.disabled ? [[id, user.username, user.acceptedTermsId]] : [];
  }
  const user = users.get(String(params[0]));
  return user ? [[user.isAdmin ? 1 : 0]] : [];
}

const database = drizzle(async (sql, params) => {
  if (sql.startsWith("update")) {
    fake.updates.push(sql);
    return { rows: [{ insertId: 0, affectedRows: 1 }] };
  }
  return { rows: await answer(sql, params) };
});

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ db: () => database }));
vi.mock("@/auth", () => ({ auth: async () => fake.session }));
vi.mock("./terms", () => ({ currentTermsId: async () => fake.termsId, databaseNow: async () => new Date() }));
vi.mock("./redis", () => ({
  claimOnce: async () => false,
  countHit: async () => 1,
  readValue: async () => null,
  takeValue: async () => null,
}));
vi.mock("./iprules", () => ({ addressDeps: { isAllowed: async () => false, refused: () => undefined } }));

const admin = await import("./admin");
const { requireAdmin, adminUpdateUser } = admin;
const { adminMcpCaller, asAdminMcpCaller } = await import("./adminmcpcaller");
const { adminMcpPost } = await import("./adminmcpserver");
const { ADMIN_MCP_TOOLS } = await import("./adminmcptext");

const ADMIN: User = { username: "FannyAdmin", isAdmin: true, disabled: false, acceptedTermsId: null };

function sessionOf(id: string) {
  return { user: { id, username: users.get(id)?.username ?? null, acceptedTermsId: null } };
}

const thrownBy = (work: Promise<unknown>) => work.then(() => null, (error: unknown) => error);

beforeEach(() => {
  process.env.AUTH_URL = "https://spun.example";
  users.clear();
  users.set("one", ADMIN);
  users.set("two", { ...ADMIN, username: "FannyOther" });
  fake.session = null;
  fake.termsId = null;
  fake.beforeCheck = async () => undefined;
  fake.lists = [];
  fake.updates = [];
});

describe("requireAdmin with no MCP caller", () => {
  it("takes the admin of the web session, and refuses everyone else with a 404", async () => {
    expect(isHTTPAccessFallbackError(await thrownBy(requireAdmin()))).toBe(true);
    fake.session = sessionOf("one");
    expect(await requireAdmin()).toEqual({ id: "one", username: "FannyAdmin" });
    users.set("one", { ...ADMIN, isAdmin: false });
    expect(isHTTPAccessFallbackError(await thrownBy(requireAdmin()))).toBe(true);
  });
});

describe("requireAdmin with an MCP caller", () => {
  it("takes the caller, with no session", async () => {
    expect(await asAdminMcpCaller("one", requireAdmin)).toEqual({ id: "one", username: "FannyAdmin" });
    expect(adminMcpCaller()).toBeUndefined();
  });

  it.each([
    ["is no longer an admin", { isAdmin: false }],
    ["is disabled", { disabled: true }],
    ["has no username", { username: null }],
  ])("refuses a caller who %s, even with an admin's web session", async (_name, change) => {
    fake.session = sessionOf("two");
    users.set("one", { ...ADMIN, ...change });
    expect(isHTTPAccessFallbackError(await thrownBy(asAdminMcpCaller("one", requireAdmin)))).toBe(true);
  });

  it("sends a caller who has not accepted the current terms to them", async () => {
    fake.termsId = 2;
    expect(isRedirectError(await thrownBy(asAdminMcpCaller("one", requireAdmin)))).toBe(true);
  });

  it("keeps two callers at once apart", async () => {
    let release = () => {};
    const both = new Promise<void>((resolve) => (release = resolve));
    const waiting = new Set<string>();
    fake.beforeCheck = async (id) => {
      waiting.add(id);
      if (waiting.size === 2) release();
      await both;
    };
    const work = async () => [(await requireAdmin()).id, adminMcpCaller()];
    expect(await Promise.all([asAdminMcpCaller("one", work), asAdminMcpCaller("two", work)])).toEqual([
      ["one", "one"],
      ["two", "two"],
    ]);
  });
});

type ToolAnswer = { isError?: boolean; content: { text: string }[] };
type ToolList = { tools: { name: string; inputSchema: { properties?: object } }[] };

const callTool = (userId: string, name = "admin_list_users", args: object = {}) =>
  send<ToolAnswer>(userId, "tools/call", { name, arguments: args });

async function send<T>(userId: string, method: string, params: object): Promise<{ status: number; result?: T }> {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  const response = await adminMcpPost(
    new NextRequest("https://spun.example/mcp/admin", {
      method: "POST",
      headers: {
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
        "Content-Length": String(body.length),
        Authorization: `Bearer ${token(userId)}`,
      },
      body,
    }),
  );
  const text = await response.text();
  const line = text.split("\n").find((one) => one.startsWith("data: "));
  return { status: response.status, ...(JSON.parse(line ? line.slice("data: ".length) : text) as object) };
}

describe("/mcp/admin", () => {
  it("sets the caller inside the tool handler, for two requests at once", async () => {
    let release = () => {};
    const both = new Promise<void>((resolve) => (release = resolve));
    const waiting = new Set<string>();
    fake.beforeCheck = async (id) => {
      waiting.add(id);
      if (waiting.size === 2) release();
      await both;
    };
    const answers = await Promise.all([callTool("one"), callTool("two")]);
    for (const { status, result } of answers) {
      expect(status).toBe(200);
      expect(result?.isError).toBeFalsy();
      expect(JSON.parse(result?.content[0].text ?? "")).toEqual({ users: [] });
    }
    expect(fake.lists.sort()).toEqual(["one", "two"]);
  });

  it("refuses at the gate a user who is no longer an admin", async () => {
    users.set("one", { ...ADMIN, isAdmin: false });
    expect(await callTool("one")).toMatchObject({ status: 401, error: { code: "mcp.badToken" } });
  });

  it("gives a tool error when the admin right goes after the gate", async () => {
    fake.beforeCheck = async (id) => void users.set(id, { ...ADMIN, isAdmin: false });
    const { status, result } = await callTool("one");
    expect(status).toBe(200);
    expect(result?.isError).toBe(true);
    expect(JSON.parse(result?.content[0].text ?? "")).toMatchObject({ error: { code: "mcp.badToken" } });
    expect(fake.lists).toEqual([]);
  });

  it("gives a tool error when new terms go live after the gate", async () => {
    fake.beforeCheck = async () => void (fake.termsId = 2);
    const { result } = await callTool("one");
    expect(result?.isError).toBe(true);
    expect(JSON.parse(result?.content[0].text ?? "")).toMatchObject({ error: { code: "api.termsNotAccepted" } });
  });
});

describe("admin_update_user and the admin right", () => {
  const target: User = { ...ADMIN, username: "FannyTarget", isAdmin: false };

  it("writes the limits given and never is_admin", async () => {
    users.set("target", target);
    expect((await callTool("one", "admin_update_user", { id: "target", appLimit: 4 })).result?.isError).toBeFalsy();
    expect(fake.updates).toEqual(["update `users` set `app_limit` = ? where `users`.`id` = ?"]);
    fake.updates = [];
    await callTool("one", "admin_update_user", { id: "target", appLimit: null, uploadLimitMb: 5, requestsPerMinute: 6, uploadsPerHour: 7 });
    expect(fake.updates).toHaveLength(1);
    expect(fake.updates[0]).toContain("`uploads_per_hour` = ?");
    expect(fake.updates[0]).not.toContain("is_admin");
  });

  it("writes nothing when no limit is given, or when the input has isAdmin", async () => {
    users.set("target", target);
    expect((await callTool("one", "admin_update_user", { id: "target" })).result?.isError).toBeFalsy();
    await callTool("one", "admin_update_user", { id: "target", isAdmin: true });
    await callTool("one", "admin_update_user", { id: "target", appLimit: 4, isAdmin: true });
    expect(fake.updates).toEqual([]);
  });

  it("is refused in admin.ts too when an MCP caller names isAdmin, and not for a web page", async () => {
    users.set("target", target);
    for (const isAdmin of [true, false]) {
      expect(await asAdminMcpCaller("one", () => adminUpdateUser("target", { isAdmin }))).toEqual({
        error: { code: "admin.webOnly" },
      });
    }
    expect(fake.updates).toEqual([]);
    fake.session = sessionOf("one");
    expect(await adminUpdateUser("target", { isAdmin: true })).toEqual({});
    expect(fake.updates).toEqual(["update `users` set `is_admin` = ? where `users`.`id` = ?"]);
  });
});

// The tools that call each export of admin.ts, or why it has none. A new export needs a line here.
const T = ADMIN_MCP_TOOLS;
const TOOLS_OF_EXPORT: Record<string, string[] | { none: string }> = {
  requireAdmin: { none: "The check itself. Every other export makes it." },
  adminAppLimitSetting: [T.getSettings],
  adminSetAppLimit: [T.setDefaultAppLimit],
  adminListUsers: [T.listUsers],
  adminAppOwners: [T.listApps],
  adminListApps: [T.listApps],
  adminGetUser: [T.getUser],
  adminUpdateUser: [T.updateUser],
  adminRenameUser: [T.renameUser],
  adminDisableUser: [T.disableUser],
  adminEnableUser: [T.enableUser],
  adminDeleteUser: [T.deleteUser],
  adminListOwners: { none: "Ids and usernames for the menu of the move form. admin_list_users gives both." },
  adminGetApp: [T.getApp],
  adminListAliases: [T.getApp],
  adminAddAlias: [T.addAlias],
  adminMoveAlias: [T.moveAlias],
  adminRemoveAlias: [T.removeAlias],
  adminListDepends: [T.getApp],
  adminDependsApps: [T.getApp],
  adminDependsChoices: { none: "The owner's apps for the menu of the picker. admin_list_apps with the owner gives them." },
  adminSearchDepends: [T.searchDepends],
  adminSetDepends: [T.setDepends],
  adminListNeededBy: [T.getApp],
  adminListDotOverrides: [T.getApp],
  adminAddDotOverride: [T.addOverride],
  adminRemoveDotOverride: [T.removeOverride],
  adminListCoreOverrides: [T.getApp],
  adminAddCoreOverride: [T.addOverride],
  adminRemoveCoreOverride: [T.removeOverride],
  adminListReservedNames: [T.listReservedNames],
  adminAddReservedName: [T.addReservedName],
  adminRemoveReservedName: [T.removeReservedName],
  adminListReleases: [T.getApp],
  adminRevalidateApp: [T.revalidateApp],
  adminGetRelease: [T.getRelease],
  adminUpdateApp: [T.updateApp],
  adminUploadRelease: [T.uploadRelease],
  adminDeleteApp: [T.deleteApp],
  adminRestoreApp: [T.restoreApp],
  adminMoveApp: [T.moveApp],
  adminPutScreenshot: [T.uploadScreenshot],
  adminClearScreenshot: [T.deleteScreenshot],
  adminUpdateRelease: [T.updateRelease],
  adminDeleteRelease: [T.deleteRelease],
  adminRestoreRelease: [T.restoreRelease],
  adminListCategories: [T.listCategories],
  adminAddCategory: [T.addCategory],
  adminUpdateCategory: [T.updateCategory],
  adminDeleteCategory: [T.deleteCategory],
  adminRestoreCategory: [T.restoreCategory],
  adminSearchApps: [T.searchFeatureApps],
  adminFeatureApp: [T.getLastArticle],
  adminLastArticle: [T.getLastArticle],
  adminListFeatures: [T.listFeatures],
  adminGetFeature: [T.getFeature],
  adminCreateFeature: [T.createFeature],
  adminUpdateFeature: [T.updateFeature, T.publishFeature],
  adminUnpublishFeature: [T.unpublishFeature],
  adminDeleteFeature: [T.deleteFeature],
  adminListTerms: [T.listTerms],
  adminGetTerms: [T.getTerms],
  adminCreateTerms: [T.createTerms],
  adminUpdateTerms: [T.updateTerms, T.publishTerms],
  adminUnpublishTerms: [T.unpublishTerms],
  adminDeleteTerms: [T.deleteTerms],
  adminClientLogKeys: [T.getClientStats],
  adminClientStats: [T.getClientStats],
  adminDownloads: [T.getDownloads],
  adminListMotds: [T.listMotds],
  adminGetMotd: [T.getMotd],
  adminCreateMotd: [T.createMotd],
  adminUpdateMotd: [T.updateMotd],
  adminPublishMotd: [T.publishMotd],
  adminUnpublishMotd: [T.unpublishMotd],
  adminListIpRules: [T.listIpRules],
  adminAddIpRule: [T.addIpRule],
  adminSetAddressRule: [T.setAddressRule],
  adminRemoveIpRule: [T.removeIpRule],
  adminListIpRefusals: [T.listIpRefusals],
  adminAddressAction: [T.listIpRules],
  adminClearIpRefusal: [T.clearIpRefusal],
};

describe("the tools of /mcp/admin", () => {
  it("cover every export of admin.ts, but those with a reason", async () => {
    expect(Object.keys(TOOLS_OF_EXPORT).sort()).toEqual(Object.keys(admin).sort());
    const named = Object.values(TOOLS_OF_EXPORT).flatMap((tools) => (Array.isArray(tools) ? tools : []));
    const { result } = await send<ToolList>("one", "tools/list", {});
    expect(result?.tools.map((tool) => tool.name).sort()).toEqual([...new Set(named)].sort());
  });

  it("have no input that says who is an admin", async () => {
    const { result } = await send<ToolList>("one", "tools/list", {});
    expect(result?.tools.length).toBeGreaterThan(0);
    for (const { name, inputSchema } of result?.tools ?? []) {
      expect(Object.keys(inputSchema.properties ?? {}).filter((field) => /admin/i.test(field)), name).toEqual([]);
    }
  });
});
