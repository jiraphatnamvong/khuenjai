"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { CardDoor } from "@/components/card/CardDoor";
import { Icon } from "@/components/Icon";
import {
  ADD_PRODUCTION,
  DECK_NAME_SEPARATOR,
  NOTE_TYPES,
  NOTE_TYPE_FIELDS,
  cardOrdsFor,
  exampleHasBlank,
  fieldText,
  firstField,
  normalizeTagNames,
  renderCard,
  wantsProduction,
  type CardOrd,
  type FieldName,
  type NoteFields,
  type NoteType,
  type OtherSense,
} from "@/lib/core";
import { deckCode, deckLine } from "@/lib/deck-lines";
import { addNoteAction, checkDuplicatesAction, deleteNoteAction, saveNoteAction, type SaveResult } from "./actions";
import { FieldEditor } from "./FieldEditor";
import { PhotoBox } from "./PhotoBox";
import type { ImageError } from "./upload-image";
import s from "./note-editor.module.css";

export type CardStatus = { ord: number; status: string };

type Mode =
  | { kind: "add" }
  | { kind: "edit"; noteId: string; cards: CardStatus[]; returnTo: string; hadProduction: boolean };

type Props = {
  mode: Mode;
  /** The User's Decks, with whether new Vocabulary Notes in each start with Production ticked. */
  decks: { fullName: string; production: boolean }[];
  tagNames: string[];
  initial: { deckName: string; noteType: NoteType; fields: NoteFields; tags: string[] };
};

/** How each Note Type's fields are laid out: one per row, or two short ones side by side. */
const LAYOUT: Record<NoteType, (FieldName | [FieldName, FieldName])[]> = {
  basic: ["front", "back"],
  basic_reversed: ["front", "back"],
  vocabulary: [
    "word",
    ["part_of_speech", "pronunciation"],
    ["past_tense", "past_participle"],
    "meaning_th",
    "meaning",
    "example",
    "collocations",
    "mnemonic",
    "image",
  ],
};
const SINGLE_LINE = new Set<FieldName>(["word", "part_of_speech", "pronunciation", "past_tense", "past_participle"]);
const HEADLINE = new Set<FieldName>(["front", "word"]);

/** What the editor remembers between visits to Add, like Anki's Add window. */
const PREFS_KEY = "kj-add-prefs";
type Prefs = { deckName?: string; noteType?: NoteType; tags?: string[] };

function readPrefs(): Prefs {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Prefs;
  } catch {
    return {};
  }
}
function writePrefs(prefs: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Private windows can refuse storage; the editor works without it.
  }
}

const normalizeDeck = (name: string) =>
  name
    .split(DECK_NAME_SEPARATOR)
    .map((p) => p.trim())
    .join(DECK_NAME_SEPARATOR);

