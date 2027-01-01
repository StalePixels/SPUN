import { createHash, randomBytes } from "node:crypto";
import type { APIResponse, Page } from "@playwright/test";
import { clickHydrated, expect } from "./pages";
import { settings } from "./settings";

export const ORIGIN = new URL(settings.baseUrl).origin;
export const MCP_URL = `${ORIGIN}/mcp`;
export const ADMIN_MCP_URL = `${ORIGIN}/mcp/admin`;
export const ADMIN_RESOURCE_METADATA = `${ORIGIN}/.well-known/oauth-protected-resource/mcp/admin`;
export const RESOURCE_METADATA = `${ORIGIN}/.well-known/oauth-protected-resource/mcp`;

// Nothing listens on the redirect URI: the browser's request to it is answered
// by the test, which reads the code from the URL.
const REDIRECT_PORT = 53683;
const REDIRECT_URI = `http://127.0.0.1:${REDIRECT_PORT}/callback`;

export type McpConnection = { clientId: string; accessToken: string; refreshToken: string };

type Connecting = {
  resource?: string;
  // On the page that asks the user, before the test clicks Allow.
  onAsked?: () => Promise<void>;
  // Between the user's Allow and the exchange of the code.
  onAllowed?: () => Promise<void>;
};

// Registers a client, allows it as the page's logged-in user, and exchanges the code for tokens.
export async function connectMcpClient(page: Page, name: string, connecting: Connecting = {}): Promise<McpConnection> {
  const { clientId, exchanged } = await exchangeNewCode(page, name, connecting);
  expect(exchanged.status()).toBe(200);
  const tokens = (await exchanged.json()) as { access_token: string; refresh_token: string };
  return { clientId, accessToken: tokens.access_token, refreshToken: tokens.refresh_token };
}

export async function exchangeNewCode(
  page: Page,
  name: string,
  { resource = MCP_URL, onAsked, onAllowed }: Connecting = {},
): Promise<{ clientId: string; exchanged: APIResponse }> {
  const callback = `http://127.0.0.1:${REDIRECT_PORT}/**`;
  await page.route(callback, (route) => route.fulfill({ status: 200, contentType: "text/plain", body: "client callback" }));
  try {
    const registered = await page.request.post("/oauth/register", {
      data: { client_name: name, redirect_uris: [REDIRECT_URI], token_endpoint_auth_method: "none" },
    });
    expect(registered.status()).toBe(201);
    const { client_id: clientId } = (await registered.json()) as { client_id: string };

    const verifier = randomBytes(32).toString("base64url");
    const params = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT_URI,
      state: "e2e",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      resource,
    });
    await page.goto(`/oauth/authorize?${params}`);
    await onAsked?.();
    const sent = page.waitForRequest((request) => request.url().startsWith(REDIRECT_URI));
    await clickHydrated(page.getByTestId("oauth-allow"));
    const code = new URL((await sent).url()).searchParams.get("code") ?? "";
    await onAllowed?.();

    const exchanged = await page.request.post("/oauth/token", {
      form: {
        grant_type: "authorization_code",
        code,
        client_id: clientId,
        redirect_uri: REDIRECT_URI,
        code_verifier: verifier,
        resource,
      },
    });
    return { clientId, exchanged };
  } finally {
    await page.unroute(callback);
  }
}
