// Source: PolycrisisPresentation src/core/show.ts @ 3e5da10 (private), adapted for Loopweft: the deck comes
// from the project, and the show also carries the category-in-words mode, which every window shows alike.
import type { MapStyle } from '@loopweft/model';
import {
  type Deck,
  firstPos,
  isValidPos,
  lastPos,
  nextPos,
  nextScenePos,
  type Pos,
  prevPos,
  prevScenePos,
  samePos,
  sceneStartPos,
} from './deck.ts';

/**
 * How the current place was reached. The audience uses it to choose how to move there:
 *  - forward: one step ahead: the step's full motion;
 *  - backward: one step back: a quick fade, no flourishes;
 *  - jump: anywhere else: a quick fade, no flourishes;
 *  - replay: the same step again: back to the step before at once, then forward again;
 *  - sync: a window (re)joining the show: at once.
 */
export type NavKind = 'forward' | 'backward' | 'jump' | 'replay' | 'sync';

/** Everything an audience window needs to draw. Snapshots: applying one twice changes nothing. */
export interface ShowState {
  pos: Pos;
  nav: { kind: NavKind; seq: number };
  /** Raised to ask the audience to finish its running animations now. */
  skipToken: number;
  paused: boolean;
  blackout: boolean;
  lowPower: boolean;
  /** Each shown variable's category, in words (decision 22 of the format). */
  categoryWords: boolean;
  /** The map as the presenter switched it; null: as the project asks (`mapStyleNow`). */
  mapStyle: MapStyle | null;
  /** When this changed, by the presenter's computer clock (ms): the newest state wins on reconnecting. */
  updatedAt: number;
  /** The window that made the change (its link's id; "" for none): settles two changes made in the same millisecond. */
  writer: string;
}

/** True when `a` is a later change than `b`: its time is later, or the same with a later writer (every window agrees). */
export const isNewer = (a: ShowState, b: ShowState): boolean =>
  a.updatedAt > b.updatedAt || (a.updatedAt === b.updatedAt && a.writer > b.writer);

export type Command =
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'nextScene' }
  | { type: 'prevScene' }
  | { type: 'first' }
  | { type: 'last' }
  | { type: 'gotoScene'; number: number }
  | { type: 'goto'; pos: Pos }
  | { type: 'repeat' }
  | { type: 'skip' }
  | { type: 'togglePause' }
  | { type: 'toggleBlackout' }
  | { type: 'toggleLowPower' }
  | { type: 'toggleCategoryWords' }
  | { type: 'toggleMapStyle' };

/** How the audience's map is asked for now: as the presenter switched it, else as the project has it. */
export const mapStyleNow = (deck: Deck, state: Pick<ShowState, 'mapStyle'>): MapStyle =>
  deck.canBe3d ? (state.mapStyle ?? deck.mapStyle) : 'flat';

export function initialShowState(now: number, pos: Pos = firstPos()): ShowState {
  return {
    pos,
    nav: { kind: 'sync', seq: 0 },
    skipToken: 0,
    paused: false,
    blackout: false,
    lowPower: false,
    categoryWords: false,
    mapStyle: null,
    updatedAt: now,
    writer: '',
  };
}

/**
 * The largest counter a window takes in, 2^52: no count of moves or skips comes near it, and a number that
 * size can still go up by one without losing its precision.
 */
export const COUNT_LIMIT = 2 ** 52;

/**
 * A counter one higher. The move and skip counters only have to differ from the last (the windows compare
 * them for change, never for order), so at the limit one starts again from 0 instead of growing past the
 * numbers every window takes in.
 */
const bump = (n: number): number => (n + 1 < COUNT_LIMIT ? n + 1 : 0);

function moveTo(state: ShowState, pos: Pos | null, kind: NavKind, now: number): ShowState {
  if (!pos || samePos(pos, state.pos)) return state;
  // Moving always resumes the animation, so the next step never appears frozen.
  return { ...state, pos, nav: { kind, seq: bump(state.nav.seq) }, paused: false, updatedAt: now };
}

