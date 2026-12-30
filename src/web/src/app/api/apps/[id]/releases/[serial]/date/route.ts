import { apiBody, apiJson, apiProblem, apiReleaseDate, apiReleaseParams, apiRoute } from "@/lib/api";
import { editReleaseDate } from "@/lib/releases";

export const PUT = apiRoute<{ id: string; serial: string }>({ body: "json" }, async ({ request, user, params }) => {
  const target = apiReleaseParams(params);
  if ("error" in target) {
    return apiProblem(target.error);
  }
  const { error } = await editReleaseDate(user.id, target.appId, target.serial, async () =>
    apiReleaseDate(await apiBody(request)),
  );
  return error ? apiProblem(error) : apiJson(200, {});
});
