/** A stacked sign's text in the chosen language and the other one (DESIGN.md "Stacked Sign"). */
export type SignLabel = { primary: string; secondary: string; otherLocale: string };

/**
 * Fills placeholders in a sign made on the server with "{name}" left in it,
 * for values only known later or in the browser (a Deck's name).
 */
export function fillSign(label: SignLabel, values: Record<string, string>): SignLabel {
  const fill = (text: string) => text.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
  return { ...label, primary: fill(label.primary), secondary: fill(label.secondary) };
}
