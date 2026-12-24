import type { Route } from "./+types/_index";
import { useLoaderData } from "react-router";
import { fetchFingerprints } from "~/lib/dubias.server";
import { fetchGitHubData } from "~/lib/github.server";
import { translations } from "~/lib/i18n";
import { NavHeader } from "~/components/nav-header";
import { HeroSection } from "~/components/hero-section";
import { DubiasSection } from "~/components/dubias-section";
import { ProjectsSection } from "~/components/projects-section";
import { ContactSection } from "~/components/contact-section";

export function meta({ matches }: Route.MetaArgs) {
  const { language } = matches[0].data;
  // No description on purpose: link cards fall back to it, and they should show only the cover.
  return [
    { title: "Ikaleio" },
    { property: "og:type", content: "website" },
    { property: "og:url", content: "https://ikale.io" },
    { property: "og:title", content: "Ikaleio" },
    { property: "og:image", content: "https://ikale.io/images/cover.png?v=2" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: translations[language].heroImageAlt },
    { name: "twitter:card", content: "summary_large_image" },
  ];
}

export async function loader() {
  const [github, fingerprints] = await Promise.all([
    fetchGitHubData(),
    fetchFingerprints(),
  ]);
  return { ...github, fingerprints };
}

export default function Index() {
  const { repos, dubiasStars, fingerprints } = useLoaderData<typeof loader>();

  return (
    <>
      <NavHeader />
      <main>
        <div data-pushed>
          <HeroSection />
          <DubiasSection stars={dubiasStars} fingerprints={fingerprints} />
          <ProjectsSection repos={repos} />
        </div>
        <ContactSection />
      </main>
    </>
  );
}
