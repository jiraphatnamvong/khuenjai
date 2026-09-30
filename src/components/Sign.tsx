/** A stacked sign: chosen language large, the other small underneath (DESIGN.md). */
export function Sign({ primary, secondary, otherLocale }: { primary: string; secondary: string; otherLocale: string }) {
  return (
    <span className="sign">
      <span className="sign-p">{primary}</span>
      <span className="sign-s" lang={otherLocale}>
        {secondary}
      </span>
    </span>
  );
}
