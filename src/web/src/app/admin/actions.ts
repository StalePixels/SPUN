"use server";

// Proxy misses server actions, so each one calls requireAdmin().

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  adminSearchDepends,
  adminSetDepends,
  adminAddAlias,
  adminAddCategory,
  adminAddCoreOverride,
  adminAddDotOverride,
  adminAddIpRule,
  adminAddReservedName,
  adminClearIpRefusal,
  adminClearScreenshot,
  adminCreateFeature,
  adminCreateMotd,
  adminCreateTerms,
  adminDeleteApp,
  adminDeleteCategory,
  adminDeleteFeature,
  adminDeleteTerms,
  adminDeleteRelease,
  adminDeleteUser,
  adminDisableUser,
  adminEnableUser,
  adminGetFeature,
  adminGetTerms,
  adminGetUser,
  adminMoveAlias,
  adminMoveApp,
  adminPublishMotd,
  adminPutScreenshot,
  adminRemoveAlias,
  adminRemoveCoreOverride,
  adminRemoveDotOverride,
  adminRemoveIpRule,
  adminRemoveReservedName,
  adminRenameUser,
  adminRestoreApp,
  adminRestoreCategory,
  adminRestoreRelease,
  adminRevalidateApp,
  adminSetAddressRule,
  adminSetAppLimit,
  adminUnpublishFeature,
  adminUnpublishMotd,
  adminUnpublishTerms,
  adminUpdateApp,
  adminUpdateCategory,
  adminUpdateFeature,
  adminUpdateMotd,
  adminUpdateTerms,
  adminUpdateRelease,
  adminUpdateUser,
  adminUploadRelease,
  requireAdmin,
  type CategoryFields,
  type FeatureFields,
  type TermsFields,
} from "@/lib/admin";
import { parseAddressLimit } from "@/lib/addresses";
import { parseAppId } from "@/lib/apps";
import { liveCategories } from "@/lib/categories";
import { clientIpFrom } from "@/lib/clientip";
import type { DependsApp } from "@/lib/depends";
import { appUploadLimit } from "@/lib/limits";
import { parseMinCore } from "@/lib/mincore";
import { checkMotd } from "@/lib/motd";
import { parseRuleAction } from "@/lib/networks";
import { parseNameKind } from "@/lib/reservednames";
import { checkUpload, formFile, uploadNames } from "@/lib/releases";
import { checkScreenshot } from "@/lib/screenshots";
import {
  dependsFromText,
  checkArticle,
  checkCategoryChoice,
  checkCategoryName,
  checkCategorySlug,
  checkChangelog,
  checkDescription,
  checkCategoryInstallDir,
  checkRequiredInstallDir,
  checkTags,
  checkPublishAt,
  checkReleaseDate,
  checkTermsText,
  checkTitle,
  checkUsernameInput,
  checkVersion,
  checkVisibility,
  lineFeeds,
  parseLimit,
  type LimitInput,
  parseSerial,
  parseUploadLimit,
  parseSlot,
  parseSpecificity,
} from "@/lib/rules";
import { DEFAULT_APP_LIMIT } from "@/lib/settings";
import type { Problem } from "@/lib/problems";
import type { AppRevalidation } from "@/lib/revalidate";
import type { FormState, UploadState } from "../actions";

export async function saveSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const limit = parseLimit(String(formData.get(DEFAULT_APP_LIMIT) ?? ""));
  if (!limit.ok) {
    return { error: limit.error };
  }
  await adminSetAppLimit(limit.limit);
  revalidatePath("/admin/settings");
  return { saved: true };
}

export async function saveUser(userId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const user = await adminGetUser(userId);
  if (!user) {
    return { error: { code: "user.notFound" } };
  }
  const limit =
    formData.get("ownLimit") === "on"
      ? parseLimit(String(formData.get("appLimit") ?? ""))
      : ({ ok: true, limit: null } as const);
  if (!limit.ok) {
    return { error: limit.error };
  }
  if (formData.get("ownLimit") === "on" && limit.limit === null) {
    return { error: { code: "limit.missing" } };
  }
  const uploadLimit =
    formData.get("ownUploadLimit") === "on"
      ? parseUploadLimit(String(formData.get("uploadLimitMb") ?? ""))
      : ({ ok: true, mb: null } as const);
  if (!uploadLimit.ok) {
    return { error: uploadLimit.error };
  }
  const requestLimit = ownRateLimit(formData, "ownRequestLimit", "requestsPerMinute", "requestLimit.missing");
  if (!requestLimit.ok) {
    return { error: requestLimit.error };
  }
  const uploadRate = ownRateLimit(formData, "ownUploadRate", "uploadsPerHour", "uploadRate.missing");
  if (!uploadRate.ok) {
    return { error: uploadRate.error };
  }
  const result = await adminUpdateUser(userId, {
    appLimit: limit.limit,
    uploadLimitMb: uploadLimit.mb,
    requestsPerMinute: requestLimit.limit,
    uploadsPerHour: uploadRate.limit,
    isAdmin: formData.get("isAdmin") === "on",
  });
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
  return { saved: true };
}

