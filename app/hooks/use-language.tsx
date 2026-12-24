import { createContext, useCallback, useContext, useRef, useState } from "react";
import { blend } from "~/lib/blend";
import {
  type Language,
  type TranslationKey,
  fontsHref,
  languageCookie,
  languages,
  translations,
} from "~/lib/i18n";

interface LanguageContextValue {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

/** How long a switch waits for its fonts, in ms. */
const FONT_PATIENCE = 1500;

/** Loads the fonts for all text in a language. */
async function loadFonts(language: Language) {
  const info = languages[language];
  if (!("script" in info)) return;
  const href = fontsHref(info.script);
  if (![...document.styleSheets].some((sheet) => sheet.href === href)) {
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href });
    const loaded = new Promise((resolve) => (link.onload = link.onerror = resolve));
    document.head.append(link);
    await loaded;
  }
  const text = Object.values(translations[language]).join("");
  await Promise.allSettled([
    document.fonts.load(`500 1em "Noto Serif ${info.script}"`, text),
    document.fonts.load(`400 1em "Noto Sans ${info.script}"`, text),
  ]);
}

export function LanguageProvider({
  initialLanguage,
  children,
}: {
  initialLanguage: Language;
  children: React.ReactNode;
}) {
  const [language, setLanguageState] = useState(initialLanguage);
  const chosenRef = useRef(initialLanguage);

  const setLanguage = useCallback(async (next: Language) => {
    chosenRef.current = next;
    // A cookie (not localStorage) so the server renders this language next time.
    document.cookie = `${languageCookie}=${next}; path=/; max-age=31536000; samesite=lax`;
    // Fonts first, so that the text does not change its shape after the switch.
    await Promise.race([
      loadFonts(next),
      new Promise((resolve) => setTimeout(resolve, FONT_PATIENCE)),
    ]);
    if (chosenRef.current !== next) return;
    blend(() => {
      setLanguageState(next);
      document.documentElement.lang = languages[next].tag;
    });
  }, []);

  const t = useCallback(
    (key: TranslationKey) => {
      return translations[language][key];
    },
    [language]
  );

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
}
