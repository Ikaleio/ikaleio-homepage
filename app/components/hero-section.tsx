import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { motion, useAnimation } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { siBun, siDocker, siReact, siRust, siTypescript } from "simple-icons";
import { useLanguage } from "~/hooks/use-language";
import { RiseIn } from "~/components/section-reveal";
import { DitherScene } from "~/components/dither-scene";
import { DitherReveal } from "~/components/ui/chatcn/pro/dither-reveal";
import { TextScramble } from "~/components/ui/chatcn/pro/text-scramble";
import { ditherIn } from "~/lib/dither-in";

const techStack = [siTypescript, siReact, siBun, siRust, siDocker];

/** Phones get the tall picture. */
const PHONE = "(width < 48rem)";
/** Matches the `wide` variant in app.css: text beside the figure instead of below it. */
const WIDE = "(min-width: 48rem) and (min-aspect-ratio: 5/4)";

/** The two framings of the picture, with where its moving parts are and the perspective outside. */
const PLATES = {
  wide: {
    src: "/images/hero-wide.webp?v=3",
    stillSrc: "/images/hero-wide-still.webp?v=2",
    maskSrc: "/images/hero-wide-mask.webp?v=4",
    head: [0.5375, 0.2571, 0.2121],
    ears: [
      [0.4262, 0.2082, 0.3729, 0.1542],
      [0.5967, 0.1607, 0.6358, 0.0733],
    ],
    ahoge: [
      [0.7872, 0.1003], [0.7800, 0.0860], [0.7655, 0.0793], [0.7493, 0.0810],
      [0.7345, 0.0879], [0.7212, 0.0975], [0.7097, 0.1092], [0.7016, 0.1235],
    ],
    scowl: {
      mouth: [[0.8219, 0.4519], [0.8278, 0.4387], [0.8419, 0.4367], [0.8512, 0.4477]],
      leftBrow: [[0.7198, 0.3393], [0.7751, 0.3522]],
      rightBrow: [[0.8496, 0.3175], [0.8946, 0.2873]],
    },
    vanish: [1, 0.453],
  },
  tall: {
    src: "/images/hero-tall.webp?v=2",
    stillSrc: "/images/hero-tall-still.webp",
    maskSrc: "/images/hero-tall-mask.webp?v=3",
    head: [0.4596, 0.3849, 0.1385],
    ears: [
      [0.2146, 0.3554, 0.0962, 0.3213],
      [0.5862, 0.3207, 0.6692, 0.2628],
    ],
    ahoge: [
      [0.1793, 0.2899], [0.1735, 0.2812], [0.1639, 0.2769], [0.1534, 0.2770],
      [0.1433, 0.2803], [0.1343, 0.2858], [0.1268, 0.2933], [0.1204, 0.3018],
    ],
    scowl: {
      mouth: [[0.2094, 0.5122], [0.2131, 0.5035], [0.2222, 0.5020], [0.2285, 0.5091]],
      leftBrow: [[0.1412, 0.4401], [0.1775, 0.4478]],
      rightBrow: [[0.2256, 0.4241], [0.2546, 0.4037]],
    },
    vanish: [1.4, 0.52],
  },
} as const;

/** Whether a media query matches, or null during SSR. */
function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const list = matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => matchMedia(query).matches,
    () => null
  );
}

const shardShapes = [
  { clip: "polygon(0 0, 50% 0, 56% 43%, 0 33%)", center: [25, 19] },
  { clip: "polygon(50% 0, 100% 0, 100% 28%, 56% 43%)", center: [77, 18] },
  { clip: "polygon(0 33%, 56% 43%, 43% 62%, 0 58%)", center: [23, 49] },
  { clip: "polygon(56% 43%, 100% 28%, 100% 62%, 43% 62%)", center: [76, 51] },
  { clip: "polygon(0 58%, 43% 62%, 32% 100%, 0 100%)", center: [20, 80] },
  { clip: "polygon(43% 62%, 68% 100%, 32% 100%)", center: [48, 84] },
  { clip: "polygon(43% 62%, 100% 62%, 100% 100%, 68% 100%)", center: [78, 82] },
] as const;

