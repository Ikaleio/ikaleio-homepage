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
    dubiasTagline: "让模型随手写几百个整数，识别 API 背后的大语言模型。",
    dubiasBody:
      "爱写哪些数、用几结尾、写到后面会不会变，写完一个往哪儿跳、跳多远，几次回答之间有多像，都是线索。Dubias 拿这些和参考库里的模型逐一比对，排出最接近的几个。",
    dubiasFavorite: "最爱写",
    dubiasPrintAlt: "由抖动像素画成的指纹，形状来自模型写随机数时的真实偏好",
    projectsTitle: "更多项目",
    projectsSubtitle: "其他开源项目",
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
    dubiasTagline:
      "Fingerprint the language model behind an API with a few hundred integers.",
    dubiasBody:
      "The numbers it likes, the digits they end in, how that drifts over a reply, where it jumps next and how far, how alike its replies are. Dubias checks all of it against a library of known models and ranks the closest matches.",
    dubiasFavorite: "Favorite",
    dubiasPrintAlt:
      "A fingerprint in dithered pixels, shaped by the numbers a model really picks at random",
    projectsTitle: "More projects",
    projectsSubtitle: "Other open-source work",
    contactTitle: "Contact",
    contactSubtitle: "Feel free to reach out",
    contactGithub: "GitHub",
    contactTelegram: "Telegram",
    contactEmail: "Email",
    madeWith: "Built with ❤",
  },
} as const;

export type TranslationKey = keyof (typeof translations)["zh"];
