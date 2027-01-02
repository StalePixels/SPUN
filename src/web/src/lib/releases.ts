import "server-only";
import { and, asc, desc, eq, gt, isNull, lt, max } from "drizzle-orm";
import { headers } from "next/headers";
import { appDepends, apps, coreOverrides, dotOverrides, releases, reservedNames, users } from "@/db/schema";
import { ownedApp, type AppBinStore, type AppId } from "./apps";
import { clientIpFrom } from "./clientip";
import { db } from "./db";
import { checkCoreMoves, coreMoves, type CoreMove } from "./cores";
import { checkDotMoves, dotMoves, type DotMove } from "./dotcommands";
import { installDirEmpty } from "./installdir";
import { addressDeps } from "./iprules";
import type { Problem } from "./problems";
import type { NameLists } from "./reservednames";
import { utcNow } from "./released";
import {
  checkChangelog,
  checkReleaseDate,
  checkVersion,
  checkVersionUnused,
  isoDay,
  releaseFileName,
  releaseTimes,
  SERIAL_MAX,
} from "./rules";
import { binScreenshots, unbinScreenshots } from "./screenshots";
import { apiLimits, userLimit } from "./apigate";
import { appUploadLimit, uploadLimit } from "./limits";
import { countHit } from "./redis";
import { binRelease, readRelease, releasePath, removeFile, unbinRelease, writeRelease } from "./storage";
import { checkUploadRate } from "./uploadlimit";
import { fieldChanges } from "./notices";
import { notify, releaseSnapshot } from "./notify";
import { checkZip } from "./zip";

export type Upload = {
  version: string;
  // null: now.
  releasedAt: Date | null;
  changelog: string | null;
  data: Buffer;
  files: string[];
  dotMoves: DotMove[];
  coreMoves: CoreMove[];
};

export type UploadFile = { name: string; data: Buffer };

export type OwnReleaseView = {
  appTitle: string;
  serial: number;
  version: string;
  releaseDate: string;
  releasedAt: string;
  changelog: string | null;
  deletedDay: string | null;
  path: string;
  files: string[] | null;
  dotMoves: DotMove[];
  coreMoves: CoreMove[];
  depends: string[];
};

export type UploadNames = { reserved: NameLists; overrides: NameLists };

export type UploadCheck = { ok: true; upload: Upload } | { ok: false; error: Problem };

export async function checkUpload(
  version: string,
  releaseDate: string,
  changelog: string,
  file: UploadFile | null,
  names: UploadNames,
  maxBytes: number,
): Promise<UploadCheck> {
  const versionError = checkVersion(version);
  if (versionError) {
    return { ok: false, error: versionError };
  }
  const date = checkReleaseDate(releaseDate);
  if (!date.ok) {
    return { ok: false, error: date.error };
  }
  const log = checkChangelog(changelog);
  if (!log.ok) {
    return { ok: false, error: log.error };
  }
  if (!file || file.data.length === 0) {
    return { ok: false, error: { code: "file.missing" } };
  }
  if (file.data.length > maxBytes) {
    return { ok: false, error: { code: "file.tooLarge", max: maxBytes } };
  }
  const zip = await checkZip(file.data, maxBytes);
  if (!zip.ok) {
    return { ok: false, error: zip.error };
  }
  const moves = dotMoves(zip.entries);
  const clash = checkDotMoves(moves, names.reserved.dot, names.overrides.dot);
  if (clash) {
    return { ok: false, error: clash };
  }
  const cores = coreMoves(zip.entries);
  const coreClash = checkCoreMoves(cores, names.reserved.core, names.overrides.core);
  if (coreClash) {
    return { ok: false, error: coreClash };
  }
  if (installDirEmpty(zip.entries, moves, cores)) {
    return { ok: false, error: { code: "file.installEmpty" } };
  }
  return {
    ok: true,
    upload: {
      version,
      releasedAt: date.releasedAt,
      changelog: log.changelog,
      data: file.data,
      files: zip.entries,
      dotMoves: moves,
      coreMoves: cores,
    },
  };
}

export async function reservedNameTable(): Promise<NameLists> {
  const rows = await db()
    .select({ kind: reservedNames.kind, name: reservedNames.name })
    .from(reservedNames)
    .orderBy(asc(reservedNames.name));
  return {
    dot: rows.filter((row) => row.kind === "dot").map((row) => row.name),
    core: rows.filter((row) => row.kind === "core").map((row) => row.name),
  };
}

export async function uploadNames(appId: AppId): Promise<UploadNames> {
  const dot = await db().select({ name: dotOverrides.name }).from(dotOverrides).where(eq(dotOverrides.appId, appId));
  const core = await db()
    .select({ name: coreOverrides.name })
    .from(coreOverrides)
    .where(eq(coreOverrides.appId, appId));
  return {
    reserved: await reservedNameTable(),
    overrides: { dot: dot.map((row) => row.name), core: core.map((row) => row.name) },
  };
}

