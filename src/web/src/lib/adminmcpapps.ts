import "server-only";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import type { NextRequest } from "next/server";
import * as z from "zod";
import {
  adminAddAlias,
  adminAddCoreOverride,
  adminAddDotOverride,
  adminAppOwners,
  adminClearScreenshot,
  adminDeleteApp,
  adminDeleteRelease,
  adminDependsApps,
  adminGetApp,
  adminGetRelease,
  adminListAliases,
  adminListApps,
  adminListCoreOverrides,
  adminListDepends,
  adminListDotOverrides,
  adminListNeededBy,
  adminListReleases,
  adminMoveAlias,
  adminMoveApp,
  adminPutScreenshot,
  adminRemoveAlias,
  adminRemoveCoreOverride,
  adminRemoveDotOverride,
  adminRestoreApp,
  adminRestoreRelease,
  adminRevalidateApp,
  adminSearchDepends,
  adminSetDepends,
  adminUpdateApp,
  adminUpdateRelease,
  adminUploadRelease,
  requireAdmin,
} from "./admin";
import { checkAppChanges, checkReleaseChanges } from "./adminfields";
import { ADMIN_UPLOAD_FIELDS } from "./adminmcpdescriptions";
import { ADMIN_MCP_FIELDS, ADMIN_MCP_TOOLS } from "./adminmcptext";
import { about, adminRefusal, adminTool, PUBLISHES } from "./adminmcptool";
import { apiError, apiForm, apiJson, apiProblem, apiReleaseParams, apiScreenshotParams } from "./api";
import { adminAppFilter, NO_CATEGORY } from "./appfilter";
import { parseAppId, type AppId } from "./apps";
import { appCategoryList, liveCategories } from "./categories";
import { ADDS, ADDS_ONCE, READ_ONLY, REPLACES, toolDone, toolProblem, toolValue, type McpContext } from "./mcphttp";
import { MCP_FIELDS } from "./mcptext";
import { uploadUrl } from "./mcpupload";
import { formatMinCore } from "./mincore";
import { checkAppUpload, dependsOf, formFile } from "./releases";
import { NAME_KINDS } from "./reservednames";
import { checkReleaseText, releaseFileName, releaseTimes } from "./rules";
import { appScreenshots, checkScreenshot } from "./screenshots";
import type { UploadTicket } from "./uploadticket";

const appIdInput = z.string().describe(MCP_FIELDS.appId);
const serialInput = z.union([z.number().int(), z.string()]).describe(MCP_FIELDS.serial);
const slotInput = z.union([z.number().int(), z.string()]).describe(MCP_FIELDS.slot);
const nameKindInput = z.enum(NAME_KINDS).describe(ADMIN_MCP_FIELDS.nameKind);
const nameInput = z.string().describe(ADMIN_MCP_FIELDS.name);

type App = NonNullable<Awaited<ReturnType<typeof adminGetApp>>>;
type Release = NonNullable<Awaited<ReturnType<typeof adminGetRelease>>>;

async function withApp(id: string, act: (app: App) => Promise<CallToolResult>): Promise<CallToolResult> {
  const appId = parseAppId(id);
  const app = appId ? await adminGetApp(appId) : undefined;
  return app ? act(app) : toolProblem({ code: "app.notFound" });
}

async function withRelease(
  id: string,
  serial: number | string,
  act: (app: App, release: Release) => Promise<CallToolResult>,
): Promise<CallToolResult> {
  return withApp(id, async (app) => {
    const target = apiReleaseParams({ id, serial: String(serial) });
    const release = "error" in target ? undefined : await adminGetRelease(target.appId, target.serial);
    return release ? act(app, release) : toolProblem({ code: "release.notFound" });
  });
}

const orEmpty = (value: string | null | undefined) => (value === null ? "" : value);

