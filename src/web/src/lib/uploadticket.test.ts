import { beforeEach, describe, expect, it } from "vitest";
import { apiLimits } from "./apigate";
import { tokenHash } from "./oauth";
import {
  API_IP_PER_MINUTE,
  API_RELEASE_BODY_MAX,
  API_SCREENSHOT_BODY_MAX,
  MCP_UPLOAD_TICKET_SECONDS,
  RELEASE_FIELDS_BYTES,
} from "./rules";
import {
  makeTicket,
  parseTicket,
  ticketKey,
  takeTicket,
  type TicketCall,
  type TicketDeps,
  type TicketGrant,
  type TicketUser,
  type UploadTicket,
} from "./uploadticket";

// 10:00:00 UTC, the start of a minute.
const START_MS = Date.UTC(2026, 9, 2, 10, 0, 0);
const RELEASE: UploadTicket = {
  forAdmin: false,
  userId: "user-1",
  grantId: "grant-1",
  appId: "abc123",
  kind: "release",
  slot: null,
  version: "1.0",
  releaseDate: "",
  changelog: "First.",
};
const SCREENSHOT: UploadTicket = { forAdmin: false, userId: "user-1", grantId: "grant-1", appId: "abc123", kind: "screenshot", slot: 2 };
const ADMIN_RELEASE: UploadTicket = { ...RELEASE, forAdmin: true, userId: "admin-1", grantId: "admin-grant" };
const ADMIN_SCREENSHOT: UploadTicket = { ...SCREENSHOT, forAdmin: true, userId: "admin-1", grantId: "admin-grant" };
const USER: TicketUser = { username: "Fanny", isAdmin: false, disabled: false, acceptedTermsId: null, uploadLimitMb: null };
const ADMIN: TicketUser = { ...USER, username: "FannyAdmin", isAdmin: true };

// Redis as a map, with expiry by the fake clock.
function fakeDeps() {
  let now = START_MS;
  const terms = { current: null as number | null };
  const store = new Map<string, { value: string; expires: number }>();
  const users = new Map<string, TicketUser>([["user-1", USER], ["admin-1", ADMIN]]);
  const refreshExpiresAt = new Date(START_MS + 30 * 24 * 60 * 60 * 1000);
  const grants = new Map<string, TicketGrant>([
    ["grant-1", { isAdmin: false, deletedAt: null, refreshExpiresAt }],
    ["admin-grant", { isAdmin: true, deletedAt: null, refreshExpiresAt }],
  ]);
  const appLimits = new Map<string, number>();
  const stored: { name: string; ttl: number }[] = [];
  const allowed = new Set<string>();
  const refusals: string[] = [];
  const live = (name: string) => {
    const entry = store.get(name);
    return entry && entry.expires > now ? entry : undefined;
  };
  const deps: TicketDeps = {
    nowMs: () => now,
    limits: apiLimits({}),
    count: async (name, ttl) => {
      const value = Number(live(name)?.value ?? 0) + 1;
      store.set(name, { value: String(value), expires: now + ttl * 1000 });
      return value;
    },
    storeValue: async (name, value, ttl) => {
      stored.push({ name, ttl });
      store.set(name, { value, expires: now + ttl * 1000 });
    },
    readValue: async (name) => live(name)?.value ?? null,
    takeValue: async (name) => {
      const entry = live(name);
      store.delete(name);
      return entry?.value ?? null;
    },
    findUser: async (id) => users.get(id) ?? null,
    findGrant: async (id) => grants.get(id) ?? null,
    appUploadLimitMb: async (appId) => appLimits.get(appId) ?? null,
    currentTermsId: async () => terms.current,
    isAllowed: async (ip) => allowed.has(ip),
    refused: (ip, limit) => refusals.push(`${limit} ${ip}`),
  };
  return {
    deps,
    allowed,
    refusals,
    terms,
    users,
    grants,
    appLimits,
    stored,
    has: (name: string) => live(name) !== undefined,
    advance(seconds: number) {
      now += seconds * 1000;
    },
  };
}

function call(headers: Record<string, string | null> = {}, ip = "192.0.2.1"): TicketCall {
  const all: Record<string, string | null> = { "content-length": "100", ...headers };
  return { ip, header: (name) => all[name.toLowerCase()] ?? null };
}

const BAD_TICKET = { ok: false, status: 404, error: { code: "upload.badTicket" } };

