import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isCounted, limitedOnServer, parseAddressLimit, RuleCache, RULES_MS } from "./addresses";
import { parseRules, type NetworkRule } from "./networks";
import { REFUSALS_HELD_MAX, REFUSALS_MS, RefusalLog, type Refusal } from "./refusallog";

const deny = (network: string) => parseRules([{ network, action: "deny" }]);

describe("RuleCache", () => {
  function fakeCache(first: () => Promise<NetworkRule[]>) {
    const state = { now: 0, reads: 0, read: first, errors: [] as unknown[] };
    const cache = new RuleCache(
      () => {
        state.reads++;
        return state.read();
      },
      (err) => state.errors.push(err),
      () => state.now,
    );
    return { state, cache };
  }

  it("reads once for many requests, and again when RULES_MS is over", async () => {
    const { state, cache } = fakeCache(async () => deny("192.0.2.1"));
    const results = await Promise.all(Array.from({ length: 50 }, () => cache.rules()));
    expect(results.every((rules) => rules.length === 1)).toBe(true);
    state.now = RULES_MS - 1;
    await cache.rules();
    expect(state.reads).toBe(1);
    state.read = async () => [];
    state.now = RULES_MS;
    expect(await cache.rules()).toEqual([]);
    expect(state.reads).toBe(2);
  });

  it("keeps the last rules when a read fails, and tries again only after RULES_MS", async () => {
    const { state, cache } = fakeCache(async () => deny("192.0.2.1"));
    await cache.rules();
    state.read = async () => Promise.reject(new Error("down"));
    state.now = RULES_MS;
    expect(await cache.rules()).toHaveLength(1);
    expect(await cache.rules()).toHaveLength(1);
    expect(state.reads).toBe(2);
    expect(state.errors).toHaveLength(1);
  });

  it("has no rules when the first read fails", async () => {
    const { cache } = fakeCache(async () => Promise.reject(new Error("down")));
    expect(await cache.rules()).toEqual([]);
  });

  it("does not hold other requests while a later read hangs", async () => {
    const { state, cache } = fakeCache(async () => deny("192.0.2.1"));
    await cache.rules();
    state.read = () => new Promise(() => {});
    state.now = RULES_MS;
    void cache.rules();
    expect(await cache.rules()).toHaveLength(1);
  });
});

describe("RefusalLog", () => {
  beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => void vi.useRealTimers());

  function fakeLog(write?: () => Promise<void>) {
    const writes: Refusal<string>[][] = [];
    const errors: unknown[] = [];
    const log = new RefusalLog<string>(
      async (refusals) => {
        writes.push(refusals);
        await write?.();
      },
      (err) => errors.push(err),
    );
    return { writes, errors, log };
  }

  it("makes one write of a flood, with the count and the times", async () => {
    const { writes, log } = fakeLog();
    for (let i = 0; i < 1000; i++) {
      log.add("192.0.2.1", "api");
    }
    vi.advanceTimersByTime(100);
    log.add("192.0.2.1", "api");
    log.add("192.0.2.1", "mcp");
    expect(writes).toEqual([]);
    await vi.advanceTimersByTimeAsync(REFUSALS_MS * 5);
    expect(writes).toEqual([
      [
        { address: "192.0.2.1", limit: "api", count: 1001, firstMs: 1_000_000, lastMs: 1_000_100 },
        { address: "192.0.2.1", limit: "mcp", count: 1, firstMs: 1_000_100, lastMs: 1_000_100 },
      ],
    ]);
  });

  it("writes again only after REFUSALS_MS while the flood goes on", async () => {
    const { writes, log } = fakeLog();
    for (let ms = 0; ms < REFUSALS_MS * 4; ms += 100) {
      log.add("192.0.2.1", "api");
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(writes).toHaveLength(4);
  });

  it("holds a limited number of addresses", async () => {
    const { writes, log } = fakeLog();
    for (let i = 0; i < REFUSALS_HELD_MAX + 10; i++) {
      log.add(`2001:db8::${i.toString(16)}`, "api");
    }
    await vi.advanceTimersByTimeAsync(REFUSALS_MS);
    expect(writes[0]).toHaveLength(REFUSALS_HELD_MAX);
  });

  it("goes on after a write that fails", async () => {
    const { writes, errors, log } = fakeLog(async () => Promise.reject(new Error("down")));
    log.add("192.0.2.1", "api");
    await vi.advanceTimersByTimeAsync(REFUSALS_MS);
    log.add("192.0.2.1", "api");
    await vi.advanceTimersByTimeAsync(REFUSALS_MS);
    expect(writes).toHaveLength(2);
    expect(errors).toHaveLength(2);
  });
});

describe("limitedOnServer", () => {
  const at = (text: string) => new Date(`2026-12-30T${text}Z`);

  it("ends a login limit with the minute", () => {
    expect(limitedOnServer("login", at("10:00:05"), at("10:00:59").getTime())).toBe(true);
    expect(limitedOnServer("login", at("10:00:59"), at("10:01:00").getTime())).toBe(false);
  });

  it("counts a connection refused in the last minute as limited", () => {
    expect(limitedOnServer("connections", at("10:00:59"), at("10:01:58").getTime())).toBe(true);
    expect(limitedOnServer("total", at("10:00:59"), at("10:01:59").getTime())).toBe(false);
  });
});

describe("the limits", () => {
  it("parses a limit name, and knows which ones the CMS counts", () => {
    expect(parseAddressLimit("api")).toBe("api");
    expect(parseAddressLimit("toString")).toBeNull();
    expect((["api", "mcp", "upload", "oauth"] as const).every(isCounted)).toBe(true);
    expect((["login", "connections", "total"] as const).some(isCounted)).toBe(false);
  });
});
