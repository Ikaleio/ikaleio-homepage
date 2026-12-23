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
  return [
    { title: "Ikaleio" },
    {
      name: "description",
      content: translations[language].heroBio,
    },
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
        <HeroSection />
        <DubiasSection stars={dubiasStars} fingerprints={fingerprints} />
        <ProjectsSection repos={repos} />
        <ContactSection />
      </main>
    </>
  );
}
