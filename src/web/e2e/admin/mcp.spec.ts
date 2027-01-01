import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "../support/adminmcp";
import { grantRowsOfClient, markGrantDeleted, setUserAdmin, setUserDisabled } from "../support/db";
import {
  ADMIN_MCP_URL,
  ADMIN_RESOURCE_METADATA,
  connectMcpClient,
  exchangeNewCode,
  MCP_URL,
  ORIGIN,
  RESOURCE_METADATA,
  type McpConnection,
} from "../support/oauth";
import { clickHydrated } from "../support/pages";
import { ADMIN_MCP_TOOLS } from "../../src/lib/adminmcptext";

// The gate of /mcp/admin. Each test has an admin of its own, so it can take the admin right away.

const READ_TOOL = /^admin_(list|get|search|revalidate)_/;
// The tools that change something and delete, disable, replace or publish nothing.
const ADDS_ONLY = [
  "admin_enable_user",
  "admin_restore_app",
  "admin_add_alias",
  "admin_add_override",
  "admin_restore_release",
  "admin_add_category",
  "admin_restore_category",
  "admin_add_reserved_name",
  "admin_create_feature",
  "admin_create_terms",
  "admin_create_motd",
];

const connectAdmin = (page: Page, name: string, onAsked?: () => Promise<void>) =>
  connectMcpClient(page, name, { resource: ADMIN_MCP_URL, onAsked });

