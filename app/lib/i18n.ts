interface LanguageInfo {
  /** Its own name, for the menu. */
  name: string;
  /** For the `lang` attribute. */
  tag: string;
  /** The Noto fonts with its forms of the characters, if the Simplified Chinese ones will not do. */
  script?: "TC" | "JP";
}

export const languages = {
  en: { name: "English", tag: "en" },
  zh: { name: "简体中文", tag: "zh-CN" },
  "zh-TW": { name: "繁體中文", tag: "zh-TW", script: "TC" },
  ja: { name: "日本語", tag: "ja", script: "JP" },
  fr: { name: "Français", tag: "fr" },
  de: { name: "Deutsch", tag: "de" },
} as const satisfies Record<string, LanguageInfo>;

export type Language = keyof typeof languages;

export const defaultLanguage: Language = "en";

export const languageCookie = "lang";

export function fontsHref(script: "SC" | "TC" | "JP") {
  return `https://fonts.googleapis.com/css2?family=Noto+Sans+${script}:wght@400;500&family=Noto+Serif+${script}:wght@500&display=swap`;
}

function isLanguage(value: string | undefined): value is Language {
  return value !== undefined && Object.hasOwn(languages, value);
}

/** The language for a tag like `fr-CA`, if the site has it. */
function matchLanguage(tag: string) {
  if (/^zh-(hant|tw|hk|mo)\b/i.test(tag)) return "zh-TW";
  const base = tag.split("-")[0].toLowerCase();
  return isLanguage(base) ? base : undefined;
}

/** The language the visitor switched to, or else the one their browser prefers. */
export function detectLanguage(headers: Headers): Language {
  const chosen = headers
    .get("Cookie")
    ?.split(";")
    .map((part) => part.trim().split("="))
    .find(([name]) => name === languageCookie)?.[1];
  if (isLanguage(chosen)) return chosen;

  // Browsers list languages in order of preference.
  const preferred = headers
    .get("Accept-Language")
    ?.split(",")
    .map((entry) => matchLanguage(entry.split(";")[0].trim()))
    .find((language) => language !== undefined);
  return preferred ?? defaultLanguage;
}

const en = {
  heroName: "Ikaleio",
  heroReading: "/ikaˈlio/",
  heroListen: "Hear the name",
  heroTitle: "He / His",
  heroBio: "A college student who loves computer science, with some experience in SWE and AI.",
  heroImageAlt:
    "Illustration: a white-haired cat-eared girl holding a book in a train carriage at sunset",
  dubiasTagline: "Fingerprint the language model behind an API with a few hundred integers.",
  dubiasBody:
    "The numbers it likes, the digits they end in, how that drifts over a reply, where it jumps next and how far, how alike its replies are. Dubias checks all of it against a library of known models and ranks the closest matches.",
  dubiasFavorite: "Favorite",
  dubiasPrintAlt:
    "A fingerprint in dithered pixels, shaped by the numbers a model really picks at random",
  projectsTitle: "More projects",
  projectArchived: "Archived",
  contactTitle: "Contact",
  contactImageAlt: "Illustration: the cat-eared girl peeking over the bottom edge of the page",
  madeWith: "Built with ❤",
  language: "Language",
  theme: "Theme",
  themeSystem: "System",
  themeLight: "Light",
  themeDark: "Dark",
};

export type TranslationKey = keyof typeof en;

