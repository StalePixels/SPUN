import "server-only";
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { apps, downloadDays, releases } from "@/db/schema";
import { parseAppId, type AppId } from "./apps";
import { ownAppRows } from "./catalogue";
import { shapeStats, statsDays, type StatsRange, type StatsSeries } from "./clientstats";
import { db } from "./db";

const downloaded = sql<number>`sum(${downloadDays.downloads})`.mapWith(Number);

// The values are app ids. With no user, every app counts, deleted ones too.
export async function downloadsByApp(userId: string | null, range: StatsRange): Promise<StatsSeries> {
  const days = statsDays(range, new Date());
  const rows = await db()
    .select({ day: downloadDays.day, value: downloadDays.appId, n: downloaded })
    .from(downloadDays)
    .innerJoin(apps, eq(apps.id, downloadDays.appId))
    .where(
      and(
        gte(downloadDays.day, days[0]),
        userId === null ? undefined : and(eq(apps.userId, userId), isNull(apps.deletedAt)),
      ),
    )
    .groupBy(downloadDays.day, downloadDays.appId);
  return shapeStats(rows, days);
}

// The values are versions; an app uses each one only once.
export async function downloadsByVersion(appId: AppId, range: StatsRange): Promise<StatsSeries> {
  const days = statsDays(range, new Date());
  const rows = await db()
    .select({ day: downloadDays.day, value: releases.version, n: downloaded })
    .from(downloadDays)
    .innerJoin(releases, and(eq(releases.appId, downloadDays.appId), eq(releases.serial, downloadDays.serial)))
    .where(and(eq(downloadDays.appId, appId), gte(downloadDays.day, days[0])))
    .groupBy(downloadDays.day, releases.version);
  return shapeStats(rows, days);
}

export type DownloadApp = { id: AppId; title: string };
export type DownloadView = { apps: DownloadApp[]; app: AppId | null; range: StatsRange; stats: StatsSeries };

// No app name means all the user's apps, by app; one app is by version. Null: not an app of the user.
export async function ownDownloads(userId: string, name: string, range: StatsRange): Promise<DownloadView | null> {
  const own = await ownAppRows(userId);
  if (name === "") {
    return { apps: own, app: null, range, stats: await downloadsByApp(userId, range) };
  }
  const id = parseAppId(name);
  return id !== null && own.some((app) => app.id === id)
    ? { apps: own, app: id, range, stats: await downloadsByVersion(id, range) }
    : null;
}

// The answer of GET /api/downloads and get_downloads.
export function downloadsAnswer({ apps: own, app, range, stats }: DownloadView) {
  const series = stats.values.map((value, i) => ({
    value,
    total: stats.totals[i],
    counts: stats.points.map((point) => point.counts[i]),
  }));
  const days = stats.points.map((point) => point.day);
  if (app !== null) {
    return { range, days, app, versions: series.map(({ value, ...rest }) => ({ version: value, ...rest })) };
  }
  const titles = new Map<string, string>(own.map(({ id, title }) => [id, title]));
  return { range, days, apps: series.map(({ value, ...rest }) => ({ id: value, title: titles.get(value) ?? value, ...rest })) };
}
