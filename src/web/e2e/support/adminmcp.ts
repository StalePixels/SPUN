import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import path from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { Browser, Page } from "@playwright/test";
import {
  appIdsOf,
  firstLiveCategoryId,
  insertApp,
  insertRelease,
  insertSession,
  insertUser,
  linkCategory,
  removeTestUser,
  setUserAdmin,
  userRow,
} from "./db";
import { ADMIN_MCP_URL, connectMcpClient, ORIGIN, type McpConnection } from "./oauth";
import { expect, removeBinFiles, test as base, uniqueTitle } from "./pages";
import { settings } from "./settings";

// Every user and app here is made by the test, and goes again with its files.
export type TestUser = { id: string; username: string };
export type TestAdmin = TestUser & { page: Page };

export type ToolAnswer = { isError: boolean; body: Record<string, unknown> };

export type AdminTools = McpConnection & {
  client: Client;
  call(name: string, args?: Record<string, unknown>): Promise<ToolAnswer>;
  // The answer of a call that must succeed.
  ok<T = Record<string, unknown>>(name: string, args?: Record<string, unknown>): Promise<T>;
  // A call that must be refused with the code.
  refused(name: string, args: Record<string, unknown>, code: string): Promise<void>;
};

export type People = {
  user(isAdmin?: boolean): Promise<TestUser>;
  // In the first live category. released: a release row with no zip, so the app is public.
  app(owner: TestUser, label: string, options?: { released?: boolean }): Promise<string>;
};

export const uniqueUsername = () => `E2E-${randomUUID().slice(0, 12)}`;

export async function openAs(browser: Browser, userId: string): Promise<Page> {
  const context = await browser.newContext();
  const name = ORIGIN.startsWith("https:") ? "__Secure-authjs.session-token" : "authjs.session-token";
  await context.addCookies([{ name, value: await insertSession(userId), url: ORIGIN }]);
  return context.newPage();
}

// One client for each name: two with the same name have the same client_id.
export const uniqueClient = (label: string) => `E2E ${label} ${randomUUID().slice(0, 8)}`;

export async function connectAdminTools(
  page: Page,
  label: string,
  headers: Record<string, string> = {},
): Promise<AdminTools> {
  const connection = await connectMcpClient(page, uniqueClient(label), { resource: ADMIN_MCP_URL });
  const client = new Client({ name: "spun-e2e", version: "1.0.0" }, {});
  await client.connect(
    new StreamableHTTPClientTransport(new URL(ADMIN_MCP_URL), {
      authProvider: { token: async () => connection.accessToken },
      requestInit: { headers },
    }),
  );
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<ToolAnswer> => {
    const result = await client.callTool({ name, arguments: args });
    const [content] = result.content as { type: string; text: string }[];
    return { isError: result.isError === true, body: JSON.parse(content.text) as Record<string, unknown> };
  };
  return {
    ...connection,
    client,
    call,
    async ok<T>(name: string, args?: Record<string, unknown>) {
      const { isError, body } = await call(name, args);
      expect(isError, `${name}: ${JSON.stringify(body)}`).toBe(false);
      return body as T;
    },
    async refused(name, args, code) {
      const { isError, body } = await call(name, args);
      expect({ isError, code: (body.error as { code?: string } | undefined)?.code }, `${name} ${JSON.stringify(args)}`).toEqual({
        isError: true,
        code,
      });
    },
  };
}

export const test = base.extend<{ admin: TestAdmin; tools: AdminTools; people: People }>({
  admin: [
    async ({ browser }, provide) => {
      const username = uniqueUsername();
      const id = await insertUser(username);
      await setUserAdmin(id, true);
      const page = await openAs(browser, id);
      try {
        await provide({ id, username, page });
      } finally {
        await page.context().close();
        await removeTestUser(id);
      }
    },
    { timeout: 30_000 },
  ],
  tools: [
    async ({ admin }, provide) => {
      const tools = await connectAdminTools(admin.page, "admin tools");
      try {
        await provide(tools);
      } finally {
        await tools.client.close();
      }
    },
    { timeout: 30_000 },
  ],
  people: [
    async ({}, provide) => {
      const made: string[] = [];
      try {
        await provide({
          async user(isAdmin = false) {
            const username = uniqueUsername();
            const id = await insertUser(username);
            made.push(id);
            if (isAdmin) {
              await setUserAdmin(id, true);
            }
            return { id, username };
          },
          async app(owner, label, { released = false } = {}) {
            const id = await insertApp(owner.id, uniqueTitle(label));
            await linkCategory(id, await firstLiveCategoryId());
            if (released) {
              await insertRelease(id, 1, "1.0");
            }
            return id;
          },
        });
      } finally {
        const appIds = (await Promise.all(made.map(appIdsOf))).flat();
        for (const id of made) {
          const username = (await userRow(id))?.username;
          if (username) {
            rmSync(path.join(settings.dataDir, username), { recursive: true, force: true });
          }
        }
        removeBinFiles(appIds);
        for (const id of made) {
          await removeTestUser(id);
        }
      }
    },
    { timeout: 30_000 },
  ],
});

export { expect };
