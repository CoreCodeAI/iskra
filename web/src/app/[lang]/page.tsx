import { notFound } from "next/navigation";
import Experience from "@/components/Experience";
import Nav from "@/components/Nav";
import Hero from "@/components/Hero";
import Models from "@/components/Models";
import OneLine from "@/components/OneLine";
import VideoStudio from "@/components/VideoStudio";
import Features from "@/components/Features";
import Business from "@/components/Business";
import Faq from "@/components/Faq";
import FinalCta from "@/components/FinalCta";
import StructuredData from "@/components/StructuredData";
import { hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { getNavLinks } from "@/lib/nav";

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const navLinks = await getNavLinks();

  return (
    <>
      <StructuredData locale={lang} dict={dict} />
      <a href="#models" className="skip-link">
        {dict.common.skip}
      </a>
      <Experience />
      <Nav links={navLinks} />
      <main className="relative">
        <Hero />
        <Models />
        <OneLine />
        <VideoStudio />
        <Features />
        <Business />
        <Faq />
        <FinalCta />
      </main>
    </>
  );
}
