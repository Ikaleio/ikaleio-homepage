import type { Point } from "~/lib/strand";

/** An ear: the middle of its root, then its tip, in picture UV. */
export type EarShape = readonly [number, number, number, number];

/** How far an ear flicks, in its own length. */
const FLICK = 0.32;
/** Strokes this close to the way the ear points only make it quiver, as the tangent of the angle. */
const QUIVER_CONE = Math.tan((25 * Math.PI) / 180);
/** How much of the pointer's latest path tells which way it is going, in picture heights. */
const HEADING_LENGTH = 0.018;

/** The least time between two motions, in seconds: a flick is back in the middle by then. */
const MOTION_GAP = 0.14;

/** This many rubs back and forth in a row, at most so many seconds apart, are too much for her. */
const PATIENCE = 6;
const RUB_GAP = 0.8;
/** How long she stays annoyed after the last rub, in seconds. */
const ANNOYED_FOR = 2.5;

/** A flick, this many seconds after it starts: a spring that settles at once. */
function flickAt(since: number) {
  return since < 1 ? Math.exp(-7 * since) * Math.sin(22 * since) : 0;
}

/** A quiver, on the same scale: two small, quick shakes. */
function quiverAt(since: number) {
  return since < 1 ? 0.4 * Math.exp(-10 * since) * Math.sin(40 * since) : 0;
}

interface Motion {
  swing: (since: number) => number;
  /** 1 starts clockwise about the root, -1 counterclockwise. Smaller is gentler. */
  force: number;
}

/**
 * An ear that twitches now and then, and that a pointer can stroke: across the ear flicks it that
 * way, along it only makes it quiver once the pointer slips off.
 */
export class Ear {
  private readonly root: Point;
  /** From the root to the tip, in picture heights. */
  private readonly axis: Point;
  private motion: Motion | null = null;
  private start = 0;
  /** When it next twitches on its own. */
  private next: number;
  /** What the pointer asked for and has not started yet. */
  private touch: Motion | null = null;
  /** The pointer's stroke: -1 or 1 last went across, 0 only along so far, null off the ear. */
  private stroke: number | null = null;
  /** Follows the pointer as if on a leash, so that a single jittery step does not count. */
  private trail: Point | null = null;
  /** Which way the last rub went, when that was, and how many there were in a row. */
  private rubbed: Point = [0, 0];
  private lastRub = -Infinity;
  private rubs = 0;

  constructor([rootX, rootY, tipX, tipY]: EarShape, aspect: number, firstTwitch: number) {
    this.root = [rootX * aspect, rootY];
    this.axis = [(tipX - rootX) * aspect, tipY - rootY];
    this.next = firstTwitch;
  }

  /** How far it is bent at a time in seconds, in its own length. Positive is clockwise. */
  bendAt(time: number) {
    const free = time - this.start >= MOTION_GAP;
    if (free && (this.touch || time >= this.next)) {
      // On its own it twitches down and out, far gentler than when touched.
      const force = Math.sign(this.axis[0]) * (0.25 + Math.random() * 0.15);
      this.motion = this.touch ?? { swing: flickAt, force };
      this.touch = null;
      this.start = time;
      // Seldom, and never on a beat.
      this.next = time + 8 - 8 * Math.log(1 - Math.random());
    }
    return this.motion ? FLICK * this.motion.force * this.motion.swing(time - this.start) : 0;
  }

  /** Whether it was rubbed back and forth, not just brushed in passing. */
  get isRubbed() {
    return this.rubs >= 2;
  }

  /** Whether it was rubbed back and forth for too long, at a time on the clock of `brush`. */
  isAnnoyed(time: number) {
    return this.rubs >= PATIENCE && time - this.lastRub < ANNOYED_FOR;
  }

  /** Whether a pointer at a point, in picture heights, is meant for the ear. */
  isNear([x, y]: Point) {
    const [along, across] = this.split([x - this.root[0], y - this.root[1]]);
    return along > -0.2 && along < 1.4 && Math.abs(across) < 0.8;
  }

  /** A pointer moves between two points, in picture heights, at a time in seconds. */
  brush(from: Point, to: Point, time: number) {
    const trail = this.trail ?? from;
    const heading: Point = [to[0] - trail[0], to[1] - trail[1]];
    const slack = Math.min(1, HEADING_LENGTH / (Math.hypot(...heading) || 1));
    this.trail = [to[0] - heading[0] * slack, to[1] - heading[1] * slack];
    if (this.isTouched(from, to)) {
      this.countRub(heading, time);
      const [along, across] = this.split(heading);
      const stroke = Math.abs(across) < QUIVER_CONE * Math.abs(along) ? 0 : Math.sign(across);
      if (stroke !== 0 && stroke !== this.stroke) {
        this.stroke = stroke;
        this.touch = { swing: flickAt, force: stroke };
      }
      // A stroke along the ear may still turn sideways, so it gets its answer at the end.
      this.stroke ??= 0;
    }
    if (!this.isTouched(to, to)) this.endStroke();
  }

  /** The pointer is gone. */
  release() {
    this.endStroke();
    this.trail = null;
  }

  private endStroke() {
    if (this.stroke === 0) this.touch ??= { swing: quiverAt, force: 1 };
    this.stroke = null;
  }

  /** Counts a rub each time the pointer comes back the other way. */
  private countRub(heading: Point, time: number) {
    // Too short to tell: the pointer is just turning around.
    if (Math.hypot(...heading) < HEADING_LENGTH) return;
    const inARow = time - this.lastRub < (this.isAnnoyed(time) ? ANNOYED_FOR : RUB_GAP);
    const turned = heading[0] * this.rubbed[0] + heading[1] * this.rubbed[1] < 0;
    if (inARow && !turned) return;
    this.rubs = inARow ? this.rubs + 1 : 1;
    this.rubbed = heading;
    this.lastRub = time;
  }

  /** Splits a vector into its parts along and across the ear, in ear lengths. */
  private split([x, y]: Point): Point {
    const [axisX, axisY] = this.axis;
    const square = axisX ** 2 + axisY ** 2;
    return [(x * axisX + y * axisY) / square, (y * axisX - x * axisY) / square];
  }

  /** Whether the way between two points crosses the ear, a triangle that narrows to the tip. */
  private isTouched(from: Point, to: Point) {
    const [fromAlong, fromAcross] = this.split([from[0] - this.root[0], from[1] - this.root[1]]);
    const [toAlong, toAcross] = this.split([to[0] - this.root[0], to[1] - this.root[1]]);
    for (let step = 0; step <= 8; step++) {
      const along = fromAlong + ((toAlong - fromAlong) * step) / 8;
      const across = fromAcross + ((toAcross - fromAcross) * step) / 8;
      if (along > 0 && along < 1.1 && Math.abs(across) < 0.65 - 0.5 * along) return true;
    }
    return false;
  }
}
