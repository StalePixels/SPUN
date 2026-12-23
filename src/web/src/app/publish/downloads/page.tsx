import { notFound } from "next/navigation";
import { parseStatsRange } from "@/lib/clientstats";
import { ownDownloads } from "@/lib/downloads";
import { requirePublisher } from "@/lib/session";
import { DownloadStats } from "../../DownloadStats";
import { PublishMenu } from "../PublishMenu";

export default async function PublishDownloads({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePublisher();
  const { app, range } = await searchParams;
  const view = await ownDownloads(user.id, [app ?? ""].flat()[0], parseStatsRange(range));
  if (!view) {
    notFound();
  }
  return (
    <>
      <PublishMenu active="downloads" />
      <DownloadStats {...view} />
    </>
  );
}
