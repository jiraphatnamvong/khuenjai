/** Pure core logic: no UI, no database, no system clock. */

export {
  NOTE_TYPES,
  cardOrdsFor,
  generatesOrd,
  isNoteType,
  renderCard,
  type CardOrd,
  type NoteFields,
  type NoteType,
  type RenderedCard,
} from "./note-types";

export {
  DECK_NAME_SEPARATOR,
  DeckNameError,
  DeckTreeError,
  buildDeckTree,
  buildFullNames,
  compareDeckNames,
  deckAndSubdeckIds,
  isValidDeckName,
  joinDeckName,
  normalizeDeckNamePart,
  parseDeckName,
  rollUpDeckCounts,
  type DeckCounts,
  type DeckRecord,
  type DeckTreeNode,
} from "./deck-names";

export {
  DEFAULT_TIME_ZONE,
  STUDY_DAY_START_HOUR,
  USAGE_DAY_START_HOUR,
  isValidTimeZone,
  isWithinDay,
  studyDay,
  usageDay,
  type DayRange,
} from "./study-day";

export {
  CardState,
  DEFAULT_SCHEDULER_PARAMS,
  RATINGS,
  Rating,
  createScheduler,
  isRating,
  newCardSchedule,
  type CardSchedule,
  type RatingPreview,
  type ReviewLogEntry,
  type ReviewResult,
  type Scheduler,
  type SchedulerParams,
} from "./scheduler";

export { DEFAULT_LEECH_THRESHOLD, LEECH_TAG, isLeechLapse, reviewMadeLeech } from "./leech";

export {
  DEFAULT_DECK_LIMITS,
  DEFAULT_LEARN_AHEAD_MINUTES,
  buildStudyQueue,
  countDoneToday,
  countStudyCards,
  spreadSiblings,
  type DeckLimits,
  type DoneToday,
  type QueueCard,
  type StudyCounts,
  type StudyQueueInput,
} from "./study-queue";

export { ALLOWED_FIELD_TAGS, isAllowedMediaSrc, sanitizeFieldHtml, sanitizeNoteFields } from "./sanitize";
