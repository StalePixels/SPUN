import type { Page } from "@playwright/test";
import { makeApiKey, signedJson, type ApiKey } from "../support/api";
import {
  appCategoryIds,
  appMinCore,
  appRow,
  insertApp,
  insertCategory,
  insertRelease,
  insertUser,
  isSaved,
  liveAppIdsOf,
  removeApps,
  removeCategories,
  removeTestUser,
  setUserAppLimit,
  userByUsername,
} from "../support/db";
import { installDirSlug } from "../../src/lib/rules";
import { uniqueSlug } from "../support/categories";
import { expect, test, uniqueTitle } from "../support/pages";
import { accounts } from "../support/settings";

type Category = { id: number; name: string };

async function categoryIds(page: Page, key: ApiKey): Promise<number[]> {
  const { status, body } = await signedJson(page.request, key, "GET", "/api/categories");
  expect(status).toBe(200);
  return (body.categories as Category[]).map((category) => category.id);
}

test("create, read, edit and delete an app through the API", async ({ page }) => {
  const client = await userByUsername(accounts.client.username);
  const key = await makeApiKey(page);
  const [first, second] = await categoryIds(page, key);
  const created: string[] = [];
  try {
    const title = uniqueTitle("API");
    const made = await signedJson(page.request, key, "POST", "/api/apps", {
      title,
      description: "Made by the API",
      installDir: "apps\\myapp\\",
      minCore: "3.1.10",
      categories: [first],
    });
    expect(made.status).toBe(201);
    const id = made.body.id as string;
    created.push(id);
    expect(await appRow(id)).toMatchObject({ user_id: client.id, title, install_dir: "/apps/myapp", deleted_at: null });
    expect(await appMinCore(id)).toBe(0x03010a);
    expect(await appCategoryIds(id)).toEqual([first]);

    const read = await signedJson(page.request, key, "GET", `/api/apps/${id}`);
    expect(read).toEqual({
      status: 200,
      body: {
        id,
        title,
        description: "Made by the API",
        tags: "",
        installDir: "/apps/myapp",
        minCore: "3.01.10",
        visibility: "listed",
        categories: [first],
        depends: [],
        releases: [],
        screenshots: [],
      },
    });

    const list = await signedJson(page.request, key, "GET", "/api/apps");
    expect((list.body.apps as { id: string }[]).map((app) => app.id)).toContain(id);

    const edited = uniqueTitle("API edited");
    const put = await signedJson(page.request, key, "PUT", `/api/apps/${id}`, {
      title: edited,
      description: "",
      categories: [second, first],
    });
    expect(put).toEqual({ status: 200, body: {} });
    expect(await appRow(id)).toMatchObject({ title: edited });
    expect(await appCategoryIds(id)).toEqual([first, second].sort((a, b) => a - b));
    expect(await appMinCore(id), "a field left out is made empty").toBeNull();
    const none = await signedJson(page.request, key, "GET", `/api/apps/${id}`);
    expect(none.body.minCore).toBeNull();

    for (const visibility of ["unlisted", "secret"]) {
      const shown = await signedJson(page.request, key, "PUT", `/api/apps/${id}`, {
        title: edited,
        categories: [first],
        visibility,
      });
      expect(shown).toEqual({ status: 200, body: {} });
      expect((await signedJson(page.request, key, "GET", `/api/apps/${id}`)).body.visibility).toBe(visibility);
      expect(await appRow(id)).toMatchObject({ visibility });
    }
    const unknown = await signedJson(page.request, key, "PUT", `/api/apps/${id}`, {
      title: edited,
      categories: [first],
      visibility: "private",
    });
    expect(unknown).toEqual({ status: 400, body: { error: { code: "visibility.unknown" } } });
    expect((await appRow(id)).visibility, "a refused edit changes nothing").toBe("secret");

    const refused = await signedJson(page.request, key, "PUT", `/api/apps/${id}`, {
      title: "",
      description: "",
      categories: [first],
    });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toMatchObject({ code: "title.length" });
    expect((await appRow(id)).title, "a refused edit changes nothing").toBe(edited);

    const moved = await signedJson(page.request, key, "PUT", `/api/apps/${id}`, {
      title: edited,
      description: "",
      installDir: "//Games//My App/",
      categories: [first],
    });
    expect(moved).toEqual({ status: 200, body: {} });
    expect((await appRow(id)).install_dir).toBe("/Games/My App");
    expect((await appRow(id)).visibility, "visibility left out is listed").toBe("listed");
    const banned = await signedJson(page.request, key, "PUT", `/api/apps/${id}`, {
      title: edited,
      description: "",
      installDir: "/dot/x",
      categories: [first],
    });
    expect(banned).toEqual({ status: 400, body: { error: { code: "installDir.banned" } } });
    expect((await appRow(id)).install_dir, "a refused edit changes nothing").toBe("/Games/My App");

    const core = (minCore: unknown) =>
      signedJson(page.request, key, "PUT", `/api/apps/${id}`, {
        title: edited,
        description: "",
        installDir: "/Games/My App",
        minCore,
        categories: [first],
      });
    expect(await core("2.00.28")).toEqual({ status: 200, body: {} });
    expect(await appMinCore(id)).toBe(0x02001c);
    expect((await signedJson(page.request, key, "GET", `/api/apps/${id}`)).body.minCore).toBe("2.00.28");
    expect(await core("3.01")).toEqual({ status: 400, body: { error: { code: "minCore.format" } } });
    expect(await core("3.16.00")).toEqual({ status: 400, body: { error: { code: "minCore.range" } } });
    expect(await appMinCore(id), "a refused edit changes nothing").toBe(0x02001c);
    expect(await core("")).toEqual({ status: 200, body: {} });
    expect(await appMinCore(id)).toBeNull();

    expect(await signedJson(page.request, key, "DELETE", `/api/apps/${id}`)).toEqual({ status: 200, body: {} });
    expect((await appRow(id)).deleted_at).not.toBeNull();
    const gone = await signedJson(page.request, key, "GET", `/api/apps/${id}`);
    expect(gone).toEqual({ status: 404, body: { error: { code: "app.notFound" } } });
    const again = await signedJson(page.request, key, "DELETE", `/api/apps/${id}`);
    expect(again).toEqual({ status: 404, body: { error: { code: "app.notFound" } } });
  } finally {
    await removeApps(created);
  }
});

