// refusallog.ts is in both src/web/src/lib and src/server/src, byte for byte; networks.test.ts compares them.

export const REFUSALS_MS = 5_000;
export const REFUSALS_HELD_MAX = 1000;
export const REFUSAL_DAYS = 7;

export type Refusal<Limit> = { address: string; limit: Limit; count: number; firstMs: number; lastMs: number };

// Holds refusals and writes them together, so a flood makes one write in everyMs.
export class RefusalLog<Limit extends string> {
  private readonly held = new Map<string, Refusal<Limit>>();
  private busy = false;

  constructor(
    private readonly write: (refusals: Refusal<Limit>[]) => Promise<void>,
    private readonly failed: (err: unknown) => void,
    private readonly everyMs = REFUSALS_MS,
  ) {}

  add(address: string, limit: Limit): void {
    const now = Date.now();
    const key = `${limit} ${address}`;
    const refusal = this.held.get(key);
    if (refusal) {
      refusal.count++;
      refusal.lastMs = now;
    } else if (this.held.size < REFUSALS_HELD_MAX) {
      this.held.set(key, { address, limit, count: 1, firstMs: now, lastMs: now });
    }
    this.plan();
  }

  private plan(): void {
    if (!this.busy && this.held.size > 0) {
      this.busy = true;
      setTimeout(() => void this.flush(), this.everyMs).unref();
    }
  }

  private async flush(): Promise<void> {
    const refusals = [...this.held.values()];
    this.held.clear();
    try {
      await this.write(refusals);
    } catch (err) {
      this.failed(err);
    }
    this.busy = false;
    this.plan();
  }
}
