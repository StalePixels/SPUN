import Link from "next/link";
import { adminListMotds, requireAdmin } from "@/lib/admin";
import { motdState } from "@/lib/motd";
import { Breadcrumbs } from "../../Breadcrumbs";
import { LocalTime } from "../../LocalTime";
import { MotdStateBadge } from "./Badges";

export default async function AdminMotdPage() {
  await requireAdmin();
  const rows = await adminListMotds();
  return (
    <>
      <Breadcrumbs items={[{ label: "Admin", href: "/admin" }, { label: "MOTD" }]} />
      <h1 className="h3 mb-3">MOTD</h1>
      <p>
        <Link href="/admin/motd/new" className="btn btn-primary" data-testid="motd-new">
          <i className="bi bi-plus-lg me-1" />
          New message
        </Link>
      </p>
      {rows.length === 0 ? (
        <p className="text-body-secondary mb-4" data-testid="motd-none">
          Empty
        </p>
      ) : (
        <div className="list-group mb-4" data-testid="motd-list">
          {rows.map((row) => (
            <Link
              key={row.id}
              data-testid={`motd-${row.id}`}
              href={`/admin/motd/${row.id}`}
              className="list-group-item list-group-item-action d-flex justify-content-between align-items-center gap-2"
            >
              <span className="text-truncate">
                {row.serial !== null && <span className="fw-medium me-2">{row.serial}</span>}
                {row.text.trim().split("\n")[0]}
                {row.publishedAt && (
                  <span className="text-body-secondary ms-2">
                    <LocalTime iso={row.publishedAt.toISOString()} />
                  </span>
                )}
              </span>
              <MotdStateBadge state={motdState(row)} />
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
