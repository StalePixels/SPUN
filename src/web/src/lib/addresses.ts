import type { NetworkRule } from "./networks";

// Every limit that can refuse an address. SPUNServer (src/server/src/addresses.ts) has the last three.
export const ADDRESS_LIMITS = ["api", "mcp", "upload", "oauth", "login", "connections", "total"] as const;

export type AddressLimit = (typeof ADDRESS_LIMITS)[number];

// The limits of the CMS, with the name of each one's count in Redis.
export const COUNT_NAMES = { api: "ip", mcp: "mcp", upload: "upload-url", oauth: "oauth" } as const;

export type CountedLimit = keyof typeof COUNT_NAMES;

export const RULES_MS = 15_000;
export const IP_REFUSALS_SHOWN = 200;

const MINUTE_MS = 60_000;

export function isCounted(limit: AddressLimit): limit is CountedLimit {
  return limit in COUNT_NAMES;
}

export function parseAddressLimit(value: string): AddressLimit | null {
  return (ADDRESS_LIMITS as readonly string[]).includes(value) ? (value as AddressLimit) : null;
}

// The CMS cannot see the counts of SPUNServer. A login limit lasts until the minute ends; the others
// have no end of their own, so a refusal in the last minute stands for now.
export function limitedOnServer(limit: AddressLimit, lastAt: Date, nowMs: number): boolean {
  return limit === "login"
    ? Math.floor(lastAt.getTime() / MINUTE_MS) === Math.floor(nowMs / MINUTE_MS)
    : nowMs - lastAt.getTime() < MINUTE_MS;
}

// Reads the rules at most once in RULES_MS. When a read fails, the last rules stay.
export class RuleCache {
  private current: NetworkRule[] = [];
  private triedAt = -Infinity;
  private first: Promise<void> | null = null;

  constructor(
    private readonly read: () => Promise<NetworkRule[]>,
    private readonly failed: (err: unknown) => void,
    private readonly nowMs: () => number = Date.now,
  ) {}

  async rules(): Promise<NetworkRule[]> {
    if (this.nowMs() - this.triedAt >= RULES_MS) {
      this.triedAt = this.nowMs();
      const reading = this.refresh();
      this.first ??= reading;
      await reading;
    } else {
      await this.first;
    }
    return this.current;
  }

  private async refresh(): Promise<void> {
    try {
      this.current = await this.read();
    } catch (err) {
      this.failed(err);
    }
  }
}
