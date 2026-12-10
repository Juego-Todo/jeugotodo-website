import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { InteriorPage } from "@/components/InteriorPage";
import { BreadcrumbJsonLd } from "@/components/BreadcrumbJsonLd";
import { pageContent, type PageSlug } from "@/data/site";
import { getLegalPage, isLegalPageSlug } from "@/data/legal-pages";
import { resolveBreadcrumbs } from "@/lib/navigation/breadcrumbs";
import { hubSeo } from "@/lib/seo/hub-meta";
import { buildPageMetadata } from "@/lib/seo/metadata";

type PageProps = {
  params: Promise<{ slug: string }>;
};

// Slugs that have their own app/<slug>/page.tsx. Prerendering them here too
// makes the build emit a static <slug>.html from this catch-all that is served
// instead of the dedicated (dynamic) page, e.g. /latayanology showed the old
// licensed-only fighter list instead of the imported fight records.
const DEDICATED_ROUTES = new Set(["latayanology"]);

export function generateStaticParams() {
  return Object.keys(pageContent)
    .filter((slug) => !DEDICATED_ROUTES.has(slug))
    .map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const content = pageContent[slug as PageSlug];

  if (!content) {
    return {};
  }

  if (slug === "registration") {
    return buildPageMetadata({
      title: "Create Account",
      description: "Create your Juego Todo account to register as a fighter, member, or official.",
      path: "/login",
      noIndex: true,
    });
  }

  const seo = hubSeo[slug as PageSlug];
  const legalDescription = isLegalPageSlug(slug) ? getLegalPage(slug)?.metaDescription : undefined;

  return buildPageMetadata({
    title: seo?.title ?? content.title,
    description: seo?.description ?? legalDescription ?? content.intro,
    path: `/${slug}`,
    image: seo?.image,
    keywords: seo?.keywords,
  });
}

export default async function Page({ params }: PageProps) {
  const { slug } = await params;

  if (!(slug in pageContent)) {
    notFound();
  }

  // Lead-capture registration page retired — send users to real account signup.
  if (slug === "registration") {
    redirect("/login?mode=register");
  }

  return (
    <>
      <BreadcrumbJsonLd items={resolveBreadcrumbs(`/${slug}`)} />
      <InteriorPage slug={slug as PageSlug} />
    </>
  );
}