function post(request: APIRequestContext, url: string, token?: string, headers: Record<string, string> = {}) {
  return request.post(url, {
    headers: { Accept: "application/json, text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "admin_list_users", arguments: {} } },
  });
}

async function expectBadToken(request: APIRequestContext, url: string, token: string, metadata: string): Promise<void> {
  const refused = await post(request, url, token);
  expect(refused.status()).toBe(401);
  expect(refused.headers()["www-authenticate"]).toBe(`Bearer resource_metadata="${metadata}", error="invalid_token"`);
  expect(await refused.json()).toEqual({ error: { code: "mcp.badToken" } });
}

const refresh = (request: APIRequestContext, { clientId, refreshToken }: McpConnection, resource?: string) =>
  request.post("/oauth/token", {
    form: { grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId, ...(resource ? { resource } : {}) },
  });

test("an admin allows a client on /mcp/admin, which then lists the users with no web session", async ({ admin }) => {
  const { page } = admin;
  const metadata = await page.request.get(ADMIN_RESOURCE_METADATA);
  expect(metadata.status()).toBe(200);
  expect(await metadata.json()).toMatchObject({ resource: ADMIN_MCP_URL, authorization_servers: [ORIGIN] });

  const connection = await connectAdmin(page, "E2E admin MCP", () => expect(page.getByTestId("oauth-admin-warning")).toBeVisible());
  const [grant] = await grantRowsOfClient(connection.clientId);
  expect(grant).toMatchObject({ user_id: admin.id, is_admin: 1 });

  // The client sends no cookie, so only the token says who calls.
  for (const options of [{ versionNegotiation: { mode: { pin: "2026-07-28" } } }, {}]) {
    const client = new Client({ name: "spun-e2e", version: "1.0.0" }, options);
    await client.connect(
      new StreamableHTTPClientTransport(new URL(ADMIN_MCP_URL), { authProvider: { token: async () => connection.accessToken } }),
    );
    try {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual(Object.values(ADMIN_MCP_TOOLS).sort());
      for (const tool of tools) {
        expect(tool.description, tool.name).toBeTruthy();
        expect(tool.annotations?.openWorldHint, tool.name).toBe(false);
        expect(tool.annotations?.readOnlyHint, tool.name).toBe(READ_TOOL.test(tool.name));
        if (!READ_TOOL.test(tool.name)) {
          expect(tool.annotations?.destructiveHint, tool.name).toBe(!ADDS_ONLY.includes(tool.name));
        }
      }
      const result = await client.callTool({ name: "admin_list_users", arguments: {} });
      expect(result.isError).toBeFalsy();
      const [content] = result.content as { text: string }[];
      const { users } = JSON.parse(content.text) as { users: { id: string }[] };
      expect(users.find((user) => user.id === admin.id)).toMatchObject({
        username: admin.username,
        isAdmin: true,
        appLimit: null,
        appCount: 0,
      });
    } finally {
      await client.close();
    }
  }

  await page.goto("/me/keys");
  const row = page.getByTestId(`grant-${grant.id}`);
  await expect(row.getByTestId("grant-admin")).toBeVisible();
  await expect(page.getByTestId("grants-admin-help")).toBeVisible();
  await clickHydrated(row.getByTestId("revoke-grant"));
  await page.getByTestId("revoke-grant-confirm").click();
  await expect(row).toHaveCount(0);
  await expect(page.getByTestId("grants-admin-help")).toHaveCount(0);
  await expectBadToken(page.request, ADMIN_MCP_URL, connection.accessToken, ADMIN_RESOURCE_METADATA);
});

test("an admin grant works only on /mcp/admin, and a normal grant of an admin only on /mcp", async ({ admin }) => {
  const { page } = admin;
  const forAdmin = await connectAdmin(page, "E2E admin MCP");
  const normal = await connectMcpClient(page, "E2E normal MCP", {
    onAsked: () => expect(page.getByTestId("oauth-admin-warning")).toHaveCount(0),
  });
  const [grant] = await grantRowsOfClient(normal.clientId);
  expect(grant.is_admin).toBe(0);

  expect((await post(page.request, ADMIN_MCP_URL, forAdmin.accessToken)).status()).toBe(200);
  expect((await post(page.request, MCP_URL, normal.accessToken)).status()).toBe(200);
  await expectBadToken(page.request, MCP_URL, forAdmin.accessToken, RESOURCE_METADATA);
  await expectBadToken(page.request, ADMIN_MCP_URL, normal.accessToken, ADMIN_RESOURCE_METADATA);

  await page.goto("/me/keys");
  await expect(page.getByTestId(`grant-${grant.id}`)).toBeVisible();
  await expect(page.getByTestId(`grant-${grant.id}`).getByTestId("grant-admin")).toHaveCount(0);
});

test("/mcp/admin refuses a request with no token, with an Origin, and any method but POST", async ({ admin }) => {
  const { request } = admin.page;
  const none = await post(request, ADMIN_MCP_URL);
  expect(none.status()).toBe(401);
  expect(none.headers()["www-authenticate"]).toBe(`Bearer resource_metadata="${ADMIN_RESOURCE_METADATA}"`);
  const { accessToken } = await connectAdmin(admin.page, "E2E admin MCP");
  const origin = await post(request, ADMIN_MCP_URL, accessToken, { Origin: ORIGIN });
  expect(origin.status()).toBe(403);
  expect(await origin.json()).toEqual({ error: { code: "mcp.origin" } });
  for (const method of ["GET", "DELETE"]) {
    expect((await request.fetch(ADMIN_MCP_URL, { method })).status(), method).toBe(405);
  }
});

test("the next call is refused when the user is no longer an admin, is disabled, or has no grant", async ({ admin }) => {
  const { request } = admin.page;
  const { clientId, accessToken } = await connectAdmin(admin.page, "E2E admin MCP");
  const works = async () => expect((await post(request, ADMIN_MCP_URL, accessToken)).status()).toBe(200);
  const refused = () => expectBadToken(request, ADMIN_MCP_URL, accessToken, ADMIN_RESOURCE_METADATA);

  await works();
  await setUserAdmin(admin.id, false);
  await refused();
  await setUserAdmin(admin.id, true);
  await works();
  await setUserDisabled(admin.id, true);
  await refused();
  await setUserDisabled(admin.id, false);
  await works();
  await markGrantDeleted((await grantRowsOfClient(clientId))[0].id);
  await refused();
});

test("a refresh keeps the grant's type, and refuses the other resource", async ({ admin }) => {
  const { page } = admin;
  for (const [resource, other, isAdmin] of [
    [ADMIN_MCP_URL, MCP_URL, 1],
    [MCP_URL, ADMIN_MCP_URL, 0],
  ] as const) {
    const connection = await connectMcpClient(page, `E2E refresh ${isAdmin}`, { resource });
    const wrong = await refresh(page.request, connection, other);
    expect(wrong.status()).toBe(400);
    expect(await wrong.json()).toMatchObject({ error: "invalid_target" });

    const named = await refresh(page.request, connection, resource);
    expect(named.status()).toBe(200);
    const second = (await named.json()) as { refresh_token: string };
    const unnamed = await refresh(page.request, { ...connection, refreshToken: second.refresh_token });
    expect(unnamed.status()).toBe(200);
    const third = (await unnamed.json()) as { access_token: string };
    expect((await grantRowsOfClient(connection.clientId))[0].is_admin).toBe(isAdmin);
    expect((await post(page.request, resource, third.access_token)).status()).toBe(200);
    expect((await post(page.request, other, third.access_token)).status()).toBe(401);
  }
});

test("a user who loses the admin right before the exchange of the code gets no grant", async ({ admin }) => {
  const { clientId, exchanged } = await exchangeNewCode(admin.page, "E2E admin MCP", {
    resource: ADMIN_MCP_URL,
    onAllowed: () => setUserAdmin(admin.id, false),
  });
  expect(exchanged.status()).toBe(400);
  expect(await exchanged.json()).toMatchObject({ error: "invalid_grant" });
  expect(await grantRowsOfClient(clientId)).toEqual([]);
});

test("a user who is not an admin cannot ask for an admin grant, nor allow one from a page opened before", async ({ admin }) => {
  const { page } = admin;
  const redirectUri = "http://127.0.0.1:53684/callback";
  await page.route("http://127.0.0.1:53684/**", (route) => route.fulfill({ status: 200, contentType: "text/plain", body: "callback" }));
  const registered = await page.request.post("/oauth/register", { data: { client_name: "E2E admin MCP", redirect_uris: [redirectUri] } });
  const { client_id: clientId } = (await registered.json()) as { client_id: string };
  const ask = (resource: string) =>
    `/oauth/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      state: "s",
      code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      code_challenge_method: "S256",
      resource,
    })}`;

  await page.goto(ask(ADMIN_MCP_URL));
  await expect(page.getByTestId("oauth-admin-warning")).toBeVisible();
  await setUserAdmin(admin.id, false);
  const sent = page.waitForRequest((request) => request.url().startsWith(redirectUri));
  await clickHydrated(page.getByTestId("oauth-allow"));
  const answer = new URL((await sent).url());
  expect(answer.searchParams.get("error")).toBe("invalid_target");
  expect(answer.searchParams.has("code")).toBe(false);

  // The same answer as for a resource that does not exist.
  const locations = [];
  for (const resource of [ADMIN_MCP_URL, `${ORIGIN}/mcp/none`]) {
    const refused = await page.request.get(ask(resource), { maxRedirects: 0 });
    expect(refused.status()).toBe(307);
    locations.push(refused.headers().location);
  }
  expect(locations[0]).toBe(locations[1]);
  expect(new URL(locations[0]).searchParams.get("error")).toBe("invalid_target");
});
