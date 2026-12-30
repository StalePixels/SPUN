import Link from "next/link";
import { notFound } from "next/navigation";
import { catalogueView, type CatalogueRow } from "@/lib/catalogue";
import { catalogueHref, formatDay } from "@/lib/rules";
import { savedIds } from "@/lib/saved";
import { currentUser } from "@/lib/session";
import { SaveButton } from "./SaveButton";
import { SectionMenu } from "./SectionMenu";
import { Screenshot } from "./Screenshot";

// The same page for / (slug null) and for each category URL.
export async function Catalogue({
  slug,
  page,
  query,
  without: asked,
}: {
  slug: string | null;
  page: number;
  query: string;
  without?: string | string[];
}) {
  const user = await currentUser();
  const view = await catalogueView(slug, page, query, user?.id ?? null, asked);
  if (!view) {
    notFound();
  }
  const { category, categories, links, without, rows, more } = view;
  const below = links.filter((item) => item.parentId !== null);
  const above = categories.find((item) => item.id === category?.parentId);
  const section = (item: { slug: string; name: string }) => ({ href: `/catalogue/${item.slug}`, key: item.slug, label: item.name });
  const base = category ? `/catalogue/${category.slug}` : "/catalogue";
  const markdown = catalogueHref(`${base}.md`, query, page, without);
  return (
    <>
      <link rel="alternate" type="text/markdown" href={markdown} />
      <h1 className="h3 mb-3" data-testid="catalogue-heading">{category?.name ?? "Apps"}</h1>
      <form action={base} method="get" role="search" className="d-flex gap-2 mb-3" data-testid="catalogue-search">
        <input
          type="search"
          name="q"
          defaultValue={query}
          className="form-control"
          aria-label="Search"
          placeholder="e.g. tetris"
          data-testid="catalogue-search-input"
        />
        {without.length > 0 && <input type="hidden" name="without" value={without.join(",")} />}
        <button type="submit" className="btn btn-primary text-nowrap" aria-label="Search" data-testid="catalogue-search-submit">
          <i className="bi bi-search me-sm-1" />
          <span className="d-none d-sm-inline">Search</span>
        </button>
      </form>
      {categories.length > 0 && (
        <SectionMenu
          id="category-links"
          item="category-link"
          label="Categories"
          variant="pills"
          className="gap-2 mb-3"
          sections={[
            { href: "/catalogue", key: "", label: "All", testId: "category-all" },
            ...links.filter((item) => item.parentId === null).map(section),
          ]}
          active={category?.slug ?? ""}
          above={above?.slug}
        />
      )}
      {below.length > 0 && (
        <nav className="nav nav-pills gap-2 mb-3" aria-label="Sub-categories" data-testid="subcategory-links">
          {below.map((item) => {
            const open = item.slug === category?.slug;
            const hidden = without.includes(item.slug);
            const others = hidden ? without.filter((slug) => slug !== item.slug) : [...without, item.slug];
            const action = `${hidden ? "Show" : "Hide"} ${item.name}`;
            return (
              <span key={item.id} className="d-inline-flex">
                <Link
                  href={`/catalogue/${item.slug}`}
                  data-testid={`category-link-${item.slug}`}
                  className={`nav-link${open ? " active" : ""}${hidden ? " text-decoration-line-through" : ""}`}
                  aria-current={open ? "page" : undefined}
                >
                  {item.name}
                </Link>
                {item.parentId === category?.id && (
                  <Link
                    href={catalogueHref(base, query, 1, others)}
                    data-testid={`category-${hidden ? "show" : "hide"}-${item.slug}`}
                    className="nav-link px-2"
                    title={action}
                    aria-label={action}
                  >
                    <i className={`bi ${hidden ? "bi-eye" : "bi-eye-slash"}`} />
                  </Link>
                )}
              </span>
            );
          })}
        </nav>
      )}
      {rows.length === 0 ? (
        <p className="text-body-secondary mb-4" data-testid="catalogue-empty">
          No apps to show.
        </p>
      ) : (
        <CatalogueRows rows={rows} />
      )}
      {(page > 1 || more) && (
        <nav className="d-flex justify-content-between mb-4" aria-label="Pages">
          {page > 1 ? (
            <Link
              href={catalogueHref(base, query, page - 1, without)}
              className="btn btn-outline-primary"
              data-testid="catalogue-previous"
            >
              <i className="bi bi-chevron-left me-1" />
              Previous
            </Link>
          ) : (
            <span />
          )}
          {more && (
            <Link href={catalogueHref(base, query, page + 1, without)} className="btn btn-outline-primary" data-testid="catalogue-next">
              Next
              <i className="bi bi-chevron-right ms-1" />
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

// Also the rows of /my. The Save button is only for a logged-in user.
export async function CatalogueRows({ rows }: { rows: CatalogueRow[] }) {
  const user = await currentUser();
  const saved = user ? await savedIds(user.id, rows.map((app) => app.id)) : null;
  return (
    <div className="list-group mb-4">
      {rows.map((app) => (
        <div key={app.id} className="catalogue-row list-group-item list-group-item-action d-flex flex-wrap flex-sm-nowrap align-items-center gap-3">
          <Link
            data-testid={`catalogue-app-${app.id}`}
            href={`/catalogue/${app.id}`}
            className="d-flex flex-grow-1 align-items-center gap-3 text-reset text-decoration-none"
          >
            <span className="flex-shrink-0" style={{ width: 64 }}>
              {app.screenshot ? (
                <Screenshot
                  url={app.screenshot.url}
                  width={app.screenshot.width}
                  alt=""
                  testId="catalogue-screenshot"
                  className="d-block"
                />
              ) : (
                <Screenshot url="/placeholder.png" width={320} alt="" testId="catalogue-placeholder" className="d-block" />
              )}
            </span>
            <span className="flex-grow-1">
              <span className="d-block">
                <span className="catalogue-title fw-medium" data-testid="catalogue-title">{app.title}</span>
                <i className="bi bi-dot" aria-hidden="true" />
                <span className="text-body-secondary" data-testid="catalogue-publisher">{app.username}</span>
              </span>
              <span className="d-flex flex-wrap align-items-center gap-2 mt-1">
                {app.categories.map((item) => (
                  <span key={item.id} className="badge text-bg-secondary" data-testid={`catalogue-category-${item.slug}`}>
                    {item.name}
                  </span>
                ))}
                <span className="small text-body-secondary text-nowrap">
                  <span data-testid="catalogue-version">{app.version}</span>
                  <i className="bi bi-dot" aria-hidden="true" />
                  <span data-testid="catalogue-date">{formatDay(app.releaseDate)}</span>
                </span>
                <span className="font-monospace fw-medium" title="App ID" data-testid="catalogue-id">{app.id}</span>
              </span>
            </span>
          </Link>
          {saved && <SaveButton appId={app.id} saved={saved.has(app.id)} />}
        </div>
      ))}
    </div>
  );
}
