import type { CardPart, FieldName } from "@/lib/core";
import { fieldText, mediaToDisplay } from "@/lib/core";
import { Emblem } from "@/components/Emblem";
import s from "./CardDoor.module.css";

/** Which script a field is mostly in, to pick the Card face (DESIGN.md "Card language face"). */
export function scriptOf(html: string): "cjk" | "thai" | "latin" {
  const text = fieldText(html);
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return "cjk";
  if (/\p{Script=Thai}/u.test(text)) return "thai";
  return "latin";
}

/** Fields that are read, not graded: shown as a labelled list under the meaning. */
const EXTRAS = new Set<CardPart["field"]>(["example", "collocations", "mnemonic"]);

type Props = {
  /** The Deck's line colour token, e.g. "--line-green". */
  line: string;
  /** The Subdeck (station) the Card is in. */
  station: string;
  noteTypeLabel: string;
  question: CardPart[];
  /** null while the answer is hidden. */
  answer: CardPart[] | null;
  labels: Partial<Record<FieldName, string>>;
  /** Smaller type for the editor's preview. */
  compact?: boolean;
  empty?: string;
  /** Shown as a white chip with Again-red text when the Note is a Leech. */
  leechLabel?: string;
  /** At the right of the sign strip, e.g. the Study Session's Edit button. */
  action?: React.ReactNode;
  /** The ride: the rated Card departs along the line, the next one arrives. */
  anim?: "depart" | "arrive";
  onAnimationEnd?: () => void;
};

function Part({ part, side }: { part: CardPart; side: "q" | "a" }) {
  // Stored picture names point at /media/<name> on screen.
  const html = { __html: mediaToDisplay(part.html) };
  const field = part.field;
  if (EXTRAS.has(field) && side === "a") return null;

  // The question's headline: the Front, or a Vocabulary Word.
  if ((side === "q" && (field === "front" || field === "back" || field === "word")) || (side === "a" && field === "word")) {
    return <div className={side === "q" ? s.headline : s.answerWord} data-script={scriptOf(part.html)} dangerouslySetInnerHTML={html} />;
  }
  if (field === "front" || field === "back") {
    return <div className={s.meaning} data-script={scriptOf(part.html)} dangerouslySetInnerHTML={html} />;
  }
  switch (field) {
    case "part_of_speech":
      return <div className={s.pos} dangerouslySetInnerHTML={html} />;
    case "meaning_th":
      return <div className={side === "q" ? s.cue : s.meaning} lang="th" dangerouslySetInnerHTML={html} />;
    case "meaning":
      return <div className={side === "q" ? s.cue2 : s.meaning2} dangerouslySetInnerHTML={html} />;
    case "pronunciation":
      return <div className={s.pron} dangerouslySetInnerHTML={html} />;
    case "image":
      return <div className={s.image} dangerouslySetInnerHTML={html} />;
    case "example":
    case "blank":
      return <div className={s.sentence} data-script={scriptOf(part.html)} dangerouslySetInnerHTML={html} />;
    default:
      return <div dangerouslySetInnerHTML={html} />;
  }
}

/** The extras (Example, Collocations, Mnemonic) as a labelled list. */
function Extras({ parts, labels }: { parts: CardPart[]; labels: Props["labels"] }) {
  const extras = parts.filter((p) => EXTRAS.has(p.field));
  if (extras.length === 0) return null;
  return (
    <dl className={s.extras}>
      {extras.map((p) => (
        <div key={p.field} className={s.extra}>
          <dt>
            {p.field === "mnemonic" && <Emblem size={16} />}
            {labels[p.field as FieldName]}
          </dt>
          <dd data-script={scriptOf(p.html)} dangerouslySetInnerHTML={{ __html: mediaToDisplay(p.html) }} />
        </div>
      ))}
    </dl>
  );
}

/**
 * The Card as a platform-screen door (DESIGN.md): a frame in the Deck's line
 * colour, a sign strip naming the station, and a window holding the question
 * and, once shown, the answer below a rule.
 */
export function CardDoor({
  line,
  station,
  noteTypeLabel,
  question,
  answer,
  labels,
  compact,
  empty,
  leechLabel,
  action,
  anim,
  onAnimationEnd,
}: Props) {
  const blank = question.length === 0;
  return (
    <article
      className={s.door}
      data-compact={compact ? "" : undefined}
      data-anim={anim}
      onAnimationEnd={onAnimationEnd}
      style={{ "--line": `var(${line})` } as React.CSSProperties}
    >
      <header className={s.strip}>
        <span className={s.station}>{station}</span>
        <span className={s.type}>{noteTypeLabel}</span>
        {leechLabel && <span className={s.leech}>{leechLabel}</span>}
        {action && <span className={s.action}>{action}</span>}
      </header>
      <div className={s.window}>
        <div className={s.body}>
          {blank ? (
            <p className={s.empty}>{empty}</p>
          ) : (
            <>
              <div className={s.question}>
                {question.map((p, i) => (
                  <Part key={`${p.field}-${i}`} part={p} side="q" />
                ))}
              </div>
              {answer && (
                <div className={s.answer}>
                  {answer.map((p, i) => (
                    <Part key={`${p.field}-${i}`} part={p} side="a" />
                  ))}
                  <Extras parts={answer} labels={labels} />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}
