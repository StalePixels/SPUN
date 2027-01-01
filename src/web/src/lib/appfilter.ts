import { VISIBILITIES, parsePage, parseQuery, type Visibility } from "./rules";

export const APP_STATUSES = ["live", "deleted", "all"] as const;
export type AppStatus = (typeof APP_STATUSES)[number];

// Not a possible slug, so no category can have it.
export const NO_CATEGORY = "_none";

export const ADMIN_APPS_PAGE_SIZE = 50;

// An empty string is no filter.
export type AppFilter = {
  q: string;
  owner: string;
  category: string;
  visibility: Visibility | "";
  status: AppStatus;
};

// A publisher's list has one owner and no deleted apps.
export type OwnAppFilter = Pick<AppFilter, "q" | "category" | "visibility">;

export type AppsPath = "/admin/apps" | "/publish";

type Params = Record<string, string | string[] | undefined>;

// A value that is not in its list is no filter, so the controls always show what the list has.
export function parseAppFilter(params: Params, owners: string[], slugs: string[]): AppFilter & { page: number } {
  const owner = parseQuery(params.owner).toLowerCase();
  const category = parseQuery(params.category);
  return {
    q: parseQuery(params.q).trim(),
    owner: owners.find((name) => name.toLowerCase() === owner) ?? "",
    category: category === NO_CATEGORY || slugs.includes(category) ? category : "",
    visibility: VISIBILITIES.find((visibility) => visibility === params.visibility) ?? "",
    status: APP_STATUSES.find((status) => status === params.status) ?? "live",
    page: parsePage(params.page),
  };
}

export function parseOwnAppFilter(params: Params, slugs: string[]): OwnAppFilter {
  const { q, category, visibility } = parseAppFilter(params, [], slugs);
  return { q, category, visibility };
}

type CategorySlug = { id: number; slug: string };

// The API and MCP name a category by its id, the web pages by its slug.
function withSlug(params: Params, categories: CategorySlug[]): Params {
  const slug = categories.find(({ id }) => String(id) === params.category)?.slug;
  return { ...params, category: params.category === NO_CATEGORY ? NO_CATEGORY : slug };
}

export function apiAppFilter(params: Params, categories: CategorySlug[]): OwnAppFilter {
  return parseOwnAppFilter(withSlug(params, categories), categories.map((one) => one.slug));
}

export function adminAppFilter(
  params: Params,
  owners: string[],
  categories: CategorySlug[],
): AppFilter & { page: number } {
  return parseAppFilter(withSlug(params, categories), owners, categories.map((one) => one.slug));
}

export function adminAppsHref(filter: Partial<AppFilter>, page = 1): string {
  return appsHref("/admin/apps", filter, page);
}

export function appsHref(path: AppsPath, filter: Partial<AppFilter>, page = 1): string {
  const params = new URLSearchParams();
  for (const name of ["q", "owner", "category", "visibility", "status"] as const) {
    const value = filter[name] ?? "";
    if (value !== "" && !(name === "status" && value === "live")) {
      params.set(name, value);
    }
  }
  if (page > 1) {
    params.set("page", String(page));
  }
  const search = params.toString();
  return search === "" ? path : `${path}?${search}`;
}
