export {
  buildDegreeQuestion,
  buildQualityQuestion,
  cadenceFor,
  degreeChords,
  degreeItemId,
  numeralsFor,
  parseItemId,
  qualityItemId,
  WHITE_ROOTS,
} from './ear';
export type { EarOption, EarQuestion, ParsedItem, RootScope } from './ear';
export {
  DAY_MS,
  DOMINATED_LEVEL,
  LEVEL_NAMES,
  MAX_LEVEL,
  effectiveLevel,
  masteryView,
  pickNext,
  poolMastery,
  recordAnswer,
  reviewInterval,
} from './mastery';
export type { MasteryKind, MasteryRecord, MasteryView, PoolMastery } from './mastery';
export {
  DEFAULT_EARLY_MS,
  DEFAULT_VALIDATION,
  targetMidis,
  validate,
  validateWindow,
} from './validator';
export type {
  ChordTarget,
  ExtraNote,
  MissingNote,
  TimeWindow,
  TimedNotes,
  ValidationOptions,
  Verdict,
  VerdictStatus,
  WindowResult,
} from './validator';
export { ON_TIME_MS, summarizeRun } from './kpi';
export type {
  ChordToReview,
  Hand,
  HandSummary,
  RepetitionSummary,
  RunOutcome,
  RunSummary,
} from './kpi';
export {
  DEFAULT_HAND_OCTAVES,
  LEFT_OCTAVES,
  MIN_LEFT_MIDI,
  RIGHT_OCTAVES,
  buildHandPlans,
  defaultSplit,
  handWindow,
  pairHands,
  voiceHand,
  combineHits,
  evaluateHits,
  handOf,
  handVerdicts,
  hitTimes,
  notesOfHand,
  setHandOctave,
} from './hands';
export type {
  FullHandPlan,
  HandOctaves,
  HandPlan,
  HandedFrame,
  HandedPlan,
  HitCounts,
  HitOutcome,
} from './hands';
export {
  DEFAULT_WINDOW_MS,
  FLUID_MODE,
  MAX_WINDOW_MS,
  MIN_WINDOW_MS,
  STRICT_MODE,
  clampWindow,
  harmonyOptions,
  modeOf,
} from './modes';
export type { Advance, Harmony, ModePreset, PracticeMode } from './modes';
export { FollowAligner, WaitAligner, alignFollow } from './aligner';
export type {
  AlignedAttempt,
  AlignedFrame,
  AlignerOptions,
  ExpectedChord,
  Judge,
  Timing,
} from './aligner';
export {
  SCORE_WEIGHTS,
  cleanlinessCredit,
  reactionCredit,
  scoreSession,
  timingCredit,
} from './score';
export type { ScoreContext, ScoreFactors, ScoredAttempt, SessionMetrics } from './score';
export { bassNote, partNotes, partTarget, validatePart } from './parts';
export type { PracticePart } from './parts';
export {
  DEFAULT_PASS_RAMP,
  PASS_START_PERCENTS,
  PASS_STEPS,
  PASS_THRESHOLDS,
  nextPassPercent,
  passAccuracy,
  passBpm,
} from './ramp';
export type { PassRamp, RampMode } from './ramp';
export { barHeat, chordItemId, compareSessions, masteryAnswers, troubleChords } from './session';
export type { BarHeat, ChordTrouble, HeatLevel, SessionComparison, SymbolAttempt } from './session';
export {
  NO_FIGURE_SPANS,
  NoteAccumulator,
  figureSpans,
  noteTargets,
  withoutMelody,
} from './figures';
export { groupHistory } from './history';
export type { HistoryGroup, HistoryPoint, HistorySession } from './history';
export {
  ActivityClock,
  DEFAULT_GOAL_MINUTES,
  DEFAULT_REMINDER_TIME,
  GOAL_STEP_MINUTES,
  MAX_GAP_MS,
  MAX_GOAL_MINUTES,
  MIN_GOAL_MINUTES,
  SESSION_GAP_MS,
  clampGoal,
  dayKey,
  goalProgress,
  longestStreak,
  normalizeTime,
  reminderDue,
  shiftDay,
  streakOf,
} from './progress';
export type { DayTotal, GoalProgress, ReminderInput } from './progress';
