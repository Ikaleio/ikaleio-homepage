import { ArrowUpRight } from "lucide-react";
import { DitherScene } from "~/components/dither-scene";
import { SectionReveal, RevealItem } from "~/components/section-reveal";
import { useLanguage } from "~/hooks/use-language";
import { usePlate } from "~/hooks/use-plate";

const links = [
  { label: "GitHub", href: "https://github.com/Ikaleio" },
  { label: "Telegram", href: "https://t.me/Ikaleio" },
];

/** How far she rises before her ears meet the buttons, in CSS px. */
const ROOM = 24;

/**
 * Lets her push up all that is above her. Only shifts what is drawn, so the page keeps its height
 * and the scroll bar stays put.
 */
function pushUp(rise: number) {
  const distance = Math.max(0, rise - ROOM);
  for (const element of document.querySelectorAll<HTMLElement>("[data-pushed]")) {
    element.style.translate = distance ? `0 ${-distance}px` : "";
  }
}

export function ContactSection() {
  const { t } = useLanguage();
  const { phone, plate } = usePlate();

  return (
    <section className="px-3 md:px-6">
      {/* The same navy plate as the hero, so that the page ends the way it starts. */}
      <div className="dark relative text-chatcn-fg">
        <div data-pushed className="absolute inset-0 bg-chatcn-bg" />
        <DitherScene
          {...plate}
          alt={t("contactImageAlt")}
          clear="top"
          pixelSize={phone ? 4 : 6}
          onRise={pushUp}
          className="absolute inset-x-0 bottom-0 h-80 md:h-[min(30rem,75svh)]"
        />

        <div data-pushed className="relative">
          <SectionReveal className="flex flex-col items-center px-5 pt-16 pb-32 text-center md:pt-20 md:pb-44">
            <RevealItem>
              <h2 data-smash-target className="font-display text-xl text-chatcn-fg-muted">
                {t("contactTitle")}
              </h2>
            </RevealItem>
            <RevealItem>
              <a
                data-smash-target
                href="mailto:me@ikale.io"
                className="mt-4 block font-display text-[clamp(3rem,12vw,10rem)] leading-none transition-colors hover:text-chatcn-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-chatcn-accent"
              >
                me@ikale.io
              </a>
            </RevealItem>
            <RevealItem className="mt-8 flex gap-2">
              {links.map((link) => (
                <a
                  key={link.label}
                  data-smash-target
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hud-chip bg-chatcn-bg"
                >
                  <span>{link.label}</span>
                  <ArrowUpRight className="size-3.5" />
                </a>
              ))}
            </RevealItem>
          </SectionReveal>
        </div>
      </div>

      <footer
        data-smash-target
        className="flex justify-between py-5 text-xs text-chatcn-fg-subtle"
      >
        <span>© {new Date().getFullYear()} Ikaleio</span>
        <span>{t("madeWith")}</span>
      </footer>
    </section>
  );
}