test("tags: set through the API, kept by an edit that leaves them out, and cleared by an empty string", async ({ page }) => {
  const key = await makeApiKey(page);
  const [category] = await categoryIds(page, key);
  const fields = { title: uniqueTitle("API tags"), description: "", categories: [category] };
  const created: string[] = [];
  try {
    const made = await signedJson(page.request, key, "POST", "/api/apps", { ...fields, tags: "RTS, 2-Player" });
    expect(made.status).toBe(201);
    const id = made.body.id as string;
    created.push(id);
    const tags = async () => (await signedJson(page.request, key, "GET", `/api/apps/${id}`)).body.tags;
    const put = (body: Record<string, unknown>) =>
      signedJson(page.request, key, "PUT", `/api/apps/${id}`, { ...fields, ...body });
    expect(await tags()).toBe("#rts #2-player");

    for (const body of [{}, { tags: null }, { tags: ["co-op"] }]) {
      expect(await put(body), JSON.stringify(body)).toEqual({ status: 200, body: {} });
      expect(await tags(), JSON.stringify(body)).toBe("#rts #2-player");
    }
    expect((await put({ tags: "a_b" })).body.error).toEqual({ code: "tags.invalidCharacters", chars: ["_"] });
    expect(await tags(), "a refused edit changes nothing").toBe("#rts #2-player");
    expect(await put({ tags: "co-op" })).toEqual({ status: 200, body: {} });
    expect(await tags()).toBe("#co-op");
    expect(await put({ tags: "" })).toEqual({ status: 200, body: {} });
    expect(await tags()).toBe("");
  } finally {
    await removeApps(created);
  }
});