function ownRateLimit(
  formData: FormData,
  toggle: string,
  field: string,
  missing: "requestLimit.missing" | "uploadRate.missing",
): LimitInput {
  if (formData.get(toggle) !== "on") {
    return { ok: true, limit: null };
  }
  const parsed = parseLimit(String(formData.get(field) ?? ""));
  return parsed.ok && parsed.limit === null ? { ok: false, error: { code: missing } } : parsed;
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function appPath(appId: string, tab?: "depends" | "screenshots" | "details" | "names" | "owner"): string {
  return tab ? `/admin/apps/${appId}/${tab}` : `/admin/apps/${appId}`;
}

export async function saveAdminApp(rawId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const title = text(formData, "title");
  const description = lineFeeds(text(formData, "description"));
  const error = checkTitle(title) ?? checkDescription(description);
  if (error) {
    return { error };
  }
  const tags = checkTags(text(formData, "tags"));
  if (!tags.ok) {
    return { error: tags.error };
  }
  const dir = checkRequiredInstallDir(text(formData, "installDir"));
  if (!dir.ok) {
    return { error: dir.error };
  }
  const core = parseMinCore(text(formData, "minCore"));
  if (!core.ok) {
    return { error: core.error };
  }
  const values = formData
    .getAll("categories")
    .filter((value) => typeof value === "string")
    .map(Number);
  const choice = checkCategoryChoice(values, await liveCategories());
  if (!choice.ok) {
    return { error: choice.error };
  }
  const shown = checkVisibility(text(formData, "visibility"));
  if (!shown.ok) {
    return { error: shown.error };
  }
  const result = await adminUpdateApp(
    appId,
    { title, description, tags: tags.tags, installDir: dir.installDir, minCore: core.minCore, visibility: shown.visibility },
    choice.ids,
  );
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath(appPath(appId, "details"));
  return { saved: true };
}

export async function uploadAdminRelease(
  rawId: string,
  _prev: UploadState,
  formData: FormData,
): Promise<UploadState> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const checked = await checkUpload(
    text(formData, "version"),
    text(formData, "releaseDate"),
    text(formData, "changelog"),
    await formFile(formData.get("file")),
    await uploadNames(appId),
    await appUploadLimit(appId),
  );
  if (!checked.ok) {
    return { error: checked.error };
  }
  const result = await adminUploadRelease(appId, checked.upload);
  if ("error" in result) {
    return { error: result.error };
  }
  revalidatePath(appPath(appId));
  redirect(`${appPath(appId)}/releases/${result.serial}`);
}

export async function deleteAdminApp(rawId: string): Promise<void> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  if (!appId) {
    redirect("/admin/apps");
  }
  await adminDeleteApp(appId);
  revalidatePath(appPath(appId));
  redirect(appPath(appId));
}

export async function restoreAdminApp(rawId: string): Promise<void> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  if (!appId) {
    redirect("/admin/apps");
  }
  await adminRestoreApp(appId);
  revalidatePath(appPath(appId));
  redirect(appPath(appId));
}

export async function uploadAdminScreenshot(
  rawId: string,
  rawSlot: number,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  const slot = parseSlot(String(rawSlot));
  if (!appId || !slot) {
    return { error: { code: "app.notFound" } };
  }
  const checked = await checkScreenshot(await formFile(formData.get("file")));
  if (!checked.ok) {
    return { error: checked.error };
  }
  const result = await adminPutScreenshot(appId, slot, checked.shot);
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath(appPath(appId, "screenshots"));
  return {};
}

export async function clearAdminScreenshot(rawId: string, rawSlot: number): Promise<void> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  const slot = parseSlot(String(rawSlot));
  if (appId && slot) {
    await adminClearScreenshot(appId, slot);
    revalidatePath(appPath(appId, "screenshots"));
  }
}

export async function moveAdminApp(rawId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const result = await adminMoveApp(appId, text(formData, "userId"));
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath(appPath(appId, "owner"));
  return { saved: true };
}

