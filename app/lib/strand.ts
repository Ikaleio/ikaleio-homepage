/** A position in picture heights, so that both axes have the same scale. */
export type Point = readonly [number, number];

/** Length of a physics step, in seconds. Much longer ones make springs this stiff explode. */
const STEP = 1 / 240;
/** Stiffness of the root and of the joints above it: a wire that keeps its shape on a softer hinge. */
const ROOT_SPRING = 3500;
const SPRING = 10000;
/** Share of the root's stiffness that is left while the finger drags the strand along. */
const HELD = 0.1;
/** How quickly the swinging dies down, freely and in touch with the finger. */
const DAMPING = 9;
const FRICTION = 60;
/** How hard the strongest wind turns a segment that stands across it. */
const WIND = 30;
/** The fastest a segment turns, in radians per second. */
const MAX_SPEED = 25;
/** How far a segment gives toward the head, in radians. */
const GIVE = 0.35;
/** Radius of the finger that the pointer stands for, in strand lengths. */
const FINGER = 0.13;
/** How close to the finger the strand clings to it, in finger radii. */
const GRIP = 1.4;
/** How far past upright the tip has to be for the strand to fall to the other side, in lengths. */
const TIPPING = 0.1;

interface Segment {
  length: number;
  /** Its direction at rest on the current side, and how far it has turned from there. */
  rest: number;
  turn: number;
  speed: number;
}

/** The wind at a time, 0 to 1: mostly still, with a gust now and then. */
function windAt(time: number) {
  return Math.max(0, Math.sin(0.5 * time) * Math.sin(1.3 * time + 1)) ** 2;
}

/**
 * A springy strand of hair that can lie on either side of its root: a chain of rigid segments with
 * a torsion spring in every joint. A pointer pushes it around like a finger. Let go, it springs back,
 * or falls to the other side and stays there if it was pushed past upright.
 */
export class Strand {
  readonly points: [number, number][];
  private readonly segments: Segment[];
  private readonly length: number;
  /** The way straight up from the head at the root, which the two sides mirror each other across. */
  private readonly up: number;
  /** -1 lies to the left of `up`, 1 to the right. */
  private side: number;
  private readonly firstSide: number;
  private time = 0;
  /** Where the finger is, and where the pointer has moved since the last frame. */
  private finger: Point | null = null;
  private target: Point | null = null;
  private touching = false;
  private dragged = false;

  constructor(rest: readonly Point[], headCenter: Point) {
    this.points = rest.map(([x, y]) => [x, y]);
    this.up = Math.atan2(rest[0][1] - headCenter[1], rest[0][0] - headCenter[0]);
    let previous = this.up;
    this.segments = rest.slice(1).map(([x, y], i) => {
      const dx = x - rest[i][0];
      const dy = y - rest[i][1];
      // Continues from the last segment, so that the strand curls the way it is drawn.
      const angle = Math.atan2(dy, dx) - previous;
      previous += Math.atan2(Math.sin(angle), Math.cos(angle));
      return { length: Math.hypot(dx, dy), rest: previous, turn: 0, speed: 0 };
    });
    this.length = this.segments.reduce((sum, { length }) => sum + length, 0);
    this.side = this.firstSide = Math.sign(previous - this.up);
  }

  /** Whether it lies on the other side than it started on. */
  get isFlipped() {
    return this.side !== this.firstSide;
  }

  /** Whether a pointer at a point is meant for the strand. */
  isNear([x, y]: Point) {
    return this.points.some((point) => Math.hypot(point[0] - x, point[1] - y) < 0.3 * this.length);
  }

  /** Moves the finger to a point. */
  touch(point: Point) {
    this.target = point;
    this.finger ??= point;
  }

  /** Takes the finger away. */
  release() {
    this.finger = this.target = null;
    this.touching = this.dragged = false;
  }

  /** Runs the physics up to a time in seconds. After a long pause it goes on from there. */
  advance(time: number) {
    this.time = Math.max(this.time, time - 1);
    for (let left = Math.floor((time - this.time) / STEP); left > 0; left--) {
      this.step(windAt(this.time), left);
      this.time += STEP;
    }
  }

