import { parseMinCore } from "./mincore";
import type { Problem, ProblemCode } from "./problems";
import {
  checkArticle,
  checkCategoryChoice,
  checkCategoryInstallDir,
  checkCategoryName,
  checkCategorySlug,
  checkChangelog,
  checkDescription,
  checkPublishAt,
  checkReleaseDate,
  checkRequiredInstallDir,
  checkTags,
  checkTermsText,
  checkTitle,
  checkVersion,
  checkVisibility,
  lineFeeds,
  parseLimit,
  parseSpecificity,
  parseUploadLimit,
  type Visibility,
} from "./rules";

// The checks of the forms under /admin and of the tools of /mcp/admin. A field that is left out
// (undefined) is not checked and is undefined in the changes, so the stored value stays.

export type Checked<T> = { ok: true; changes: T } | { ok: false; error: Problem };

export type UserLimits = {
  appLimit: number | null;
  uploadLimitMb: number | null;
  requestsPerMinute: number | null;
  uploadsPerHour: number | null;
};

type OwnLimit = { ok: true; limit: number | null | undefined } | { ok: false; error: Problem };

function ownLimit(input: string | null | undefined, missing: ProblemCode): OwnLimit {
  if (input === undefined || input === null) {
    return { ok: true, limit: input };
  }
  const parsed = parseLimit(input);
  return parsed.ok && parsed.limit === null ? { ok: false, error: { code: missing } } : parsed;
}

function ownUploadLimit(input: string | null | undefined): OwnLimit {
  if (input === undefined || input === null) {
    return { ok: true, limit: input };
  }
  const parsed = parseUploadLimit(input);
  return parsed.ok ? { ok: true, limit: parsed.mb } : parsed;
}

// null: the user has no limit of their own.
export function checkUserLimits(input: { [K in keyof UserLimits]?: string | null }): Checked<Partial<UserLimits>> {
  const apps = ownLimit(input.appLimit, "limit.missing");
  if (!apps.ok) {
    return apps;
  }
  const upload = ownUploadLimit(input.uploadLimitMb);
  if (!upload.ok) {
    return upload;
  }
  const requests = ownLimit(input.requestsPerMinute, "requestLimit.missing");
  if (!requests.ok) {
    return requests;
  }
  const uploads = ownLimit(input.uploadsPerHour, "uploadRate.missing");
  if (!uploads.ok) {
    return uploads;
  }
  return {
    ok: true,
    changes: {
      appLimit: apps.limit,
      uploadLimitMb: upload.limit,
      requestsPerMinute: requests.limit,
      uploadsPerHour: uploads.limit,
    },
  };
}

export type AppInput = {
  title: string;
  description: string;
  tags: string;
  installDir: string;
  minCore: string;
  categories: number[];
  visibility: string;
};

export type AppChanges = {
  title: string;
  description: string;
  tags: string;
  installDir: string;
  minCore: number | null;
  visibility: Visibility;
};

export type AppChangesCheck =
  | { ok: true; changes: Partial<AppChanges>; categoryIds: number[] | undefined }
  | { ok: false; error: Problem };

export function checkAppChanges(
  input: Partial<AppInput>,
  live: { id: number; parentId: number | null }[],
): AppChangesCheck {
  const description = input.description === undefined ? undefined : lineFeeds(input.description);
  const error =
    (input.title === undefined ? null : checkTitle(input.title)) ??
    (description === undefined ? null : checkDescription(description));
  if (error) {
    return { ok: false, error };
  }
  const tags = input.tags === undefined ? undefined : checkTags(input.tags);
  if (tags && !tags.ok) {
    return tags;
  }
  const dir = input.installDir === undefined ? undefined : checkRequiredInstallDir(input.installDir);
  if (dir && !dir.ok) {
    return dir;
  }
  const core = input.minCore === undefined ? undefined : parseMinCore(input.minCore);
  if (core && !core.ok) {
    return core;
  }
  const choice = input.categories === undefined ? undefined : checkCategoryChoice(input.categories, live);
  if (choice && !choice.ok) {
    return choice;
  }
  const shown = input.visibility === undefined ? undefined : checkVisibility(input.visibility);
  if (shown && !shown.ok) {
    return shown;
  }
  return {
    ok: true,
    changes: {
      title: input.title,
      description,
      tags: tags?.tags,
      installDir: dir?.installDir,
      minCore: core?.minCore,
      visibility: shown?.visibility,
    },
    categoryIds: choice?.ids,
  };
}

