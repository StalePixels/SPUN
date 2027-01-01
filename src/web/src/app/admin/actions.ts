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
} from "@/lib/admin";
import {
  checkAppChanges,
  checkCategoryFields,
  checkFeatureFields,
  checkReleaseChanges,
  checkTermsFields,
  checkUserLimits,
  type CategoryInput,
  type PublicationInput,
} from "@/lib/adminfields";
import { parseAddressLimit } from "@/lib/addresses";
import { parseAppId } from "@/lib/apps";
import { liveCategories } from "@/lib/categories";
import { clientIpFrom } from "@/lib/clientip";
import type { DependsApp } from "@/lib/depends";
import { checkMotd } from "@/lib/motd";
import { parseRuleAction } from "@/lib/networks";
import { parseNameKind } from "@/lib/reservednames";
import { checkAppUpload, formFile } from "@/lib/releases";
import { checkScreenshot } from "@/lib/screenshots";
import {
  dependsFromText,
  checkUsernameInput,
  parseLimit,
  parseSerial,
  parseSlot,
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
  const own = (toggle: string, field: string) => (formData.get(toggle) === "on" ? text(formData, field) : null);
  const checked = checkUserLimits({
    appLimit: own("ownLimit", "appLimit"),
    uploadLimitMb: own("ownUploadLimit", "uploadLimitMb"),
    requestsPerMinute: own("ownRequestLimit", "requestsPerMinute"),
    uploadsPerHour: own("ownUploadRate", "uploadsPerHour"),
  });
  if (!checked.ok) {
    return { error: checked.error };
  }
  const result = await adminUpdateUser(userId, { ...checked.changes, isAdmin: formData.get("isAdmin") === "on" });
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
  return { saved: true };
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
  const categories = formData
    .getAll("categories")
    .filter((value) => typeof value === "string")
    .map(Number);
  const checked = checkAppChanges(
    {
      title: text(formData, "title"),
      description: text(formData, "description"),
      tags: text(formData, "tags"),
      installDir: text(formData, "installDir"),
      minCore: text(formData, "minCore"),
      categories,
      visibility: text(formData, "visibility"),
    },
    await liveCategories(),
  );
  if (!checked.ok) {
    return { error: checked.error };
  }
  const result = await adminUpdateApp(appId, checked.changes, checked.categoryIds);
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
  const checked = await checkAppUpload(
    appId,
    {
      version: text(formData, "version"),
      releaseDate: text(formData, "releaseDate"),
      changelog: text(formData, "changelog"),
    },
    await formFile(formData.get("file")),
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
  const checked = checkReleaseChanges({
    version: text(formData, "version"),
    releaseDate: text(formData, "releaseDate"),
    changelog: text(formData, "changelog"),
  });
  if (!checked.ok) {
    return { error: checked.error };
  }
  const result = await adminUpdateRelease(appId, serial, checked.changes);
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
  const result = await adminEnableUser(userId);
  if (result.error) {
    return { error: result.error };
  }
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

function categoryInput(formData: FormData): CategoryInput {
  const parent = text(formData, "parent");
  return {
    slug: text(formData, "slug"),
    name: text(formData, "name"),
    parentId: parent === "" ? null : Number(parent),
    installDir: text(formData, "installDir"),
    specificity: text(formData, "specificity"),
  };
}

export async function addAdminCategory(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const checked = checkCategoryFields(categoryInput(formData));
  if (!checked.ok) {
    return { error: checked.error };
  }
  const result = await adminAddCategory(checked.changes);
  if (result.error) {
    return { error: result.error };
  }
  revalidatePath("/admin/categories");
  return { saved: true };
}

export async function saveAdminCategory(id: number, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const checked = checkCategoryFields(categoryInput(formData));
  if (!checked.ok) {
    return { error: checked.error };
  }
  const result = await adminUpdateCategory(id, checked.changes);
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
  // A rule that another page removed already is gone, as asked.
  if (error && error.code !== "addressRule.notFound") {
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

// A published one stays published on save; unpublish is its own action.
function publicationInput(formData: FormData): PublicationInput {
  return { publishAt: text(formData, "publishAt"), publish: text(formData, "intent") === "publish" };
}

export async function createAdminFeature(rawAppId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const appId = parseAppId(rawAppId);
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const checked = checkFeatureFields(
    { article: text(formData, "article"), ...publicationInput(formData) },
    null,
    new Date(),
  );
  if (!checked.ok) {
    return { error: checked.error };
  }
  const result = await adminCreateFeature(appId, checked.changes);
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
  const checked = checkFeatureFields(
    { article: text(formData, "article"), ...publicationInput(formData) },
    feature,
    new Date(),
  );
  if (!checked.ok) {
    return { error: checked.error };
  }
  const result = await adminUpdateFeature(id, checked.changes);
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

export async function createAdminTerms(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const checked = checkTermsFields({ text: text(formData, "text"), ...publicationInput(formData) }, null, new Date());
  if (!checked.ok) {
    return { error: checked.error };
  }
  await adminCreateTerms(checked.changes);
  revalidatePath(TERMS_PATH);
  redirect(TERMS_PATH);
}

export async function saveAdminTerms(id: number, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const version = await adminGetTerms(id);
  if (!version) {
    return { error: { code: "terms.notFound" } };
  }
  const checked = checkTermsFields({ text: text(formData, "text"), ...publicationInput(formData) }, version, new Date());
  if (!checked.ok) {
    return { error: checked.error };
  }
  const result = await adminUpdateTerms(id, checked.changes);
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
