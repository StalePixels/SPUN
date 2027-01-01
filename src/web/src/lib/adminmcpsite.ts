import "server-only";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import {
  adminAddCategory,
  adminAddReservedName,
  adminClientLogKeys,
  adminClientStats,
  adminCreateFeature,
  adminCreateMotd,
  adminCreateTerms,
  adminDeleteCategory,
  adminDeleteFeature,
  adminDeleteTerms,
  adminDownloads,
  adminFeatureApp,
  adminGetFeature,
  adminGetMotd,
  adminGetTerms,
  adminLastArticle,
  adminListCategories,
  adminListFeatures,
  adminListMotds,
  adminListReservedNames,
  adminListTerms,
  adminPublishMotd,
  adminRemoveReservedName,
  adminRestoreCategory,
  adminSearchApps,
  adminUnpublishFeature,
  adminUnpublishMotd,
  adminUnpublishTerms,
  adminUpdateCategory,
  adminUpdateFeature,
  adminUpdateMotd,
  adminUpdateTerms,
} from "./admin";
import { checkCategoryChanges, checkCategoryFields, checkFeatureFields, checkTermsFields } from "./adminfields";
import { ADMIN_MCP_FIELDS, ADMIN_MCP_TOOLS } from "./adminmcptext";
import { about, adminTool, PUBLISHES } from "./adminmcptool";
import { parseAppId } from "./apps";
import { parseStatsMeasure, parseStatsRange, pickStatsKey } from "./clientstats";
import { downloadsAnswer } from "./downloads";
import { ADDS, ADDS_ONCE, READ_ONLY, REPLACES, toolDone, toolProblem, toolValue } from "./mcphttp";
import { MCP_FIELDS } from "./mcptext";
import { checkMotd, motdState } from "./motd";
import { BUILT_IN_RESERVED, NAME_KINDS } from "./reservednames";
import { termsState } from "./rules";

type Category = Awaited<ReturnType<typeof adminListCategories>>[number];

async function withCategory(id: number, act: (category: Category) => Promise<CallToolResult>): Promise<CallToolResult> {
  const category = (await adminListCategories()).find((row) => row.id === id);
  return category ? act(category) : toolProblem({ code: "category.notFound" });
}

const numberText = (value: number | undefined) => (value === undefined ? undefined : String(value));