  /** One step of physics, with this many `left` for the finger to reach the pointer. */
  private step(wind: number, left: number) {
    const { segments } = this;
    const before = segments.map(({ turn }) => turn);
    const hinge = this.dragged ? HELD * ROOT_SPRING : ROOT_SPRING;
    const damping = this.touching ? FRICTION : DAMPING;
    segments.forEach((segment, i) => {
      const below = i > 0 ? SPRING * (before[i - 1] - before[i]) : -hinge * before[i];
      const above = i + 1 < segments.length ? SPRING * (before[i + 1] - before[i]) : 0;
      // It blows to the right.
      const torque = -wind * WIND * Math.sin(segment.rest + before[i]);
      segment.speed += (below + above + torque - damping * segment.speed) * STEP;
      this.turn(segment, segment.speed * STEP);
    });
    this.place();
    this.moveFinger(left);
    segments.forEach((segment, i) => {
      // What the finger and the head did to it counts as movement too.
      const speed = (segment.turn - before[i]) / STEP;
      segment.speed = Math.min(Math.max(speed, -MAX_SPEED), MAX_SPEED);
    });
    this.place();
    this.settleSide();
  }

  /** Turns a segment as far as the head allows, which is in the way on the side it lies on. */
  private turn(segment: Segment, angle: number) {
    const turn = segment.turn + angle;
    segment.turn = this.side > 0 ? Math.min(turn, GIVE) : Math.max(turn, -GIVE);
  }

  /** Moves the finger on its way to the pointer, in strides too short to skip the strand. */
  private moveFinger(left: number) {
    if (!this.finger || !this.target) return;
    const dx = (this.target[0] - this.finger[0]) / left;
    const dy = (this.target[1] - this.finger[1]) / left;
    const [x, y] = this.finger;
    const strides = Math.ceil(Math.hypot(dx, dy) / ((FINGER * this.length) / 2)) || 1;
    for (let i = 1; i <= strides; i++) {
      const next: Point = [x + (dx * i) / strides, y + (dy * i) / strides];
      this.carry(this.finger, next);
      this.pushAway(next);
      this.finger = next;
    }
  }

  /** Takes a strand that clings to the finger along, around the root. */
  private carry(from: Point, to: Point) {
    const reach = GRIP * FINGER * this.length;
    const [rootX, rootY] = this.points[0];
    this.touching = this.points.some(
      ([x, y], i) => i > 0 && Math.hypot(x - to[0], y - to[1]) < reach
    );
    // A finger that rests only slows the strand down. Anything more would keep it swinging.
    this.dragged = this.touching && (from[0] !== to[0] || from[1] !== to[1]);
    if (!this.dragged) return;
    const angle =
      Math.atan2(to[1] - rootY, to[0] - rootX) - Math.atan2(from[1] - rootY, from[0] - rootX);
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    for (const segment of this.segments) this.turn(segment, turn);
    this.place();
  }

  /** Turns the segments just enough to keep every point of the strand off the finger. */
  private pushAway([x, y]: Point) {
    const radius = FINGER * this.length;
    for (let i = 1; i < this.points.length; i++) {
      const dx = this.points[i][0] - x;
      const dy = this.points[i][1] - y;
      const distance = Math.hypot(dx, dy);
      if (distance >= radius || distance === 0) continue;
      // How much each segment below the point moves it away from the finger as it turns.
      const levers = this.segments.slice(0, i).map(({ length, rest, turn }) => {
        const angle = rest + turn;
        return (length * (Math.cos(angle) * dy - Math.sin(angle) * dx)) / distance;
      });
      const total = levers.reduce((sum, lever) => sum + lever ** 2, 0);
      if (total < 1e-9) continue;
      levers.forEach((lever, j) => {
        const turn = ((radius - distance) * lever) / total;
        this.turn(this.segments[j], Math.min(Math.max(turn, -0.3), 0.3));
      });
      this.place();
    }
  }

  /** Puts the points where the segments are. */
  private place() {
    this.segments.forEach(({ length, rest, turn }, i) => {
      const [x, y] = this.points[i];
      this.points[i + 1] = [x + length * Math.cos(rest + turn), y + length * Math.sin(rest + turn)];
    });
  }

  /** Lets the strand fall to the other side once its tip is past upright. */
  private settleSide() {
    const [rootX, rootY] = this.points[0];
    const [tipX, tipY] = this.points[this.points.length - 1];
    const across = Math.cos(this.up) * (tipY - rootY) - Math.sin(this.up) * (tipX - rootX);
    if (across * this.side > -TIPPING * this.length) return;
    this.side = -this.side;
    for (const segment of this.segments) {
      const mirrored = 2 * this.up - segment.rest;
      segment.turn += segment.rest - mirrored;
      segment.rest = mirrored;
    }
  }
}

const strands = new WeakMap<readonly Point[], Strand>();

/** The one strand that rests along these points, so that every picture of it shows the same state. */
export function sharedStrand(rest: readonly Point[], headCenter: Point) {
  let strand = strands.get(rest);
  if (!strand) strands.set(rest, (strand = new Strand(rest, headCenter)));
  return strand;
}
