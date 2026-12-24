import { ArrowUpRight, Star } from "lucide-react";
import { SectionReveal, RevealItem } from "~/components/section-reveal";
import { useLanguage } from "~/hooks/use-language";
import type { GitHubRepo } from "~/lib/github.server";
import { cn } from "~/lib/utils";

export function ProjectsSection({ repos }: { repos: GitHubRepo[] }) {
  const { t } = useLanguage();

  if (repos.length === 0) return null;

  return (
    <section className="mx-auto w-full max-w-6xl px-6 py-24 md:px-10 md:py-32">
      <SectionReveal>
        <RevealItem className="mb-6">
          <h2 data-smash-target className="font-display text-xl text-chatcn-fg-muted">
            {t("projectsTitle")}
          </h2>
        </RevealItem>

        <div className="border-t border-chatcn-border">
          {repos.map((repo) => (
            <RevealItem key={repo.name} className="border-b border-chatcn-border">
              <a
                data-smash-target
                href={repo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group grid gap-x-10 gap-y-4 py-8 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chatcn-accent md:py-12 lg:grid-cols-[1fr_20rem] lg:items-center"
              >
                <h3
                  className={cn(
                    "font-display text-[1.75rem] leading-tight wrap-anywhere transition-colors group-hover:text-chatcn-accent md:text-5xl",
                    repo.archived && "text-chatcn-fg-subtle"
                  )}
                >
                  {repo.name}
                </h3>

                <div className="flex items-end gap-4">
                  <div className="flex-1">
                    {repo.description && (
                      <p className="text-sm leading-relaxed text-pretty">{repo.description}</p>
                    )}
                    <div className="mt-2 flex items-center gap-4 text-xs text-chatcn-fg-muted">
                      {repo.language && (
                        <span className="flex items-center gap-1.5">
                          <span
                            className="size-2"
                            style={{ backgroundColor: repo.language.color ?? "currentColor" }}
                          />
                          {repo.language.name}
                        </span>
                      )}
                      {repo.stars > 0 && (
                        <span className="flex items-center gap-1 tabular-nums">
                          <Star className="size-3" />
                          {repo.stars}
                        </span>
                      )}
                      {repo.archived && <span>{t("projectArchived")}</span>}
                    </div>
                  </div>
                  <ArrowUpRight className="size-5 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>
              </a>
            </RevealItem>
          ))}
        </div>
      </SectionReveal>
    </section>
  );
}
