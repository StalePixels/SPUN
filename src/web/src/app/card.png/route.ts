import { cardResponse, siteCard } from "@/lib/share";

export const dynamic = "force-dynamic";

export async function GET() {
  return cardResponse(await siteCard(), "public, max-age=86400");
}
