/**
 * Every number that shapes the free ride (ADR 13) and the surfaces the song makes (ADR 14). They
 * are starting values, meant to be changed by riding. Lengths are metres, times seconds.
 */
import type { Role } from './layers.ts';

export const RIDE = {
  /** A ribbon's width: between these by its share of the sound, and this when it plays alone. */
  ribbonMin: 5,
  ribbonMax: 14,
  ribbonAlone: 16,
  /** The width the playing ribbons share out between them, before the limits above. */
  ribbonField: 30,
  /** Open water between neighbouring ribbons. */
  ribbonGap: 2,
  /** The lowest ribbon's height above the sea, and how much higher each terrace outward is. */
  ribbonBase: 0.6,
  terrace: 1.2,
  /** A ribbon's side falls to the sea, or to a shelf, over this distance beyond its edge. */
  skirt: 0.8,
  /**
   * Tapered edges, a trial (ADR 34): over this share of its half-width a ribbon eases down to the
   * sea at its edge, with no skirt, meeting the shelves in one surface. 0 is off (a skirt).
   */
  edgeTaper: 0,
  /**
   * Shelves (ADR 18): the floor of a gap between two risen ribbons lies this far under the lower
   * of the two edges, never under the sea: one pop up. Outside the outermost ribbons the floor is
   * a shelf as far under the outermost edge, flat out to the bowl's wall (ADR 19), which keeps at
   * least `shelfWidth` of it clear beyond the skirt.
   */
  shelfBelow: 0.9,
  shelfWidth: 1.5,
  /**
   * The floor's ramps (ADR 27): once a rider has been off every ribbon this many seconds, ramps
   * grow on the floor ahead of them over `floorRampGrow` seconds, each `floorRampHeight` high and
   * `floorRampLength` long, one every `floorRampSpacing` metres from `floorRampLead` ahead of the
   * rider, about `floorRampHalf` either side of where they were. They fade over `floorRampFade`
   * seconds once the rider is back on a ribbon.
   */
  floorRampAfter: 1.5,
  floorRampGrow: 1,
  floorRampFade: 0.8,
  floorRampHeight: 1.4,
  floorRampLength: 8,
  floorRampSpacing: 20,
  floorRampLead: 10,
  floorRampHalf: 3.5,
  /**
   * The bowl (ADR 19): its wall rises from the outer shelf as a circle of this radius, up to a lip
   * at `acrossLimit` where it stands at the angle whose sine is `wallLip` (75°). Beyond the lip, a
   * flat deck at its height. The wall's foot is `wallRun` inside the lip.
   */
  wallRadius: 5,
  wallLip: 0.9659,
  /** The layout re-settles over this many bars when an instrument enters or leaves: slowly enough
   * that a ribbon does not slide out from under its rider. */
  settleBars: 4,
  /** A ribbon rises from the sea over this many bars before its instrument plays, and tapers so. */
  riseBars: 1,
  /** ...and over at least this many seconds, so a fast song's ribbons still rise slowly enough to
   * be seen coming (ADR 24). Songs at 160 BPM or slower are unchanged. */
  riseSeconds: 1.5,

  /** The steepest a shape may be along the path, as rise over run. */
  slopeMax: 0.45,
  /**
   * The sharpest a shape may bend along the path: the change of slope in one metre. It is what
   * turns a crowd of notes into a ripple and not a row of spikes.
   */
  curveMax: 0.5,
  /** How much taller the shapes are at each intensity. */
  heightScale: [0.7, 1, 1.3],
  /**
   * Ramps and big air (ADR 21). A launch lifts the whole world `launchHeight` over the build's last
   * bar to a lip at `slopeMax`, as the drop hits; its air lasts `launchAir` seconds at each
   * intensity for a rider who does nothing, and falls back over the first half of that air. At
   * most `launchMax` a song, `launchApart` seconds apart, none in the first `launchNotBefore`.
   */
  launchHeight: 3,
  launchAir: [3, 3.5, 4],
  launchMax: 2,
  launchApart: 30,
  launchNotBefore: 10,
  /** A kicker where a section's tier rises: the whole world, this high, over a half bar each way. */
  kickerHeight: 1,
  /**
   * A kicker on the drums: the strongest hit of a phrase, if at least `drumShare` of the song's
   * strongest, rises `drumKicker` over `drumRun` metres to a lip at `drumLip`, falling back over
   * `drumFall` metres.
   */
  drumKicker: 0.5,
  drumLip: 0.3,
  drumRun: 5,
  drumFall: 5,
  drumShare: 0.85,
  /**
   * Jumps (ADR 26): where the song leaves a stretch with no lift, a jump `jumpHeight` tall (the
   * world, over a bar of run-in, falling back over a half bar) stands on a bar line once the last
   * lift is more than `fillGap` seconds behind, at each intensity. `fillFloor` is the least
   * interaction points a minute a built ride should have at each.
   */
  jumpHeight: 2,
  fillGap: [16, 12, 9],
  fillFloor: [3, 4, 5],
  /**
   * Ledges (ADR 26): after a jump, `ledgeAfter` bars on, one ribbon rises `ledgeHeight` over
   * `ledgeRun` metres, holds for `ledgeBeats` beats and falls the same way.
   */
  ledgeHeight: 0.9,
  ledgeRun: 6,
  ledgeBeats: 8,
  ledgeAfter: 2,
  /** No kicker within this many bars of another lift's lip, or of a launch's landing. */
  liftClear: 2,
  /** In a peak section (tier 3) every swell is this much deeper, eased over two bars. */
  peakSwell: 1.3,
  /**
   * Lower lows (ADR 14): a ribbon dips below its base where its instrument is quieter than `lowAt`
   * of its own usual loudness, down to `lowDepth` of its swell at silence, its middle never nearer
   * the sea than `lowKeep`, breathing included.
   */
  lowAt: 0.8,
  lowDepth: 0.5,
  lowKeep: 0.3,
  /** The outside of a turn lifts by the path's turn in radians a metre times this, up to the limit. */
  bankGain: 12,
  bankMax: 0.18,

  /**
   * Breathing: near the rider a shape swells and sinks with its instrument's loudness now, by up
   * to this share of its height, fading to nothing this far along the path from the rider. It
   * stills over `breatheEase` seconds to nothing from that long before a lift's rise to after it
   * has fallen back (ADR 21), so a lip stays where it was planned.
   */
  breathe: 0.3,
  breatheReach: 40,
  breatheEase: 1,
  /** The loudness that breathing and swell follow is a mean over this long, so nothing steps. */
  calmWindow: 0.8,

  /** Carving: the sideways speed a full carve asks for, and how fast the rider takes it up (a second). */
  carveSpeed: 11,
  grip: 14,
  /** With the thumb lifted, sideways speed halves in this long. */
  glideHalf: 1.5,
  /**
   * A slope across the rider pulls them downhill by this much for a slope of 1, never by more than
   * `pullMax`: less than `grip × carveSpeed`, so on open surface the thumb always wins.
   */
  slopePull: 12,
  pullMax: 20,
  /**
   * Steeper than `sideSlope` is a side. A rider moving up one loses sideways speed by `wall` a
   * second for each 1 of slope beyond it, and is thrown upward no faster than `sideSlope` allows.
   */
  sideSlope: 0.9,
  wall: 150,
  /**
   * Moving across a slope lifts or lowers the rider, and that upward speed is what they leave
   * with. No more than this much slope counts, and a side's counts for nothing, so a turn up a
   * bank ends in a small hop and a side cannot be used as a ramp.
   */
  liftSlope: 0.3,
  /** The rider cannot go further than this from the middle line. */
  acrossLimit: 25,
  /**
   * The bowl's skin (ADR 19): the wall and the outer shelf it rises from. On it the rider keeps
   * their speed along the curve, under `airGravity`'s share of gravity; the thumb's grip and the
   * glide fade out as the wall steepens, gone at a slope of `skinGrip`.
   */
  skinGrip: 0.2,
  /**
   * The pump (ADR 19): a carve held downhill on the wall adds speed along it at this many m/s² for
   * a full carve, until the rider has the energy of `pumpSpeed` at the wall's foot.
   */
  pump: 8,
  pumpSpeed: 14,
  /** The lip sends the rider straight up from this far inside `acrossLimit`, over the wall's face. */
  lipIn: 0.1,

  /**
   * Gravity is that of a hop this high lasting `jumpBeats` beats of the song, so time in the air
   * keeps step with the song whatever its tempo.
   */
  weight: 0.8,
  /**
   * A pop on the flat (a tap or a flick) rises this high: twice `airPopHeight`, so the first jump
   * of an air carries the most and the pops in the air top it up; it hangs well past a beat, long
   * enough for a trick. It adds to whatever speed the surface is already lifting the rider at.
   */
  popHeight: 2.8,
  /**
   * A pop from a thumb held still and let go rises higher the longer it was held, up to this from
   * a full charge (ADR 13, the charged pop). A tap rises `popHeight`.
   */
  chargedPopHeight: 4.3,
  /**
   * The powered window (ADR 13, the crouch and the powered window): a pop at full charge powers
   * its air and `poweredBars` bars after the landing, then fades over `poweredFade` bars. While
   * powered the carve reaches `poweredCarve` more speed, grips `poweredGrip` quicker, and the air
   * steers by `poweredSteer` more.
   */
  poweredBars: 2,
  poweredFade: 1,
  poweredCarve: 0.2,
  poweredGrip: 0.5,
  poweredSteer: 0.3,
  /**
   * A flick straight across throws the rider this fast across, in metres a second (ADR 13, the
   * flick); one at an angle, its sideways share of it. Under `carveSpeed`, so a flick's air lands
   * about 10 m across rather than overshooting a ribbon.
   */
  flickSpeed: 8,
  /**
   * Steering in the air (ADR 22): a change of a whole carve in the air moves the sideways speed
   * the air steers towards by `airSteer` of `carveSpeed`, and the rider closes on it at `airGrip`
   * a second, far softer than `grip`. A flick in the air throws at `flickSpeed`, as on the surface.
   */
  airSteer: 0.5,
  airGrip: 5,
  /**
   * A flick in the air moves the sideways speed this share of the way to its throw at the slowest
   * flick, rising with the flick's pace to all of it at `airFlickPace` pixels a millisecond: a
   * small nudge for a gentle flick, a larger one for a hard flick (ADR 22).
   */
  airFlickMin: 0.3,
  airFlickPace: 2,
  /** In the air gravity is this share of the ride's, so airs hang longer than the beat (ADR 16). */
  airGravity: 0.6,
  /**
   * Pops in the air, off nothing: this many in each air (a double, then a triple), each rising this
   * high from where it is taken, keeping this share of any rise it is taken in.
   */
  airPops: 2,
  airPopHeight: 1.4,
  airPopKeep: 0.5,
  /** A pop asked for this long before landing is taken on landing. */
  popBuffer: 0.12,
  /**
   * This close above the surface the rider still has their edge: the carve grips and a pop takes.
   * It keeps the small hops off ripples from interrupting a turn.
   */
  skim: 0.15,
  /** A grab held clear of the surface this many seconds counts as a move of the air (ADR 17). */
  grabHold: 0.2,
  /**
   * Edge slides (ADR 17). A rider coming down within `slideCatch` metres across of a ribbon's edge,
   * moving across no faster than `slideAcross`, after an air that rose `slideAbove` over the edge,
   * is caught on it as they pass down through its height (to `slideBelow` under it), where its
   * side falls at least `slideDrop` to what is beyond.
   */
  slideCatch: 0.6,
  slideAcross: 4,
  slideAbove: 0.3,
  slideBelow: 0.3,
  slideDrop: 0.5,
  /**
   * A carve of `slideLet` more than was asked for when caught ends a slide: away from the ribbon,
   * the rider is set `slideOff` beyond the edge moving away at `slideAway`; in towards it, as far
   * onto its top. A slide is kept while the side still falls `slideKeep` of `slideDrop` (it is
   * caught at the whole, ADR 25's held grinds); it lasts at most `slideBeats` beats, then steps
   * onto the top: so many that a swipe, a pop or the edge going ends it.
   */
  slideLet: 0.5,
  slideOff: 0.35,
  slideAway: 2,
  slideKeep: 0.4,
  slideBeats: 64,
  /**
   * An upper rail (ADR 31) runs `upperGap` metres above its ribbon's top, rising out of it over its
   * first `upperEase` metres and sinking back into it over its last. A taller rail in the Enhanced
   * ride (ADR 33) eases over `upperEase` for each `upperGap` of its height, its rise and sink taking
   * together at most `upperEaseShare` of its length.
   */
  upperGap: 2,
  upperEase: 8,
  upperEaseShare: 0.8,
  /**
   * Catching an upper rail (ADR 33): a rider coming down within `railCatch` metres across of its
   * line, moving across no faster than `railAcross`, is caught as they pass down through its height
   * (to `railBelow` under it). Falling within `railPull` across of it and no more than
   * `railPullAbove` over it, the rider is pulled across towards its line at up to `railPullRate`
   * metres a second each second, towards a speed that would close the gap in
   * `1 / railPullGain` seconds, unless the thumb asks away from it faster than `railPullAway`.
   */
  railCatch: 1,
  railAcross: 6,
  railBelow: 0.5,
  railPull: 2.5,
  railPullAbove: 6,
  railPullRate: 16,
  railPullAway: 1,
  railPullGain: 3,
  /** Held in the air, the fall is this share of gravity, for up to this many beats each air. */
  floatGravity: 0.2,
  floatBeats: 1.5,
  /** A dive multiplies gravity by this until landing. */
  diveGravity: 3,
  /**
   * A rider in the air who meets a side is set down on it where they meet it, and it then treats
   * them as it does anyone climbing it. That may lift them by this much in a step and no more: a
   * face that would lift them further turns them back, with this share of their sideways speed.
   */
  ledge: 0.3,
  sideBounce: 0.2,

  /** In the air the rider's spin and flip follow the thumb at this rate a second; on a surface the
   * spin settles to the nearest half turn (riding forwards or backwards) and the flip to upright at
   * `spinSettle`. */
  spinFollow: 14,
  spinSettle: 6.5,
  /**
   * Free rotation (ADR 20). A flick sets the rider turning at `flickTurn` turns a second for each
   * pixel a millisecond of its speed (the slowest flick, 0.4 px/ms, about one turn a second); a
   * drag in the air adds `dragPush` turns a second for each turn of the thumb's travel. The rider
   * is drawn turning no faster than `spinMax`; what is asked beyond it, up to `spinCeiling`, is
   * kept for the heightened moment.
   */
  flickTurn: 2.2,
  dragPush: 2,
  spinMax: 2.7,
  spinCeiling: 7,
  /**
   * Free rotation's drag (ADR 20, amendment): each second left alone since a flick set the rates or
   * a drag pushed them (`turnFor`), the rates lose `turnDrag` + `turnDragGrow` × `turnFor` of
   * themselves a second: barely at first, more the longer the turn runs on. Both 0 turns it off.
   */
  turnDrag: 0.02,
  turnDragGrow: 0.25,
  /**
   * Free rotation's settle (ADR 20): once the rider is predicted to meet the surface within
   * `settleTime` seconds, the turn eases on, never back, to the landing pose ahead.
   */
  settleTime: 0.4,
  /**
   * Free rotation's steadying (ADR 20, amendment): while a still thumb is held in the air, each of
   * spin and flip is drawn by a critically damped spring at this rate a second to the forward
   * pose ahead. 0 turns it off.
   */
  steadyRate: 4,
  /**
   * Landings. Meeting the surface at less than `softLanding` m/s costs nothing; at `hardLanding`
   * or more it costs `landShed` of the rider's sideways speed, and in between a share of that.
   * Landing more than `crooked` of a turn off straight costs up to `crookedShed` more, the most
   * when sideways on.
   */
  softLanding: 4,
  hardLanding: 12,
  landShed: 0.5,
  crooked: 0.07,
  crookedShed: 0.6,

  /**
   * A full carve is a drag of this share of the screen's width; a full turn of spin, of this; a
   * whole flip, a drag up or down of this share of its height.
   */
  carveDrag: 0.14,
  spinDrag: 0.5,
  flipDrag: 0.3,

  /**
   * The camera sits this far behind the rider and this far above the surface under them, follows
   * this share of their travel across, looks at the path this far ahead, and rolls by this much
   * of the path's bank. Its field of view is in degrees, top to bottom: in portrait the view is
   * about half as wide, so the rider stays in the picture only while
   * `(1 − cameraFollow) × acrossLimit` is well under `cameraBack × 0.33`.
   */
  cameraBack: 11,
  cameraUp: 6,
  cameraFollow: 0.9,
  cameraAhead: 18,
  cameraRoll: 0.6,
  cameraFov: 72,
  /**
   * On a slope, the share of the path's pitch the camera does not follow (ADR 29): the look is
   * raised by this share of the path's drop between the camera and the point it looks at, so a
   * downhill is seen as one. The normal ride is level and ignores it.
   */
  cameraLevel: 0,
  /**
   * Up the bowl's wall (ADR 19), in full at the lip and eased in from the foot by the square of
   * the wall's steepness (`wallSine`): the camera leans by this share of the lip's sine towards the
   * wall's own up, moves this many metres further out with the rider, and turns its look this many
   * metres towards the middle at `cameraAhead`, bringing the middle of the bowl into the picture
   * while the rider stays in it, about 11° left or right of the middle of the screen.
   */
  cameraWallLean: 0.35,
  cameraWallOut: 3.5,
  cameraWallTurn: 5,
  /**
   * In a launch's air (ADR 21), in full `launchCameraRise` seconds after the lip and easing back
   * over `launchCameraEase` seconds from the landing: the camera follows `launchCameraFollow` of
   * the rider's height over the surface (0.3 otherwise), draws `launchCameraBack` metres further
   * back and `launchCameraUp` higher, and widens its view by `launchCameraWiden` of `cameraFov`.
   */
  launchCameraRise: 0.8,
  launchCameraEase: 1,
  launchCameraFollow: 0.8,
  launchCameraBack: 4,
  launchCameraUp: 1,
  launchCameraWiden: 0.1,
} as const;