export function registerCategoryTools(server: McpServer): void {
  const idInput = z.number().int().describe(ADMIN_MCP_FIELDS.categoryId);
  const slug = z.string().describe(ADMIN_MCP_FIELDS.slug);
  const name = z.string().describe(ADMIN_MCP_FIELDS.categoryName);
  const optional = {
    parent: z.number().int().nullable().optional().describe(ADMIN_MCP_FIELDS.parent),
    installDir: z.string().optional().describe(ADMIN_MCP_FIELDS.categoryInstallDir),
    specificity: z.number().optional().describe(ADMIN_MCP_FIELDS.specificity),
  };
  server.registerTool(
    ADMIN_MCP_TOOLS.listCategories,
    about("listCategories", READ_ONLY, {}),
    adminTool(async () =>
      toolValue({
        categories: (await adminListCategories()).map((row) => ({
          id: row.id,
          parent: row.parentId,
          slug: row.slug,
          name: row.name,
          installDir: row.installDir,
          specificity: row.specificity,
          deletedAt: row.deletedAt,
        })),
      }),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.addCategory,
    about("addCategory", ADDS, { slug, name, ...optional }),
    adminTool(async ({ slug, name, parent = null, installDir = "", specificity = 0 }) => {
      const checked = checkCategoryFields({ slug, name, parentId: parent, installDir, specificity: String(specificity) });
      if (!checked.ok) {
        return toolProblem(checked.error);
      }
      const result = await adminAddCategory(checked.changes);
      return result.error ? toolProblem(result.error) : toolValue({ id: result.id });
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.updateCategory,
    about("updateCategory", REPLACES, { id: idInput, slug: slug.optional(), name: name.optional(), ...optional }),
    adminTool(async ({ id, slug, name, parent, installDir, specificity }) =>
      withCategory(id, async (stored) => {
        const input = { slug, name, parentId: parent, installDir, specificity: numberText(specificity) };
        const checked = checkCategoryChanges(input, stored);
        return checked.ok ? toolDone(await adminUpdateCategory(id, checked.changes)) : toolProblem(checked.error);
      }),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.deleteCategory,
    about("deleteCategory", REPLACES, { id: idInput }),
    adminTool(async ({ id }) => withCategory(id, async () => toolDone(await adminDeleteCategory(id)))),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.restoreCategory,
    about("restoreCategory", ADDS_ONCE, { id: idInput }),
    adminTool(async ({ id }) =>
      withCategory(id, async (stored) => toolDone(stored.deletedAt === null ? {} : await adminRestoreCategory(id))),
    ),
  );
}

export function registerReservedNameTools(server: McpServer): void {
  const target = {
    kind: z.enum(NAME_KINDS).describe(ADMIN_MCP_FIELDS.nameKind),
    name: z.string().describe(ADMIN_MCP_FIELDS.name),
  };
  server.registerTool(
    ADMIN_MCP_TOOLS.listReservedNames,
    about("listReservedNames", READ_ONLY, {}),
    adminTool(async () => toolValue({ builtIn: BUILT_IN_RESERVED, names: await adminListReservedNames() })),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.addReservedName,
    about("addReservedName", ADDS, target),
    adminTool(async ({ kind, name }) => toolDone(await adminAddReservedName(kind, name))),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.removeReservedName,
    about("removeReservedName", REPLACES, target),
    adminTool(async ({ kind, name }) =>
      (await adminRemoveReservedName(kind, name.trim()))
        ? toolValue({})
        : toolProblem({ code: "reservedName.notFound" }),
    ),
  );
}

const draftPublishAt = z.string().optional().describe(ADMIN_MCP_FIELDS.draftPublishAt);
const publishAtInput = z.string().nullable().optional().describe(ADMIN_MCP_FIELDS.publishAt);
const publishWhen = z.string().optional().describe(ADMIN_MCP_FIELDS.publishWhen);

export function registerFeatureTools(server: McpServer): void {
  const target = { id: z.number().int().describe(ADMIN_MCP_FIELDS.featureId) };
  const article = z.string().describe(ADMIN_MCP_FIELDS.article);
  const change = async (id: number, input: { article?: string; publishAt?: string; publish: boolean }) => {
    const stored = await adminGetFeature(id);
    if (!stored) {
      return toolProblem({ code: "feature.notFound" });
    }
    const checked = checkFeatureFields({ ...input, article: input.article }, stored, new Date());
    return checked.ok ? toolDone(await adminUpdateFeature(id, checked.changes)) : toolProblem(checked.error);
  };
  server.registerTool(
    ADMIN_MCP_TOOLS.listFeatures,
    about("listFeatures", READ_ONLY, {}),
    adminTool(async () => {
      const { rows, liveId } = await adminListFeatures();
      return toolValue({
        liveId,
        features: rows.map(({ id, appId, title, published, publishAt, appPublic }) => ({
          id,
          appId,
          title,
          published,
          publishAt,
          appPublic,
        })),
      });
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.getFeature,
    about("getFeature", READ_ONLY, target),
    adminTool(async ({ id }) => {
      const feature = await adminGetFeature(id);
      return feature ? toolValue(feature) : toolProblem({ code: "feature.notFound" });
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.searchFeatureApps,
    about("searchFeatureApps", READ_ONLY, { q: z.string().describe(MCP_FIELDS.dependsQuery) }),
    adminTool(async ({ q }) => toolValue({ apps: q.trim() === "" ? [] : await adminSearchApps(q) })),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.getLastArticle,
    about("getLastArticle", READ_ONLY, { id: z.string().describe(MCP_FIELDS.appId) }),
    adminTool(async ({ id }) => {
      const appId = parseAppId(id);
      const app = appId ? await adminFeatureApp(appId) : undefined;
      return app ? toolValue({ ...app, article: await adminLastArticle(app.id) }) : toolProblem({ code: "app.notFound" });
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.createFeature,
    about("createFeature", ADDS, {
      appId: z.string().describe(MCP_FIELDS.appId),
      article,
      publishAt: draftPublishAt,
    }),
    adminTool(async ({ appId, article, publishAt }) => {
      const app = parseAppId(appId);
      if (!app) {
        return toolProblem({ code: "app.notFound" });
      }
      const checked = checkFeatureFields({ article, publishAt, publish: false }, null, new Date());
      if (!checked.ok) {
        return toolProblem(checked.error);
      }
      const result = await adminCreateFeature(app, checked.changes);
      return result.error ? toolProblem(result.error) : toolValue({ id: result.id });
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.updateFeature,
    about("updateFeature", REPLACES, { ...target, article: article.optional(), publishAt: publishAtInput }),
    adminTool(async ({ id, article, publishAt }) =>
      change(id, { article, publishAt: publishAt === null ? "" : publishAt, publish: false }),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.publishFeature,
    about("publishFeature", PUBLISHES, { ...target, publishAt: publishWhen }),
    adminTool(async ({ id, publishAt }) => change(id, { publishAt, publish: true })),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.unpublishFeature,
    about("unpublishFeature", REPLACES, target),
    adminTool(async ({ id }) => toolDone(await adminUnpublishFeature(id))),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.deleteFeature,
    about("deleteFeature", REPLACES, target),
    adminTool(async ({ id }) => toolDone(await adminDeleteFeature(id))),
  );
}

export function registerTermsTools(server: McpServer): void {
  const target = { id: z.number().int().describe(ADMIN_MCP_FIELDS.termsId) };
  const text = z.string().describe(ADMIN_MCP_FIELDS.termsText);
  const change = async (id: number, input: { text?: string; publishAt?: string; publish: boolean }) => {
    const stored = await adminGetTerms(id);
    if (!stored) {
      return toolProblem({ code: "terms.notFound" });
    }
    const checked = checkTermsFields({ ...input, text: input.text }, stored, new Date());
    return checked.ok ? toolDone(await adminUpdateTerms(id, checked.changes)) : toolProblem(checked.error);
  };
  server.registerTool(
    ADMIN_MCP_TOOLS.listTerms,
    about("listTerms", READ_ONLY, {}),
    adminTool(async () => {
      const { rows, now, currentId } = await adminListTerms();
      return toolValue({
        currentId,
        terms: rows.map((row) => ({
          id: row.id,
          state: termsState(row, currentId, now),
          published: row.published,
          publishAt: row.publishAt,
        })),
      });
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.getTerms,
    about("getTerms", READ_ONLY, target),
    adminTool(async ({ id }) => {
      const version = await adminGetTerms(id);
      return version ? toolValue(version) : toolProblem({ code: "terms.notFound" });
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.createTerms,
    about("createTerms", ADDS, { text, publishAt: draftPublishAt }),
    adminTool(async ({ text, publishAt }) => {
      const checked = checkTermsFields({ text, publishAt, publish: false }, null, new Date());
      return checked.ok ? toolValue({ id: await adminCreateTerms(checked.changes) }) : toolProblem(checked.error);
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.updateTerms,
    about("updateTerms", REPLACES, { ...target, text: text.optional(), publishAt: publishAtInput }),
    adminTool(async ({ id, text, publishAt }) =>
      change(id, { text, publishAt: publishAt === null ? "" : publishAt, publish: false }),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.publishTerms,
    about("publishTerms", PUBLISHES, { ...target, publishAt: publishWhen }),
    adminTool(async ({ id, publishAt }) => change(id, { publishAt, publish: true })),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.unpublishTerms,
    about("unpublishTerms", REPLACES, target),
    adminTool(async ({ id }) => toolDone(await adminUnpublishTerms(id))),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.deleteTerms,
    about("deleteTerms", REPLACES, target),
    adminTool(async ({ id }) => toolDone(await adminDeleteTerms(id))),
  );
}

export function registerMotdTools(server: McpServer): void {
  const target = { id: z.number().int().describe(ADMIN_MCP_FIELDS.motdId) };
  const text = z.string().describe(ADMIN_MCP_FIELDS.motdText);
  server.registerTool(
    ADMIN_MCP_TOOLS.listMotds,
    about("listMotds", READ_ONLY, {}),
    adminTool(async () =>
      toolValue({
        motds: (await adminListMotds()).map((motd) => ({
          id: motd.id,
          serial: motd.serial,
          state: motdState(motd),
          published: motd.published,
          publishedAt: motd.publishedAt,
        })),
      }),
    ),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.getMotd,
    about("getMotd", READ_ONLY, target),
    adminTool(async ({ id }) => {
      const motd = await adminGetMotd(id);
      return motd ? toolValue(motd) : toolProblem({ code: "motd.notFound" });
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.createMotd,
    about("createMotd", ADDS, { text }),
    adminTool(async ({ text }) => {
      const checked = checkMotd(text);
      return checked.ok ? toolValue({ id: await adminCreateMotd(checked.text) }) : toolProblem(checked.error);
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.updateMotd,
    about("updateMotd", REPLACES, { ...target, text }),
    adminTool(async ({ id, text }) => {
      const checked = checkMotd(text);
      return checked.ok ? toolDone(await adminUpdateMotd(id, checked.text)) : toolProblem(checked.error);
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.publishMotd,
    about("publishMotd", REPLACES, target),
    adminTool(async ({ id }) => toolDone(await adminPublishMotd(id))),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.unpublishMotd,
    about("unpublishMotd", REPLACES, target),
    adminTool(async ({ id }) => toolDone(await adminUnpublishMotd(id))),
  );
}

export function registerStatsTools(server: McpServer): void {
  const range = z.number().optional().describe(ADMIN_MCP_FIELDS.statsRange);
  server.registerTool(
    ADMIN_MCP_TOOLS.getClientStats,
    about("getClientStats", READ_ONLY, {
      key: z.string().optional().describe(ADMIN_MCP_FIELDS.statsKey),
      measure: z.string().optional().describe(ADMIN_MCP_FIELDS.statsMeasure),
      range,
    }),
    adminTool(async (input) => {
      const keys = await adminClientLogKeys();
      const key = pickStatsKey(input.key, keys);
      const measure = parseStatsMeasure(input.measure);
      const range = parseStatsRange(String(input.range));
      const stats = key === null ? null : await adminClientStats(key, measure, range);
      return toolValue({
        keys,
        key,
        measure,
        range,
        days: stats?.points.map((point) => point.day) ?? [],
        values:
          stats?.values.map((value, i) => ({
            value,
            total: stats.totals[i],
            counts: stats.points.map((point) => point.counts[i]),
          })) ?? [],
      });
    }),
  );
  server.registerTool(
    ADMIN_MCP_TOOLS.getDownloads,
    about("getDownloads", READ_ONLY, { app: z.string().optional().describe(ADMIN_MCP_FIELDS.downloadsApp), range }),
    adminTool(async ({ app, range }) => {
      const view = await adminDownloads(app ?? "", parseStatsRange(String(range)));
      return view ? toolValue(downloadsAnswer(view)) : toolProblem({ code: "app.notFound" });
    }),
  );
}