describe("parseTicket", () => {
  it("reads a release ticket and a screenshot ticket", () => {
    expect(parseTicket(JSON.stringify(RELEASE))).toEqual(RELEASE);
    expect(parseTicket(JSON.stringify(SCREENSHOT))).toEqual(SCREENSHOT);
    expect(parseTicket(JSON.stringify(ADMIN_RELEASE))).toEqual(ADMIN_RELEASE);
  });

  it.each([
    ["nothing", null],
    ["text that is not JSON", "{"],
    ["JSON that is not an object", "[]"],
    ["no kind of grant", JSON.stringify({ ...RELEASE, forAdmin: undefined })],
    ["a kind of grant that is not true or false", JSON.stringify({ ...RELEASE, forAdmin: 1 })],
    ["no user", JSON.stringify({ ...RELEASE, userId: "" })],
    ["no grant", JSON.stringify({ ...RELEASE, grantId: "" })],
    ["a release with no version", JSON.stringify({ ...RELEASE, version: undefined })],
    ["a release with no release date", JSON.stringify({ ...RELEASE, releaseDate: undefined })],
    ["a release with a changelog that is not text", JSON.stringify({ ...RELEASE, changelog: 7 })],
    ["a bad app id", JSON.stringify({ ...RELEASE, appId: "ABC123" })],
    ["an unknown kind", JSON.stringify({ ...RELEASE, kind: "other" })],
    ["a release with a slot", JSON.stringify({ ...RELEASE, slot: 1 })],
    ["a screenshot without a slot", JSON.stringify({ ...SCREENSHOT, slot: null })],
    ["a screenshot in slot 0", JSON.stringify({ ...SCREENSHOT, slot: 0 })],
    ["a screenshot in slot 6", JSON.stringify({ ...SCREENSHOT, slot: 6 })],
    ["a screenshot slot as text", JSON.stringify({ ...SCREENSHOT, slot: "2" })],
  ])("gives null for %s", (_name, text) => {
    expect(parseTicket(text)).toBeNull();
  });
});

describe("makeTicket", () => {
  it("stores the ticket under a hash of a new random token, for the ticket lifetime", async () => {
    const fake = fakeDeps();
    const first = await makeTicket(RELEASE, fake.deps);
    const second = await makeTicket(RELEASE, fake.deps);
    expect(first.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second.token).not.toBe(first.token);
    expect(first.expiresAt).toEqual(new Date(START_MS + MCP_UPLOAD_TICKET_SECONDS * 1000));
    expect(fake.stored).toEqual([
      { name: `mcp:upload:${tokenHash(first.token)}`, ttl: MCP_UPLOAD_TICKET_SECONDS },
      { name: `mcp:upload:${tokenHash(second.token)}`, ttl: MCP_UPLOAD_TICKET_SECONDS },
    ]);
    expect(fake.stored.some((entry) => entry.name.includes(first.token))).toBe(false);
  });
});

