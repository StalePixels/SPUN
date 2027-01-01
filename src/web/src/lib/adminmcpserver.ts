import "server-only";
import { McpServer } from "@modelcontextprotocol/server";
import { adminUpload, registerAppTools, registerReleaseTools, registerUploadTools } from "./adminmcpapps";
import { asAdminMcpCaller } from "./adminmcpcaller";
import {
  registerCategoryTools,
  registerFeatureTools,
  registerMotdTools,
  registerReservedNameTools,
  registerStatsTools,
  registerTermsTools,
} from "./adminmcpsite";
import { ADMIN_MCP_INSTRUCTIONS, ADMIN_MCP_SERVER_INFO } from "./adminmcptext";
import { registerAddressTools, registerSettingTools, registerUserTools } from "./adminmcpusers";
import { mcpEndpoint, type McpContext } from "./mcphttp";
import { uploadEndpoint } from "./mcpupload";

function adminMcpServer(context: McpContext): McpServer {
  const server = new McpServer(ADMIN_MCP_SERVER_INFO, {
    instructions: ADMIN_MCP_INSTRUCTIONS,
    capabilities: { tools: { listChanged: false } },
  });
  registerUserTools(server);
  registerSettingTools(server);
  registerAddressTools(server, context.ip);
  registerAppTools(server);
  registerReleaseTools(server);
  registerUploadTools(server, context);
  registerCategoryTools(server);
  registerReservedNameTools(server);
  registerFeatureTools(server);
  registerTermsTools(server);
  registerMotdTools(server);
  registerStatsTools(server);
  return server;
}

export const adminMcpPost = mcpEndpoint(true, adminMcpServer, (user, work) => asAdminMcpCaller(user.id, work));

export const adminUploadPost = uploadEndpoint(true, (user, appId, ticket, request) =>
  asAdminMcpCaller(user.id, () => adminUpload(appId, ticket, request)),
);