test("the API stores the directory of the categories and the title's slug when installDir is missing or empty", async ({ page }) => {
  const key = await makeApiKey(page);
  const [low, high] = [uniqueSlug(), uniqueSlug()];
  const categories = {
    low: await insertCategory(low, `E2E ${low}`, "/e2e/low/longest", 1),
    high: await insertCategory(high, `E2E ${high}`, "/e2e/high", 2),
  };
  const created: string[] = [];
  try {
    const title = uniqueTitle("API dir");
    const made = await signedJson(page.request, key, "POST", "/api/apps", {
      title,
      description: "",
      categories: [categories.low, categories.high],
    });
    expect(made.status).toBe(201);
    const id = made.body.id as string;
    created.push(id);
    expect((await appRow(id)).install_dir).toBe(`/e2e/high/${installDirSlug(title)}`);

    const put = (body: Record<string, unknown>) =>
      signedJson(page.request, key, "PUT", `/api/apps/${id}`, { title, description: "", ...body });
    expect(await put({ installDir: "  ", categories: [categories.low] })).toEqual({ status: 200, body: {} });
    expect((await appRow(id)).install_dir).toBe(`/e2e/low/longest/${installDirSlug(title)}`);

    expect(await put({ installDir: "/e2e/mine", categories: [categories.low] })).toEqual({ status: 200, body: {} });
    expect((await appRow(id)).install_dir).toBe("/e2e/mine");
  } finally {
    await removeApps(created);
    await removeCategories(Object.values(categories));
  }
});

test("the API refuses each bad title, description, install directory and category choice, and makes no app", async ({ page }) => {
  const client = await userByUsername(accounts.client.username);
  const key = await makeApiKey(page);
  const [category] = await categoryIds(page, key);
  const before = await liveAppIdsOf(client.id);
  const good = { title: uniqueTitle("API bad"), description: "", categories: [category] };
  const cases: [Record<string, unknown>, string][] = [
    [{ ...good, title: "" }, "title.length"],
    [{ ...good, title: "x".repeat(33) }, "title.length"],
    [{ ...good, title: "Rocket 🚀" }, "title.invalidCharacters"],
    [{ ...good, description: "x".repeat(257) }, "description.length"],
    [{ ...good, description: "a\ttab" }, "description.invalidCharacters"],
    [{ ...good, tags: "a_b" }, "tags.invalidCharacters"],
    [{ ...good, tags: "a".repeat(256) }, "tags.length"],
    [{ ...good, installDir: "C:\\apps" }, "installDir.drive"],
    [{ ...good, installDir: "/apps/a|b" }, "installDir.invalidCharacters"],
    [{ ...good, installDir: "/apps/café" }, "installDir.invalidCharacters"],
    [{ ...good, installDir: "/apps/../sys" }, "installDir.dots"],
    [{ ...good, installDir: "/NextZXOS/apps" }, "installDir.banned"],
    [{ ...good, installDir: "/" }, "installDir.banned"],
    [{ ...good, installDir: "/Machines/next" }, "installDir.banned"],
    [{ ...good, installDir: "/dot." }, "installDir.partEnd"],
    [{ ...good, installDir: "/sys./x" }, "installDir.partEnd"],
    [{ ...good, installDir: "/dot /x" }, "installDir.partEnd"],
    [{ ...good, installDir: "/NEXTZX~1" }, "installDir.invalidCharacters"],
    [{ ...good, installDir: `/${"a".repeat(64)}` }, "installDir.length"],
    [{ ...good, minCore: "3.01" }, "minCore.format"],
    [{ ...good, minCore: "3.01.x" }, "minCore.format"],
    [{ ...good, minCore: "16.00.00" }, "minCore.range"],
    [{ ...good, minCore: "3.01.256" }, "minCore.range"],
    [{ ...good, categories: [] }, "category.missing"],
    [{ ...good, categories: [999999] }, "category.missing"],
    [{ title: good.title, description: "" }, "category.missing"],
  ];
  for (const [body, code] of cases) {
    const response = await signedJson(page.request, key, "POST", "/api/apps", body);
    expect(response.status, code).toBe(400);
    expect(response.body.error, code).toMatchObject({ code });
  }
  expect((await liveAppIdsOf(client.id)).sort()).toEqual(before.sort());
});

