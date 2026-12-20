import { getSignTranslations } from "@/lib/i18n/sign";
import type { StudySigns } from "./StudySession";

/** The Study Session's stacked signs in both languages; studyNext keeps "{deck}" for the client to fill. */
export async function getStudySigns(): Promise<StudySigns> {
  const study = await getSignTranslations("study");
  const home = await getSignTranslations("home");
  return {
    showAnswer: study("showAnswer"),
    again: study("again"),
    hard: study("hard"),
    good: study("good"),
    easy: study("easy"),
    arrived: study("arrived"),
    studied: study("studied"),
    // The next Deck is only known at the end; the client fills in its name.
    studyNext: home("studyDeck", { deck: "{deck}" }),
  };
}
