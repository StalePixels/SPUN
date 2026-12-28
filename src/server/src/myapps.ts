import type { AppId, Catalogue } from "./catalogue.js";

export interface SyncResult {
  // In the client's list, and removed from My Apps.
  removed: AppId[];
  // In My Apps, and not in the client's list.
  missing: AppId[];
}

// Adds the apps of the client's list to My Apps, without the removed ones, .spun itself (selfId)
// and each app that another app left in the list depends on.
export async function syncMyApps(
  catalogue: Catalogue,
  userId: string,
  list: ReadonlySet<AppId>,
  selfId: AppId | null,
): Promise<SyncResult> {
  const saved = await catalogue.savedApps(userId);
  const removed = saved.filter((app) => app.removed && list.has(app.id)).map((app) => app.id);
  const missing = saved.filter((app) => !app.removed && !list.has(app.id)).map((app) => app.id);

  const gone = new Set(removed);
  const depends = await catalogue.latestDepends([...list].filter((id) => !gone.has(id)));
  const dependencies = new Set([...depends].flatMap(([id, ids]) => ids.filter((other) => other !== id)));
  await catalogue.backfillApps(
    userId,
    [...depends.keys()].filter((id) => id !== selfId && !dependencies.has(id)),
  );
  return { removed, missing };
}
