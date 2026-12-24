import { useMediaQuery } from "~/hooks/use-media-query";

/** Phones get the tall picture. */
const PHONE = "(width < 48rem)";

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

/** The framing of the picture that suits the screen, as props for `DitherScene`. */
export function usePlate() {
  const phone = useMediaQuery(PHONE);
  const plate = phone ? PLATES.tall : PLATES.wide;
  // Unknown during SSR, so that only the right picture loads.
  return { phone, plate: { ...plate, src: phone === null ? undefined : plate.src } };
}
