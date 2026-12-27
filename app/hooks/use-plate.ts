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
    ribbons: [0.67, 0.33],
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
    src: "/images/hero-tall.webp?v=3",
    stillSrc: "/images/hero-tall-still.webp?v=2",
    maskSrc: "/images/hero-tall-mask.webp?v=4",
    head: [0.5080, 0.3813, 0.1385],
    ribbons: [0.7, 0.22],
    ears: [
      [0.2667, 0.3459, 0.1524, 0.3090],
      [0.6418, 0.3202, 0.7312, 0.2644],
    ],
    ahoge: [
      [0.2066, 0.2847], [0.2013, 0.2757], [0.1919, 0.2709], [0.1814, 0.2705],
      [0.1711, 0.2732], [0.1619, 0.2783], [0.1540, 0.2854], [0.1471, 0.2935],
    ],
    scowl: {
      mouth: [[0.2250, 0.5083], [0.2292, 0.4998], [0.2383, 0.4988], [0.2443, 0.5062]],
      leftBrow: [[0.1607, 0.4327], [0.1965, 0.4423]],
      rightBrow: [[0.2458, 0.4211], [0.2758, 0.4023]],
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
