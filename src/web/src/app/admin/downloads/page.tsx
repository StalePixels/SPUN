import { notFound } from "next/navigation";
import { adminDownloads, requireAdmin } from "@/lib/admin";
import { parseStatsRange } from "@/lib/clientstats";
import { Breadcrumbs } from "../../Breadcrumbs";
import { DownloadStats } from "../../DownloadStats";

export default async function AdminDownloadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const { app, range } = await searchParams;
  const view = await adminDownloads([app ?? ""].flat()[0], parseStatsRange(range));
  if (!view) {
    notFound();
  }
  return (
    <>
      <Breadcrumbs items={[{ label: "Admin", href: "/admin" }, { label: "Download statistics" }]} />
      <h1 className="h3 mb-3">Download statistics</h1>
      <DownloadStats {...view} />
    </>
  );
}
