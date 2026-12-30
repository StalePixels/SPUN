import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { parseAppId } from "@/lib/apps";
import { appView } from "@/lib/catalogue";
import { liveFeature } from "@/lib/featured";
import { FEATURED, parsePage, parseQuery } from "@/lib/rules";
import { requireRegistration } from "@/lib/session";
import { appCardUrl, shareTags } from "@/lib/share";
import { Catalogue } from "../../Catalogue";
import { AppPage } from "./AppPage";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const view = await appView((await params).slug);
  if (!view) {
    return {};
  }
  const { app } = view;
  const title = `${app.title} - SPUN`;
  const description = app.description || undefined;
  return {
    title,
    description,
    ...shareTags({ title: app.title, description, url: `/catalogue/${app.id}`, card: await appCardUrl(app), alt: app.title }),
  };
}

// An app id, featured and a category slug never clash (checkCategorySlug).
export default async function CatalogueEntry({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string | string[]; q?: string | string[]; without?: string | string[] }>;
}) {
  await requireRegistration();
  const { slug } = await params;
  if (slug === FEATURED) {
    const feature = await liveFeature();
    if (!feature) {
      notFound();
    }
    redirect(`/catalogue/${feature.appId}`);
  }
  if (parseAppId(slug)) {
    return <AppPage id={slug} />;
  }
  const { page, q, without } = await searchParams;
  return <Catalogue slug={slug} page={parsePage(page)} query={parseQuery(q)} without={without} />;
}
