import { Languages, Monitor, Moon, Sun } from "lucide-react";
import { ChipMenu } from "~/components/chip-menu";
import { useLanguage } from "~/hooks/use-language";
import { useTheme } from "~/hooks/use-theme";
import { type Language, languages } from "~/lib/i18n";

const languageOptions = (Object.keys(languages) as Language[]).map((language) => ({
  value: language,
  name: languages[language].name,
}));

const themeIcons = { system: Monitor, light: Sun, dark: Moon };

export function NavHeader() {
  const { theme, setTheme } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const ThemeIcon = themeIcons[theme];
  const themeOptions = [
    { value: "system", name: t("themeSystem"), icon: <Monitor className="size-3.5" /> },
    { value: "light", name: t("themeLight"), icon: <Sun className="size-3.5" /> },
    { value: "dark", name: t("themeDark"), icon: <Moon className="size-3.5" /> },
  ] as const;

  return (
    <header className="fixed inset-x-0 top-0 z-50 bg-chatcn-bg/80 backdrop-blur-sm">
      <div className="flex h-14 items-center justify-between px-3 md:px-6">
        <a href="/" className="font-display text-xl">
          ikaleio
          <span aria-hidden className="ms-0.5 inline-block h-0.5 w-2.5 bg-chatcn-accent" />
        </a>

        <div className="flex items-center gap-2">
          <ChipMenu
            label={t("language")}
            value={language}
            options={languageOptions}
            onChange={setLanguage}
          >
            <Languages className="size-3.5" />
            <span>{languages[language].name}</span>
          </ChipMenu>
          <ChipMenu label={t("theme")} value={theme} options={themeOptions} onChange={setTheme}>
            <ThemeIcon className="size-3.5" />
          </ChipMenu>
        </div>
      </div>
    </header>
  );
}
