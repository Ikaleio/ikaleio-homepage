import { trackOnce } from "~/lib/track";

let recording: HTMLAudioElement | undefined;

/**
 * Reads the name aloud. This is a recording, because the voices on each device read the name their own
 * way. It was made with Kokoro, voice `af_bella`, from the phonemes `ikalˈio!`.
 */
export function sayName() {
  recording ??= new Audio("/audio/ikaleio.mp3");
  recording.currentTime = 0;
  void recording.play();
  trackOnce("name_played");
}