/** The show after a command. Returns the same object when the command changes nothing. */
export function reduce(deck: Deck, state: ShowState, cmd: Command, now: number): ShowState {
  if (deck.scenes.length === 0) return state;
  switch (cmd.type) {
    case 'next':
      return moveTo(state, nextPos(deck, state.pos), 'forward', now);
    case 'prev':
      return moveTo(state, prevPos(deck, state.pos), 'backward', now);
    case 'nextScene':
      return moveTo(state, nextScenePos(deck, state.pos), 'jump', now);
    case 'prevScene':
      return moveTo(state, prevScenePos(state.pos), 'jump', now);
    case 'first':
      return moveTo(state, firstPos(), 'jump', now);
    case 'last':
      return moveTo(state, lastPos(deck), 'jump', now);
    case 'gotoScene':
      return moveTo(state, sceneStartPos(deck, cmd.number), 'jump', now);
    case 'goto': {
      if (!isValidPos(deck, cmd.pos)) return state;
      const next = nextPos(deck, state.pos);
      return moveTo(state, cmd.pos, next && samePos(next, cmd.pos) ? 'forward' : 'jump', now);
    }
    case 'repeat':
      return { ...state, nav: { kind: 'replay', seq: bump(state.nav.seq) }, paused: false, updatedAt: now };
    case 'skip':
      return { ...state, skipToken: bump(state.skipToken), updatedAt: now };
    case 'togglePause':
      return { ...state, paused: !state.paused, updatedAt: now };
    case 'toggleBlackout':
      return { ...state, blackout: !state.blackout, updatedAt: now };
    case 'toggleLowPower':
      return { ...state, lowPower: !state.lowPower, updatedAt: now };
    case 'toggleCategoryWords':
      return { ...state, categoryWords: !state.categoryWords, updatedAt: now };
    case 'toggleMapStyle':
      if (!deck.canBe3d) return state;
      return { ...state, mapStyle: mapStyleNow(deck, state) === '3d' ? 'flat' : '3d', updatedAt: now };
  }
}

/** A counter: a whole number from 0, below the limit (the step's move count, the skip token, a time in ms). */
const isCount = (n: unknown): n is number =>
  Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) < COUNT_LIMIT;

/**
 * A year: how far ahead of its clock a window takes back a saved state (the clock may have been set back since
 * it was saved). The windows of one presentation share one computer's clock, and a window stamps a change at
 * most a few milliseconds ahead of it (keys pressed faster than it ticks), so only a damaged value is further
 * ahead. Refusing those keeps every time far below the counters' limit.
 */
export const LEAD_MS = 365 * 24 * 60 * 60 * 1000;

/** The latest stamp of a state a window takes back from storage: a year past its clock. */
export const restoreLimit = (now: number): number => now + LEAD_MS;

/**
 * The latest stamp of a change a window takes in from another: two years past the later of its clock and its
 * own state. A window stamps a change a millisecond after the state it changes, so the change after a state
 * restored at its limit, or after one both windows took in, still arrives.
 */
export const receiveLimit = (now: number, own: ShowState): number =>
  Math.max(now, own.updatedAt) + 2 * LEAD_MS;

const NAV_KINDS: readonly string[] = ['forward', 'backward', 'jump', 'replay', 'sync'];

/** The kind of move a received state names, if it is one. */
export const isNavKind = (kind: unknown): kind is NavKind => NAV_KINDS.includes(kind as string);

/**
 * A stored or received state, if it still fits the deck; it then shows at once (`sync`). It comes from
 * another window or the browser's storage, so nothing in it is trusted: a state without a whole-millisecond
 * time, or stamped after `latest` (`restoreLimit` or `receiveLimit`), is refused (one stamped `Infinity`
 * would outrank every later change), and a malformed counter starts again from 0.
 */
export function sanitizeShowState(deck: Deck, value: unknown, latest: number): ShowState | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<ShowState>;
  const pos = v.pos as Partial<Pos> | undefined;
  if (!pos || !isCount(pos.s) || !isCount(pos.b)) return null;
  if (!isValidPos(deck, { s: pos.s, b: pos.b })) return null;
  if (!isCount(v.updatedAt) || v.updatedAt > latest) return null;
  return {
    ...initialShowState(v.updatedAt, { s: pos.s, b: pos.b }),
    skipToken: isCount(v.skipToken) ? v.skipToken : 0,
    paused: v.paused === true,
    blackout: v.blackout === true,
    lowPower: v.lowPower === true,
    categoryWords: v.categoryWords === true,
    mapStyle: v.mapStyle === '3d' || v.mapStyle === 'flat' ? v.mapStyle : null,
    writer: typeof v.writer === 'string' && v.writer.length <= 64 ? v.writer : '',
    nav: { kind: 'sync', seq: isCount(v.nav?.seq) ? v.nav.seq : 0 },
  };
}