test("the app limit gives app.limitReached", async ({ page }) => {
  const client = await userByUsername(accounts.client.username);
  const key = await makeApiKey(page);
  const [category] = await categoryIds(page, key);
  const live = (await liveAppIdsOf(client.id)).length;
  try {
    await setUserAppLimit(client.id, live);
    const response = await signedJson(page.request, key, "POST", "/api/apps", {
      title: uniqueTitle("API limit"),
      description: "",
      categories: [category],
    });
    expect(response).toEqual({ status: 400, body: { error: { code: "app.limitReached", limit: live } } });
    expect(await liveAppIdsOf(client.id)).toHaveLength(live);
  } finally {
    await setUserAppLimit(client.id, client.app_limit);
  }
});

test("another user's app is app.notFound to read, edit and delete", async ({ page }) => {
  const key = await makeApiKey(page);
  const [category] = await categoryIds(page, key);
  const other = await insertUser(`e2eapi${Date.now().toString(36)}`.slice(0, 16));
  try {
    const app = await insertApp(other, "E2E other user's app");
    const notFound = { status: 404, body: { error: { code: "app.notFound" } } };
    const fields = { title: "Taken over", description: "", categories: [category] };
    expect(await signedJson(page.request, key, "GET", `/api/apps/${app}`)).toEqual(notFound);
    expect(await signedJson(page.request, key, "PUT", `/api/apps/${app}`, fields)).toEqual(notFound);
    expect(await signedJson(page.request, key, "DELETE", `/api/apps/${app}`)).toEqual(notFound);
    expect(await appRow(app)).toMatchObject({ title: "E2E other user's app", deleted_at: null });
    expect(await signedJson(page.request, key, "GET", "/api/apps/not-an-id")).toEqual(notFound);
  } finally {
    await removeTestUser(other);
  }
});

test("save, list and unsave an app through the API; an app that is not public cannot be saved", async ({ page }) => {
  const client = await userByUsername(accounts.client.username);
  const key = await makeApiKey(page);
  const other = await insertUser(`e2esav${Date.now().toString(36)}`.slice(0, 16));
  try {
    const shown = await insertApp(other, "E2E saved by the API");
    await insertRelease(shown, 1, "1.0");
    const notPublic = await insertApp(other, "E2E not public");

    expect(await signedJson(page.request, key, "PUT", `/api/saved/${shown}`)).toEqual({ status: 200, body: {} });
    expect(await isSaved(client.id, shown)).toBe(true);
    const list = await signedJson(page.request, key, "GET", "/api/saved");
    expect(list.status).toBe(200);
    expect(list.body.saved).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: shown, title: "E2E saved by the API", version: "1.0" })]),
    );

    expect(await signedJson(page.request, key, "DELETE", `/api/saved/${shown}`)).toEqual({ status: 200, body: {} });
    expect(await isSaved(client.id, shown)).toBe(false);
    const after = await signedJson(page.request, key, "GET", "/api/saved");
    expect((after.body.saved as { id: string }[]).map((app) => app.id)).not.toContain(shown);

    const refused = await signedJson(page.request, key, "PUT", `/api/saved/${notPublic}`);
    expect(refused).toEqual({ status: 404, body: { error: { code: "app.notFound" } } });
    expect(await isSaved(client.id, notPublic)).toBe(false);
  } finally {
    await removeTestUser(other);
  }
});
