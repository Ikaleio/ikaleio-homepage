export type Language = "zh" | "en";

export const defaultLanguage: Language = "en";

export const languageCookie = "lang";

export const htmlLang: Record<Language, string> = { zh: "zh-CN", en: "en" };

/** The language the visitor switched to, or else the one their browser prefers. */
export function detectLanguage(headers: Headers): Language {
  const chosen = headers
    .get("Cookie")
    ?.split(";")
    .map((part) => part.trim().split("="))
    .find(([name]) => name === languageCookie)?.[1];
  if (chosen === "zh" || chosen === "en") return chosen;

  // Browsers list languages in order of preference.
  const preferred = headers
    .get("Accept-Language")
    ?.split(",")
    .map((tag) => tag.trim().slice(0, 2).toLowerCase())
    .find((tag) => tag === "zh" || tag === "en");
  return preferred === "zh" ? "zh" : defaultLanguage;
}

export const translations = {
  zh: {
    heroName: "Ikaleio",
    heroTitle: "He / His",
    heroBio: "爱好计算机科学的大学生，具有一定 SWE 和 AI 方向经验。",
    heroImageAlt: "插画：夕阳下的列车车厢里，抱着书的白发猫耳少女",
    projectsTitle: "项目",
    projectsSubtitle: "近期开源项目",
    contactTitle: "联系我",
    contactSubtitle: "欢迎通过以下方式找到我",
    contactGithub: "GitHub",
    contactTelegram: "Telegram",
    contactEmail: "邮箱",
    madeWith: "用 ❤ 构建",
  },
  en: {
    heroName: "Ikaleio",
    heroTitle: "He / His",
    heroBio:
      "A college student who loves computer science, with some experience in SWE and AI.",
    heroImageAlt:
      "Illustration: a white-haired cat-eared girl holding a book in a train carriage at sunset",
    projectsTitle: "Projects",
    projectsSubtitle: "Recent open-source work",
    contactTitle: "Contact",
    contactSubtitle: "Feel free to reach out",
    contactGithub: "GitHub",
    contactTelegram: "Telegram",
    contactEmail: "Email",
    madeWith: "Built with ❤",
  },
} as const;

export type TranslationKey = keyof (typeof translations)["zh"];
