import { requireAdmin } from "@/lib/admin";
import { Breadcrumbs } from "../../../Breadcrumbs";
import { createAdminMotd } from "../../actions";
import { MotdForm } from "../MotdForm";

export default async function NewMotdPage() {
  await requireAdmin();
  return (
    <>
      <Breadcrumbs
        items={[{ label: "Admin", href: "/admin" }, { label: "MOTD", href: "/admin/motd" }, { label: "New message" }]}
      />
      <h1 className="h3 mb-3">New message</h1>
      <div className="card mb-4">
        <div className="card-body">
          <MotdForm save={createAdminMotd} text="" motdState="draft" />
        </div>
      </div>
    </>
  );
}