export async function findAdminDepends(rawId: string, query: string): Promise<DependsApp[]> {
  const appId = parseAppId(rawId);
  if (!appId) {
    return [];
  }
  return adminSearchDepends(appId, query);
}

export async function saveAdminDepends(rawId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const { error } = await adminSetDepends(appId, dependsFromText(text(formData, "depends")));
  if (error) {
    return { error };
  }
  revalidatePath(appPath(appId, "depends"));
  return { saved: true };
}

export async function addAdminAlias(rawId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const { error } = await adminAddAlias(appId, text(formData, "alias"));
  if (error) {
    return { error };
  }
  revalidatePath(appPath(appId, "names"));
  return { saved: true };
}

export async function moveAdminAlias(
  rawId: string,
  alias: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const { error } = await adminMoveAlias(appId, alias, text(formData, "target"));
  if (error) {
    return { error };
  }
  revalidatePath(appPath(appId, "names"));
  return { saved: true };
}

export async function removeAdminAlias(rawId: string, alias: string): Promise<void> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  if (appId) {
    await adminRemoveAlias(appId, alias);
    revalidatePath(appPath(appId, "names"));
  }
}

export async function addAdminDotOverride(rawId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const { error } = await adminAddDotOverride(appId, text(formData, "name"));
  if (error) {
    return { error };
  }
  revalidatePath(appPath(appId, "names"));
  return { saved: true };
}

export async function removeAdminDotOverride(rawId: string, name: string): Promise<void> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  if (appId) {
    await adminRemoveDotOverride(appId, name);
    revalidatePath(appPath(appId, "names"));
  }
}

export async function addAdminCoreOverride(rawId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const { error } = await adminAddCoreOverride(appId, text(formData, "name"));
  if (error) {
    return { error };
  }
  revalidatePath(appPath(appId, "names"));
  return { saved: true };
}

export async function removeAdminCoreOverride(rawId: string, name: string): Promise<void> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  if (appId) {
    await adminRemoveCoreOverride(appId, name);
    revalidatePath(appPath(appId, "names"));
  }
}

export type RevalidateState = { error?: Problem; result?: AppRevalidation };

export async function revalidateAdminApp(rawId: string): Promise<RevalidateState> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  const result = appId ? await adminRevalidateApp(appId) : null;
  return result ? { result } : { error: { code: "app.notFound" } };
}

export async function saveAdminRelease(
  rawId: string,
  rawSerial: number,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  const serial = parseSerial(String(rawSerial));
  if (!appId || !serial) {
    return { error: { code: "app.notFound" } };
  }
  const version = text(formData, "version");
  const versionError = checkVersion(version);
  if (versionError) {
    return { error: versionError };
  }
  const date = checkReleaseDate(text(formData, "releaseDate"));
  if (!date.ok) {
    return { error: date.error };
  }
  const log = checkChangelog(text(formData, "changelog"));
  if (!log.ok) {
    return { error: log.error };
  }
  const result = await adminUpdateRelease(appId, serial, {
    version,
    releasedAt: date.releasedAt,
    changelog: log.changelog,
  });
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath(`${appPath(appId)}/releases/${serial}`);
  return { saved: true };
}

export async function deleteAdminRelease(rawId: string, rawSerial: number): Promise<void> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  const serial = parseSerial(String(rawSerial));
  if (!appId || !serial) {
    redirect("/admin/apps");
  }
  await adminDeleteRelease(appId, serial);
  revalidatePath(appPath(appId));
  redirect(`${appPath(appId)}/releases/${serial}`);
}

export async function restoreAdminRelease(rawId: string, rawSerial: number): Promise<void> {
  await requireAdmin();
  const appId = parseAppId(rawId);
  const serial = parseSerial(String(rawSerial));
  if (!appId || !serial) {
    redirect("/admin/apps");
  }
  await adminRestoreRelease(appId, serial);
  revalidatePath(appPath(appId));
  redirect(`${appPath(appId)}/releases/${serial}`);
}

function userPaths(userId: string): void {
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
}

export async function renameAdminUser(userId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const username = text(formData, "username");
  const error = checkUsernameInput(username);
  if (error) {
    return { error };
  }
  const result = await adminRenameUser(userId, username);
  if (result.error) {
    return { error: result.error };
  }
  userPaths(userId);
  return { saved: true };
}

