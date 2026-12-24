// @loopweft/player: presenting a project's story. Plain DOM and TypeScript, so the same code runs in the
// Studio and in a one-file HTML export.
// - Pure (Node-safe): the deck a story makes, the show state and its commands, keys, the clock and pace.
// - Browser: the link between windows, the session each window keeps, and the saved state.

export { type Audience, type AudienceOptions, startAudience, toggleFullscreen } from './audience.ts';
export { keepAwake, ProgressBar, type RenderMode, renderMode } from './chrome.ts';
export {
  type ClockState,
  elapsedMs,
  fmt,
  newClock,
  PACE_AHEAD,
  PACE_LATE,
  PACE_ON,
  type Pace,
  type PaceStatus,
  pace,
  pauseClock,
  type SceneEntry,
  type SceneSchedule,
  sanitizeClock,
  startClock,
  toggleClock,
} from './clock.ts';
export {
  type ConsoleOptions,
  markScriptProgress,
  type NotesMode,
  onScreenView,
  type PresenterConsole,
  scriptView,
  startConsole,
} from './console.ts';
export {
  type Deck,
  type DeckScene,
  type DeckStep,
  deckOf,
  firstPos,
  flatIndex,
  isValidPos,
  lastPos,
  nextPos,
  nextScenePos,
  type Pos,
  parseKey,
  posKey,
  prevPos,
  prevScenePos,
  samePos,
  sceneAt,
  sceneStartPos,
  sceneTag,
  stepAt,
  totalSteps,
} from './deck.ts';
export {
  EMBEDDED_FONTS,
  type ExportImage,
  type ExportOptions,
  embeddedProject,
  exportHtml,
  type HtmlExport,
  hasNotes,
  SIZE_WARNING_BYTES,
  SLOT,
  withoutNotes,
} from './export.ts';
export {
  isControlTarget,
  isTypingTarget,
  JumpBuffer,
  jumpDigits,
  type KeyAction,
  type KeyInput,
  type LocalAction,
  mapKey,
  type Role,
} from './keys.ts';
export {
  ALIVE_MS,
  browserHost,
  type ChannelLike,
  type Envelope,
  isEnvelope,
  isOpaqueOrigin,
  JOIN_PARAM,
  joinToken,
  Link,
  type LinkHost,
  type LinkOptions,
  type LinkRole,
  type Payload,
  type Peer,
  PING_MS,
  type PostTarget,
  withJoin,
} from './link.ts';
export { type MdElement, type MdNode, type MdTag, markdownToDom, parseMarkdown } from './markdown.ts';
export { HOLD_SECONDS, playTimes, sceneLength } from './pacing.ts';
export {
  type AudienceTarget,
  openAudienceWindow,
  PROJECTOR_MESSAGES,
  type ProjectorResult,
  sendToProjector,
} from './projector.ts';
export { nextLine, RehearsalNotes, sceneName } from './rehearsal.ts';
export {
  type Address,
  browserAddress,
  type ChangeReason,
  type SessionOptions,
  ShowSession,
} from './session.ts';
export {
  COUNT_LIMIT,
  type Command,
  initialShowState,
  isNavKind,
  isNewer,
  LEAD_MS,
  mapStyleNow,
  type NavKind,
  receiveLimit,
  reduce,
  restoreLimit,
  type ShowState,
  sanitizeShowState,
} from './show.ts';
export { type StageDriverOptions, stageDriver } from './stage.ts';
export { citedInWords, presenterWords, type StartOptions, startPage } from './start.ts';
export {
  browserStorage,
  type KeyValue,
  PresentationStore,
  presentationId,
  resetSession,
  type SavedSession,
  type StoreKey,
  savedSession,
} from './storage.ts';
export { type ClockSnapshot, PresenterClock, paceText, type Timing } from './timing.ts';