export type RideTuning = {
  readonly [K in keyof typeof RIDE]: (typeof RIDE)[K] extends readonly number[]
    ? readonly number[]
    : number;
};

/** How a ribbon's shapes lie across it: level, a dome, or a ridge down the middle. */
export const CROSS = { flat: 0, dome: 1, ridge: 2 } as const;
export type Cross = (typeof CROSS)[keyof typeof CROSS];

/**
 * The character of an instrument's ribbon: how its sound becomes shape, so that each is known by
 * feel as well as by colour (ADR 14).
 */
export interface Character {
  /** The height loudness adds, at full loudness, and the time that loudness is averaged over. */
  readonly swell: number;
  readonly smooth: number;
  /** The height of a crest for the hardest note, and half its length along the path. */
  readonly crest: number;
  readonly crestHalf: number;
  readonly cross: Cross;
}

export const CHARACTERS: Readonly<Record<Role, Character>> = {
  // Long deep swells.
  bass: { swell: 1.75, smooth: 0.6, crest: 0.5, crestHalf: 6, cross: CROSS.flat },
  // Short sharp crests, a kick's taller than a hi-hat's: low enough that they chatter under the
  // board and do not throw the rider from one to the next.
  drums: { swell: 0.25, smooth: 1, crest: 0.24, crestHalf: 1.8, cross: CROSS.flat },
  // Long arcs.
  vocals: { swell: 2, smooth: 0.8, crest: 0.3, crestHalf: 5, cross: CROSS.dome },
  // Rounded steps: each note a long low rise that the rider rolls over and never leaves.
  keys: { swell: 0.75, smooth: 0.4, crest: 0.5, crestHalf: 7, cross: CROSS.dome },
  // Ridges: shorter and quicker than the keys' steps, on a body that follows the playing; each
  // gives a small kick.
  guitar: { swell: 1.125, smooth: 0.5, crest: 0.28, crestHalf: 2.6, cross: CROSS.ridge },
  // Wide plateaus and ramps.
  synth: { swell: 1.5, smooth: 1.5, crest: 0.3, crestHalf: 8, cross: CROSS.flat },
};

/** Low instruments first: the order of the terraces, from the middle outward (ADR 13). */
export const REGISTER: readonly Role[] = ['bass', 'drums', 'keys', 'guitar', 'synth', 'vocals'];

/** The default ride tuning with some values replaced, e.g. by what the tuning panel exported. */
export function withRideTuning(overrides: Partial<RideTuning>): RideTuning {
  return { ...RIDE, ...overrides };
}

/** The default characters with some of their values replaced. */
export function withCharacters(
  overrides: Partial<Record<Role, Partial<Character>>>,
): Record<Role, Character> {
  const out = { ...CHARACTERS };
  for (const role of REGISTER) out[role] = { ...CHARACTERS[role], ...overrides[role] };
  return out;
}

/** How far across the bowl's wall runs from its foot to the lip (ADR 19). */
export function wallRun(tuning: RideTuning): number {
  return tuning.wallRadius * tuning.wallLip;
}

/**
 * The farthest from the middle a ribbon's edge may lie (ADR 19): its skirt and a shelf's width
 * inside the wall's foot, so the outer shelf is always there to land on.
 */
export function layoutRoom(tuning: RideTuning): number {
  return tuning.acrossLimit - wallRun(tuning) - tuning.shelfWidth - tuning.skirt;
}