describe("takeTicket", () => {
  let fake: ReturnType<typeof fakeDeps>;
  beforeEach(() => {
    fake = fakeDeps();
  });

  it("gives the ticket and its user once, then 404 upload.badTicket", async () => {
    const { token } = await makeTicket(SCREENSHOT, fake.deps);
    expect(await takeTicket(call(), token, fake.deps, false)).toEqual({
      ok: true,
      ticket: SCREENSHOT,
      user: { id: "user-1", username: "Fanny" },
    });
    expect(fake.has(ticketKey(token, false))).toBe(false);
    expect(await takeTicket(call(), token, fake.deps, false)).toEqual(BAD_TICKET);
  });

  it("refuses a ticket once its lifetime has passed", async () => {
    const { token } = await makeTicket(RELEASE, fake.deps);
    fake.advance(MCP_UPLOAD_TICKET_SECONDS - 1);
    expect(await takeTicket(call(), token, fake.deps, false)).toMatchObject({ ok: true });
    const late = await makeTicket(RELEASE, fake.deps);
    fake.advance(MCP_UPLOAD_TICKET_SECONDS);
    expect(await takeTicket(call(), late.token, fake.deps, false)).toEqual(BAD_TICKET);
  });

  it.each([["an unknown token", "A".repeat(43)], ["a token of the wrong form", "short"], ["an empty token", ""]])(
    "gives 404 upload.badTicket for %s",
    async (_name, token) => {
      expect(await takeTicket(call(), token, fake.deps, false)).toEqual(BAD_TICKET);
    },
  );

  it("gives 411 with no Content-Length and keeps the ticket", async () => {
    const { token } = await makeTicket(RELEASE, fake.deps);
    expect(await takeTicket(call({ "content-length": null }), token, fake.deps, false)).toEqual({
      ok: false,
      status: 411,
      error: { code: "api.lengthRequired" },
    });
    expect(fake.has(ticketKey(token, false))).toBe(true);
  });

  it("applies the body limit of the ticket's kind, and keeps a ticket whose body is too large", async () => {
    const release = await makeTicket(RELEASE, fake.deps);
    const screenshot = await makeTicket(SCREENSHOT, fake.deps);
    const over = String(API_RELEASE_BODY_MAX + 1);
    expect(await takeTicket(call({ "content-length": over }), release.token, fake.deps, false)).toEqual({
      ok: false,
      status: 413,
      error: { code: "api.bodyTooLarge", max: API_RELEASE_BODY_MAX },
    });
    expect(fake.has(ticketKey(release.token, false))).toBe(true);
    expect(await takeTicket(call({ "content-length": over }), screenshot.token, fake.deps, false)).toMatchObject({ ok: true });
    const big = await makeTicket(SCREENSHOT, fake.deps);
    const tooBig = String(API_SCREENSHOT_BODY_MAX + 1);
    expect(await takeTicket(call({ "content-length": tooBig }), big.token, fake.deps, false)).toMatchObject({
      status: 413,
      error: { code: "api.bodyTooLarge", max: API_SCREENSHOT_BODY_MAX },
    });
  });

  it("holds a release body to the user's own zip limit", async () => {
    fake.users.set("user-1", { ...USER, uploadLimitMb: 10 });
    const max = 10 * 1024 * 1024 + RELEASE_FIELDS_BYTES;
    const release = await makeTicket(RELEASE, fake.deps);
    expect(await takeTicket(call({ "content-length": String(max + 1) }), release.token, fake.deps, false)).toEqual({
      ok: false,
      status: 413,
      error: { code: "api.bodyTooLarge", max },
    });
    expect(await takeTicket(call({ "content-length": String(max) }), release.token, fake.deps, false)).toMatchObject({ ok: true });
  });

  it("limits requests per address before it reads a ticket, and keeps the ticket", async () => {
    const { token } = await makeTicket(RELEASE, fake.deps);
    for (let i = 0; i < API_IP_PER_MINUTE; i++) {
      await takeTicket(call(), "A".repeat(43), fake.deps, false);
    }
    expect(await takeTicket(call(), token, fake.deps, false)).toEqual({
      ok: false,
      status: 429,
      error: { code: "api.tooManyRequests" },
      retryAfter: 60,
    });
    expect(fake.refusals).toEqual(["upload 192.0.2.1"]);
    expect(fake.has(ticketKey(token, false))).toBe(true);
    fake.allowed.add("192.0.2.1");
    expect(await takeTicket(call(), token, fake.deps, false)).toMatchObject({ ok: true });
  });

  it.each([
    ["a disabled user", { ...USER, disabled: true }],
    ["a user with no username", { ...USER, username: null }],
  ])("uses up the ticket of %s and gives 404 upload.badTicket", async (_name, user) => {
    const { token } = await makeTicket(RELEASE, fake.deps);
    fake.users.set("user-1", user);
    expect(await takeTicket(call(), token, fake.deps, false)).toEqual(BAD_TICKET);
    expect(fake.has(ticketKey(token, false))).toBe(false);
  });

  it.each([
    ["revoked", { isAdmin: false, deletedAt: new Date(START_MS - 1000), refreshExpiresAt: new Date(START_MS + 60_000) }],
    ["expired", { isAdmin: false, deletedAt: null, refreshExpiresAt: new Date(START_MS) }],
  ])("uses up the ticket of a grant that is %s and gives 404 upload.badTicket", async (_name, grant) => {
    const { token } = await makeTicket(SCREENSHOT, fake.deps);
    fake.grants.set("grant-1", grant);
    expect(await takeTicket(call(), token, fake.deps, false)).toEqual(BAD_TICKET);
    expect(fake.has(ticketKey(token, false))).toBe(false);
  });

  it("gives 404 upload.badTicket when the grant no longer exists", async () => {
    const { token } = await makeTicket(RELEASE, fake.deps);
    fake.grants.clear();
    expect(await takeTicket(call(), token, fake.deps, false)).toEqual(BAD_TICKET);
  });

  it("gives 404 upload.badTicket when the user no longer exists", async () => {
    const { token } = await makeTicket(RELEASE, fake.deps);
    fake.users.clear();
    expect(await takeTicket(call(), token, fake.deps, false)).toEqual(BAD_TICKET);
  });

  it("gives 403 api.termsNotAccepted when the user has not accepted the current terms", async () => {
    const { token } = await makeTicket(RELEASE, fake.deps);
    fake.terms.current = 7;
    expect(await takeTicket(call(), token, fake.deps, false)).toEqual({
      ok: false,
      status: 403,
      error: { code: "api.termsNotAccepted" },
    });
    fake.users.set("user-1", { ...USER, acceptedTermsId: 7 });
    const again = await makeTicket(RELEASE, fake.deps);
    expect(await takeTicket(call(), again.token, fake.deps, false)).toMatchObject({ ok: true });
  });
});

