import "server-only";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { ADDRESS_LIMITS } from "./addresses";
import {
  adminAddIpRule,
  adminAddressAction,
  adminAppLimitSetting,
  adminClearIpRefusal,
  adminDeleteUser,
  adminDisableUser,
  adminEnableUser,
  adminGetUser,
  adminListIpRefusals,
  adminListIpRules,
  adminListUsers,
  adminRemoveIpRule,
  adminRenameUser,
  adminSetAddressRule,
  adminSetAppLimit,
  adminUpdateUser,
} from "./admin";
import { checkUserLimits } from "./adminfields";
import { ADMIN_MCP_FIELDS, ADMIN_MCP_TOOLS } from "./adminmcptext";
import { about, adminTool } from "./adminmcptool";
import { apiLimits } from "./apigate";
import { ADDS_ONCE, READ_ONLY, REPLACES, toolDone, toolProblem, toolValue } from "./mcphttp";
import { addressText, RULE_ACTIONS } from "./networks";
import type { Problem } from "./problems";
import { checkUsernameInput, MAX_UPLOAD_BYTES, parseLimit } from "./rules";
import { defaultAppLimit } from "./settings";

const userIdInput = z.string().describe(ADMIN_MCP_FIELDS.userId);
const limitInput = (text: string) => z.number().nullable().optional().describe(text);
const ruleActionInput = z.enum(RULE_ACTIONS).describe(ADMIN_MCP_FIELDS.ruleAction);

const limitText = (limit: number | null | undefined) => (typeof limit === "number" ? String(limit) : limit);

async function onUser(id: string, act: () => Promise<{ error?: Problem }>): Promise<CallToolResult> {
  return (await adminGetUser(id)) ? toolDone(await act()) : toolProblem({ code: "user.notFound" });
}

export function registerUserTools(server: McpServer): void {
  server.registerTool(
    ADMIN_MCP_TOOLS.listUsers,
    about("listUsers", READ_ONLY, {}),
    adminTool(async () => toolValue({ users: await adminListUsers() })),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.getUser,
    about("getUser", READ_ONLY, { id: userIdInput }),
    adminTool(async ({ id }) => {
      const user = await adminGetUser(id);
      if (!user) {
        return toolProblem({ code: "user.notFound" });
      }
      const limits = apiLimits();
      return toolValue({
        ...user,
        defaults: {
          appLimit: await defaultAppLimit(),
          uploadLimitMb: MAX_UPLOAD_BYTES / (1024 * 1024),
          requestsPerMinute: limits.keyPerMinute,
          uploadsPerHour: limits.uploadsPerHour,
        },
      });
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.updateUser,
    about("updateUser", REPLACES, {
      id: userIdInput,
      appLimit: limitInput(ADMIN_MCP_FIELDS.appLimit),
      uploadLimitMb: limitInput(ADMIN_MCP_FIELDS.uploadLimitMb),
      requestsPerMinute: limitInput(ADMIN_MCP_FIELDS.requestsPerMinute),
      uploadsPerHour: limitInput(ADMIN_MCP_FIELDS.uploadsPerHour),
    }),
    adminTool(async ({ id, appLimit, uploadLimitMb, requestsPerMinute, uploadsPerHour }) =>
      onUser(id, async () => {
        const checked = checkUserLimits({
          appLimit: limitText(appLimit),
          uploadLimitMb: limitText(uploadLimitMb),
          requestsPerMinute: limitText(requestsPerMinute),
          uploadsPerHour: limitText(uploadsPerHour),
        });
        return checked.ok ? adminUpdateUser(id, checked.changes) : { error: checked.error };
      }),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.renameUser,
    about("renameUser", REPLACES, { id: userIdInput, username: z.string().describe(ADMIN_MCP_FIELDS.username) }),
    adminTool(async ({ id, username }) => {
      const error = checkUsernameInput(username);
      return error ? toolProblem(error) : toolDone(await adminRenameUser(id, username));
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.disableUser,
    about("disableUser", REPLACES, { id: userIdInput }),
    adminTool(async ({ id }) => onUser(id, () => adminDisableUser(id))),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.enableUser,
    about("enableUser", ADDS_ONCE, { id: userIdInput }),
    adminTool(async ({ id }) => onUser(id, () => adminEnableUser(id))),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.deleteUser,
    about("deleteUser", REPLACES, { id: userIdInput }),
    adminTool(async ({ id }) => toolDone(await adminDeleteUser(id))),
  );
}

export function registerSettingTools(server: McpServer): void {
  server.registerTool(
    ADMIN_MCP_TOOLS.getSettings,
    about("getSettings", READ_ONLY, {}),
    adminTool(async () => {
      const limit = parseLimit((await adminAppLimitSetting())?.value ?? "");
      return toolValue({ defaultAppLimit: limit.ok ? limit.limit : null });
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.setDefaultAppLimit,
    about("setDefaultAppLimit", REPLACES, {
      limit: z.number().nullable().describe(ADMIN_MCP_FIELDS.defaultAppLimit),
    }),
    adminTool(async ({ limit }) => {
      const checked = parseLimit(limit === null ? "" : String(limit));
      if (!checked.ok) {
        return toolProblem(checked.error);
      }
      await adminSetAppLimit(checked.limit);
      return toolValue({});
    }),
  );
}

// ip is the address that the caller uses now, so no rule can deny it.
export function registerAddressTools(server: McpServer, ip: string): void {
  server.registerTool(
    ADMIN_MCP_TOOLS.listIpRules,
    about("listIpRules", READ_ONLY, {}),
    adminTool(async () => {
      const ownAddress = addressText(ip);
      return toolValue({
        ownAddress,
        ownAction: ownAddress === null ? null : await adminAddressAction(ownAddress),
        rules: await adminListIpRules(),
      });
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.addIpRule,
    about("addIpRule", REPLACES, {
      network: z.string().describe(ADMIN_MCP_FIELDS.network),
      action: ruleActionInput,
      note: z.string().optional().describe(ADMIN_MCP_FIELDS.note),
    }),
    adminTool(async ({ network, action, note = "" }) => toolDone(await adminAddIpRule(ip, network, action, note.trim()))),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.setAddressRule,
    about("setAddressRule", REPLACES, {
      address: z.string().describe(ADMIN_MCP_FIELDS.address),
      action: ruleActionInput,
    }),
    adminTool(async ({ address, action }) => toolDone(await adminSetAddressRule(ip, address, action))),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.removeIpRule,
    about("removeIpRule", REPLACES, { id: z.number().int().describe(ADMIN_MCP_FIELDS.ruleId) }),
    adminTool(async ({ id }) => toolDone(await adminRemoveIpRule(ip, id))),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.listIpRefusals,
    about("listIpRefusals", READ_ONLY, {}),
    adminTool(async () => toolValue({ refusals: await adminListIpRefusals() })),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.clearIpRefusal,
    about("clearIpRefusal", REPLACES, {
      address: z.string().describe(ADMIN_MCP_FIELDS.address),
      limit: z.enum(ADDRESS_LIMITS).describe(ADMIN_MCP_FIELDS.refusalLimit),
    }),
    adminTool(async ({ address, limit }) => {
      const stored = addressText(address);
      if (stored === null) {
        return toolProblem({ code: "addressRule.invalid" });
      }
      return (await adminClearIpRefusal(stored, limit)) ? toolValue({}) : toolProblem({ code: "ipRefusal.notFound" });
    }),
  );
}
