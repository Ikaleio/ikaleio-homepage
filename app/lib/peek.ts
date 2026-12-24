/** Where the bottom edge cuts her off, in head radii below the center of the head. */
export const HIDDEN = -0.2;
const OUT = 0.8;
/** How far she stirs before the scrolling is hard enough, in head radii. */
const STIR = 0.25;
/** How much scrolling past the end brings her out, in CSS px, and the seconds in which half fades. */
const ENOUGH = 450;
const HALF_LIFE = 0.5;
/** The spring that moves her. It overshoots a little. */
const SPRING = 130;
const DAMPING = 11;
/** She sneaks back after this many seconds without attention, at this many head radii per second. */
const BORED_AFTER = 8;
const SNEAK = 0.7;
/** Length of a physics step, in seconds. */
const STEP = 1 / 120;

/** Someone who hides behind the end of the page and pops up, for one, when it is scrolled hard. */
export class Peek {
  /** How far she has risen, in head radii. */
  rise = 0;
  isOut = false;
  private speed = 0;
  private effort = 0;
  /** Seconds since someone last paid attention to her. */
  private alone = 0;
  private isSneaking = false;
  private wasAnnoyed = false;
  private lastDelta = 0;
  private time = 0;

  /** The wheel turned, at the end of the page or on the way there. */
  wheel(delta: number, atEnd: boolean) {
    // The momentum of a flick only ever slows down, so it takes a fresh push to count.
    if (atEnd && delta >= this.lastDelta) this.push(delta);
    this.lastDelta = delta;
  }

  /** Scrolls this many CSS px past the end. */
  push(distance: number) {
    this.notice();
    this.effort += Math.max(0, distance);
    if (this.effort >= ENOUGH) this.comeOut();
  }

  private comeOut() {
    this.isOut = true;
    this.isSneaking = false;
    this.notice();
  }

  /** Takes her mood, frame by frame. Annoyed she comes out to glare, and she leaves once it is over. */
  feel(isAnnoyed: boolean) {
    if (isAnnoyed) this.comeOut();
    else if (this.wasAnnoyed) this.sneakBack();
    this.wasAnnoyed = isAnnoyed;
  }

  /** Someone pays attention to her, so she stays out a while longer. */
  notice() {
    this.alone = 0;
  }

  hide() {
    this.isOut = false;
    this.isSneaking = false;
    this.effort = 0;
  }

  private sneakBack() {
    this.hide();
    this.isSneaking = true;
  }

  /** Moves her up to a time in seconds. After a long pause it goes on from there. */
  advance(time: number) {
    this.time = Math.max(this.time, time - 0.2);
    for (; this.time + STEP <= time; this.time += STEP) {
      this.alone += STEP;
      if (this.isOut && this.alone > BORED_AFTER) this.sneakBack();
      const target = this.isOut ? OUT - HIDDEN : (STIR * this.effort) / ENOUGH;
      this.speed += (SPRING * (target - this.rise) - DAMPING * this.speed) * STEP;
      if (this.isSneaking) this.speed = Math.max(this.speed, -SNEAK);
      this.rise += this.speed * STEP;
      this.effort *= 0.5 ** (STEP / HALF_LIFE);
    }
  }

  /** Puts her back at once. */
  reset() {
    this.hide();
    this.rise = this.speed = 0;
  }
}