// An admin's upload to any user's app. The zip limit is the owner's.
export async function checkAppUpload(
  appId: AppId,
  text: { version: string; releaseDate: string; changelog: string },
  file: UploadFile | null,
): Promise<UploadCheck> {
  return checkUpload(
    text.version,
    text.releaseDate,
    text.changelog,
    file,
    await uploadNames(appId),
    await appUploadLimit(appId),
  );
}

export async function uploadRate(userId: string): Promise<Problem | null> {
  const [row] = await db().select({ perHour: users.uploadsPerHour }).from(users).where(eq(users.id, userId));
  const ip = clientIpFrom((await headers()).get("x-forwarded-for"));
  const limit = await userLimit(addressDeps, ip, row?.perHour ?? null, apiLimits().uploadsPerHour);
  return limit === null
    ? null
    : checkUploadRate({ nowMs: () => Date.now(), count: countHit }, userId, limit);
}

export async function formFile(value: FormDataEntryValue | null): Promise<UploadFile | null> {
  return value instanceof File ? { name: value.name, data: Buffer.from(await value.arrayBuffer()) } : null;
}

export function formText(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

// The form comes through a callback so an upload to someone else's app is never read.
export async function uploadOwnRelease(
  userId: string,
  appId: AppId,
  readForm: () => Promise<FormData>,
): Promise<{ error: Problem } | { serial: number; dotMoves: DotMove[]; coreMoves: CoreMove[] }> {
  if (!(await ownedApp(userId, appId))) {
    return { error: { code: "app.notFound" } };
  }
  const limited = await uploadRate(userId);
  if (limited) {
    return { error: limited };
  }
  const form = await readForm();
  const checked = await checkUpload(
    formText(form, "version"),
    formText(form, "releaseDate"),
    formText(form, "changelog"),
    await formFile(form.get("file")),
    await uploadNames(appId),
    await uploadLimit(userId),
  );
  if (!checked.ok) {
    return { error: checked.error };
  }
  const result = await addRelease(appId, userId, checked.upload);
  if ("error" in result) {
    return result;
  }
  notifyRelease(userId, appId, result.serial, checked.upload);
  return { serial: result.serial, dotMoves: checked.upload.dotMoves, coreMoves: checked.upload.coreMoves };
}

// A new release from the zip of the latest live release, dated now, so
// addRelease refuses it while a release waits. It is checked as an upload is.
export async function republishOwnRelease(
  userId: string,
  appId: AppId,
  readFields: () => Promise<{ version: string; changelog: string }>,
): Promise<{ error: Problem } | { serial: number; dotMoves: DotMove[]; coreMoves: CoreMove[] }> {
  if (!(await ownedApp(userId, appId))) {
    return { error: { code: "app.notFound" } };
  }
  const limited = await uploadRate(userId);
  if (limited) {
    return { error: limited };
  }
  const [latest] = await db()
    .select({ serial: releases.serial, username: users.username })
    .from(releases)
    .innerJoin(apps, eq(apps.id, releases.appId))
    .innerJoin(users, eq(users.id, apps.userId))
    .where(and(eq(releases.appId, appId), isNull(releases.deletedAt)))
    .orderBy(desc(releases.serial))
    .limit(1);
  const data = latest?.username ? await readRelease(releasePath(latest.username, appId, latest.serial)) : null;
  if (!data) {
    return { error: { code: "release.notFound" } };
  }
  const fields = await readFields();
  const checked = await checkUpload(
    fields.version,
    "",
    fields.changelog,
    { name: releaseFileName(appId, latest.serial), data },
    await uploadNames(appId),
    await uploadLimit(userId),
  );
  if (!checked.ok) {
    return { error: checked.error };
  }
  const result = await addRelease(appId, userId, checked.upload);
  if ("error" in result) {
    return result;
  }
  notifyRelease(userId, appId, result.serial, checked.upload);
  return { serial: result.serial, dotMoves: checked.upload.dotMoves, coreMoves: checked.upload.coreMoves };
}

export function notifyRelease(actorId: string, appId: AppId, serial: number, upload: Upload): void {
  notify({
    kind: "releaseUploaded",
    actorId,
    appId,
    serial,
    version: upload.version,
    releasedAt: upload.releasedAt ?? new Date(),
    changelog: upload.changelog,
    files: upload.files,
    dotMoves: upload.dotMoves,
    coreMoves: upload.coreMoves,
  });
}

export async function notifyReleaseEdit(
  actorId: string,
  appId: AppId,
  serial: number,
  before: Record<string, string>,
): Promise<void> {
  const after = await releaseSnapshot(appId, serial);
  const changes = fieldChanges(before, after);
  if (changes.length > 0) {
    notify({ kind: "releaseEdited", actorId, appId, serial, version: after.Version, changes });
  }
}

// ownerId null is the admin upload: any owner. The file goes under the owner's username.
export async function addRelease(
  appId: AppId,
  ownerId: string | null,
  upload: Upload,
): Promise<{ error: Problem } | { serial: number }> {
  return db().transaction(async (tx): Promise<{ error: Problem } | { serial: number }> => {
    const [app] = await tx
      .select({ username: users.username })
      .from(apps)
      .innerJoin(users, eq(users.id, apps.userId))
      .where(
        and(
          eq(apps.id, appId),
          isNull(apps.deletedAt),
          ownerId === null ? undefined : eq(apps.userId, ownerId),
        ),
      )
      .for("update");
    if (!app) {
      return { error: { code: "app.notFound" } };
    }
    if (!app.username) {
      throw new Error(`The owner of app ${appId} has no username.`);
    }
    const existing = await tx
      .select({ version: releases.version })
      .from(releases)
      .where(eq(releases.appId, appId));
    const taken = checkVersionUnused(upload.version, existing.map((row) => row.version));
    if (taken) {
      return { error: taken };
    }
    const waiting = await waitsLonger(tx, appId, upload.releasedAt);
    if (waiting) {
      return { error: waiting };
    }
    const [last] = await tx
      .select({ serial: max(releases.serial) })
      .from(releases)
      .where(eq(releases.appId, appId));
    const serial = (last?.serial ?? 0) + 1;
    if (serial > SERIAL_MAX) {
      return { error: { code: "app.releasesFull", max: SERIAL_MAX } };
    }
    const depends = await tx
      .select({ id: appDepends.dependsOn })
      .from(appDepends)
      .where(eq(appDepends.appId, appId))
      .orderBy(asc(appDepends.dependsOn));
    const filePath = releasePath(app.username, appId, serial);
    await writeRelease(filePath, upload.data);
    try {
      await tx.insert(releases).values({
        appId,
        serial,
        version: upload.version,
        releaseDate: upload.releasedAt ?? utcNow,
        changelog: upload.changelog,
        depends: depends.map((row) => row.id).join(" "),
        dependsCount: depends.length,
      });
    } catch (err) {
      await removeFile(filePath);
      throw err;
    }
    return { serial };
  });
}

async function ownRelease(
  userId: string,
  appId: AppId,
  serial: number,
): Promise<{ error: Problem } | { app: typeof apps.$inferSelect; release: typeof releases.$inferSelect }> {
  const app = await ownedApp(userId, appId);
  if (!app) {
    return { error: { code: "app.notFound" } };
  }
  const [release] = await db()
    .select()
    .from(releases)
    .where(and(eq(releases.appId, appId), eq(releases.serial, serial)));
  return release ? { app, release } : { error: { code: "release.notFound" } };
}

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];

