import "server-only";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { oauthGrants, users } from "@/db/schema";
import { apiError, clientIp } from "./api";
import { apiLimits, type ApiUser } from "./apigate";
import { parseAppId, type AppId } from "./apps";
import { db } from "./db";
import { addressDeps } from "./iprules";
import { appUploadLimitMb } from "./limits";
import { toolValue } from "./mcphttp";
import { MCP_UPLOAD_FIELDS, uploadCurl } from "./mcptext";
import { urls } from "./oauthserver";
import { countHit, readValue, storeValue, takeValue } from "./redis";
import { currentTermsId } from "./terms";
import { makeTicket, takeTicket, type TicketDeps, type TicketGrant, type TicketUser, type UploadTicket } from "./uploadticket";

// What the one-time upload URLs of /mcp and /mcp/admin share.

async function findTicketUser(userId: string): Promise<TicketUser | null> {
  const [row] = await db()
    .select({
      username: users.username,
      isAdmin: users.isAdmin,
      disabledAt: users.disabledAt,
      acceptedTermsId: users.acceptedTermsId,
      uploadLimitMb: users.uploadLimitMb,
    })
    .from(users)
    .where(eq(users.id, userId));
  return row
    ? {
        username: row.username,
        isAdmin: row.isAdmin,
        disabled: row.disabledAt !== null,
        acceptedTermsId: row.acceptedTermsId,
        uploadLimitMb: row.uploadLimitMb,
      }
    : null;
}

async function findTicketGrant(grantId: string): Promise<TicketGrant | null> {
  const [row] = await db()
    .select({
      isAdmin: oauthGrants.isAdmin,
      deletedAt: oauthGrants.deletedAt,
      refreshExpiresAt: oauthGrants.refreshExpiresAt,
    })
    .from(oauthGrants)
    .where(eq(oauthGrants.id, grantId));
  return row ?? null;
}

function ticketDeps(): TicketDeps {
  return {
    nowMs: () => Date.now(),
    limits: apiLimits(),
    count: countHit,
    ...addressDeps,
    storeValue,
    readValue,
    takeValue,
    findUser: findTicketUser,
    findGrant: findTicketGrant,
    appUploadLimitMb: async (appId) => {
      const id = parseAppId(appId);
      return id ? appUploadLimitMb(id) : null;
    },
    currentTermsId,
  };
}

export async function uploadUrl(
  ticket: UploadTicket,
  fields: Record<string, string> = MCP_UPLOAD_FIELDS[ticket.kind],
): Promise<CallToolResult> {
  const { token, expiresAt } = await makeTicket(ticket, ticketDeps());
  const url = `${urls().issuer}/upload/${ticket.forAdmin ? "admin/" : ""}${token}`;
  return toolValue({
    url,
    expiresAt: expiresAt.toISOString(),
    method: "POST",
    fields,
    curl: uploadCurl(ticket.kind, url),
  });
}

// upload runs for a ticket of this endpoint's own kind, whose user may still use it.
export function uploadEndpoint(
  forAdmin: boolean,
  upload: (user: ApiUser, appId: AppId, ticket: UploadTicket, request: NextRequest) => Promise<Response>,
) {
  return async (request: NextRequest, context: { params: Promise<{ token: string }> }): Promise<Response> => {
    const { token } = await context.params;
    const gate = await takeTicket(
      { ip: clientIp(request), header: (name) => request.headers.get(name) },
      token,
      ticketDeps(),
      forAdmin,
    );
    if (!gate.ok) {
      return apiError(gate.status, gate.error, gate.retryAfter);
    }
    const appId = parseAppId(gate.ticket.appId);
    return appId ? upload(gate.user, appId, gate.ticket, request) : apiError(404, { code: "upload.badTicket" });
  };
}