export function NoteEditor({ mode, decks, tagNames, initial }: Props) {
  const t = useTranslations("note");
  const router = useRouter();
  const uid = useId();
  const isAdd = mode.kind === "add";

  const [deckName, setDeckName] = useState(initial.deckName);
  const [noteType, setNoteType] = useState<NoteType>(initial.noteType);
  const [fields, setFields] = useState<NoteFields>(initial.fields);
  const [tags, setTags] = useState<string[]>(initial.tags);
  const [resetKey, setResetKey] = useState(0);
  const [missing, setMissing] = useState<FieldName[]>([]);
  const [deckError, setDeckError] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [added, setAdded] = useState<{ noteId: string; label: string; cardCount: number } | null>(null);
  const [duplicates, setDuplicates] = useState<{ id: string; deckName: string; sense: OtherSense | null }[]>([]);
  const [previewOrd, setPreviewOrd] = useState<CardOrd>(0);
  const [showAnswer, setShowAnswer] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // A picture that couldn't be added, shown under its field until the next one is.
  const [imageError, setImageError] = useState<{ field: FieldName; error: ImageError } | null>(null);
  const [pending, startTransition] = useTransition();

  // On Add, Production starts as the Deck's Options say; a Deck that doesn't exist yet starts with it on, like a new Deck.
  const deckProduction = (name: string) =>
    decks.find((d) => d.fullName.toLocaleLowerCase() === normalizeDeck(name).toLocaleLowerCase())?.production;
  const productionFields = (name: string): NoteFields =>
    (deckProduction(name) ?? true) ? { add_production: ADD_PRODUCTION } : {};

  // Add remembers the last Deck, Note Type and Tags.
  useEffect(() => {
    if (!isAdd) return;
    const prefs = readPrefs();
    /* eslint-disable react-hooks/set-state-in-effect -- restoring saved choices once, after hydration */
    if (prefs.deckName) setDeckName(prefs.deckName);
    if (prefs.noteType && NOTE_TYPES.includes(prefs.noteType)) setNoteType(prefs.noteType);
    if (prefs.tags) setTags(prefs.tags);
    setFields((f) => ({ ...f, add_production: "", ...productionFields(prefs.deckName ?? initial.deckName) }));
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, after hydration
  }, [isAdd]);

  // Anki's duplicate check on the first field, a moment after typing stops.
  const first = firstField(noteType);
  const firstText = fieldText(fields[first]);
  useEffect(() => {
    if (firstText === "") return;
    const timer = setTimeout(async () => {
      const found = await checkDuplicatesAction({
        noteType,
        firstFieldHtml: firstText,
        excludeNoteId: isAdd ? undefined : mode.noteId,
      });
      setDuplicates(found);
    }, 400);
    return () => clearTimeout(timer);
  }, [firstText, noteType, isAdd, mode]);
  const shownDuplicates = firstText === "" ? [] : duplicates;
  // Vocabulary Notes with the same Word are the word's other Senses, not duplicates.
  const senses = noteType === "vocabulary" ? shownDuplicates.filter((d) => d.sense !== null) : [];

  const typeFields = NOTE_TYPE_FIELDS[noteType] as readonly FieldName[];
  const noteFields = useMemo(
    () => Object.fromEntries(typeFields.map((name) => [name, fields[name] ?? ""])) as NoteFields,
    [typeFields, fields]
  );
  const ords = cardOrdsFor(noteType, noteFields);
  const activeOrd: CardOrd = ords.includes(previewOrd) ? previewOrd : 0;
  const card = renderCard(noteType, noteFields, activeOrd, senses.flatMap((d) => (d.sense ? [d.sense] : [])));
  const production = noteType === "vocabulary" && wantsProduction(noteFields);
  const needsBold = production && fieldText(noteFields.example) !== "" && !exampleHasBlank(noteFields);
  const needsExample = senses.length > 0 && fieldText(noteFields.example) === "";
  const losingProduction = !isAdd && mode.hadProduction && noteType === "vocabulary" && !production;

  const normalizedDeck = normalizeDeck(deckName);
  const isNewDeck = normalizedDeck !== "" && deckProduction(normalizedDeck) === undefined;
  const station = normalizedDeck.split(DECK_NAME_SEPARATOR).at(-1) || "—";
  const line = normalizedDeck ? deckLine(normalizedDeck) : "--line-kj";

  const labels = Object.fromEntries(
    (["front", "back", ...NOTE_TYPE_FIELDS.vocabulary] as FieldName[])
      .filter((f) => f !== "add_production")
      .map((f) => [f, t(`fields.${f}`)])
  ) as Record<FieldName, string>;
  const cardName = (ord: number) => t(`cardNames.${noteType === "vocabulary" ? "vocabulary" : "basic"}${ord}`);

  function setField(name: FieldName, html: string) {
    setFields((f) => ({ ...f, [name]: html }));
    if (missing.includes(name) || (name === "meaning" && missing.includes("meaning_th"))) {
      setMissing((m) => m.filter((x) => x !== name && !(name === "meaning" && x === "meaning_th")));
    }
  }

  function handleResult(result: SaveResult) {
    if (result.ok) return true;
    if (result.error === "missing") {
      setMissing(result.fields);
      document.getElementById(`${uid}-${result.fields[0]}`)?.focus();
    } else if (result.error === "deck-invalid") {
      setDeckError(true);
      document.getElementById(`${uid}-deck`)?.focus();
    } else {
      setFormError(t(result.error === "not-found" ? "notFound" : result.error === "signed-out" ? "signedOut" : "failed"));
    }
    return false;
  }

  function submit() {
    if (pending) return;
    setFormError(null);
    setDeckError(false);
    const payload = { deckName: normalizedDeck, fields: noteFields as Record<string, string>, tags };
    startTransition(async () => {
      if (mode.kind === "add") {
        let result: SaveResult;
        try {
          result = await addNoteAction({ ...payload, noteType });
        } catch {
          result = { ok: false, error: "failed" };
        }
        if (!handleResult(result) || !result.ok) return;
        setAdded({ noteId: result.noteId, label: result.label, cardCount: result.cardCount });
        writePrefs({ deckName: normalizedDeck, noteType, tags });
        // Like Anki: the fields clear, while Deck, Note Type and Tags stay; Production starts as the Deck's Options say.
        setFields(productionFields(normalizedDeck));
        setMissing([]);
        setDuplicates([]);
        setResetKey((k) => k + 1);
        router.refresh();
      } else {
        let result: SaveResult;
        try {
          result = await saveNoteAction({ ...payload, noteId: mode.noteId });
        } catch {
          result = { ok: false, error: "failed" };
        }
        if (!handleResult(result)) return;
        router.push(mode.returnTo);
      }
    });
  }

  function remove() {
    if (mode.kind !== "edit") return;
    startTransition(async () => {
      const result = await deleteNoteAction(mode.noteId).catch(() => ({ ok: false }));
      if (result.ok) router.push(mode.returnTo);
      else setFormError(t("failed"));
    });
  }

  function renderField(name: FieldName, autoFocus: boolean) {
    const labelId = `${uid}-${name}-label`;
    const isMissing = missing.includes(name);
    const errorId = `${uid}-${name}-error`;
    const hintId = `${uid}-${name}-hint`;
    const showBold = name === "example" && needsBold;
    const showExample = name === "example" && needsExample;
    const showSenses = name === first && senses.length > 0;
    const showDup = name === first && !showSenses && shownDuplicates.length > 0;
    const showsHint = showBold || showExample || showSenses || showDup;
    const imageErrorId = `${uid}-${name}-image-error`;
    const showImageError = imageError?.field === name;
    const describedBy =
      [isMissing && errorId, showsHint && hintId, showImageError && imageErrorId]
        .filter(Boolean)
        .join(" ") || undefined;
    const onImageError = (error: ImageError) => setImageError({ field: name, error });
    return (
      <div className={s.field} key={name}>
        {/* Not a <label>: the editor is a contenteditable, named through aria-labelledby. */}
        <span className={s.label} id={labelId} onClick={() => document.getElementById(`${uid}-${name}`)?.focus()}>
          {labels[name]}
        </span>
        {name === "image" ? (
          <PhotoBox
            key={`${name}-${resetKey}`}
            id={`${uid}-${name}`}
            labelId={labelId}
            value={fields[name] ?? ""}
            labels={{
              add: t("photoAdd"),
              hint: t("photoHint"),
              replace: t("photoReplace"),
              remove: t("photoRemove"),
              uploading: t("uploading"),
            }}
            onChange={(html) => {
              setImageError(null);
              setField(name, html);
            }}
            onImageError={onImageError}
          />
        ) : (
          <FieldEditor
            key={`${name}-${resetKey}`}
            id={`${uid}-${name}`}
            labelId={labelId}
            value={fields[name] ?? ""}
            placeholder={t(`placeholders.${name}`)}
            multiline={!SINGLE_LINE.has(name)}
            headline={HEADLINE.has(name)}
            lang={name === "meaning_th" ? "th" : undefined}
            invalid={isMissing}
            describedBy={describedBy}
            autoFocus={autoFocus}
            boldLabel={t("bold")}
            italicLabel={t("italic")}
            imageLabel={t("insertImage")}
            uploadingLabel={t("uploading")}
            onImageError={onImageError}
            onChange={(html) => {
              if (showImageError) setImageError(null);
              setField(name, html);
            }}
            onSubmit={submit}
          />
        )}
        {showImageError && (
          <p className={s.error} id={imageErrorId} role="alert">
            {t(`imageErrors.${imageError.error}`)}
          </p>
        )}
        {isMissing && (
          <p className={s.error} id={errorId}>
            {name === "meaning_th" ? t("missingMeaning") : t("missing")}
          </p>
        )}
        {showSenses && (
          <div className={s.hint}>
            <Icon name="notice" size={18} />
            <div>
              <span id={hintId}>{t("otherSensesHint", { count: senses.length, word: firstText })}</span>
              <ul className={s.senses}>
                {senses.map((d) => (
                  <li key={d.id}>
                    {d.sense?.meaning_th ? (
                      <>
                        <span lang="th">{fieldText(d.sense.meaning_th)}</span>
                        {d.sense.meaning && <span className={s.senseMeaning}> ({fieldText(d.sense.meaning)})</span>}
                      </>
                    ) : (
                      fieldText(d.sense?.meaning)
                    )}{" "}
                    · {d.deckName}{" "}
                    <Link href={`/notes/${d.id}?from=${encodeURIComponent(isAdd ? "/notes/new" : mode.returnTo)}`}>
                      {t("showDuplicate")}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
        {showExample && (
          <p className={s.hint} id={hintId}>
            <Icon name="notice" size={18} />
            <span>{t("exampleForSenses")}</span>
          </p>
        )}
        {showDup && (
          <p className={s.hint} id={hintId}>
            <Icon name="notice" size={18} />
            <span>
              {t("duplicate", { deck: shownDuplicates[0].deckName })}{" "}
              <Link
                href={`/notes/${shownDuplicates[0].id}?from=${encodeURIComponent(isAdd ? "/notes/new" : mode.returnTo)}`}
              >
                {t("showDuplicate")}
              </Link>
            </span>
          </p>
        )}
        {showBold && (
          <p className={s.hint} id={hintId}>
            <Icon name="notice" size={18} />
            <span>{t("boldHint")}</span>
          </p>
        )}
      </div>
    );
  }

  const preview = (
    <>
      <div className={s.previewHead}>
        <h2 className={s.previewTitle}>{t("preview")}</h2>
        <span className={s.previewCount}>{t("makesCards", { count: ords.length })}</span>
      </div>
      <div className={s.previewControls}>
        {ords.length > 1 && (
          <div className={s.seg} role="group" aria-label={t("cards")}>
            {ords.map((ord) => (
              <button key={ord} type="button" aria-pressed={ord === activeOrd} onClick={() => setPreviewOrd(ord)}>
                {cardName(ord)}
              </button>
            ))}
          </div>
        )}
        <div className={s.seg} role="group" aria-label={t("preview")}>
          <button type="button" aria-pressed={!showAnswer} onClick={() => setShowAnswer(false)}>
            {t("question")}
          </button>
          <button type="button" aria-pressed={showAnswer} onClick={() => setShowAnswer(true)}>
            {t("answer")}
          </button>
        </div>
      </div>
      {!isAdd && mode.cards.length > 0 && (
        <ul className={s.statuses}>
          {mode.cards.map((c) => (
            <li key={c.ord}>
              <span>{cardName(c.ord)}</span>
              <span>{c.status}</span>
            </li>
          ))}
        </ul>
      )}
      <CardDoor
        compact
        line={line}
        station={station}
        noteTypeLabel={ords.length > 1 ? cardName(activeOrd) : t(`noteTypes.${noteType}`)}
        question={card.question}
        answer={showAnswer ? card.answer : null}
        labels={labels}
        empty={t("emptyPreview")}
      />
    </>
  );

  return (
    <div className={s.layout}>
      <form
        className={s.form}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            submit();
          }
        }}
      >
        {added && (
          <p className={s.added} role="status">
            <Icon name="check" size={20} />
            <span className={s.addedText}>
              <b>{t("added")}</b> {added.label} · {t("addedCards", { count: added.cardCount })}
            </span>
            <Link className={s.addedEdit} href={`/notes/${added.noteId}?from=${encodeURIComponent("/notes/new")}`}>
              {t("edit")}
              <Icon name="arrow" size={16} />
            </Link>
          </p>
        )}

        <div className={s.setup}>
          <div className={s.field}>
            <label className={s.label} htmlFor={`${uid}-deck`}>
              {t("deck")}
            </label>
            <div className={s.deckBox} data-invalid={deckError ? "" : undefined}>
              <span className={s.badge} style={{ "--line": `var(${line})` } as React.CSSProperties} aria-hidden="true">
                {normalizedDeck ? deckCode(normalizedDeck) : ""}
              </span>
              <input
                id={`${uid}-deck`}
                className={s.deckInput}
                list={`${uid}-decks`}
                value={deckName}
                placeholder={t("deckPlaceholder")}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={deckError || undefined}
                aria-describedby={deckError || isNewDeck ? `${uid}-deck-note` : undefined}
                onChange={(e) => {
                  setDeckName(e.target.value);
                  setDeckError(false);
                  if (isAdd) setFields((f) => ({ ...f, add_production: "", ...productionFields(e.target.value) }));
                }}
              />
              <datalist id={`${uid}-decks`}>
                {decks.map((d) => (
                  <option key={d.fullName} value={d.fullName} />
                ))}
              </datalist>
            </div>
            {(deckError || isNewDeck) && (
              <p className={deckError ? s.error : s.caption} id={`${uid}-deck-note`}>
                {deckError ? t("deckInvalid") : t("newDeck")}
              </p>
            )}
          </div>

          <div className={s.field}>
            <label className={s.label} htmlFor={`${uid}-type`}>
              {t("noteType")}
            </label>
            <div className={s.selectBox}>
              <select
                id={`${uid}-type`}
                className={s.select}
                value={noteType}
                disabled={!isAdd}
                aria-describedby={isAdd ? undefined : `${uid}-type-note`}
                onChange={(e) => {
                  setNoteType(e.target.value as NoteType);
                  setMissing([]);
                  setResetKey((k) => k + 1);
                }}
              >
                {NOTE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`noteTypes.${type}`)}
                  </option>
                ))}
              </select>
              <Icon name="chev" size={18} className={s.selectChev} />
            </div>
            {!isAdd && (
              <p className={s.caption} id={`${uid}-type-note`}>
                {t("noteTypeLocked")}
              </p>
            )}
          </div>
        </div>

        <div className={s.fields}>
          {LAYOUT[noteType].map((entry, index) => {
            if (Array.isArray(entry)) {
              return (
                <div className={s.pair} key={entry.join("-")}>
                  {entry.map((name) => renderField(name, false))}
                </div>
              );
            }
            // Add puts the cursor in the first field, as Anki does, and again after each Note is added.
            return renderField(entry, isAdd && index === 0);
          })}

          <TagInput
            id={`${uid}-tags`}
            label={t("tags")}
            placeholder={t("tagsPlaceholder")}
            removeLabel={(tag) => t("removeTag", { tag })}
            tags={tags}
            suggestions={tagNames}
            onChange={setTags}
          />

          {noteType === "vocabulary" && (
            <div className={s.check}>
              <input
                type="checkbox"
                id={`${uid}-production`}
                checked={production}
                aria-describedby={`${uid}-production-help`}
                onChange={(e) => setFields((f) => ({ ...f, add_production: e.target.checked ? ADD_PRODUCTION : "" }))}
              />
              <label htmlFor={`${uid}-production`}>
                <span className={s.checkLabel}>{t("production")}</span>
                <span className={s.caption} id={`${uid}-production-help`}>
                  {t("productionHelp")}
                </span>
              </label>
              {losingProduction && <p className={s.warn}>{t("productionRemoved")}</p>}
            </div>
          )}
        </div>

        <details className={s.previewPhone}>
          <summary>
            <span>{t("preview")}</span>
            <span className={s.previewCount}>{t("makesCards", { count: ords.length })}</span>
            <Icon name="chev" size={18} className={s.summaryChev} />
          </summary>
          <div className={s.previewPhoneBody}>{preview}</div>
        </details>

        {formError && (
          <p className={s.error} role="alert">
            {formError}
          </p>
        )}

        <div className={s.actions}>
          {!isAdd &&
            (confirmDelete ? (
              <div className={s.confirm} role="group" aria-labelledby={`${uid}-confirm`}>
                <p id={`${uid}-confirm`}>{t("deleteConfirm", { count: mode.cards.length })}</p>
                <button type="button" className={s.ghost} onClick={() => setConfirmDelete(false)}>
                  {t("cancel")}
                </button>
                <button type="button" className={s.danger} onClick={remove} disabled={pending}>
                  <Icon name="trash" size={18} />
                  {t("deleteYes")}
                </button>
              </div>
            ) : (
              <button type="button" className={s.ghost} onClick={() => setConfirmDelete(true)}>
                <Icon name="trash" size={18} />
                {t("deleteNote")}
              </button>
            ))}
          {!(confirmDelete && !isAdd) && (
            <button type="submit" className={s.primary} disabled={pending} aria-busy={pending || undefined}>
              <span>{pending ? (isAdd ? t("adding") : t("saving")) : isAdd ? t("add") : t("save")}</span>
              <kbd>{t("shortcutAdd")}</kbd>
            </button>
          )}
        </div>
      </form>

      <aside className={s.previewWide} aria-label={t("preview")}>
        {preview}
      </aside>
    </div>
  );
}