export const translations: Record<Language, Record<TranslationKey, string>> = {
  en,
  zh: {
    heroName: "Ikaleio",
    heroReading: "/ikaˈlio/",
    heroListen: "听听怎么念",
    heroTitle: "He / His",
    heroBio: "爱好计算机科学的大学生，具有一定 SWE 和 AI 方向经验。",
    heroImageAlt: "插画：夕阳下的列车车厢里，抱着书的白发猫耳少女",
    dubiasTagline: "让模型随手写几百个整数，识别 API 背后的大语言模型。",
    dubiasBody:
      "爱写哪些数、用几结尾、写到后面会不会变，写完一个往哪儿跳、跳多远，几次回答之间有多像，都是线索。Dubias 拿这些和参考库里的模型逐一比对，排出最接近的几个。",
    dubiasFavorite: "最爱写",
    dubiasPrintAlt: "由抖动像素画成的指纹，形状来自模型写随机数时的真实偏好",
    projectsTitle: "更多项目",
    projectArchived: "已归档",
    contactTitle: "联系我",
    contactImageAlt: "插画：白发猫耳少女从页面底边探出半个脑袋",
    madeWith: "用 ❤ 构建",
    language: "语言",
    theme: "主题",
    themeSystem: "跟随系统",
    themeLight: "浅色",
    themeDark: "深色",
  },
  "zh-TW": {
    heroName: "Ikaleio",
    heroReading: "/ikaˈlio/",
    heroListen: "聽聽怎麼唸",
    heroTitle: "He / His",
    heroBio: "熱愛電腦科學的大學生，具備一些 SWE 和 AI 方面的經驗。",
    heroImageAlt: "插畫：夕陽下的列車車廂裡，抱著書的白髮貓耳少女",
    dubiasTagline: "讓模型隨手寫幾百個整數，辨識 API 背後的大型語言模型。",
    dubiasBody:
      "愛寫哪些數、用幾結尾、寫到後面會不會變，寫完一個往哪裡跳、跳多遠，幾次回答之間有多像，都是線索。Dubias 拿這些和參考庫裡的模型逐一比對，排出最接近的幾個。",
    dubiasFavorite: "最愛寫",
    dubiasPrintAlt: "由遞色像素畫成的指紋，形狀來自模型寫亂數時的真實偏好",
    projectsTitle: "更多專案",
    projectArchived: "已封存",
    contactTitle: "聯絡我",
    contactImageAlt: "插畫：白髮貓耳少女從頁面底部探出半顆頭",
    madeWith: "用 ❤ 打造",
    language: "語言",
    theme: "主題",
    themeSystem: "跟隨系統",
    themeLight: "淺色",
    themeDark: "深色",
  },
  ja: {
    heroName: "Ikaleio",
    heroReading: "イカリオ",
    heroListen: "名前の読みを聞く",
    heroTitle: "He / His",
    heroBio: "コンピュータサイエンスが好きな大学生。SWE と AI の経験が少しあります。",
    heroImageAlt: "イラスト：夕暮れの列車の中で本を抱える、白い髪の猫耳の少女",
    dubiasTagline:
      "モデルに数百個の整数を書かせて、API の裏にある大規模言語モデルを見分けます。",
    dubiasBody:
      "よく書く数、末尾の数字、書き進めるうちに出る変化、次の数へ跳ぶ向きと幅、回答どうしの似かた。そのすべてが手がかりです。Dubias はこれらを既知のモデルのライブラリと照合し、近いものから順に並べます。",
    dubiasFavorite: "お気に入り",
    dubiasPrintAlt:
      "ディザリングのピクセルで描いた指紋。形はモデルが乱数を書くときの実際の偏りから生まれる",
    projectsTitle: "ほかのプロジェクト",
    projectArchived: "アーカイブ済み",
    contactTitle: "連絡先",
    contactImageAlt: "イラスト：ページの下端から顔をのぞかせる猫耳の少女",
    madeWith: "❤ を込めて制作",
    language: "言語",
    theme: "テーマ",
    themeSystem: "システム",
    themeLight: "ライト",
    themeDark: "ダーク",
  },
  // Straight apostrophes, because the Noto Sans for Chinese draws curly ones as wide as a character.
  fr: {
    heroName: "Ikaleio",
    heroReading: "/ikaˈlio/",
    heroListen: "Écouter le nom",
    heroTitle: "He / His",
    heroBio:
      "Étudiant passionné d'informatique, avec un peu d'expérience en développement logiciel et en IA.",
    heroImageAlt:
      "Illustration : une jeune fille aux cheveux blancs et aux oreilles de chat, un livre dans les bras, dans un wagon au coucher du soleil",
    dubiasTagline:
      "Identifie le modèle de langage derrière une API à partir de quelques centaines d'entiers.",
    dubiasBody:
      "Les nombres qu'il préfère, leur dernier chiffre, leur évolution au fil d'une réponse, le sens et l'ampleur des sauts de l'un à l'autre, la ressemblance entre ses réponses : tout est indice. Dubias compare le tout à une bibliothèque de modèles connus et classe les plus proches.",
    dubiasFavorite: "Favori",
    dubiasPrintAlt:
      "Une empreinte digitale en pixels tramés, façonnée par les nombres qu'un modèle choisit vraiment au hasard",
    projectsTitle: "Autres projets",
    projectArchived: "Archivé",
    contactTitle: "Contact",
    contactImageAlt:
      "Illustration : la fille aux oreilles de chat pointe la tête au bas de la page",
    madeWith: "Fait avec ❤",
    language: "Langue",
    theme: "Thème",
    themeSystem: "Système",
    themeLight: "Clair",
    themeDark: "Sombre",
  },
  de: {
    heroName: "Ikaleio",
    heroReading: "/ikaˈlio/",
    heroListen: "Namen anhören",
    heroTitle: "He / His",
    heroBio:
      "Informatikbegeisterter Student mit etwas Erfahrung in Softwareentwicklung und KI.",
    heroImageAlt:
      "Illustration: ein weißhaariges Mädchen mit Katzenohren hält bei Sonnenuntergang in einem Zugwagen ein Buch im Arm",
    dubiasTagline:
      "Erkennt an ein paar Hundert ganzen Zahlen, welches Sprachmodell hinter einer API steckt.",
    dubiasBody:
      "Welche Zahlen es mag, auf welche Ziffern sie enden, wie sich das im Lauf einer Antwort verschiebt, wohin und wie weit es als Nächstes springt, wie ähnlich sich seine Antworten sind: Alles ist ein Hinweis. Dubias vergleicht das mit einer Bibliothek bekannter Modelle und listet die ähnlichsten auf.",
    dubiasFavorite: "Lieblingszahl",
    dubiasPrintAlt:
      "Ein Fingerabdruck aus gerasterten Pixeln, geformt von den Zahlen, die ein Modell wirklich zufällig wählt",
    projectsTitle: "Weitere Projekte",
    projectArchived: "Archiviert",
    contactTitle: "Kontakt",
    contactImageAlt:
      "Illustration: das Mädchen mit den Katzenohren lugt über den unteren Rand der Seite",
    madeWith: "Mit ❤ gebaut",
    language: "Sprache",
    theme: "Farbschema",
    themeSystem: "System",
    themeLight: "Hell",
    themeDark: "Dunkel",
  },
};
