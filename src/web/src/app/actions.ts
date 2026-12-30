"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/auth";
import { addApp, deleteOwnApp, editApp, parseAppId, type AppFields } from "@/lib/apps";
import { searchOwnDepends, setOwnDepends, type DependsApp } from "@/lib/depends";
import { dependsFromText, lineFeeds, parseSerial, parseSlot, parseTermsId } from "@/lib/rules";
import { deleteOwnRelease, editChangelog, editReleaseDate, republishOwnRelease, uploadOwnRelease } from "@/lib/releases";
import { saveApp, unsaveApp } from "@/lib/saved";
import { clearOwnScreenshot, uploadOwnScreenshot } from "@/lib/screenshots";
import { requirePublisher, requireUser } from "@/lib/session";
import { acceptTerms } from "@/lib/terms";
import { chooseUsername as chooseOwnUsername } from "@/lib/usernames";
import type { Problem } from "@/lib/problems";

export type FormState = { error?: Problem; saved?: boolean };

export type UploadState = { error?: Problem };

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function appFields(formData: FormData): AppFields {
  return {
    title: text(formData, "title"),
    description: lineFeeds(text(formData, "description")),
    installDir: text(formData, "installDir"),
    minCore: text(formData, "minCore"),
    categories: formData
      .getAll("categories")
      .filter((value) => typeof value === "string")
      .map(Number),
    visibility: text(formData, "visibility"),
    tags: text(formData, "tags"),
  };
}

export async function logIn(): Promise<void> {
  await signIn("nbn", { redirectTo: "/" });
}

export async function logOut(): Promise<void> {
  await signOut({ redirectTo: "/" });
}

function acceptedTerms(formData: FormData): number | null {
  return formData.get("acceptTerms") === "on" ? parseTermsId(text(formData, "termsId")) : null;
}

export async function chooseUsername(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const error = await chooseOwnUsername(user, text(formData, "username"), acceptedTerms(formData));
  if (error) {
    if (error.code === "terms.notCurrent") {
      refresh();
    }
    return { error };
  }
  revalidatePath("/", "layout");
  redirect("/");
}

// Not requirePublisher(): it sends a user who has not accepted back to /terms.
export async function acceptCurrentTerms(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!user.username) {
    redirect("/username");
  }
  const error = await acceptTerms(user.id, parseTermsId(text(formData, "termsId")) ?? 0);
  if (error) {
    refresh();
    return { error };
  }
  revalidatePath("/", "layout");
  redirect("/");
}

export async function createApp(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePublisher();
  const result = await addApp(user.id, appFields(formData));
  if ("error" in result) {
    return { error: result.error };
  }
  redirect(`/publish/apps/${result.id}`);
}

export async function updateApp(
  rawId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const appId = parseAppId(rawId);
  const user = await requirePublisher();
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const { error } = await editApp(user.id, appId, async () => appFields(formData));
  if (error) {
    return { error };
  }
  revalidatePath(`/publish/apps/${appId}/details`);
  return { saved: true };
}

export async function uploadRelease(
  rawId: string,
  _prev: UploadState,
  formData: FormData,
): Promise<UploadState> {
  const appId = parseAppId(rawId);
  const user = await requirePublisher();
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const result = await uploadOwnRelease(user.id, appId, async () => formData);
  if ("error" in result) {
    return { error: result.error };
  }
  revalidatePath(`/publish/apps/${appId}`);
  redirect(`/publish/apps/${appId}/releases/${result.serial}`);
}

export async function findDepends(rawId: string, query: string): Promise<DependsApp[]> {
  const appId = parseAppId(rawId);
  const user = await requirePublisher();
  if (!appId) {
    return [];
  }
  const result = await searchOwnDepends(user.id, appId, query);
  return "error" in result ? [] : result.apps;
}

export async function saveDepends(rawId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const appId = parseAppId(rawId);
  const user = await requirePublisher();
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const { error } = await setOwnDepends(user.id, appId, async () => dependsFromText(text(formData, "depends")));
  if (error) {
    return { error };
  }
  revalidatePath(`/publish/apps/${appId}/depends`);
  return { saved: true };
}

export async function republishRelease(rawId: string, _prev: UploadState, formData: FormData): Promise<UploadState> {
  const appId = parseAppId(rawId);
  const user = await requirePublisher();
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const result = await republishOwnRelease(user.id, appId, async () => ({
    version: text(formData, "version"),
    changelog: text(formData, "changelog"),
  }));
  if ("error" in result) {
    return { error: result.error };
  }
  revalidatePath(`/publish/apps/${appId}`);
  redirect(`/publish/apps/${appId}/releases/${result.serial}`);
}

export async function removeApp(rawId: string): Promise<void> {
  const appId = parseAppId(rawId);
  const user = await requirePublisher();
  if (appId) {
    await deleteOwnApp(user, appId);
  }
  redirect("/publish");
}

export async function removeRelease(rawId: string, rawSerial: number): Promise<void> {
  const appId = parseAppId(rawId);
  const serial = parseSerial(String(rawSerial));
  const user = await requirePublisher();
  if (!appId || !serial) {
    redirect("/publish");
  }
  const { error } = await deleteOwnRelease(user, appId, serial);
  if (error?.code === "app.notFound") {
    redirect("/publish");
  }
  revalidatePath(`/publish/apps/${appId}`);
  redirect(`/publish/apps/${appId}/releases/${serial}`);
}

export async function saveReleaseDate(
  rawId: string,
  rawSerial: number,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const appId = parseAppId(rawId);
  const serial = parseSerial(String(rawSerial));
  const user = await requirePublisher();
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  if (!serial) {
    return { error: { code: "release.notFound" } };
  }
  const { error } = await editReleaseDate(user.id, appId, serial, async () => text(formData, "releaseDate"));
  if (error) {
    return { error };
  }
  revalidatePath(`/publish/apps/${appId}`, "layout");
  return { saved: true };
}

export async function saveChangelog(
  rawId: string,
  rawSerial: number,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const appId = parseAppId(rawId);
  const serial = parseSerial(String(rawSerial));
  const user = await requirePublisher();
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  if (!serial) {
    return { error: { code: "release.notFound" } };
  }
  const { error } = await editChangelog(user.id, appId, serial, async () => text(formData, "changelog"));
  if (error) {
    return { error };
  }
  revalidatePath(`/publish/apps/${appId}/releases/${serial}`);
  return { saved: true };
}

export async function uploadScreenshot(
  rawId: string,
  rawSlot: number,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const appId = parseAppId(rawId);
  const slot = parseSlot(String(rawSlot));
  const user = await requirePublisher();
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  if (!slot) {
    return { error: { code: "screenshot.notFound" } };
  }
  const result = await uploadOwnScreenshot(user, appId, slot, async () => formData);
  if ("error" in result) {
    return { error: result.error };
  }
  revalidatePath(`/publish/apps/${appId}/screenshots`);
  return {};
}

export async function removeScreenshot(rawId: string, rawSlot: number): Promise<void> {
  const appId = parseAppId(rawId);
  const slot = parseSlot(String(rawSlot));
  const user = await requirePublisher();
  if (appId && slot && !(await clearOwnScreenshot(user, appId, slot)).error) {
    revalidatePath(`/publish/apps/${appId}/screenshots`);
  }
}

// The wanted state, not a toggle, so a repeated submit changes nothing.
export async function setSaved(rawId: string, saved: boolean): Promise<void> {
  const appId = parseAppId(rawId);
  const user = await requirePublisher();
  if (appId) {
    await (saved ? saveApp(user.id, appId) : unsaveApp(user.id, appId));
  }
  refresh();
}