/** Tags as removable chips; Enter, Space or a comma adds the one being typed. */
function TagInput({
  id,
  label,
  placeholder,
  removeLabel,
  tags,
  suggestions,
  onChange,
}: {
  id: string;
  label: string;
  placeholder: string;
  removeLabel: (tag: string) => string;
  tags: string[];
  suggestions: string[];
  onChange: (tags: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const commit = (text: string) => {
    const next = normalizeTagNames([...tags, ...text.split(/[\s,]+/)]);
    if (next.length !== tags.length) onChange(next);
    setDraft("");
  };
  const lower = new Set(tags.map((tag) => tag.toLocaleLowerCase()));

  return (
    <div className={s.field}>
      <label className={s.label} htmlFor={id}>
        {label}
      </label>
      <div className={s.tagBox} onClick={() => input.current?.focus()}>
        {tags.map((tag) => (
          <span className={s.tag} key={tag}>
            {tag}
            <button type="button" aria-label={removeLabel(tag)} onClick={() => onChange(tags.filter((x) => x !== tag))}>
              <Icon name="close" size={14} />
            </button>
          </span>
        ))}
        <input
          ref={input}
          id={id}
          className={s.tagInput}
          list={`${id}-list`}
          value={draft}
          placeholder={tags.length === 0 ? placeholder : ""}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            const value = e.target.value;
            if (/[\s,]$/.test(value)) commit(value);
            else setDraft(value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !(e.ctrlKey || e.metaKey) && draft.trim() !== "") {
              e.preventDefault();
              commit(draft);
            } else if (e.key === "Backspace" && draft === "" && tags.length > 0) {
              onChange(tags.slice(0, -1));
            }
          }}
          onBlur={() => draft.trim() !== "" && commit(draft)}
        />
        <datalist id={`${id}-list`}>
          {suggestions
            .filter((tag) => !lower.has(tag.toLocaleLowerCase()))
            .map((tag) => (
              <option key={tag} value={tag} />
            ))}
        </datalist>
      </div>
    </div>
  );
}
