import { Languages, Moon, Sun } from "lucide-react";
import { useLanguage } from "~/hooks/use-language";
import { useTheme } from "~/hooks/use-theme";

export function NavHeader() {
  const { isDark, toggleTheme } = useTheme();
  const { language, toggleLanguage } = useLanguage();

  return (
    <header className="fixed inset-x-0 top-0 z-50 bg-chatcn-bg/80 backdrop-blur-sm">
      <div className="flex h-14 items-center justify-between px-3 md:px-6">
        <a href="/" className="font-display text-xl">
          ikaleio
          <span aria-hidden className="ms-0.5 inline-block h-0.5 w-2.5 bg-chatcn-accent" />
        </a>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLanguage}
            className="hud-chip"
            aria-label="Toggle language"
          >
            <Languages className="size-3.5" />
            {language === "zh" ? "EN" : "中"}
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="hud-chip px-2"
            aria-label="Toggle theme"
          >
            {isDark ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
          </button>
        </div>
      </div>
    </header>
  );
}
