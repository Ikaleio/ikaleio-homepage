import { ArrowUpRight, Star } from "lucide-react";
import { SectionReveal, RevealItem } from "~/components/section-reveal";
import { useLanguage } from "~/hooks/use-language";
import type { GitHubRepo } from "~/lib/github.server";

export function ProjectsSection({ repos }: { repos: GitHubRepo[] }) {
  const { t } = useLanguage();

  if (repos.length === 0) return null;

  return (
    <section className="mx-auto w-full max-w-6xl px-6 py-20 md:px-10">
      <SectionReveal>
        <RevealItem className="mb-8">
          <div data-smash-target>
            <p className="hud-label">{"// projects"}</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight">
              {t("projectsTitle")}
            </h2>
            <p className="mt-1 text-sm text-chatcn-fg-muted">{t("projectsSubtitle")}</p>
          </div>
        </RevealItem>

        <div className="grid border-t border-l border-chatcn-border sm:grid-cols-2 lg:grid-cols-3">
          {repos.map((repo, index) => (
            <RevealItem key={repo.name} className="border-r border-b border-chatcn-border">
              <a
                data-smash-target
                href={repo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex h-full flex-col gap-3 p-5 transition-colors hover:bg-chatcn-bg-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-chatcn-accent"
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="truncate text-sm font-medium transition-colors group-hover:text-chatcn-accent">
                    {repo.name}
                  </h3>
                  <span className="hud-label tabular-nums">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>

                {repo.description && (
                  <p className="line-clamp-2 text-xs leading-relaxed text-chatcn-fg-muted">
                    {repo.description}
                  </p>
                )}

                <div className="mt-auto flex items-center gap-4 pt-2 text-xs text-chatcn-fg-subtle">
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
                  <ArrowUpRight className="ms-auto size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
              </a>
            </RevealItem>
          ))}
        </div>
      </SectionReveal>
    </section>
  );
}