function impactShake(intensity: number, duration: number) {
  const content = document.querySelector("main");
  if (!content) return;

  content.animate(
    [
      { transform: "translate3d(0, 0, 0)" },
      { transform: `translate3d(${intensity}px, ${-intensity * 0.45}px, 0)` },
      { transform: `translate3d(${-intensity * 0.7}px, ${intensity * 0.3}px, 0)` },
      { transform: `translate3d(${intensity * 0.35}px, 0, 0)` },
      { transform: "translate3d(0, 0, 0)" },
    ],
    { duration, easing: "ease-out" }
  );
}

function animateScrollTo(targetY: number, duration: number) {
  const startY = window.scrollY;
  const distance = targetY - startY;
  if (Math.abs(distance) < 1) return Promise.resolve();

  return new Promise<void>((resolve) => {
    const start = performance.now();

    function tick(now: number) {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      window.scrollTo(0, startY + distance * eased);
      if (progress < 1) requestAnimationFrame(tick);
      else resolve();
    }

    requestAnimationFrame(tick);
  });
}

/** Adds a stand-in for `source` to the page, in the dark colors if `source` sits on the plate. */
function addStandIn(node: HTMLElement, source: Element) {
  if (source.closest(".dark")) node.classList.add("dark", "text-chatcn-fg");
  document.body.appendChild(node);
}

