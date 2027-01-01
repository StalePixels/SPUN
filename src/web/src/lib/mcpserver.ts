import "server-only";
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import type { NextRequest } from "next/server";
import * as z from "zod";
import {
  apiAppFields,
  apiChangelog, apiReleaseDate,
  apiDependsIds,
  apiForm,
  apiReleaseParams,
  apiReleaseUpload,
  apiRepublishFields,
  apiScreenshotParams,
  apiScreenshotUpload,
} from "./api";
import type { ApiUser } from "./apigate";
import { addApp, deleteOwnApp, editApp, ownAppView, ownedApp, parseAppId, withCategoryInstallDir, type AppId } from "./apps";
import { liveCategories } from "./categories";
import { apiAppFilter, NO_CATEGORY } from "./appfilter";
import { ownAppRows, savedAppRows } from "./catalogue";
import { parseStatsRange } from "./clientstats";
import { searchOwnDepends, setOwnDepends } from "./depends";
import { downloadsAnswer, ownDownloads } from "./downloads";
import { ADDS, ADDS_ONCE, mcpEndpoint, READ_ONLY, REPLACES, safe, toolDone, toolProblem, toolValue, type McpContext } from "./mcphttp";
import {
  MCP_DESCRIPTIONS,
  MCP_FIELDS,
  MCP_INSTRUCTIONS,
  MCP_SERVER_INFO,
  MCP_TOOLS,
} from "./mcptext";
import { uploadEndpoint, uploadUrl } from "./mcpupload";
import { checkReleaseText } from "./rules";
import { deleteOwnRelease, editChangelog, editReleaseDate, ownReleaseView, republishOwnRelease } from "./releases";
import { saveApp, unsaveApp } from "./saved";
import { clearOwnScreenshot } from "./screenshots";
import type { ReleaseText } from "./uploadticket";

const appIdInput = z.string().describe(MCP_FIELDS.appId);
const serialInput = z.union([z.number().int(), z.string()]).describe(MCP_FIELDS.serial);
const slotInput = z.union([z.number().int(), z.string()]).describe(MCP_FIELDS.slot);
const appFieldsInput = {
  title: z.string().optional().describe(MCP_FIELDS.title),
  description: z.string().optional().describe(MCP_FIELDS.description),
  installDir: z.string().optional().describe(MCP_FIELDS.installDir),
  minCore: z.string().optional().describe(MCP_FIELDS.minCore),
  categories: z.array(z.number().int()).optional().describe(MCP_FIELDS.categories),
  visibility: z.string().optional().describe(MCP_FIELDS.visibility),
  tags: z.string().optional().describe(MCP_FIELDS.tags),
};

function mcpServer({ user, grantId }: McpContext): McpServer {
  const server = new McpServer(MCP_SERVER_INFO, {
    instructions: MCP_INSTRUCTIONS,
    capabilities: { tools: { listChanged: false } },
  });
  server.registerTool(
    MCP_TOOLS.listCategories,
    { description: MCP_DESCRIPTIONS.listCategories, annotations: READ_ONLY },
    safe(async () => toolValue({ categories: (await liveCategories()).map(({ id, name, parentId }) => ({ id, name, parent: parentId })) })),
  );
  server.registerTool(
    MCP_TOOLS.listApps,
    {
      description: MCP_DESCRIPTIONS.listApps,
      inputSchema: z.object({
        q: z.string().optional().describe(MCP_FIELDS.appsQuery),
        category: z.union([z.number(), z.literal(NO_CATEGORY)]).optional().describe(MCP_FIELDS.appsCategory),
        visibility: z.string().optional().describe(MCP_FIELDS.appsVisibility),
      }),
      annotations: READ_ONLY,
    },
    safe(async ({ q, category, visibility }) => {
      const filter = apiAppFilter({ q, category: String(category ?? ""), visibility }, await liveCategories());
      return toolValue({ apps: await ownAppRows(user.id, filter) });
    }),
  );
  server.registerTool(
    MCP_TOOLS.getApp,
    {
      description: MCP_DESCRIPTIONS.getApp,
      inputSchema: z.object({ id: appIdInput }),
      annotations: READ_ONLY,
    },
    safe(async ({ id }) => {
      const appId = parseAppId(id);
      const view = appId ? await ownAppView(user.id, appId) : null;
      return view ? toolValue(view) : toolProblem({ code: "app.notFound" });
    }),
  );
  server.registerTool(
    MCP_TOOLS.getRelease,
    {
      description: MCP_DESCRIPTIONS.getRelease,
      inputSchema: z.object({ id: appIdInput, serial: serialInput }),
      annotations: READ_ONLY,
    },
    safe(async ({ id, serial }) => {
      const target = apiReleaseParams({ id, serial: String(serial) });
      if ("error" in target) {
        return toolProblem(target.error);
      }
      const result = await ownReleaseView(user, target.appId, target.serial);
      return "error" in result ? toolProblem(result.error) : toolValue(result.value);
    }),
  );
  server.registerTool(
    MCP_TOOLS.searchDepends,
    {
      description: MCP_DESCRIPTIONS.searchDepends,
      inputSchema: z.object({ id: appIdInput, q: z.string().optional().describe(MCP_FIELDS.dependsQuery) }),
      annotations: READ_ONLY,
    },
    safe(async ({ id, q }) => {
      const appId = parseAppId(id);
      const result = appId ? await searchOwnDepends(user.id, appId, q ?? "") : { error: { code: "app.notFound" } as const };
      return "error" in result ? toolProblem(result.error) : toolValue({ apps: result.apps });
    }),
  );
  server.registerTool(
    MCP_TOOLS.getDownloads,
    {
      description: MCP_DESCRIPTIONS.getDownloads,
      inputSchema: z.object({
        app: z.string().optional().describe(MCP_FIELDS.downloadsApp),
        range: z.number().optional().describe(MCP_FIELDS.downloadsRange),
      }),
      annotations: READ_ONLY,
    },
    safe(async ({ app, range }) => {
      const view = await ownDownloads(user.id, app ?? "", parseStatsRange(String(range)));
      return view ? toolValue(downloadsAnswer(view)) : toolProblem({ code: "app.notFound" });
    }),
  );
  server.registerTool(
    MCP_TOOLS.listSaved,
    { description: MCP_DESCRIPTIONS.listSaved, annotations: READ_ONLY },
    safe(async () => toolValue({ saved: await savedAppRows(user.id) })),
  );
  registerWriteTools(server, user);
  registerUploadTools(server, user, grantId);
  return server;
}

