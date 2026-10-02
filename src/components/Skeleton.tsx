import s from "./Skeleton.module.css";

type Kind = "home" | "list" | "panels" | "form" | "card";

/**
 * What a page looks like before its data arrives (its loading.tsx): the same
 * layout drawn as quiet sunk shapes, so a tap answers at once and the page
 * doesn't jump when the content lands. No text, so it needs nothing loaded.
 */
export function Skeleton({ kind }: { kind: Kind }) {
  return (
    <div className={s.page} data-kind={kind} aria-busy="true" aria-live="polite">
      {kind !== "card" && kind !== "form" && <i className={s.title} />}
      {kind === "home" && (
        <>
          <div className={s.board}>
            <i className={s.led} />
            <i className={s.boardRow} />
            <i className={s.boardRow} />
          </div>
          <Rows count={4} badge />
        </>
      )}
      {kind === "list" && (
        <>
          <i className={s.search} />
          <Rows count={8} />
        </>
      )}
      {kind === "panels" && (
        <>
          <Rows count={2} />
          <Rows count={3} />
        </>
      )}
      {kind === "form" && (
        <div className={s.form}>
          <i className={s.bar} />
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className={s.field}>
              <i className={s.label} />
              <i className={s.input} />
            </div>
          ))}
        </div>
      )}
      {kind === "card" && (
        <div className={s.cardWrap}>
          <i className={s.track} />
          <div className={s.door}>
            <i className={s.window} />
          </div>
        </div>
      )}
    </div>
  );
}

function Rows({ count, badge }: { count: number; badge?: boolean }) {
  return (
    <div className={s.panel}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={s.row}>
          {badge && <i className={s.badge} />}
          <i className={s.line} style={{ width: `${[62, 48, 70, 40, 56, 66, 44, 52][i % 8]}%` }} />
        </div>
      ))}
    </div>
  );
}
