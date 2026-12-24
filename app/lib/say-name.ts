import type { Language } from "~/lib/i18n";

/**
 * Reads the name aloud. Voices do not know IPA, but Italian spelling comes out as /ikaˈlio/, and of the
 * voices that get it right the Italian one sounds the least flat.
 */
export function sayName(language: Language) {
  if (!("speechSynthesis" in window)) return;
  const [text, voice] = language === "ja" ? ["イカリオ", "ja-JP"] : ["Icalìo", "it-IT"];
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voice;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}