function registerWriteTools(server: McpServer, user: ApiUser): void {
  const withAppId = (id: string, act: (appId: AppId) => Promise<CallToolResult>) => {
    const appId = parseAppId(id);
    return appId ? act(appId) : toolProblem({ code: "app.notFound" });
  };
  server.registerTool(
    MCP_TOOLS.createApp,
    { description: MCP_DESCRIPTIONS.createApp, inputSchema: z.object(appFieldsInput), annotations: ADDS },
    safe(async (args) => {
      const result = await addApp(user.id, await withCategoryInstallDir(apiAppFields(args)));
      return "error" in result ? toolProblem(result.error) : toolValue({ id: result.id });
    }),
  );
  server.registerTool(
    MCP_TOOLS.updateApp,
    {
      description: MCP_DESCRIPTIONS.updateApp,
      inputSchema: z.object({ id: appIdInput, ...appFieldsInput }),
      annotations: REPLACES,
    },
    safe(async ({ id, ...fields }) =>
      withAppId(id, async (appId) => toolDone(await editApp(user.id, appId, () => withCategoryInstallDir(apiAppFields(fields)))))),
  );
  server.registerTool(
    MCP_TOOLS.deleteApp,
    { description: MCP_DESCRIPTIONS.deleteApp, inputSchema: z.object({ id: appIdInput }), annotations: REPLACES },
    safe(async ({ id }) => withAppId(id, async (appId) => toolDone(await deleteOwnApp(user, appId)))),
  );
  server.registerTool(
    MCP_TOOLS.setDepends,
    {
      description: MCP_DESCRIPTIONS.setDepends,
      inputSchema: z.object({ id: appIdInput, depends: z.array(z.string()).optional().describe(MCP_FIELDS.depends) }),
      annotations: REPLACES,
    },
    safe(async ({ id, ...body }) =>
      withAppId(id, async (appId) => toolDone(await setOwnDepends(user.id, appId, async () => apiDependsIds(body))))),
  );
  server.registerTool(
    MCP_TOOLS.republishApp,
    {
      description: MCP_DESCRIPTIONS.republishApp,
      inputSchema: z.object({
        id: appIdInput,
        version: z.string().optional().describe(MCP_FIELDS.version),
        changelog: z.string().optional().describe(MCP_FIELDS.changelog),
      }),
      annotations: ADDS,
    },
    safe(async ({ id, ...body }) =>
      withAppId(id, async (appId) => {
        const result = await republishOwnRelease(user.id, appId, async () => apiRepublishFields(body));
        return "error" in result ? toolProblem(result.error) : toolValue({ serial: result.serial, dotMoves: result.dotMoves, coreMoves: result.coreMoves });
      })),
  );
  server.registerTool(
    MCP_TOOLS.setReleaseDate,
    {
      description: MCP_DESCRIPTIONS.setReleaseDate,
      inputSchema: z.object({
        id: appIdInput,
        serial: serialInput,
        releaseDate: z.string().describe(MCP_FIELDS.newReleaseDate),
      }),
      annotations: REPLACES,
    },
    safe(async ({ id, serial, ...body }) => {
      const target = apiReleaseParams({ id, serial: String(serial) });
      if ("error" in target) {
        return toolProblem(target.error);
      }
      return toolDone(await editReleaseDate(user.id, target.appId, target.serial, async () => apiReleaseDate(body)));
    }),
  );
  server.registerTool(
    MCP_TOOLS.setChangelog,
    {
      description: MCP_DESCRIPTIONS.setChangelog,
      inputSchema: z.object({
        id: appIdInput,
        serial: serialInput,
        changelog: z.string().optional().describe(MCP_FIELDS.changelog),
      }),
      annotations: REPLACES,
    },
    safe(async ({ id, serial, ...body }) => {
      const target = apiReleaseParams({ id, serial: String(serial) });
      if ("error" in target) {
        return toolProblem(target.error);
      }
      return toolDone(await editChangelog(user.id, target.appId, target.serial, async () => apiChangelog(body)));
    }),
  );
  server.registerTool(
    MCP_TOOLS.deleteRelease,
    {
      description: MCP_DESCRIPTIONS.deleteRelease,
      inputSchema: z.object({ id: appIdInput, serial: serialInput }),
      annotations: REPLACES,
    },
    safe(async ({ id, serial }) => {
      const target = apiReleaseParams({ id, serial: String(serial) });
      return "error" in target
        ? toolProblem(target.error)
        : toolDone(await deleteOwnRelease(user, target.appId, target.serial));
    }),
  );
  server.registerTool(
    MCP_TOOLS.deleteScreenshot,
    {
      description: MCP_DESCRIPTIONS.deleteScreenshot,
      inputSchema: z.object({ id: appIdInput, slot: slotInput }),
      annotations: REPLACES,
    },
    safe(async ({ id, slot }) => {
      const target = apiScreenshotParams({ id, slot: String(slot) });
      return "error" in target
        ? toolProblem(target.error)
        : toolDone(await clearOwnScreenshot(user, target.appId, target.slot));
    }),
  );
  server.registerTool(
    MCP_TOOLS.saveApp,
    { description: MCP_DESCRIPTIONS.saveApp, inputSchema: z.object({ id: appIdInput }), annotations: ADDS_ONCE },
    safe(async ({ id }) => withAppId(id, async (appId) => toolDone(await saveApp(user.id, appId)))),
  );
  server.registerTool(
    MCP_TOOLS.unsaveApp,
    { description: MCP_DESCRIPTIONS.unsaveApp, inputSchema: z.object({ id: appIdInput }), annotations: REPLACES },
    safe(async ({ id }) =>
      withAppId(id, async (appId) => {
        await unsaveApp(user.id, appId);
        return toolValue({});
      })),
  );
}