// SPUN offers the highest serial that is out, so a release that waits would never be offered after one with a
// higher serial. releasedAt null: now. before: the serial that is to come out, or left out for a new one.
async function waitsLonger(tx: Tx, appId: AppId, releasedAt: Date | null, before?: number): Promise<Problem | null> {
  const [waiting] = await tx
    .select({ version: releases.version })
    .from(releases)
    .where(
      and(
        eq(releases.appId, appId),
        isNull(releases.deletedAt),
        gt(releases.releaseDate, utcNow),
        releasedAt === null ? undefined : gt(releases.releaseDate, releasedAt),
        before === undefined ? undefined : lt(releases.serial, before),
      ),
    )
    .orderBy(desc(releases.releaseDate))
    .limit(1);
  return waiting ? { code: "release.waiting", names: [waiting.version] } : null;
}

// Only until the release is out. The lock is the one of addRelease, so no release comes in between.
export async function editReleaseDate(
  userId: string,
  appId: AppId,
  serial: number,
  readDate: () => Promise<string>,
): Promise<{ error?: Problem }> {
  const found = await ownRelease(userId, appId, serial);
  if ("error" in found) {
    return { error: found.error };
  }
  if (found.release.deletedAt) {
    return { error: { code: "release.notFound" } };
  }
  const date = checkReleaseDate(await readDate());
  if (!date.ok) {
    return { error: date.error };
  }
  const { releasedAt } = date;
  const before = await releaseSnapshot(appId, serial);
  const error = await db().transaction(async (tx): Promise<Problem | null> => {
    await tx.select({ id: apps.id }).from(apps).where(eq(apps.id, appId)).for("update");
    const waits = and(
      eq(releases.appId, appId),
      eq(releases.serial, serial),
      isNull(releases.deletedAt),
      gt(releases.releaseDate, utcNow),
    );
    if ((await tx.select({ serial: releases.serial }).from(releases).where(waits)).length === 0) {
      return { code: "release.isOut" };
    }
    const waiting = await waitsLonger(tx, appId, releasedAt, serial);
    if (waiting) {
      return waiting;
    }
    const [newer] = await tx
      .select({ version: releases.version })
      .from(releases)
      .where(
        and(
          eq(releases.appId, appId),
          isNull(releases.deletedAt),
          gt(releases.serial, serial),
          lt(releases.releaseDate, releasedAt ?? utcNow),
        ),
      )
      .orderBy(asc(releases.releaseDate))
      .limit(1);
    if (newer) {
      return { code: "release.newerFirst", names: [newer.version] };
    }
    await tx.update(releases).set({ releaseDate: releasedAt ?? utcNow }).where(waits);
    return null;
  });
  if (error) {
    return { error };
  }
  await notifyReleaseEdit(userId, appId, serial, before);
  return {};
}