export function registerAppTools(server: McpServer): void {
  server.registerTool(
    ADMIN_MCP_TOOLS.listApps,
    about("listApps", READ_ONLY, {
      q: z.string().optional().describe(ADMIN_MCP_FIELDS.appsQuery),
      owner: z.string().optional().describe(ADMIN_MCP_FIELDS.appsOwner),
      category: z.union([z.number(), z.literal(NO_CATEGORY)]).optional().describe(ADMIN_MCP_FIELDS.appsCategory),
      visibility: z.string().optional().describe(ADMIN_MCP_FIELDS.appsVisibility),
      status: z.string().optional().describe(ADMIN_MCP_FIELDS.appsStatus),
      page: z.number().optional().describe(ADMIN_MCP_FIELDS.page),
    }),
    adminTool(async ({ category, page: wanted, ...params }) => {
      const { page, ...filter } = adminAppFilter(
        { ...params, category: String(category ?? ""), page: String(wanted ?? "") },
        await adminAppOwners(),
        await liveCategories(),
      );
      const { rows, more } = await adminListApps(filter, page);
      return toolValue({ filter, page, more, apps: rows });
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.getApp,
    about("getApp", READ_ONLY, { id: appIdInput }),
    adminTool(async ({ id }) =>
      withApp(id, async (app) =>
        toolValue({
          ...app,
          minCore: app.minCore === null ? null : formatMinCore(app.minCore),
          categories: await appCategoryList(app.id),
          aliases: await adminListAliases(app.id),
          dotOverrides: await adminListDotOverrides(app.id),
          coreOverrides: await adminListCoreOverrides(app.id),
          depends: await adminDependsApps(await adminListDepends(app.id)),
          neededBy: await adminListNeededBy(app.id),
          releases: (await adminListReleases(app.id)).map(({ serial, version, releaseDate, deletedAt }) => ({
            serial,
            version,
            ...releaseTimes(releaseDate),
            deletedAt,
          })),
          screenshots: await appScreenshots(app.id),
        }),
      ),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.updateApp,
    about("updateApp", REPLACES, {
      id: appIdInput,
      title: z.string().optional().describe(ADMIN_MCP_FIELDS.title),
      description: z.string().optional().describe(ADMIN_MCP_FIELDS.description),
      tags: z.string().optional().describe(ADMIN_MCP_FIELDS.tags),
      installDir: z.string().optional().describe(ADMIN_MCP_FIELDS.installDir),
      minCore: z.string().nullable().optional().describe(ADMIN_MCP_FIELDS.minCore),
      categories: z.array(z.number().int()).optional().describe(ADMIN_MCP_FIELDS.categories),
      visibility: z.string().min(1).optional().describe(ADMIN_MCP_FIELDS.visibility),
    }),
    adminTool(async ({ id, minCore, ...fields }) =>
      withApp(id, async (app) => {
        const checked = checkAppChanges({ ...fields, minCore: orEmpty(minCore) }, await liveCategories());
        return checked.ok
          ? toolDone(await adminUpdateApp(app.id, checked.changes, checked.categoryIds))
          : toolProblem(checked.error);
      }),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.deleteApp,
    about("deleteApp", REPLACES, { id: appIdInput }),
    adminTool(async ({ id }) =>
      withApp(id, async (app) => {
        await adminDeleteApp(app.id);
        return toolValue({});
      }),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.restoreApp,
    about("restoreApp", ADDS_ONCE, { id: appIdInput }),
    adminTool(async ({ id }) =>
      withApp(id, async (app) => {
        await adminRestoreApp(app.id);
        return toolValue({});
      }),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.moveApp,
    about("moveApp", REPLACES, { id: appIdInput, userId: z.string().describe(ADMIN_MCP_FIELDS.newOwner) }),
    adminTool(async ({ id, userId }) => withApp(id, async (app) => toolDone(await adminMoveApp(app.id, userId)))),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.revalidateApp,
    about("revalidateApp", READ_ONLY, { id: appIdInput }),
    adminTool(async ({ id }) =>
      withApp(id, async (app) => {
        const result = await adminRevalidateApp(app.id);
        return result ? toolValue(result) : toolProblem({ code: "app.notFound" });
      }),
    ),
  );
  registerNameTools(server);
  server.registerTool(
    ADMIN_MCP_TOOLS.searchDepends,
    about("searchDepends", READ_ONLY, { id: appIdInput, q: z.string().describe(MCP_FIELDS.dependsQuery) }),
    adminTool(async ({ id, q }) => withApp(id, async (app) => toolValue({ apps: await adminSearchDepends(app.id, q) }))),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.setDepends,
    about("setDepends", REPLACES, { id: appIdInput, depends: z.array(z.string()).describe(ADMIN_MCP_FIELDS.depends) }),
    adminTool(async ({ id, depends }) => withApp(id, async (app) => toolDone(await adminSetDepends(app.id, depends)))),
  );
}

function registerNameTools(server: McpServer): void {
  const aliasInput = z.string().describe(ADMIN_MCP_FIELDS.alias);
  server.registerTool(
    ADMIN_MCP_TOOLS.addAlias,
    about("addAlias", ADDS, { id: appIdInput, alias: aliasInput }),
    adminTool(async ({ id, alias }) => withApp(id, async (app) => toolDone(await adminAddAlias(app.id, alias)))),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.moveAlias,
    about("moveAlias", REPLACES, {
      id: appIdInput,
      alias: aliasInput,
      target: z.string().describe(ADMIN_MCP_FIELDS.aliasTarget),
    }),
    adminTool(async ({ id, alias, target }) =>
      withApp(id, async (app) => toolDone(await adminMoveAlias(app.id, alias, target))),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.removeAlias,
    about("removeAlias", REPLACES, { id: appIdInput, alias: aliasInput }),
    adminTool(async ({ id, alias }) =>
      withApp(id, async (app) =>
        (await adminRemoveAlias(app.id, alias)) ? toolValue({}) : toolProblem({ code: "alias.notFound" }),
      ),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.addOverride,
    about("addOverride", ADDS, { id: appIdInput, kind: nameKindInput, name: nameInput }),
    adminTool(async ({ id, kind, name }) => {
      const add = { dot: adminAddDotOverride, core: adminAddCoreOverride }[kind];
      return withApp(id, async (app) => toolDone(await add(app.id, name)));
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.removeOverride,
    about("removeOverride", REPLACES, { id: appIdInput, kind: nameKindInput, name: nameInput }),
    adminTool(async ({ id, kind, name }) => {
      const remove = { dot: adminRemoveDotOverride, core: adminRemoveCoreOverride }[kind];
      return withApp(id, async (app) =>
        (await remove(app.id, name.trim())) ? toolValue({}) : toolProblem({ code: `${kind}Override.notFound` }),
      );
    }),
  );
}

export function registerReleaseTools(server: McpServer): void {
  const target = { id: appIdInput, serial: serialInput };
  server.registerTool(
    ADMIN_MCP_TOOLS.getRelease,
    about("getRelease", READ_ONLY, target),
    adminTool(async ({ id, serial }) =>
      withRelease(id, serial, async (app, release) =>
        toolValue({
          appTitle: app.title,
          serial: release.serial,
          version: release.version,
          ...releaseTimes(release.releaseDate),
          changelog: release.changelog,
          deletedAt: release.deletedAt,
          path: `/${app.owner}/${releaseFileName(app.id, release.serial)}`,
          depends: dependsOf(release.depends),
        }),
      ),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.updateRelease,
    about("updateRelease", REPLACES, {
      ...target,
      version: z.string().optional().describe(ADMIN_MCP_FIELDS.version),
      releaseDate: z.string().optional().describe(ADMIN_MCP_FIELDS.releaseDate),
      changelog: z.string().nullable().optional().describe(ADMIN_MCP_FIELDS.changelog),
    }),
    adminTool(async ({ id, serial, version, releaseDate, changelog }) =>
      withRelease(id, serial, async (app, release) => {
        const checked = checkReleaseChanges({ version, releaseDate, changelog: orEmpty(changelog) });
        return checked.ok
          ? toolDone(await adminUpdateRelease(app.id, release.serial, checked.changes))
          : toolProblem(checked.error);
      }),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.deleteRelease,
    about("deleteRelease", REPLACES, target),
    adminTool(async ({ id, serial }) =>
      withRelease(id, serial, async (app, release) => {
        await adminDeleteRelease(app.id, release.serial);
        return toolValue({});
      }),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.restoreRelease,
    about("restoreRelease", ADDS_ONCE, target),
    adminTool(async ({ id, serial }) =>
      withRelease(id, serial, async (app, release) => {
        await adminRestoreRelease(app.id, release.serial);
        return toolValue({});
      }),
    ),
  );
}

export function registerUploadTools(server: McpServer, { user, grantId }: McpContext): void {
  const withLiveApp = (id: string, act: (appId: AppId) => Promise<CallToolResult>) =>
    withApp(id, async (app) => (app.deletedAt ? toolProblem({ code: "app.notFound" }) : act(app.id)));
  server.registerTool(
    ADMIN_MCP_TOOLS.uploadRelease,
    about("uploadRelease", PUBLISHES, {
      id: appIdInput,
      version: z.string().describe(ADMIN_MCP_FIELDS.newReleaseVersion),
      releaseDate: z.string().optional().describe(ADMIN_MCP_FIELDS.newReleaseDate),
      changelog: z.string().optional().describe(ADMIN_MCP_FIELDS.newReleaseChangelog),
    }),
    adminTool(async ({ id, version, releaseDate = "", changelog = "" }) =>
      withLiveApp(id, async (appId) => {
        const error = checkReleaseText(version, releaseDate, changelog);
        return error
          ? toolProblem(error)
          : uploadUrl(
              { forAdmin: true, userId: user.id, grantId, appId, kind: "release", slot: null, version, releaseDate, changelog },
              ADMIN_UPLOAD_FIELDS.release,
            );
      }),
    ),
  );
  const slotTarget = { id: appIdInput, slot: slotInput };
  server.registerTool(
    ADMIN_MCP_TOOLS.uploadScreenshot,
    about("uploadScreenshot", PUBLISHES, slotTarget),
    adminTool(async ({ id, slot }) =>
      withLiveApp(id, async (appId) => {
        const target = apiScreenshotParams({ id, slot: String(slot) });
        return "error" in target
          ? toolProblem(target.error)
          : uploadUrl(
              { forAdmin: true, userId: user.id, grantId, appId, kind: "screenshot", slot: target.slot },
              ADMIN_UPLOAD_FIELDS.screenshot,
            );
      }),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.deleteScreenshot,
    about("deleteScreenshot", REPLACES, slotTarget),
    adminTool(async ({ id, slot }) =>
      withLiveApp(id, async (appId) => {
        const target = apiScreenshotParams({ id, slot: String(slot) });
        return !("error" in target) && (await adminClearScreenshot(appId, target.slot))
          ? toolValue({})
          : toolProblem({ code: "screenshot.notFound" });
      }),
    ),
  );
}

async function upload(appId: AppId, ticket: UploadTicket, request: NextRequest): Promise<Response> {
  await requireAdmin();
  const file = await formFile((await apiForm(request)).get("file"));
  if (ticket.kind === "screenshot") {
    const checked = await checkScreenshot(file);
    if (!checked.ok) {
      return apiProblem(checked.error);
    }
    const { error } = await adminPutScreenshot(appId, ticket.slot, checked.shot);
    return error ? apiProblem(error) : apiJson(200, { slot: ticket.slot, width: checked.shot.width });
  }
  const checked = await checkAppUpload(appId, ticket, file);
  if (!checked.ok) {
    return apiProblem(checked.error);
  }
  const result = await adminUploadRelease(appId, checked.upload);
  return "error" in result
    ? apiProblem(result.error)
    : apiJson(201, { serial: result.serial, dotMoves: checked.upload.dotMoves, coreMoves: checked.upload.coreMoves });
}

// The caller runs this as the admin of the ticket.
export async function adminUpload(appId: AppId, ticket: UploadTicket, request: NextRequest): Promise<Response> {
  try {
    return await upload(appId, ticket, request);
  } catch (error) {
    const refusal = adminRefusal(error);
    if (!refusal) {
      throw error;
    }
    return refusal.code === "api.termsNotAccepted" ? apiError(403, refusal) : apiError(404, { code: "upload.badTicket" });
  }
}