function createImpactBurst(source: Element, pageX: number, pageY: number) {
  const burst = document.createElement("div");
  Object.assign(burst.style, {
    position: "absolute",
    left: `${pageX}px`,
    top: `${pageY}px`,
    width: "10px",
    height: "10px",
    marginLeft: "-5px",
    marginTop: "-5px",
    border: "1px solid color-mix(in oklch, var(--chatcn-accent) 80%, transparent)",
    borderRadius: "999px",
    boxShadow: "0 0 14px color-mix(in oklch, var(--chatcn-accent) 65%, transparent)",
    pointerEvents: "none",
    zIndex: "9999",
  });
  addStandIn(burst, source);
  burst.animate(
    [
      { transform: "scale(0.4)", opacity: 1 },
      { transform: "scale(6)", opacity: 0 },
    ],
    { duration: 420, easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" }
  );

  for (let index = 0; index < 6; index++) {
    const particle = document.createElement("span");
    const angle = (Math.PI * 2 * index) / 6 + 0.25;
    const distance = 24 + (index % 3) * 7;
    Object.assign(particle.style, {
      position: "absolute",
      left: `${pageX}px`,
      top: `${pageY}px`,
      width: `${2 + (index % 2)}px`,
      height: `${2 + (index % 2)}px`,
      borderRadius: "999px",
      background: "color-mix(in oklch, var(--chatcn-fg) 80%, transparent)",
      pointerEvents: "none",
      zIndex: "9999",
    });
    addStandIn(particle, source);
    particle.animate(
      [
        { transform: "translate3d(0, 0, 0) scale(1)", opacity: 0.9 },
        {
          transform: `translate3d(${Math.cos(angle) * distance}px, ${Math.sin(angle) * distance + 18}px, 0) scale(0)`,
          opacity: 0,
        },
      ],
      { duration: 520, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" }
    );
    setTimeout(() => particle.remove(), 550);
  }

  setTimeout(() => burst.remove(), 450);
}

function shatterElement(el: HTMLElement, avatarCenterX: number) {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const scrollY = window.scrollY;
  const scrollX = window.scrollX;
  const impactClientX = Math.max(rect.left, Math.min(avatarCenterX, rect.right));
  const impactRatio = (impactClientX - rect.left) / rect.width;
  const canvases = el.querySelectorAll("canvas");

  el.style.visibility = "hidden";

  const layer = document.createElement("div");
  Object.assign(layer.style, {
    position: "absolute",
    left: `${rect.left + scrollX}px`,
    top: `${rect.top + scrollY}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    pointerEvents: "none",
    zIndex: "9998",
  });
  addStandIn(layer, el);

  shardShapes.forEach(({ clip, center }, index) => {
    const shard = document.createElement("div");
    const clone = el.cloneNode(true) as HTMLElement;
    clone.removeAttribute("id");
    clone.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
    // cloneNode leaves canvases blank.
    clone.querySelectorAll("canvas").forEach((canvas, i) => {
      canvas.getContext("2d")?.drawImage(canvases[i], 0, 0);
    });
    Object.assign(clone.style, {
      position: "absolute",
      inset: "0",
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      margin: "0",
      opacity: "1",
      visibility: "visible",
      transform: "none",
      transition: "none",
      pointerEvents: "none",
    });
    Object.assign(shard.style, {
      position: "absolute",
      inset: "0",
      clipPath: clip,
      willChange: "transform, opacity, filter",
      filter: "drop-shadow(0 0 1px color-mix(in oklch, var(--chatcn-accent) 40%, transparent))",
    });
    shard.appendChild(clone);
    layer.appendChild(shard);

    const horizontal =
      (center[0] / 100 - impactRatio) * Math.min(rect.width * 0.75, 130);
    const vertical = 26 + (center[1] / 100) * 72;
    const rotationDirection = center[0] / 100 < impactRatio ? -1 : 1;
    const rotation = rotationDirection * (8 + index * 2.5);

    shard.animate(
      [
        { transform: "translate3d(0, 0, 0) rotate(0deg) scale(1)", opacity: 1 },
        {
          offset: 0.14,
          transform: `translate3d(${horizontal * 0.12}px, 3px, 0) rotate(${rotation * 0.12}deg) scale(0.995)`,
          opacity: 1,
        },
        {
          transform: `translate3d(${horizontal}px, ${vertical}px, 0) rotate(${rotation}deg) scale(0.96)`,
          opacity: 0,
          filter: "drop-shadow(0 4px 3px color-mix(in oklch, var(--chatcn-bg) 55%, transparent)) blur(1.5px)",
        },
      ],
      {
        duration: 760 + index * 32,
        delay: index * 10,
        easing: "cubic-bezier(0.18, 0.72, 0.25, 1)",
        fill: "forwards",
      }
    );
  });

  createImpactBurst(
    el,
    impactClientX + scrollX,
    rect.top + scrollY + Math.min(rect.height * 0.35, 28)
  );
  setTimeout(() => layer.remove(), 1100);
}

export function HeroSection() {
  const { t } = useLanguage();
  const avatarControls = useAnimation();
  const [isSpinning, setIsSpinning] = useState(false);
  const [clickCount, setClickCount] = useState(0);
  const [easterEggActive, setEasterEggActive] = useState(false);
  const easterEggActiveRef = useRef(false);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avatarRef = useRef<HTMLDivElement>(null);
  const phone = useMediaQuery(PHONE);
  const wide = useMediaQuery(WIDE);

  const handleDoubleClick = async () => {
    if (isSpinning || easterEggActiveRef.current) return;
    setIsSpinning(true);
    await avatarControls.start({
      rotate: [0, 360],
      y: [0, 20, -12, 8, -5, 2, 0],
      transition: {
        rotate: { duration: 1.2, ease: "easeInOut" },
        y: {
          duration: 1,
          times: [0, 0.18, 0.35, 0.52, 0.7, 0.85, 1],
          ease: "easeOut",
        },
      },
    });
    if (!easterEggActiveRef.current) {
      avatarControls.set({ rotate: 0, y: 0 });
    }
    setIsSpinning(false);
  };

  const handleClick = useCallback(() => {
    if (easterEggActiveRef.current) return;

    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
    }

    const newCount = clickCount + 1;
    setClickCount(newCount);

    if (newCount >= 3) {
      setClickCount(0);
      triggerEasterEgg();
    } else {
      clickTimerRef.current = setTimeout(() => {
        setClickCount(0);
      }, 1500);
    }
  }, [clickCount]);

  const triggerEasterEgg = useCallback(async () => {
    easterEggActiveRef.current = true;
    setEasterEggActive(true);
    avatarControls.stop();
    avatarControls.set({ rotate: 0, y: 0, scale: 1, opacity: 1 });

    const avatar = avatarRef.current;
    if (!avatar) {
      easterEggActiveRef.current = false;
      setEasterEggActive(false);
      return;
    }

    const avatarRect = avatar.getBoundingClientRect();
    const avatarCenterX = avatarRect.left + avatarRect.width / 2;
    const avatarStartY = avatarRect.top + window.scrollY;
    const avatarCenterY = avatarStartY + avatarRect.height / 2;

    const main = document.querySelector("main");
    if (!main) {
      easterEggActiveRef.current = false;
      setEasterEggActive(false);
      return;
    }

    const targets = Array.from(
      main.querySelectorAll<HTMLElement>("[data-smash-target]")
    )
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          element,
          pageTop: rect.top + window.scrollY,
          width: rect.width,
          height: rect.height,
        };
      })
      .filter((target) => target.width > 0 && target.height > 0)
      .sort((a, b) => a.pageTop - b.pageTop);

    // Targets in the same visual row break together at one impact point.
    const targetGroups: Array<{
      pageTop: number;
      elements: HTMLElement[];
    }> = [];
    for (const target of targets) {
      const previous = targetGroups.at(-1);
      if (previous && Math.abs(target.pageTop - previous.pageTop) < 40) {
        previous.elements.push(target.element);
      } else {
        targetGroups.push({
          pageTop: target.pageTop,
          elements: [target.element],
        });
      }
    }

    const pageHeight = document.documentElement.scrollHeight;
    const totalFallDistance = pageHeight - avatarStartY + 200;
    // It leaps above the name first, so the name breaks too.
    let currentY = targets[0].pageTop - avatarStartY - avatarRect.height * 1.6;
    const viewportThreshold = window.innerHeight * 0.58;
    const maximumScroll = Math.max(pageHeight - window.innerHeight, 0);

    await avatarControls.start({
      y: currentY,
      rotate: -180,
      transition: { duration: 0.5, ease: "easeOut" },
    });

    for (let index = 0; index < targetGroups.length; index++) {
      const group = targetGroups[index];
      const targetY = Math.max(
        group.pageTop - avatarStartY - avatarRect.height * 0.72,
        currentY
      );
      const distance = targetY - currentY;
      const duration = Math.max(Math.sqrt(distance / 600) * 0.5, 0.16);
      const avatarAbsoluteY = avatarStartY + targetY;
      const targetScroll = Math.min(
        Math.max(avatarAbsoluteY - viewportThreshold, window.scrollY),
        maximumScroll
      );

      await Promise.all([
        avatarControls.start({
          y: targetY,
          rotate: (index + 1) * 185,
          transition: {
            y: { duration, ease: [0.4, 0, 1, 1] },
            rotate: { duration, ease: "linear" },
          },
        }),
        animateScrollTo(targetScroll, duration * 1000),
      ]);

      group.elements.forEach((element) =>
        shatterElement(element, avatarCenterX)
      );
      impactShake(Math.min(4 + index * 0.45, 7), 230);
      await avatarControls.start({
        scale: [1, 1.07, 0.97, 1],
        transition: { duration: 0.14, ease: "easeOut" },
      });

      currentY = targetY;
      await new Promise((resolve) => setTimeout(resolve, 55));
    }

    const exitDistance = totalFallDistance + 420;
    const exitDuration = 0.55;
    await Promise.all([
      avatarControls.start({
        y: exitDistance,
        rotate: (targetGroups.length + 2) * 185,
        opacity: 0,
        transition: {
          y: { duration: exitDuration, ease: [0.4, 0, 1, 1] },
          rotate: { duration: exitDuration, ease: "linear" },
          opacity: { duration: 0.22, delay: exitDuration - 0.22 },
        },
      }),
      animateScrollTo(maximumScroll, exitDuration * 1000),
    ]);
    impactShake(11, 420);
    await new Promise((resolve) => setTimeout(resolve, 500));
    await animateScrollTo(0, 900);

    // The avatar drops back in from above the page, and its landing restores what it broke.
    avatarControls.set({
      y: -(avatarStartY + avatarRect.height),
      rotate: -540,
      opacity: 1,
    });
    await avatarControls.start({
      y: 0,
      rotate: 0,
      transition: {
        y: { duration: 0.6, ease: [0.4, 0, 1, 1] },
        rotate: { duration: 0.6, ease: "linear" },
      },
    });
    createImpactBurst(
      avatar,
      avatarCenterX + window.scrollX,
      avatarStartY + avatarRect.height
    );
    impactShake(8, 320);
    ditherIn(
      targets.map((target) => target.element),
      { x: avatarCenterX, y: avatarCenterY - window.scrollY }
    );
    await avatarControls.start({
      y: [0, -14, 0, -4, 0],
      transition: { duration: 0.5, ease: "easeOut" },
    });

    easterEggActiveRef.current = false;
    setEasterEggActive(false);
  }, [avatarControls]);

  useEffect(() => {
    return () => {
      if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
    };
  }, []);

  const links = [
    { label: "GitHub", href: "https://github.com/Ikaleio" },
    { label: "Telegram", href: "https://t.me/Ikaleio" },
  ];
  const plate = phone ? PLATES.tall : PLATES.wide;

  return (
    <section className="px-3 pt-14 md:px-6">
      {/* Always the dark theme's navy: the white-haired figure would vanish into light paper. */}
      <div className="dark relative flex min-h-[max(100svh-4.25rem,44rem)] flex-col bg-chatcn-bg text-chatcn-fg wide:min-h-[max(100svh-5rem,32rem)]">
        <DitherScene
          {...plate}
          // Unknown during SSR, so that only the right picture loads.
          src={phone === null ? undefined : plate.src}
          alt={t("heroImageAlt")}
          clear={wide ? "left" : "bottom"}
          cropTop={phone ? 0.23 : 0}
          // Finer where the text is below, because the face is smaller there.
          pixelSize={wide ? 6 : 4}
          className="-mb-8 flex-1 wide:absolute wide:inset-0 wide:mb-0"
        />

        <RiseIn
          index={0}
          className="relative flex flex-col p-5 md:p-10 wide:flex-1 wide:justify-between"
        >
          {/* The figure's size follows the height of the plate, so on wide screens the name grows
              up to her ear and the text below ends before her elbow. */}
          <TextScramble
            as="h1"
            data-smash-target
            text={t("heroName")}
            className="-ms-[0.02em] self-start select-none font-display text-[5rem] leading-[0.8] md:text-[8rem] wide:text-[clamp(5rem,33vw-0.25*max(100svh,37rem)-2rem,16.5rem)]"
          />

          <div className="mt-6 wide:mt-10 wide:max-w-[clamp(15rem,100vw-0.9*max(100svh,37rem)-2rem,32rem)]">
            <div className="flex items-start gap-4">
              <motion.div
                ref={avatarRef}
                className="relative z-[9999] size-14 shrink-0 cursor-pointer rounded-full select-none"
                whileHover={easterEggActive ? undefined : { scale: 1.06 }}
                animate={avatarControls}
                onClick={handleClick}
                onDoubleClick={handleDoubleClick}
                transition={{ type: "spring", stiffness: 400, damping: 25 }}
              >
                <DitherReveal
                  src="/images/avatar.jpg"
                  alt="Ikaleio"
                  aspectRatio="1:1"
                  announcement={false}
                  className="size-full rounded-full"
                />
              </motion.div>
              <div className="text-sm leading-relaxed text-chatcn-fg-muted md:text-base md:leading-relaxed">
                <p data-smash-target>{t("heroTitle")}</p>
                <p data-smash-target className="text-balance">
                  {t("heroBio")}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-4">
              <div className="flex gap-2">
                {links.map((link) => (
                  <a
                    key={link.label}
                    data-smash-target
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hud-chip"
                  >
                    {link.label}
                    <ArrowUpRight className="size-3.5" />
                  </a>
                ))}
              </div>
              <ul
                data-smash-target
                aria-label="Tech stack"
                className="flex items-center gap-3"
              >
                {techStack.map((icon) => (
                  <li key={icon.slug}>
                    <svg
                      role="img"
                      viewBox="0 0 24 24"
                      className="size-4 fill-chatcn-fg-subtle transition-colors hover:fill-chatcn-fg"
                    >
                      <title>{icon.title}</title>
                      <path d={icon.path} />
                    </svg>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </RiseIn>
      </div>
    </section>
  );
}
