/** Pure core logic: no UI, no database, no system clock. */

export {
  ADD_PRODUCTION,
  NOTE_TYPES,
  NOTE_TYPE_FIELDS,
  blankExample,
  blankFor,
  cardOrdsFor,
  exampleHasBlank,
  fieldText,
  fieldsOf,
  firstField,
  generatesOrd,
  isNoteType,
  missingFields,
  normalizeNoteFields,
  renderCard,
  wantsProduction,
  type CardOrd,
  type CardPart,
  type FieldName,
  type NoteFields,
  type NoteType,
  type OtherSense,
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

export { normalizeTagName, normalizeTagNames } from "./tags";

export {
  BROWSE_PAGE_SIZE,
  BROWSE_SORTS,
  IS_FILTERS,
  MAX_BULK_NOTES,
  formatTerm,
  hasTerm,
  parseBrowseSearch,
  toggleTerm,
  type BrowseSort,
  type IsFilter,
  type SearchTerm,
} from "./browse-search";

export {
  MAX_MEDIA_BYTES,
  MEDIA_LONG_SIDE,
  MEDIA_ROUTE,
  MEDIA_TYPES,
  isMediaFileName,
  mediaFileName,
  mediaToDisplay,
  mediaToStored,
  sniffMediaType,
  type MediaType,
} from "./media";
