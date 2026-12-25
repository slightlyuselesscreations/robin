/**
 * The logo's geometry and how it moves: a day on the calendar, a square tile, turns its head and
 * becomes the robin. Drawn on a canvas of 256, standing on a line at 220.
 */

export type Pose = {
  /** 0 is the square tile, 1 the robin. */
  turn: number
  /** How open the eye is. */
  eye: number
  /** The breast, grown out of the tile's lower corner. */
  breast: number
  y: number
  /** Wider and lower above 0, as on landing. */
  squash: number
  opacity: number
}

export const REST: Pose = { turn: 1, eye: 1, breast: 1, y: 0, squash: 0, opacity: 1 }

export const BREAST = 'M202 116.31V198A22 22 0 0 1 180 220H106A104 104 0 0 1 202 116.31Z'

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** The body, the eye cut out of it. The gap round the breast is the space the body leaves. */
export function body({ turn, eye }: Pose) {
  const at = (tile: number, robin: number) => mix(tile, robin, turn).toFixed(2)
  const lid = (9.5 * eye).toFixed(2)
  return (
    `M48 36H${at(180, 114)}A${at(22, 88)} ${at(22, 88)} 0 0 1 ${at(202, 175.13)} ${at(58, 60.7)}` +
    `L${at(202, 216.85)} ${at(82, 100.99)}L${at(202, 189.8)} ${at(104.28, 105.77)}` +
    'A116 116 0 0 0 94 220H48A22 22 0 0 1 26 198V58A22 22 0 0 1 48 36Z' +
    (eye > 0.02 ? `M140.5 84A9.5 ${lid} 0 1 0 159.5 84A9.5 ${lid} 0 1 0 140.5 84Z` : '')
  )
}

type Ease = (t: number) => number
const inOut: Ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)
const out: Ease = (t) => 1 - (1 - t) ** 3
const fall: Ease = (t) => t * t
/** Past the end and back. */
const over: Ease = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2

/** A value through keys of a time, the value then, and how it eases there. */
function through(p: number, ...keys: [at: number, value: number, ease?: Ease][]) {
  const next = keys.findIndex(([at]) => p <= at)
  if (next === 0) return keys[0][1]
  if (next < 0) return keys[keys.length - 1][1]
  const [from, a] = keys[next - 1]
  const [to, b, ease = inOut] = keys[next]
  return mix(a, b, ease((p - from) / (to - from)))
}

const hop = (p: number, from: number, to: number, height: number) =>
  p < from || p > to ? 0 : -height * Math.sin((Math.PI * (p - from)) / (to - from))

type Moves = {
  ms: number
  loop?: boolean
  /** The pose part way through, 0 to 1, having started from `from`. */
  at: (p: number, from: Pose) => Partial<Pose>
}

export const MOTIONS = {
  /** The tile lands, turns its head, and its breast fills in. */
  reveal: {
    ms: 1200,
    at: (p) => ({
      opacity: through(p, [0, 0], [0.08, 1]),
      y: through(p, [0, -120], [0.28, 0, fall]),
      squash: through(p, [0.28, 0], [0.33, 0.1], [0.45, 0]),
      turn: through(p, [0.42, 0], [0.68, 1, over]),
      breast: through(p, [0.5, 0], [0.7, 1.05, out], [0.8, 1]),
      eye: through(p, [0.52, 0], [0.6, 1], [0.84, 1], [0.88, 0.05], [0.93, 1]),
    }),
  },
  /** Two quick hops with the breast puffed out. */
  chirp: {
    ms: 700,
    at: (p) => ({
      y: hop(p, 0.08, 0.42, 20) + hop(p, 0.42, 0.7, 11),
      squash: through(
        p,
        [0, 0],
        [0.07, 0.06],
        [0.14, -0.04],
        [0.42, 0.05],
        [0.5, -0.02],
        [0.7, 0.03],
        [0.85, 0],
      ),
      turn: through(p, [0, 1], [0.2, 1.14], [0.4, 1], [0.55, 1.09], [0.75, 1]),
      breast: through(p, [0, 1], [0.2, 1.05], [0.42, 1], [0.55, 1.04], [0.75, 1]),
    }),
  },
  /** The corner fills like a day running out, the robin looks out, then on to the next. */
  load: {
    ms: 2400,
    loop: true,
    at: (p) => ({
      turn: through(p, [0.48, 0], [0.6, 1, over], [0.78, 1], [0.85, 0]),
      eye: through(p, [0.52, 0], [0.58, 1], [0.76, 1], [0.8, 0]),
      breast: through(p, [0, 0], [0.48, 1], [0.88, 1], [0.97, 0]),
      y: hop(p, 0.86, 0.98, 24),
      squash: through(p, [0.82, 0], [0.86, 0.05], [0.91, -0.03], [0.98, 0.05], [1, 0]),
    }),
  },
  /** From wherever it is to the robin at rest, as what it waited for arrives. */
  arrive: {
    ms: 250,
    at: (p, from) => ({
      turn: mix(from.turn, 1, over(p)),
      eye: mix(from.eye, 1, out(p)),
      breast: mix(from.breast, 1, out(p)),
      y: mix(from.y, 0, out(p)),
      squash: mix(from.squash, 0, out(p)),
    }),
  },
  /** Two blinks and a glance, still most of the time. */
  blink: {
    ms: 6000,
    loop: true,
    at: (p) => ({
      eye: through(p, [0.4, 1], [0.42, 0.05], [0.45, 1], [0.5, 1], [0.52, 0.05], [0.55, 1]),
      turn: through(p, [0.62, 1], [0.68, 0.9], [0.82, 0.9], [0.88, 1]),
    }),
  },
  /** Turns away as a tile and back in new plumage, which `.mark-turn` swaps at the tile. */
  species: {
    ms: 600,
    at: (p) => ({
      turn: through(p, [0, 1], [0.45, 0], [1, 1, over]),
      eye: through(p, [0, 1], [0.3, 0], [0.6, 0], [0.75, 1]),
      breast: through(p, [0, 1], [0.45, 0], [0.85, 1.05, out], [1, 1]),
    }),
  },
} satisfies Record<string, Moves>

export type Motion = keyof typeof MOTIONS

export const movesOf = (motion: Motion): Moves => MOTIONS[motion]
