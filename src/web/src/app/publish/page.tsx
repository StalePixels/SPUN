import Link from "next/link";
import { parseOwnAppFilter } from "@/lib/appfilter";
import { ownAppRows } from "@/lib/catalogue";
import { liveCategories } from "@/lib/categories";
import { categoryLabel } from "@/lib/rules";
import { requirePublisher } from "@/lib/session";
import { AppFilters } from "../AppFilters";
import { PublishMenu } from "./PublishMenu";

export default async function Publish({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePublisher();
  const live = await liveCategories();
  const categories = live.map((category) => ({ slug: category.slug, label: categoryLabel(category, live) }));
  const filter = parseOwnAppFilter(await searchParams, categories.map(({ slug }) => slug));
  const rows = await ownAppRows(user.id, filter);
  const filtered = Object.values(filter).some((value) => value !== "");
  return (
    <>
      <PublishMenu active="apps" />
      {(filtered || rows.length > 0) && <AppFilters path="/publish" filter={filter} categories={categories} />}
      <div className="card mb-4">
        <div className="card-header">
          <i className="bi bi-box me-1" />
          Apps
        </div>
        {rows.length === 0 && filtered ? (
          <div className="card-body text-body-secondary" data-testid="apps-empty">
            No apps
          </div>
        ) : rows.length === 0 ? (
          <div className="card-body">
            <p className="text-body-secondary mb-0">
              You have no apps yet. Create one under <Link href="/publish/new">New app</Link>.
            </p>
          </div>
        ) : (
          <div className="list-group list-group-flush">
            {rows.map((app) => (
              <Link
                key={app.id}
                data-testid={`app-${app.id}`}
                href={`/publish/apps/${app.id}`}
                className="list-group-item list-group-item-action d-flex justify-content-between align-items-center"
              >
                <span className="fw-medium">{app.title}</span>
                <code>{app.id}</code>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
