import { adminListReservedNames, requireAdmin } from "@/lib/admin";
import { BUILT_IN_RESERVED } from "@/lib/reservednames";
import { Breadcrumbs } from "../../Breadcrumbs";
import { ReservedNames } from "./ReservedNames";

export default async function AdminReservedNamesPage() {
  await requireAdmin();
  const names = await adminListReservedNames();
  return (
    <>
      <Breadcrumbs items={[{ label: "Admin", href: "/admin" }, { label: "Reserved names" }]} />
      <h1 className="h3 mb-3">Reserved names</h1>

      <div className="card mb-4" data-testid="reserved-dot">
        <div className="card-header">
          <i className="bi bi-terminal me-1" />
          Reserved dot commands
        </div>
        <div className="card-body">
          <ReservedNames kind="dot" builtIn={BUILT_IN_RESERVED.dot} names={names.dot} />
        </div>
      </div>

      <div className="card mb-4" data-testid="reserved-core">
        <div className="card-header">
          <i className="bi bi-cpu me-1" />
          Reserved cores
        </div>
        <div className="card-body">
          <ReservedNames kind="core" builtIn={BUILT_IN_RESERVED.core} names={names.core} />
        </div>
      </div>
    </>
  );
}
