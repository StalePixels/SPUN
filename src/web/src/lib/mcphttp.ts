import "server-only";
import { createMcpHandler, type AuthInfo, type CallToolResult, type McpHttpHandler, type McpServer } from "@modelcontextprotocol/server";
import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { oauthGrants, users } from "@/db/schema";
import { apiError, clientIp } from "./api";
import { apiLimits, type ApiUser } from "./apigate";
import { db } from "./db";
import { addressDeps } from "./iprules";
import { bearerToken, checkMcpCall, wwwAuthenticate, type McpDeps, type McpGrant } from "./mcpgate";
import { problemMessage } from "./messages";
import { resourceUrls } from "./oauth";
import { urls } from "./oauthserver";
import type { Problem } from "./problems";
import { claimOnce, countHit } from "./redis";
import { currentTermsId } from "./terms";

// What /mcp and /mcp/admin share: the gate, the HTTP answers and the forms of a tool's answer.

// ip is the client's address, as the gate saw it.
export type McpContext = { user: ApiUser; grantId: string; ip: string };

async function findGrant(accessHash: string): Promise<McpGrant | null> {
  const [row] = await db()
    .select({
      id: oauthGrants.id,
      clientIdHash: oauthGrants.clientIdHash,
      isAdmin: oauthGrants.isAdmin,
      userId: oauthGrants.userId,
      username: users.username,
      userIsAdmin: users.isAdmin,
      disabledAt: users.disabledAt,
      deletedAt: oauthGrants.deletedAt,
      accessExpiresAt: oauthGrants.accessExpiresAt,
      acceptedTermsId: users.acceptedTermsId,
      requestsPerMinute: users.requestsPerMinute,
    })
    .from(oauthGrants)
    .innerJoin(users, eq(users.id, oauthGrants.userId))
    .where(eq(oauthGrants.accessHash, accessHash));
  return row ? { ...row, userDisabled: row.disabledAt !== null } : null;
}

async function touchGrant(grantId: string, now: Date): Promise<void> {
  await db().update(oauthGrants).set({ lastUsedAt: now }).where(eq(oauthGrants.id, grantId));
}

function deps(): McpDeps {
  return {
    nowMs: () => Date.now(),
    limits: apiLimits(),
    findGrant,
    currentTermsId,
    claimOnce,
    count: countHit,
    ...addressDeps,
    touchGrant,
  };
}

export function toolValue(value: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}

export function toolProblem(error: Problem): CallToolResult {
  return { isError: true, content: [{ type: "text", text: JSON.stringify({ error, message: problemMessage(error) }) }] };
}

export const READ_ONLY = { readOnlyHint: true, openWorldHint: false };
export const ADDS = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
export const ADDS_ONCE = { ...ADDS, idempotentHint: true };
export const REPLACES = { ...ADDS, destructiveHint: true, idempotentHint: true };

export function toolDone(result: { error?: Problem }): CallToolResult {
  return result.error ? toolProblem(result.error) : toolValue({});
}

// The SDK would send an exception's message, which can hold SQL, to the client.
export function safe<A extends unknown[]>(handler: (...args: A) => Promise<CallToolResult>): (...args: A) => Promise<CallToolResult> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (error) {
      console.error("MCP tool failed:", error);
      return toolProblem({ code: "mcp.internal" });
    }
  };
}

// The gate has checked the token; the handler only passes authInfo through to the factory.
function contextOf(authInfo: AuthInfo | undefined): McpContext {
  const user = authInfo?.extra?.user as ApiUser | undefined;
  const grantId = authInfo?.extra?.grantId;
  const ip = authInfo?.extra?.ip;
  if (!user || typeof grantId !== "string" || typeof ip !== "string") {
    throw new Error("An MCP request reached the handler without a user.");
  }
  return { user, grantId, ip };
}

function mcpHandler(makeServer: (context: McpContext) => McpServer): McpHttpHandler {
  return createMcpHandler(({ authInfo }) => makeServer(contextOf(authInfo)), {
    legacy: "stateless",
    responseMode: "json",
    maxRequestBodySize: apiLimits().jsonBody,
    onerror: (error) => console.error("MCP request failed:", error),
  });
}

// Next compresses event streams and nginx buffers them; either would hold back each event.
function unbuffered(response: Response): Response {
  if (!response.headers.get("content-type")?.startsWith("text/event-stream")) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-cache, no-transform");
  headers.set("X-Accel-Buffering", "no");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// around runs the MCP request of a call that passed the gate.
export function mcpEndpoint(
  forAdmin: boolean,
  makeServer: (context: McpContext) => McpServer,
  around: (user: ApiUser, work: () => Promise<Response>) => Promise<Response> = (_user, work) => work(),
): (request: NextRequest) => Promise<Response> {
  let handler: McpHttpHandler | undefined;
  return async (request) => {
    const own = resourceUrls(urls(), forAdmin);
    const ip = clientIp(request);
    const gate = await checkMcpCall(
      { ip, header: (name) => request.headers.get(name), text: () => request.text() },
      deps(),
      forAdmin,
    );
    if (!gate.ok) {
      const response = apiError(gate.status, gate.error, gate.retryAfter);
      if (gate.status === 401) {
        response.headers.set("WWW-Authenticate", wwwAuthenticate(own.resourceMetadata, gate.error));
      }
      return response;
    }
    const authInfo: AuthInfo = {
      token: bearerToken(request.headers.get("authorization")) ?? "",
      clientId: gate.grant.clientIdHash,
      scopes: [],
      expiresAt: Math.floor(gate.grant.accessExpiresAt.getTime() / 1000),
      resource: new URL(own.resource),
      resourceMetadataUrl: own.resourceMetadata,
      extra: { user: gate.user, grantId: gate.grant.id, ip },
    };
    if (gate.body === null) {
      return Response.json(
        { jsonrpc: "2.0", error: { code: -32700, message: "Parse error: the request body is not valid JSON" }, id: null },
        { status: 400 },
      );
    }
    const parsedBody = gate.body.value;
    handler ??= mcpHandler(makeServer);
    const { fetch } = handler;
    return unbuffered(await around(gate.user, () => fetch(request, { authInfo, parsedBody })));
  };
}

export function mcpMethodNotAllowed(): Response {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