export async function disableAdminUser(userId: string): Promise<FormState> {
  await requireAdmin();
  const result = await adminDisableUser(userId);
  if (result.error) {
    return { error: result.error };
  }
  userPaths(userId);
  return {};
}

export async function enableAdminUser(userId: string): Promise<FormState> {
  await requireAdmin();
  await adminEnableUser(userId);
  userPaths(userId);
  return {};
}

export async function deleteAdminUser(userId: string): Promise<FormState> {
  await requireAdmin();
  const result = await adminDeleteUser(userId);
  if (result.error) {
    return { error: result.error };
  }
  userPaths(userId);
  return {};
}

function categoryInput(formData: FormData): { fields: CategoryFields; error: Problem | null } {
  const slug = text(formData, "slug");
  const name = text(formData, "name");
  const parent = text(formData, "parent");
  const dir = checkCategoryInstallDir(text(formData, "installDir"), parent !== "");
  const specificity = parseSpecificity(text(formData, "specificity"));
  const fields = {
    slug,
    name,
    parentId: parent === "" ? null : Number(parent),
    installDir: dir.ok ? dir.installDir : "",
    specificity: specificity.ok ? specificity.specificity : 0,
  };
  const error =
    checkCategorySlug(slug) ??
    checkCategoryName(name) ??
    (dir.ok ? null : dir.error) ??
    (specificity.ok ? null : specificity.error);
  return { fields, error };
}

export async function addAdminCategory(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const { fields, error } = categoryInput(formData);
  if (error) {
    return { error };
  }
  const result = await adminAddCategory(fields);
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath("/admin/categories");
  return { saved: true };
}

export async function saveAdminCategory(id: number, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const { fields, error } = categoryInput(formData);
  if (error) {
    return { error };
  }
  const result = await adminUpdateCategory(id, fields);
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath("/admin/categories");
  return { saved: true };
}

export async function deleteAdminCategory(id: number): Promise<FormState> {
  await requireAdmin();
  const result = await adminDeleteCategory(id);
  revalidatePath("/admin/categories");
  return result;
}

export async function restoreAdminCategory(id: number): Promise<FormState> {
  await requireAdmin();
  const result = await adminRestoreCategory(id);
  revalidatePath("/admin/categories");
  return result;
}

const RESERVED_PATH = "/admin/reserved";

export async function addAdminReservedName(rawKind: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const kind = parseNameKind(rawKind);
  if (!kind) {
    notFound();
  }
  const { error } = await adminAddReservedName(kind, text(formData, "name"));
  if (error) {
    return { error };
  }
  revalidatePath(RESERVED_PATH);
  return { saved: true };
}

export async function removeAdminReservedName(rawKind: string, name: string): Promise<void> {
  await requireAdmin();
  const kind = parseNameKind(rawKind);
  if (kind) {
    await adminRemoveReservedName(kind, name);
    revalidatePath(RESERVED_PATH);
  }
}

const ADDRESSES_PATH = "/admin/addresses";

async function ownIp(): Promise<string> {
  return clientIpFrom((await headers()).get("x-forwarded-for"));
}

export async function addAdminIpRule(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const action = parseRuleAction(text(formData, "action"));
  if (!action) {
    notFound();
  }
  const { error } = await adminAddIpRule(await ownIp(), text(formData, "network"), action, text(formData, "note").trim());
  if (error) {
    return { error };
  }
  revalidatePath(ADDRESSES_PATH);
  return { saved: true };
}

export async function setAdminAddressRule(address: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const action = parseRuleAction(text(formData, "action"));
  if (!action) {
    notFound();
  }
  const { error } = await adminSetAddressRule(await ownIp(), address, action);
  if (error) {
    return { error };
  }
  revalidatePath(ADDRESSES_PATH);
  return {};
}

export async function removeAdminIpRule(id: number): Promise<FormState> {
  await requireAdmin();
  const { error } = await adminRemoveIpRule(await ownIp(), Number(id));
  if (error) {
    return { error };
  }
  revalidatePath(ADDRESSES_PATH);
  return {};
}

export async function clearAdminIpRefusal(address: string, rawLimit: string): Promise<void> {
  await requireAdmin();
  const limit = parseAddressLimit(rawLimit);
  if (limit) {
    await adminClearIpRefusal(address, limit);
    revalidatePath(ADDRESSES_PATH);
  }
}

const FEATURED_PATH = "/admin/featured";

