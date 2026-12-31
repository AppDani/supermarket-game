// The owner's walk cycle: 12 frames in one row of src/art/owner-walk.webp, cut from a green-screen video of her walking in place
// (scripts/walk-*.mjs). Pure helpers so the frame maths can be tested.
export const OWNER_WALK = {
  frames: 12,
  w: 195, h: 480,          // one frame, px in the sheet
  anchorX: 110, anchorY: 471, // the ground point between her feet, px inside a frame
  personH: 468,            // head top to boots, px (the flat sprite is PERSON_H art units tall for the same span)
  cycleSec: 1.92,          // one full cycle (left step and right step) in the source video
  /** Art units she walks during one cycle: sets how fast the feet move against the floor. */
  cycleDist: 66,
  /** She faces the viewer's left in the source frames. */
  nativeFace: -1 as 1 | -1,
};

/** Which frame to show at `phase` (in cycles; any real number, negative or past 1 wraps). */
export function frameAt(phase: number, frames = OWNER_WALK.frames): number {
  const f = Math.floor((phase - Math.floor(phase)) * frames);
  return Math.min(frames - 1, Math.max(0, f));
}

/** How far the cycle advances (in cycles) when she moves `dist` art units at depth scale `scale` (feet follow the floor, no sliding). */
export function phaseStep(dist: number, scale = 1, cycleDist = OWNER_WALK.cycleDist): number {
  return dist / (cycleDist * scale);
}

/** Walking speed (art units per second) at which a cycle lasts `sec` seconds. */
export const speedForCycle = (sec: number, cycleDist = OWNER_WALK.cycleDist) => cycleDist / sec;