describe("takeTicket: admin tickets", () => {
  let fake: ReturnType<typeof fakeDeps>;
  beforeEach(() => {
    fake = fakeDeps();
  });

  it.each([
    ["release", ADMIN_RELEASE],
    ["screenshot", ADMIN_SCREENSHOT],
  ])("gives an admin's %s ticket and its admin", async (_name, ticket) => {
    const { token } = await makeTicket(ticket, fake.deps);
    expect(await takeTicket(call(), token, fake.deps, true)).toEqual({
      ok: true,
      ticket,
      user: { id: "admin-1", username: "FannyAdmin" },
    });
    expect(await takeTicket(call(), token, fake.deps, true)).toEqual(BAD_TICKET);
  });

  it.each([
    ["an admin ticket at the publisher's URL", ADMIN_RELEASE, false],
    ["a publisher ticket at the admin URL", RELEASE, true],
    ["an admin's own publisher ticket at the admin URL", { ...RELEASE, userId: "admin-1" }, true],
  ] as const)("does not find %s, and leaves it", async (_name, ticket, forAdmin) => {
    const { token } = await makeTicket(ticket, fake.deps);
    expect(await takeTicket(call(), token, fake.deps, forAdmin)).toEqual(BAD_TICKET);
    expect(fake.has(ticketKey(token, ticket.forAdmin))).toBe(true);
    expect(await takeTicket(call(), token, fake.deps, ticket.forAdmin)).toMatchObject({ ok: true });
  });

  it.each([true, false])("refuses a ticket stored under the key of the other kind (admin URL: %s)", async (forAdmin) => {
    const token = "B".repeat(43);
    await fake.deps.storeValue(ticketKey(token, forAdmin), JSON.stringify(forAdmin ? RELEASE : ADMIN_RELEASE), 60);
    expect(await takeTicket(call(), token, fake.deps, forAdmin)).toEqual(BAD_TICKET);
  });

  it.each([
    ["an admin ticket of a normal grant", { ...ADMIN_RELEASE, grantId: "grant-1" }],
    ["a publisher ticket of an admin grant", { ...RELEASE, grantId: "admin-grant" }],
  ])("refuses %s", async (_name, ticket) => {
    const { token } = await makeTicket(ticket, fake.deps);
    expect(await takeTicket(call(), token, fake.deps, ticket.forAdmin)).toEqual(BAD_TICKET);
  });

  it.each([
    ["is no longer an admin", { ...ADMIN, isAdmin: false }],
    ["is disabled", { ...ADMIN, disabled: true }],
  ])("refuses an admin ticket when its user %s", async (_name, user) => {
    const { token } = await makeTicket(ADMIN_RELEASE, fake.deps);
    fake.users.set("admin-1", user);
    expect(await takeTicket(call(), token, fake.deps, true)).toEqual(BAD_TICKET);
  });

  it("refuses an admin ticket after the client is disconnected", async () => {
    const { token } = await makeTicket(ADMIN_RELEASE, fake.deps);
    fake.grants.set("admin-grant", { isAdmin: true, deletedAt: new Date(START_MS), refreshExpiresAt: new Date(START_MS + 60_000) });
    expect(await takeTicket(call(), token, fake.deps, true)).toEqual(BAD_TICKET);
  });

  it("holds the body to the zip limit of the app's owner, not the admin's", async () => {
    fake.users.set("admin-1", { ...ADMIN, uploadLimitMb: 20 });
    fake.appLimits.set("abc123", 10);
    const max = 10 * 1024 * 1024 + RELEASE_FIELDS_BYTES;
    const { token } = await makeTicket(ADMIN_RELEASE, fake.deps);
    expect(await takeTicket(call({ "content-length": String(max + 1) }), token, fake.deps, true)).toMatchObject({
      status: 413,
      error: { code: "api.bodyTooLarge", max },
    });
    expect(await takeTicket(call({ "content-length": String(max) }), token, fake.deps, true)).toMatchObject({ ok: true });
  });
});
