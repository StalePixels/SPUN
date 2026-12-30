import { notFound } from "next/navigation";
import { adminGetMotd, requireAdmin } from "@/lib/admin";
import { motdState } from "@/lib/motd";
import { parseMotdId } from "@/lib/rules";
import { Breadcrumbs } from "../../../Breadcrumbs";
import { saveAdminMotd } from "../../actions";
import { MotdStateBadge } from "../Badges";
import { MotdForm } from "../MotdForm";
import { UnpublishMotd } from "./UnpublishMotd";

export default async function MotdPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = parseMotdId((await params).id);
  const motd = id ? await adminGetMotd(id) : undefined;
  if (!motd) {
    notFound();
  }
  const title = motd.serial === null ? "Draft" : `Message ${motd.serial}`;
  return (
    <>
      <Breadcrumbs
        items={[{ label: "Admin", href: "/admin" }, { label: "MOTD", href: "/admin/motd" }, { label: title }]}
      />
      <h1 className="h3 mb-3">{title}</h1>
      <p>
        <MotdStateBadge state={motdState(motd)} />
      </p>
      <div className="card mb-4">
        <div className="card-body">
          <MotdForm save={saveAdminMotd.bind(null, motd.id)} text={motd.text} motdState={motdState(motd)} />
        </div>
      </div>
      {motd.published && <UnpublishMotd id={motd.id} />}
    </>
  );
}
