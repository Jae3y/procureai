import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideArticle } from "@/components/guide-article";
import { env } from "@/lib/env";
import { guideBySlug } from "@/lib/guides";
import { pageAccount } from "@/lib/http/page-auth";
import { pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const guide = guideBySlug((await params).slug);
  if (!guide) return { title: "Page not found · ProcureAI", robots: { index: false } };
  return pageMetadata({ path: `/guides/${guide.slug}`, title: `${guide.title} · ProcureAI`, description: guide.description });
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const guide = guideBySlug((await params).slug);
  if (!guide) notFound();
  return <GuideArticle guide={guide} signedIn={Boolean(await pageAccount())} graceHours={env().DELIVERY_GRACE_HOURS} />;
}
