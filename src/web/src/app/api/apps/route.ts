import { apiAppFields, apiBody, apiJson, apiProblem, apiRoute } from "@/lib/api";
import { addApp, withCategoryInstallDir } from "@/lib/apps";
import { apiAppFilter } from "@/lib/appfilter";
import { ownAppRows } from "@/lib/catalogue";
import { liveCategories } from "@/lib/categories";

export const GET = apiRoute({ body: "json" }, async ({ request, user }) => {
  const filter = apiAppFilter(Object.fromEntries(request.nextUrl.searchParams), await liveCategories());
  return apiJson(200, { apps: await ownAppRows(user.id, filter) });
});

export const POST = apiRoute({ body: "json" }, async ({ request, user }) => {
  const result = await addApp(user.id, await withCategoryInstallDir(apiAppFields(await apiBody(request))));
  return "error" in result ? apiProblem(result.error) : apiJson(201, { id: result.id });
});
