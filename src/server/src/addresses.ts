import type * as net from "node:net";
import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";
import { logWarn, type AddressAccess, type AddressAction } from "../../vendor/NBNtools/server/src/index.js";
import { actionFor, addressText, parseRules, type NetworkRule, type RuleAction } from "./networks.js";
import { REFUSAL_DAYS, REFUSALS_MS, RefusalLog, type Refusal } from "./refusallog.js";

export const RULES_MS = 15_000;
const QUERY_MS = 5_000;
const HOUR_MS = 3_600_000;

// The limits of SPUNServer, as the CMS names them (src/web/src/lib/addresses.ts).
export type AddressLimit = "login" | "connections" | "total";

export interface AddressStore {
  rules(): Promise<{ network: string; action: RuleAction }[]>;
  addRefusals(refusals: Refusal<AddressLimit>[]): Promise<void>;
  removeOldRefusals(): Promise<void>;
}

// The message of a database error can have addresses, so the log gets only its code.
const errorCode = (err: unknown): string => String((err as { code?: unknown } | null)?.code ?? "unknown error");

export class Addresses implements AddressAccess {
  private rules: NetworkRule[] = [];
  private readonly sockets = new Set<net.Socket>();
  private readonly refusals: RefusalLog<AddressLimit>;
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;
  private cleanedAt = 0;

  constructor(
    private readonly store: AddressStore,
    private readonly rulesMs = RULES_MS,
    refusalsMs = REFUSALS_MS,
  ) {
    this.refusals = new RefusalLog<AddressLimit>(
      (refusals) => store.addRefusals(refusals),
      (err) => logWarn(`IP refusals not written: ${errorCode(err)}`),
      refusalsMs,
    );
  }

  action(address: string): AddressAction {
    return actionFor(this.rules, address);
  }

  refused(address: string, limit: "MAXCONNS" | "MAXPERIP"): void {
    this.addRefusal(address, limit === "MAXCONNS" ? "total" : "connections");
  }

  addRefusal(address: string, limit: AddressLimit): void {
    const text = addressText(address);
    if (text !== null) {
      this.refusals.add(text, limit);
    }
  }

  // Reads the rules, then again every rulesMs. The first read comes before the server listens.
  async start(): Promise<void> {
    await this.refresh();
    this.plan();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  // A new deny rule closes the connections that are open already too.
  watch(server: net.Server): void {
    server.on("connection", (socket) => {
      if (!socket.destroyed) {
        this.sockets.add(socket);
        socket.on("close", () => this.sockets.delete(socket));
      }
    });
    server.on("close", () => this.stop());
  }

  private plan(): void {
    if (!this.stopped) {
      this.timer = setTimeout(() => void this.refresh().then(() => this.plan()), this.rulesMs);
      this.timer.unref();
    }
  }

  private async refresh(): Promise<void> {
    try {
      this.rules = parseRules(await this.store.rules());
      if (Date.now() - this.cleanedAt >= HOUR_MS) {
        this.cleanedAt = Date.now();
        await this.store.removeOldRefusals();
      }
    } catch (err) {
      logWarn(`IP rules not read: ${errorCode(err)}`);
    }
    for (const socket of this.sockets) {
      if (this.action(socket.remoteAddress ?? "") === "deny") {
        socket.destroy();
      }
    }
  }
}

export function mysqlAddressStore(uri: string): AddressStore {
  return poolAddressStore(mysql.createPool({ uri, connectionLimit: 2, connectTimeout: QUERY_MS }));
}

export function poolAddressStore(pool: Pick<Pool, "query">): AddressStore {
  return {
    async rules() {
      const [rows] = await pool.query<RowDataPacket[]>({ sql: "SELECT network, action FROM ip_rules", timeout: QUERY_MS });
      return rows as { network: string; action: RuleAction }[];
    },

    async addRefusals(refusals) {
      await pool.query({
        sql: `INSERT INTO ip_refusals (address, limit_name, refusals, created_at, last_at)
          VALUES ${refusals.map(() => "(?, ?, ?, FROM_UNIXTIME(?), FROM_UNIXTIME(?))").join(", ")}
          ON DUPLICATE KEY UPDATE refusals = refusals + VALUES(refusals), last_at = VALUES(last_at)`,
        values: refusals.flatMap(({ address, limit, count, firstMs, lastMs }) => [
          address,
          limit,
          count,
          Math.floor(firstMs / 1000),
          Math.floor(lastMs / 1000),
        ]),
        timeout: QUERY_MS,
      });
    },

    async removeOldRefusals() {
      await pool.query({
        sql: "DELETE FROM ip_refusals WHERE last_at < NOW() - INTERVAL ? DAY",
        values: [REFUSAL_DAYS],
        timeout: QUERY_MS,
      });
    },
  };
}
