import { apiJson, apiProblem, apiRoute } from "@/lib/api";
import { parseStatsRange } from "@/lib/clientstats";
import { downloadsAnswer, ownDownloads } from "@/lib/downloads";

export const GET = apiRoute({ body: "json" }, async ({ request, user }) => {
  const query = request.nextUrl.searchParams;
  const view = await ownDownloads(user.id, query.get("app") ?? "", parseStatsRange(query.get("range") ?? undefined));
  return view ? apiJson(200, downloadsAnswer(view)) : apiProblem({ code: "app.notFound" });
});