// A published feature stays published on save; unpublish is its own action.
function featureFields(
  formData: FormData,
  stored: { published: boolean; publishAt: Date | null } | null,
): { error: Problem } | FeatureFields {
  const article = checkArticle(text(formData, "article"));
  if (!article.ok) {
    return { error: article.error };
  }
  const time = checkPublishAt(text(formData, "publishAt"), stored?.publishAt ?? null, new Date());
  if (!time.ok) {
    return { error: time.error };
  }
  const published = stored?.published === true || text(formData, "intent") === "publish";
  return { article: article.article, published, publishAt: time.publishAt ?? (published ? "now" : null) };
}

export async function createAdminFeature(rawAppId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const appId = parseAppId(rawAppId);
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const fields = featureFields(formData, null);
  if ("error" in fields) {
    return { error: fields.error };
  }
  const result = await adminCreateFeature(appId, fields);
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath(FEATURED_PATH);
  redirect(FEATURED_PATH);
}

export async function saveAdminFeature(id: number, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const feature = await adminGetFeature(id);
  if (!feature) {
    return { error: { code: "feature.notFound" } };
  }
  const fields = featureFields(formData, feature);
  if ("error" in fields) {
    return { error: fields.error };
  }
  const result = await adminUpdateFeature(id, fields);
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath(FEATURED_PATH);
  redirect(FEATURED_PATH);
}

export async function unpublishAdminFeature(id: number): Promise<FormState> {
  await requireAdmin();
  const result = await adminUnpublishFeature(id);
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath(FEATURED_PATH);
  redirect(FEATURED_PATH);
}

export async function deleteAdminFeature(id: number): Promise<FormState> {
  await requireAdmin();
  const result = await adminDeleteFeature(id);
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath(FEATURED_PATH);
  redirect(FEATURED_PATH);
}

const TERMS_PATH = "/admin/terms";

// As featureFields: a scheduled version stays published on save.
function termsFields(
  formData: FormData,
  stored: { published: boolean; publishAt: Date | null } | null,
): { error: Problem } | TermsFields {
  const checked = checkTermsText(text(formData, "text"));
  if (!checked.ok) {
    return { error: checked.error };
  }
  const time = checkPublishAt(text(formData, "publishAt"), stored?.publishAt ?? null, new Date());
  if (!time.ok) {
    return { error: time.error };
  }
  const published = stored?.published === true || text(formData, "intent") === "publish";
  return { text: checked.text, published, publishAt: time.publishAt ?? (published ? "now" : null) };
}

export async function createAdminTerms(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const fields = termsFields(formData, null);
  if ("error" in fields) {
    return { error: fields.error };
  }
  await adminCreateTerms(fields);
  revalidatePath(TERMS_PATH);
  redirect(TERMS_PATH);
}

export async function saveAdminTerms(id: number, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const version = await adminGetTerms(id);
  if (!version) {
    return { error: { code: "terms.notFound" } };
  }
  const fields = termsFields(formData, version);
  if ("error" in fields) {
    return { error: fields.error };
  }
  const result = await adminUpdateTerms(id, fields);
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath(TERMS_PATH);
  redirect(TERMS_PATH);
}

export async function unpublishAdminTerms(id: number): Promise<FormState> {
  await requireAdmin();
  const result = await adminUnpublishTerms(id);
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath(TERMS_PATH);
  redirect(TERMS_PATH);
}

export async function deleteAdminTerms(id: number): Promise<FormState> {
  await requireAdmin();
  const result = await adminDeleteTerms(id);
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath(TERMS_PATH);
  redirect(TERMS_PATH);
}

const MOTD_PATH = "/admin/motd";

export async function createAdminMotd(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const checked = checkMotd(text(formData, "text"));
  if (!checked.ok) {
    return { error: checked.error };
  }
  const id = await adminCreateMotd(checked.text);
  if (text(formData, "intent") === "publish") {
    const result = await adminPublishMotd(id, checked.text);
    if (result.error) {
      return { error: result.error };
    }
  }
  revalidatePath(MOTD_PATH);
  redirect(MOTD_PATH);
}

export async function saveAdminMotd(id: number, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const checked = checkMotd(text(formData, "text"));
  if (!checked.ok) {
    return { error: checked.error };
  }
  const save = text(formData, "intent") === "publish" ? adminPublishMotd : adminUpdateMotd;
  const result = await save(id, checked.text);
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath(MOTD_PATH);
  redirect(MOTD_PATH);
}

export async function unpublishAdminMotd(id: number): Promise<FormState> {
  await requireAdmin();
  const result = await adminUnpublishMotd(id);
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath(MOTD_PATH);
  redirect(MOTD_PATH);
}
