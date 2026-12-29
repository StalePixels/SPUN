import Link from "next/link";
import { notFound } from "next/navigation";
import { appView } from "@/lib/catalogue";
import { catalogueHref, formatDay } from "@/lib/rules";
import { savedIds } from "@/lib/saved";
import { currentUser } from "@/lib/session";
import { Breadcrumbs } from "../../Breadcrumbs";
import { SaveButton } from "../../SaveButton";
import { DownloadButton } from "./DownloadButton";
import { ScreenshotGallery } from "./ScreenshotGallery";

export async function AppPage({ id }: { id: string }) {
  const view = await appView(id);
  if (!view) {
    notFound();
  }
  const { app, releases: rows, categories, screenshots } = view;
  const latest = rows[0];
  const user = await currentUser();
  const saved = user ? (await savedIds(user.id, [app.id])).has(app.id) : null;
  return (
    <>
      <link rel="alternate" type="text/markdown" href={`/catalogue/${app.id}.md`} />
      <Breadcrumbs items={[{ label: "Apps", href: "/catalogue" }, { label: app.title }]} />
      <h1 className="h3 mb-1" data-testid="public-app-title">{app.title}</h1>
      <p className="text-body-secondary mb-2" data-testid="public-app-publisher">{app.username}</p>
      <p className="mb-4" data-testid="public-app-categories">
        {categories.map((category) => (
          <Link
            key={category.id}
            href={`/catalogue/${category.slug}`}
            className="badge text-bg-secondary text-decoration-none me-2"
            data-testid={`public-app-category-${category.slug}`}
          >
            {category.name}
          </Link>
        ))}
      </p>

      {app.description && (
        <p className="mb-4" data-testid="public-app-description">{app.description}</p>
      )}

      {app.tags && (
        <p className="mb-4" data-testid="public-app-tags">
          {app.tags.split(" ").map((tag) => (
            <Link key={tag} href={catalogueHref("/catalogue", tag, 1)} className="me-2">
              {tag}
            </Link>
          ))}
        </p>
      )}

      <ScreenshotGallery title={app.title} shots={screenshots} />

      <div className="card mb-4">
        <div className="card-body d-flex flex-wrap justify-content-between align-items-center gap-3">
          <dl className="row mb-0 flex-grow-1">
            <dt className="col-sm-4">App ID</dt>
            <dd className="col-sm-8 font-monospace fw-medium" data-testid="public-app-id">{app.id}</dd>
            <dt className="col-sm-4">Latest version</dt>
            <dd className="col-sm-8" data-testid="public-app-version">{latest.version}</dd>
            <dt className="col-sm-4">Release date</dt>
            <dd className="col-sm-8 mb-0" data-testid="public-app-date">{formatDay(latest.releaseDate)}</dd>
          </dl>
          <div className="d-flex flex-wrap align-items-center gap-2">
            {saved !== null && <SaveButton appId={app.id} saved={saved} />}
            <DownloadButton appId={app.id} title={app.title} />
          </div>
        </div>
      </div>

      <h2 className="h5">Releases</h2>
      <ul className="list-group mb-4">
        {rows.map((release) => (
          <li key={release.serial} data-testid={`public-release-${release.serial}`} className="list-group-item">
            <div className="d-flex justify-content-between align-items-center">
              <span className="fw-medium">Version {release.version}</span>
              <span className="text-body-secondary">{formatDay(release.releaseDate)}</span>
            </div>
            {release.changelog && (
              <div
                className="mt-2 small"
                style={{ whiteSpace: "pre-wrap" }}
                data-testid={`public-changelog-${release.serial}`}
              >
                {release.changelog}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
