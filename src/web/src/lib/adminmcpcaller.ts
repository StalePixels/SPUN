import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

const callers = new AsyncLocalStorage<string>();

// Only for a call that passed the gate of /mcp/admin. requireAdmin() still checks the user itself.
export function asAdminMcpCaller<T>(userId: string, work: () => T): T {
  return callers.run(userId, work);
}

export function adminMcpCaller(): string | undefined {
  return callers.getStore();
}
