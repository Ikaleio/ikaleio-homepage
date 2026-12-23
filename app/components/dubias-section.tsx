import { useState } from "react";
import { ArrowUpRight, Star } from "lucide-react";
import { DitherFingerprint } from "~/components/dither-fingerprint";
import { NumberField } from "~/components/number-field";
import { SectionReveal, RevealItem } from "~/components/section-reveal";
import { useLanguage } from "~/hooks/use-language";
import type { DubiasFingerprint } from "~/lib/dubias.server";

export function DubiasSection({
  stars,
  fingerprints,
}: {
  stars: number | null;
  fingerprints: DubiasFingerprint[];
}) {
  const { t } = useLanguage();
  const [current, setCurrent] = useState(0);

  return (
    <section className="relative isolate">
      <NumberField fingerprint={fingerprints[current]} />
      <SectionReveal className="mx-auto grid min-h-svh w-full max-w-6xl content-center items-center gap-10 px-6 py-20 md:grid-cols-2 md:gap-14 md:px-10">
        <RevealItem>
          <div data-smash-target>
            <DitherFingerprint
              fingerprints={fingerprints}
              current={current}
              onChange={setCurrent}
            />
          </div>
        </RevealItem>

        <RevealItem>
          <div data-smash-target data-quiet className="flex flex-col gap-5">
            <p className="hud-label">{"// featured"}</p>
            <h2 className="text-4xl font-semibold tracking-tight">Dubias</h2>
            <p className="text-base leading-relaxed text-pretty">{t("dubiasTagline")}</p>
            <p className="text-sm leading-relaxed text-pretty text-chatcn-fg-muted">
              {t("dubiasBody")}
            </p>
            <p className="flex items-center gap-3 text-xs text-chatcn-fg-muted">
              <span aria-hidden className="text-chatcn-accent">
                &gt;
              </span>
              <code>bunx lmfpd@latest --help</code>
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href="https://lm.ikale.io"
                target="_blank"
                rel="noopener noreferrer"
                className="hud-chip"
              >
                lm.ikale.io
                <ArrowUpRight className="size-3.5" />
              </a>
              <a
                href="https://github.com/Ikaleio/dubias"
                target="_blank"
                rel="noopener noreferrer"
                className="hud-chip"
              >
                GitHub
                {stars !== null && (
                  <span className="flex items-center gap-1 tabular-nums">
                    <Star className="size-3" />
                    {stars.toLocaleString("en-US")}
                  </span>
                )}
                <ArrowUpRight className="size-3.5" />
              </a>
            </div>
          </div>
        </RevealItem>
      </SectionReveal>
    </section>
  );
}
