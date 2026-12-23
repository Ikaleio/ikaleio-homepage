import { bayerMatrix } from "~/lib/chatcn-pro-dither";

/** CSS px per dither cell. */
const CELL = 2;
/** Bayer matrix side, in cells. */
const SIDE = 8;
const STEPS = 16;
const DURATION = 900;
/** How long the wave takes to travel one CSS px from its origin, in ms. */
const DELAY_PER_PX = 0.8;

/** Mask tiles from empty to solid: tile n keeps the cells whose Bayer threshold is below n / STEPS. */
function maskTiles() {
  const cell = Math.max(1, Math.round(CELL * window.devicePixelRatio));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIDE * cell;
  const ctx = canvas.getContext("2d")!;
  const matrix = bayerMatrix(SIDE);

  return Array.from({ length: STEPS + 1 }, (_, step) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    matrix.forEach((threshold, i) => {
      if (threshold < step / STEPS) {
        ctx.fillRect((i % SIDE) * cell, Math.floor(i / SIDE) * cell, cell, cell);
      }
    });
    return `url(${canvas.toDataURL()})`;
  });
}

/**
 * Brings elements hidden with `visibility` back through an ordered dither. The ones on screen
 * follow a wave from `origin` (viewport px); the rest wait until they are scrolled into view.
 */
export function ditherIn(elements: HTMLElement[], origin: { x: number; y: number }) {
  const keyframes = maskTiles().map((maskImage) => ({
    maskImage,
    maskSize: `${SIDE * CELL}px`,
    easing: "step-end",
  }));
  const animations = new Map<Element, Animation>();
  const observer = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      animations.get(target)?.play();
      observer.unobserve(target);
    }
  });

  for (const element of elements) {
    const rect = element.getBoundingClientRect();
    const distance = Math.hypot(
      rect.left + rect.width / 2 - origin.x,
      rect.top + rect.height / 2 - origin.y
    );
    const animation = element.animate(keyframes, {
      duration: DURATION,
      delay: rect.top < window.innerHeight ? distance * DELAY_PER_PX : 0,
      fill: "backwards",
    });
    animation.pause();
    animations.set(element, animation);
    element.style.visibility = "";
    observer.observe(element);
  }
}