export async function editChangelog(
  userId: string,
  appId: AppId,
  serial: number,
  readChangelog: () => Promise<string>,
): Promise<{ error?: Problem }> {
  const found = await ownRelease(userId, appId, serial);
  if ("error" in found) {
    return { error: found.error };
  }
  if (found.release.deletedAt) {
    return { error: { code: "release.notFound" } };
  }
  const log = checkChangelog(await readChangelog());
  if (!log.ok) {
    return { error: log.error };
  }
  const before = await releaseSnapshot(appId, serial);
  await db()
    .update(releases)
    .set({ changelog: log.changelog })
    .where(and(eq(releases.appId, appId), eq(releases.serial, serial), isNull(releases.deletedAt)));
  await notifyReleaseEdit(userId, appId, serial, before);
  return {};
}

export async function deleteOwnRelease(
  user: { id: string; username: string },
  appId: AppId,
  serial: number,
): Promise<{ error?: Problem }> {
  const found = await ownRelease(user.id, appId, serial);
  if ("error" in found) {
    return { error: found.error };
  }
  if (found.release.deletedAt) {
    return { error: { code: "release.notFound" } };
  }
  // Mark first: a failed move then leaves a stray file, not a release without one.
  await db()
    .update(releases)
    .set({ deletedAt: new Date() })
    .where(and(eq(releases.appId, appId), eq(releases.serial, serial)));
  await binRelease(user.username, appId, serial);
  notify({ kind: "releaseDeleted", actorId: user.id, appId, serial, version: found.release.version });
  return {};
}

export async function ownReleaseView(
  user: { id: string; username: string },
  appId: AppId,
  serial: number,
): Promise<{ error: Problem } | { value: OwnReleaseView }> {
  const found = await ownRelease(user.id, appId, serial);
  if ("error" in found) {
    return { error: found.error };
  }
  const { app, release } = found;
  const data = release.deletedAt ? null : await readRelease(releasePath(user.username, appId, serial));
  const zip = data ? await checkZip(data, await uploadLimit(user.id)) : null;
  return {
    value: {
      appTitle: app.title,
      serial,
      version: release.version,
      ...releaseTimes(release.releaseDate),
      changelog: release.changelog,
      deletedDay: release.deletedAt ? isoDay(release.deletedAt) : null,
      path: `/${user.username}/${releaseFileName(appId, serial)}`,
      files: zip?.ok ? zip.entries : null,
      dotMoves: zip?.ok ? dotMoves(zip.entries) : [],
      coreMoves: zip?.ok ? coreMoves(zip.entries) : [],
      depends: dependsOf(release.depends),
    },
  };
}

export function dependsOf(text: string): string[] {
  return text === "" ? [] : text.split(" ");
}

export function appBinStore(username: string): AppBinStore {
  return {
    async markDeleted(id) {
      await db().update(apps).set({ deletedAt: new Date() }).where(eq(apps.id, id));
    },
    async clearDeleted(id) {
      await db().update(apps).set({ deletedAt: null }).where(eq(apps.id, id));
    },
    async liveSerials(id) {
      const rows = await db()
        .select({ serial: releases.serial })
        .from(releases)
        .where(and(eq(releases.appId, id), isNull(releases.deletedAt)));
      return rows.map((row) => row.serial);
    },
    async binRelease(id, serial) {
      await binRelease(username, id, serial);
    },
    async unbinRelease(id, serial) {
      await unbinRelease(username, id, serial);
    },
    async binScreenshots(id) {
      await binScreenshots(username, id);
    },
    async unbinScreenshots(id) {
      await unbinScreenshots(username, id);
    },
  };
}
