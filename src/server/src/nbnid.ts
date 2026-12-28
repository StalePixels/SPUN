import { log, logger } from "../../vendor/NBNtools/server/src/index.js";

// How long NBN:ID may take. .spun waits 10 seconds for each reply.
const CHECK_TIMEOUT_MS = 5000;

export interface NbnidSettings {
  url: string;
  clientId: string;
  clientSecret: string;
  timeoutMs?: number;
}

export interface Signature {
  id: string;
  nonce: string;
  mac: string;
  address: string;
}

// refused: the user must run .nbnid. unavailable: NBN:ID gave no usable answer.
export type CheckResult = { sub: string } | "refused" | "unavailable";
export type NbnidCheck = (signature: Signature) => Promise<CheckResult>;

// Null when a setting is missing: the server then has no login.
export function nbnidSettings(env: NodeJS.ProcessEnv): NbnidSettings | null {
  const { NBNID_URL: url, NBNID_CLIENT_ID: clientId, NBNID_CLIENT_SECRET: clientSecret } = env;
  return url && clientId && clientSecret ? { url, clientId, clientSecret } : null;
}

export function nbnidCheck({ url, clientId, clientSecret, timeoutMs = CHECK_TIMEOUT_MS }: NbnidSettings): NbnidCheck {
  const authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
  return async (signature) => {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { authorization, "content-type": "application/json" },
        body: JSON.stringify(signature),
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
      const answer = (await response.json()) as { sub?: unknown; error?: unknown } | null;
      if (response.status === 200 && typeof answer?.sub === "string" && answer.sub !== "") {
        return { sub: answer.sub };
      }
      if (response.status === 403 && (answer?.error === "invalid_key" || answer?.error === "pair_again")) {
        return "refused";
      }
      log(`NBN:ID check answered HTTP ${response.status}`);
    } catch (err) {
      log(`NBN:ID check failed: ${err instanceof Error ? err.name : "unknown error"}`);
    }
    return "unavailable";
  };
}

export const hideMac = (line: string): string => line.replace(/\bSPSIGN\b.*/is, "SPSIGN [hidden]");

// The NBN engine logs every command line as it arrives, before the server class sees it.
export function hideMacsInLog(): void {
  const info = logger.info.bind(logger) as (line: string) => void;
  logger.info = ((line: string) => info(hideMac(line))) as typeof logger.info;
}