// releasedAt null: now.
export type ReleaseChanges = { version: string; releasedAt: Date | null; changelog: string | null };

export function checkReleaseChanges(input: {
  version?: string;
  releaseDate?: string;
  changelog?: string;
}): Checked<Partial<ReleaseChanges>> {
  const error = input.version === undefined ? null : checkVersion(input.version);
  if (error) {
    return { ok: false, error };
  }
  const date = input.releaseDate === undefined ? undefined : checkReleaseDate(input.releaseDate);
  if (date && !date.ok) {
    return date;
  }
  const log = input.changelog === undefined ? undefined : checkChangelog(input.changelog);
  if (log && !log.ok) {
    return log;
  }
  return { ok: true, changes: { version: input.version, releasedAt: date?.releasedAt, changelog: log?.changelog } };
}

export type CategoryFields = {
  slug: string;
  name: string;
  parentId: number | null;
  installDir: string;
  specificity: number;
};

export type CategoryInput = Omit<CategoryFields, "specificity"> & { specificity: string };

// Only a sub-category may have no install directory, so a new parent checks the stored directory again.
export function checkCategoryChanges(
  input: Partial<CategoryInput>,
  stored: { parentId: number | null; installDir: string },
): Checked<Partial<CategoryFields>> {
  const parentId = input.parentId === undefined ? stored.parentId : input.parentId;
  const dir =
    input.installDir === undefined && input.parentId === undefined
      ? undefined
      : checkCategoryInstallDir(input.installDir ?? stored.installDir, parentId !== null);
  const specificity = input.specificity === undefined ? undefined : parseSpecificity(input.specificity);
  const error =
    (input.slug === undefined ? null : checkCategorySlug(input.slug)) ??
    (input.name === undefined ? null : checkCategoryName(input.name));
  if (error) {
    return { ok: false, error };
  }
  if (dir && !dir.ok) {
    return dir;
  }
  if (specificity && !specificity.ok) {
    return specificity;
  }
  return {
    ok: true,
    changes: {
      slug: input.slug,
      name: input.name,
      parentId: input.parentId,
      installDir: input.installDir === undefined ? undefined : dir?.installDir,
      specificity: specificity?.specificity,
    },
  };
}

export function checkCategoryFields(input: CategoryInput): Checked<CategoryFields> {
  // No field is left out of the input, so none is left out of the changes.
  return checkCategoryChanges(input, input) as Checked<CategoryFields>;
}

// "now" is the database's clock, which decides when a feature or a terms version is live.
export type Publication = { published?: true; publishAt?: Date | "now" | null };

export type StoredPublication = { published: boolean; publishAt: Date | null };

export type PublicationInput = {
  // "" is no time, which is now for what is published.
  publishAt?: string;
  publish: boolean;
};

// stored is null for a new one. Nothing here unpublishes: that is its own action.
export function checkPublication(
  { publishAt, publish }: PublicationInput,
  stored: StoredPublication | null,
  now: Date,
): Checked<Publication> {
  const published = publish ? true : undefined;
  const storedAt = stored?.publishAt ?? null;
  if (publishAt === undefined) {
    return { ok: true, changes: { published, publishAt: publish && storedAt === null ? "now" : undefined } };
  }
  const time = checkPublishAt(publishAt, storedAt, now);
  if (!time.ok) {
    return time;
  }
  const isPublished = publish || stored?.published === true;
  return { ok: true, changes: { published, publishAt: time.publishAt ?? (isPublished ? "now" : null) } };
}

export function checkFeatureFields<T extends string | undefined>(
  { article, ...input }: { article: T } & PublicationInput,
  stored: StoredPublication | null,
  now: Date,
): Checked<{ article: T } & Publication> {
  const checked = article === undefined ? undefined : checkArticle(article);
  if (checked && !checked.ok) {
    return checked;
  }
  const publication = checkPublication(input, stored, now);
  return publication.ok
    ? { ok: true, changes: { article: checked?.article as T, ...publication.changes } }
    : publication;
}

export function checkTermsFields<T extends string | undefined>(
  { text, ...input }: { text: T } & PublicationInput,
  stored: StoredPublication | null,
  now: Date,
): Checked<{ text: T } & Publication> {
  const checked = text === undefined ? undefined : checkTermsText(text);
  if (checked && !checked.ok) {
    return checked;
  }
  const publication = checkPublication(input, stored, now);
  return publication.ok ? { ok: true, changes: { text: checked?.text as T, ...publication.changes } } : publication;
}