function registerUploadTools(server: McpServer, user: ApiUser, grantId: string): void {
  server.registerTool(
    MCP_TOOLS.uploadRelease,
    {
      description: MCP_DESCRIPTIONS.uploadRelease,
      inputSchema: z.object({
        id: appIdInput,
        version: z.string().optional().describe(MCP_FIELDS.version),
        releaseDate: z.string().optional().describe(MCP_FIELDS.releaseDate),
        changelog: z.string().optional().describe(MCP_FIELDS.changelog),
      }),
      annotations: ADDS,
    },
    safe(async ({ id, version = "", releaseDate = "", changelog = "" }) => {
      const appId = parseAppId(id);
      if (!appId || !(await ownedApp(user.id, appId))) {
        return toolProblem({ code: "app.notFound" });
      }
      const error = checkReleaseText(version, releaseDate, changelog);
      return error
        ? toolProblem(error)
        : uploadUrl({ forAdmin: false, userId: user.id, grantId, appId, kind: "release", slot: null, version, releaseDate, changelog });
    }),
  );
  server.registerTool(
    MCP_TOOLS.uploadScreenshot,
    {
      description: MCP_DESCRIPTIONS.uploadScreenshot,
      inputSchema: z.object({ id: appIdInput, slot: slotInput }),
      annotations: ADDS,
    },
    safe(async ({ id, slot }) => {
      const target = apiScreenshotParams({ id, slot: String(slot) });
      if ("error" in target) {
        return toolProblem(target.error);
      }
      return (await ownedApp(user.id, target.appId))
        ? uploadUrl({ forAdmin: false, userId: user.id, grantId, appId: target.appId, kind: "screenshot", slot: target.slot })
        : toolProblem({ code: "app.notFound" });
    }),
  );
}

// The text fields come from the ticket; only the file comes from the upload.
async function ticketForm(text: ReleaseText, request: NextRequest): Promise<FormData> {
  const sent = await apiForm(request);
  const form = new FormData();
  form.set("version", text.version);
  form.set("releaseDate", text.releaseDate);
  form.set("changelog", text.changelog);
  const file = sent.get("file");
  if (file !== null) {
    form.set("file", file);
  }
  return form;
}

export const uploadPost = uploadEndpoint(false, (user, appId, ticket, request) =>
  ticket.kind === "release"
    ? apiReleaseUpload(user.id, appId, request, () => ticketForm(ticket, request))
    : apiScreenshotUpload(user, appId, ticket.slot, request),
);

export const mcpPost = mcpEndpoint(false, mcpServer);
