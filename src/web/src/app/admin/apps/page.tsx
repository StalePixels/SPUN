import Link from "next/link";
import Table from "react-bootstrap/Table";
import { adminAppOwners, adminListApps, requireAdmin } from "@/lib/admin";
import { adminAppsHref, parseAppFilter } from "@/lib/appfilter";
import { liveCategories } from "@/lib/categories";
import { categoryLabel, formatDay, isoDay } from "@/lib/rules";
import { AppFilters } from "../../AppFilters";
import { Breadcrumbs } from "../../Breadcrumbs";

const VISIBILITY_LABELS = { listed: "Listed", unlisted: "Unlisted", secret: "Secret" };

export default async function AdminAppsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const owners = await adminAppOwners();
  const live = await liveCategories();
  const categories = live.map((category) => ({ slug: category.slug, label: categoryLabel(category, live) }));
  const { page, ...filter } = parseAppFilter(await searchParams, owners, categories.map(({ slug }) => slug));
  const { rows, more } = await adminListApps(filter, page);
  const showDeleted = filter.status !== "live";
  return (
    <>
      <Breadcrumbs items={[{ label: "Admin", href: "/admin" }, { label: "Apps" }]} />
      <AppFilters path="/admin/apps" filter={filter} owners={owners} categories={categories} />
      <div className="card mb-4">
        <div className="card-header">
          <i className="bi bi-box-seam me-1" />
          Apps
        </div>
        {rows.length === 0 ? (
          <div className="card-body text-body-secondary" data-testid="admin-apps-empty">
            No apps
          </div>
        ) : (
          <Table responsive className="mb-0">
            <thead>
              <tr>
                <th>Title</th>
                <th>App id</th>
                <th>Owner</th>
                <th>Category</th>
                <th>Visibility</th>
                <th className="text-end">Releases</th>
                {showDeleted && <th>Deleted</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((app) => (
                <tr key={app.id} data-testid={`admin-app-${app.id}`} className={app.deletedAt ? "text-body-secondary" : undefined}>
                  <td>
                    <Link href={`/admin/apps/${app.id}`} data-testid="admin-app-link">
                      {app.title}
                    </Link>
                  </td>
                  <td>
                    <code>{app.id}</code>
                  </td>
                  <td>
                    {app.owner !== null && (
                      <Link href={adminAppsHref({ ...filter, owner: app.owner })} data-testid="admin-app-owner-link">
                        {app.owner}
                      </Link>
                    )}
                  </td>
                  <td data-testid="admin-app-categories">{app.categories.map((category) => category.name).join(", ")}</td>
                  <td>{VISIBILITY_LABELS[app.visibility]}</td>
                  <td className="text-end">{app.releaseCount}</td>
                  {showDeleted && (
                    <td data-testid="admin-app-deleted">{app.deletedAt ? formatDay(isoDay(app.deletedAt)) : ""}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
      {(page > 1 || more) && (
        <nav className="d-flex justify-content-between mb-4" aria-label="Pages">
          {page > 1 ? (
            <Link href={adminAppsHref(filter, page - 1)} className="btn btn-outline-primary" data-testid="admin-apps-previous">
              <i className="bi bi-chevron-left me-1" />
              Previous
            </Link>
          ) : (
            <span />
          )}
          {more && (
            <Link href={adminAppsHref(filter, page + 1)} className="btn btn-outline-primary" data-testid="admin-apps-next">
              Next
              <i className="bi bi-chevron-right ms-1" />
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
