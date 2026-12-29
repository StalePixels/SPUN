import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { crc32 } from "node:zlib";
import type { Metadata } from "next";
import type { AppId } from "./apps";
import { publicApp } from "./catalogue";
import { oneAtATime } from "./nxi";
import { mainScreenshots } from "./screenshots";
import { CARD_HEIGHT, CARD_WIDTH, drawCard } from "./sharecard";
import { readScreenshotPng } from "./storage";

export const SITE_CARD = "/card.png";

const placeholder = () => readFile(path.join(process.cwd(), "public", "placeholder.png"));

// The Open Graph tags of a page. url is left out for the tags that several pages share.
export function shareTags({ title, description, url, card, alt }: { title: string; description?: string; url?: string; card: string; alt: string }): Metadata {
  return {
    openGraph: {
      type: "website",
      siteName: "SPUN",
      locale: "en_GB",
      title,
      description,
      url,
      images: [{ url: card, type: "image/png", width: CARD_WIDTH, height: CARD_HEIGHT, alt }],
    },
    twitter: { card: "summary_large_image" },
  };
}

// v changes with everything the card shows, so other sites and browsers can keep a card for good.
export async function appCardUrl(app: { id: AppId; title: string; username: string | null }): Promise<string> {
  const shot = (await mainScreenshots([app.id])).get(app.id);
  const version = crc32(JSON.stringify([app.title, app.username, shot?.url]));
  return `/catalogue/${app.id}/card.png?v=${version.toString(16)}`;
}

export async function appCard(id: AppId): Promise<Buffer | null> {
  const app = await publicApp(id);
  if (!app) {
    return null;
  }
  const picture = (await readScreenshotPng(id, 1)) ?? (await placeholder());
  return oneAtATime(() => drawCard({ picture, title: app.title, line: app.username ?? "", footer: "SPUN" }));
}

export async function siteCard(): Promise<Buffer> {
  const picture = await placeholder();
  return oneAtATime(() => drawCard({ picture, title: "SPUN", line: "Apps for the ZX Spectrum Next", footer: "" }));
}

export function cardResponse(card: Buffer | null, cacheControl: string): Response {
  if (!card) {
    return new Response(null, { status: 404 });
  }
  return new Response(new Uint8Array(card), {
    headers: { "Content-Type": "image/png", "Content-Length": String(card.length), "Cache-Control": cacheControl },
  });
}
