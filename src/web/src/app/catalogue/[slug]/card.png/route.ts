import { parseAppId } from "@/lib/apps";
import { appCard, cardResponse } from "@/lib/share";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const id = parseAppId((await params).slug);
  return cardResponse(id && (await appCard(id)), "public, max-age=31536000, immutable");
}
