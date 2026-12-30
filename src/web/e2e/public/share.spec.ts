import type { APIRequestContext } from "@playwright/test";
import sharp from "sharp";
import { appRow } from "../support/db";
import { expect, test } from "../support/publisher";
import { settings } from "../support/settings";

const id = settings.testApp;

// The Open Graph and Twitter tags in <head>, as a site that runs no scripts reads them.
async function tags(request: APIRequestContext, url: string): Promise<Record<string, string>> {
  const html = await (await request.get(url, { headers: { "User-Agent": "Mastodon/4.5" } })).text();
  const head = html.slice(0, html.indexOf("</head>"));
  return Object.fromEntries(
    [...head.matchAll(/<meta (?:property|name)="((?:og|twitter):[^"]+)" content="([^"]*)"/g)].map((match) => [match[1], match[2]]),
  );
}

async function cardSize(request: APIRequestContext, url: string) {
  const response = await request.get(url);
  expect(response.status(), url).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  const { width, height } = await sharp(await response.body()).metadata();
  return { width, height };
}

test("an app page has share tags with its own card, which changes with the screenshot", async ({ request, publisher, baseURL }) => {
  const app = await appRow(id);
  const before = await tags(request, `/catalogue/${id}`);
  expect(before).toMatchObject({
    "og:title": app.title,
    "og:site_name": "SPUN",
    "og:image:width": "1200",
    "og:image:height": "630",
    "twitter:card": "summary_large_image",
  });
  expect(before["og:url"]).toBe(new URL(`/catalogue/${id}`, baseURL).href);
  expect(before["og:image"].startsWith(new URL(`/catalogue/${id}/card.png?v=`, baseURL).href)).toBe(true);
  expect(await cardSize(request, before["og:image"])).toEqual({ width: 1200, height: 630 });

  await publisher.uploadScreenshot(id, 1);
  try {
    const after = await tags(request, `/catalogue/${id}`);
    expect(after["og:image"]).not.toBe(before["og:image"]);
    expect(await cardSize(request, after["og:image"])).toEqual({ width: 1200, height: 630 });
  } finally {
    await publisher.clearScreenshot(id, 1);
  }
});

test("/ and other pages share the site's card, also while an app is featured, and an unknown app has none", async ({ request, baseURL }) => {
  const home = await tags(request, "/");
  expect(home["og:title"]).toBe("SPUN");
  expect(home["og:url"]).toBe(new URL("/", baseURL).href.replace(/\/$/, ""));
  expect(home["og:image"]).toBe(new URL("/card.png", baseURL).href);
  const catalogue = await tags(request, "/catalogue");
  expect(catalogue["og:image"]).toBe(new URL("/card.png", baseURL).href);
  expect(await cardSize(request, "/card.png")).toEqual({ width: 1200, height: 630 });
  expect((await request.get("/catalogue/zzzzzz/card.png")).status()).toBe(404);
});
