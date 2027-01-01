import "server-only";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/server";
import { isHTTPAccessFallbackError } from "next/dist/client/components/http-access-fallback/http-access-fallback";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import * as z from "zod";
import { ADMIN_MCP_DESCRIPTIONS } from "./adminmcpdescriptions";
import type { AdminMcpTool } from "./adminmcptext";
import { ADDS, safe, toolProblem } from "./mcphttp";
import type { Problem } from "./problems";

// It changes what the public sees, and a second call can do something else: a later time, or a new upload URL.
export const PUBLISHES = { ...ADDS, destructiveHint: true };

// requireAdmin() refuses with notFound(), and sends a user to the terms with a redirect. Null: another error.
export function adminRefusal(error: unknown): Problem | null {
  if (isHTTPAccessFallbackError(error)) {
    return { code: "mcp.badToken" };
  }
  return isRedirectError(error) ? { code: "api.termsNotAccepted" } : null;
}

export function adminTool<A extends unknown[]>(handler: (...args: A) => Promise<CallToolResult>) {
  return safe(async (...args: A) => {
    try {
      return await handler(...args);
    } catch (error) {
      const refusal = adminRefusal(error);
      if (refusal) {
        return toolProblem(refusal);
      }
      throw error;
    }
  });
}

// A field that the tool does not have is an error, so no change is taken as made when it was not.
export function about<S extends z.ZodRawShape>(tool: AdminMcpTool, annotations: ToolAnnotations, input: S) {
  return { description: ADMIN_MCP_DESCRIPTIONS[tool], annotations, inputSchema: z.strictObject(input) };
}
