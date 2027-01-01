import { addressCheck, releaseBodyLimit, type AddressDeps, type ApiLimits, type ApiRefusal, type ApiUser } from "./apigate";
import { newSecret, tokenHash } from "./oauth";
import type { Problem } from "./problems";
import { APP_ID_RE, MCP_UPLOAD_TICKET_SECONDS, mustAcceptTerms, SCREENSHOT_SLOTS } from "./rules";

export type ReleaseText = { version: string; releaseDate: string; changelog: string };

// forAdmin: from a tool of /mcp/admin, for any user's app. Any other ticket is for the user's own.
type TicketOwner = { forAdmin: boolean; userId: string; grantId: string; appId: string };

export type UploadTicket = TicketOwner & (({ kind: "release"; slot: null } & ReleaseText) | { kind: "screenshot"; slot: number });

export type TicketUser = {
  username: string | null;
  isAdmin: boolean;
  disabled: boolean;
  acceptedTermsId: number | null;
  uploadLimitMb: number | null;
};

export type TicketGrant = { isAdmin: boolean; deletedAt: Date | null; refreshExpiresAt: Date };

export type TicketCall = {
  ip: string;
  header(name: string): string | null;
};

export type TicketDeps = AddressDeps & {
  nowMs(): number;
  limits: ApiLimits;
  count(name: string, ttlSeconds: number): Promise<number>;
  storeValue(name: string, value: string, ttlSeconds: number): Promise<void>;
  readValue(name: string): Promise<string | null>;
  takeValue(name: string): Promise<string | null>;
  findUser(userId: string): Promise<TicketUser | null>;
  findGrant(grantId: string): Promise<TicketGrant | null>;
  // The own zip limit of the app's owner.
  appUploadLimitMb(appId: string): Promise<number | null>;
  currentTermsId(): Promise<number | null>;
};

export type TicketResult = { ok: true; ticket: UploadTicket; user: ApiUser } | ({ ok: false } & ApiRefusal);

// newSecret() gives 32 random bytes as base64url.
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

// The two kinds have keys of their own, so the URL of one never finds a ticket of the other.
export function ticketKey(token: string, forAdmin: boolean): string {
  return `mcp:${forAdmin ? "admin-upload" : "upload"}:${tokenHash(token)}`;
}

export function parseTicket(text: string | null): UploadTicket | null {
  let value: unknown = null;
  try {
    value = text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const { forAdmin, userId, grantId, appId, kind, slot, version, releaseDate, changelog } = value as Record<string, unknown>;
  if (
    typeof forAdmin !== "boolean" ||
    typeof userId !== "string" ||
    userId === "" ||
    typeof grantId !== "string" ||
    grantId === "" ||
    typeof appId !== "string" ||
    !APP_ID_RE.test(appId)
  ) {
    return null;
  }
  if (
    kind === "release" &&
    slot === null &&
    typeof version === "string" &&
    typeof releaseDate === "string" &&
    typeof changelog === "string"
  ) {
    return { forAdmin, userId, grantId, appId, kind, slot, version, releaseDate, changelog };
  }
  if (kind === "screenshot" && Number.isInteger(slot) && (slot as number) >= 1 && (slot as number) <= SCREENSHOT_SLOTS) {
    return { forAdmin, userId, grantId, appId, kind, slot: slot as number };
  }
  return null;
}

export async function makeTicket(
  ticket: UploadTicket,
  deps: Pick<TicketDeps, "nowMs" | "storeValue">,
): Promise<{ token: string; expiresAt: Date }> {
  const token = newSecret();
  await deps.storeValue(ticketKey(token, ticket.forAdmin), JSON.stringify(ticket), MCP_UPLOAD_TICKET_SECONDS);
  return { token, expiresAt: new Date(deps.nowMs() + MCP_UPLOAD_TICKET_SECONDS * 1000) };
}

function refuse(status: number, error: Problem, retryAfter?: number): { ok: false } & ApiRefusal {
  return retryAfter === undefined ? { ok: false, status, error } : { ok: false, status, error, retryAfter };
}

const BAD_TICKET = refuse(404, { code: "upload.badTicket" });

async function ownZipLimit(ticket: UploadTicket, deps: TicketDeps): Promise<number | null> {
  return ticket.forAdmin
    ? deps.appUploadLimitMb(ticket.appId)
    : ((await deps.findUser(ticket.userId))?.uploadLimitMb ?? null);
}

// The ticket is read first, to know its body limit; only the take uses it up, so a body that is too large keeps it.
export async function takeTicket(
  call: TicketCall,
  token: string,
  deps: TicketDeps,
  forAdmin: boolean,
): Promise<TicketResult> {
  const length = call.header("content-length");
  if (length === null) {
    return refuse(411, { code: "api.lengthRequired" });
  }
  const wait = await addressCheck(deps, "upload", call.ip, deps.limits.ipPerMinute);
  if (wait !== null) {
    return refuse(429, { code: "api.tooManyRequests" }, wait);
  }
  if (!TOKEN_RE.test(token)) {
    return BAD_TICKET;
  }
  const key = ticketKey(token, forAdmin);
  const waiting = parseTicket(await deps.readValue(key));
  if (!waiting || waiting.forAdmin !== forAdmin) {
    return BAD_TICKET;
  }
  const max =
    waiting.kind === "release"
      ? releaseBodyLimit(deps.limits, await ownZipLimit(waiting, deps))
      : deps.limits.screenshotBody;
  if (Number(length) > max) {
    return refuse(413, { code: "api.bodyTooLarge", max });
  }
  const ticket = parseTicket(await deps.takeValue(key));
  if (!ticket || ticket.forAdmin !== forAdmin) {
    return BAD_TICKET;
  }
  const grant = await deps.findGrant(ticket.grantId);
  if (!grant || grant.isAdmin !== forAdmin || grant.deletedAt !== null || grant.refreshExpiresAt.getTime() <= deps.nowMs()) {
    return BAD_TICKET;
  }
  const user = await deps.findUser(ticket.userId);
  if (!user || user.disabled || user.username === null || (forAdmin && !user.isAdmin)) {
    return BAD_TICKET;
  }
  if (mustAcceptTerms(user.acceptedTermsId, await deps.currentTermsId())) {
    return refuse(403, { code: "api.termsNotAccepted" });
  }
  return { ok: true, ticket, user: { id: ticket.userId, username: user.username } };
}
