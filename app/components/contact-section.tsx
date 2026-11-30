import { ArrowUpRight } from "lucide-react";
import { SectionReveal, RevealItem } from "~/components/section-reveal";
import { useLanguage } from "~/hooks/use-language";

export function ContactSection() {
  const { t } = useLanguage();

  const links = [
    { label: t("contactGithub"), value: "github.com/Ikaleio", href: "https://github.com/Ikaleio" },
    { label: t("contactTelegram"), value: "t.me/Ikaleio", href: "https://t.me/Ikaleio" },
    { label: t("contactEmail"), value: "me@ikale.io", href: "mailto:me@ikale.io" },
  ];

  return (
    <section className="mx-auto w-full max-w-6xl px-6 py-20 md:px-10">
      <SectionReveal>
        <RevealItem className="mb-8">
          <div data-smash-target>
            <p className="hud-label">{"// contact"}</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight">
              {t("contactTitle")}
            </h2>
            <p className="mt-1 text-sm text-chatcn-fg-muted">{t("contactSubtitle")}</p>
          </div>
        </RevealItem>

        <div className="border-t border-chatcn-border">
          {links.map((link) => {
            const external = link.href.startsWith("https://");
            return (
              <RevealItem key={link.href} className="border-b border-chatcn-border">
                <a
                  data-smash-target
                  href={link.href}
                  target={external ? "_blank" : undefined}
                  rel={external ? "noopener noreferrer" : undefined}
                  className="group flex items-center gap-4 py-4 text-sm transition-colors hover:text-chatcn-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chatcn-accent"
                >
                  <span className="hud-label w-24 shrink-0 group-hover:text-chatcn-accent">
                    {link.label}
                  </span>
                  <span className="truncate">{link.value}</span>
                  <ArrowUpRight className="ms-auto size-4 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </a>
              </RevealItem>
            );
          })}
        </div>
      </SectionReveal>

      <footer
        data-smash-target
        className="mt-20 flex justify-between text-xs text-chatcn-fg-subtle"
      >
        <span>© {new Date().getFullYear()} Ikaleio</span>
        <span>{t("madeWith")}</span>
      </footer>
    </section>
  );
}
