import { describe, expect, it } from "vitest";
import {
  ADD_PRODUCTION,
  blankExample,
  blankFor,
  cardOrdsFor,
  exampleHasBlank,
  fieldText,
  firstField,
  generatesOrd,
  isNoteType,
  missingFields,
  normalizeNoteFields,
  renderCard,
  type NoteFields,
} from "./note-types";

const fields = { front: "cat", back: "แมว" };

const fabulous: NoteFields = {
  word: "fabulous",
  part_of_speech: "adj.",
  pronunciation: "FAB-yuh-lus",
  meaning_th: "ยอดเยี่ยม, สุดเจ๋ง",
  meaning: "extraordinarily good, impressive, or attractive",
  example: "She looked fabulous in that red dress at the party.",
  collocations: "absolutely fabulous · look fabulous · fabulous deal",
  mnemonic: "“fable”: like a fairy tale, too good to be true",
  image: "",
  add_production: "",
};

const BLANK_F = '<span data-blank="">f</span>';

describe("cardOrdsFor", () => {
  it("Basic generates one Card", () => {
    expect(cardOrdsFor("basic")).toEqual([0]);
  });

  it("Basic (and reversed card) generates two Siblings together", () => {
    expect(cardOrdsFor("basic_reversed")).toEqual([0, 1]);
  });

  it("Vocabulary makes Recognition, and Production only when ticked", () => {
    expect(cardOrdsFor("vocabulary", fabulous)).toEqual([0]);
    expect(cardOrdsFor("vocabulary", { ...fabulous, add_production: ADD_PRODUCTION })).toEqual([0, 1]);
    expect(cardOrdsFor("vocabulary", { ...fabulous, add_production: "  " })).toEqual([0]);
    expect(cardOrdsFor("vocabulary", { ...fabulous, add_production: "<br>" })).toEqual([0]);
  });
});

describe("renderCard: Basic", () => {
  it("ord 0 asks the Front and answers with the Back", () => {
    const card = { question: [{ field: "front", html: "cat" }], answer: [{ field: "back", html: "แมว" }] };
    expect(renderCard("basic", fields, 0)).toEqual(card);
    expect(renderCard("basic_reversed", fields, 0)).toEqual(card);
  });

  it("ord 1 asks the Back and answers with the Front", () => {
    expect(renderCard("basic_reversed", fields, 1)).toEqual({
      question: [{ field: "back", html: "แมว" }],
      answer: [{ field: "front", html: "cat" }],
    });
  });

  it("rejects an ord the Note Type does not generate", () => {
    expect(() => renderCard("basic", fields, 1)).toThrow(RangeError);
    expect(() => renderCard("basic_reversed", fields, 2)).toThrow(RangeError);
    expect(() => renderCard("vocabulary", fabulous, 2)).toThrow(RangeError);
  });
});

describe("renderCard: Vocabulary", () => {
  it("Recognition asks the word with its Example and answers meanings first, skipping empty fields", () => {
    const card = renderCard("vocabulary", fabulous, 0);
    expect(card.question).toEqual([
      { field: "word", html: "fabulous" },
      { field: "part_of_speech", html: "adj." },
      { field: "example", html: fabulous.example },
    ]);
    expect(card.answer.map((p) => p.field)).toEqual(["meaning_th", "meaning", "pronunciation", "collocations", "mnemonic"]);
  });

  it("Recognition without an Example asks the word alone and shows nothing extra", () => {
    const card = renderCard("vocabulary", { ...fabulous, example: "" }, 0);
    expect(card.question.map((p) => p.field)).toEqual(["word", "part_of_speech"]);
  });

  it("Production asks the meanings and the Example with the word blanked", () => {
    const card = renderCard("vocabulary", fabulous, 1);
    expect(card.question.map((p) => p.field)).toEqual(["meaning_th", "meaning", "part_of_speech", "example"]);
    expect(card.question.at(-1)?.html).toBe(`She looked ${BLANK_F} in that red dress at the party.`);
    expect(card.answer.map((p) => p.field)).toEqual([
      "word",
      "pronunciation",
      "example",
      "collocations",
      "mnemonic",
    ]);
    expect(card.answer.find((p) => p.field === "example")?.html).toBe(fabulous.example);
  });

  it("Production without a usable Example shows a lone blank", () => {
    const card = renderCard("vocabulary", { ...fabulous, example: "" }, 1);
    expect(card.question.at(-1)).toEqual({ field: "blank", html: BLANK_F });
    const unrelated = renderCard("vocabulary", { ...fabulous, example: "What a dress!" }, 1);
    expect(unrelated.question.at(-1)?.field).toBe("blank");
  });

  describe("verb forms", () => {
    const run: NoteFields = {
      word: "run",
      part_of_speech: "v.",
      pronunciation: "RUN",
      past_tense: "ran",
      past_participle: "run",
      meaning_th: "วิ่ง",
      example: "Yesterday she <b>ran</b> home.",
      add_production: "y",
    };

    it("both Cards show the Word, Past tense and Past participle right after the Pronunciation", () => {
      const forms = { field: "verb_forms", html: "run · ran · run" };
      expect(renderCard("vocabulary", run, 0).answer).toEqual([
        { field: "meaning_th", html: "วิ่ง" },
        { field: "pronunciation", html: "RUN" },
        forms,
      ]);
      expect(renderCard("vocabulary", run, 1).answer).toEqual([
        { field: "word", html: "run" },
        { field: "pronunciation", html: "RUN" },
        forms,
        { field: "example", html: run.example },
      ]);
    });

    it("shows only the forms that are filled, and nothing for a word without them", () => {
      const pastOnly = renderCard("vocabulary", { ...run, past_participle: "" }, 0);
      expect(pastOnly.answer.find((p) => p.field === "verb_forms")?.html).toBe("run · ran");
      const plain = renderCard("vocabulary", { ...run, past_tense: "", past_participle: " " }, 0);
      expect(plain.answer.map((p) => p.field)).toEqual(["meaning_th", "pronunciation"]);
    });
  });

  describe("a word with several Senses", () => {
    const run: NoteFields = {
      word: "run",
      part_of_speech: "v.",
      pronunciation: "RUN",
      meaning_th: "จัดการ, บริหาร",
      meaning: "to manage a business",
      example: "She <b>runs</b> a small café.",
      collocations: "run a business",
    };
    const move = { meaning_th: "วิ่ง", meaning: "to move fast on foot", part_of_speech: "v.", pronunciation: "RUN" };

    it("Recognition shows the Example and the number of Senses in front, the other Senses last", () => {
      const card = renderCard("vocabulary", run, 0, [move, { meaning_th: "ทำงาน" }]);
      expect(card.question).toEqual([
        { field: "word", html: "run" },
        { field: "part_of_speech", html: "v." },
        { field: "sense_count", html: "3" },
        { field: "example", html: run.example },
      ]);
      expect(card.answer.map((p) => p.field)).toEqual([
        "meaning_th",
        "meaning",
        "pronunciation",
        "collocations",
        "other_senses",
      ]);
      expect(card.answer.at(-1)?.html).toBe(
        '<ul><li><span lang="th">วิ่ง</span> <span data-dim="">(to move fast on foot)</span></li><li><span lang="th">ทำงาน</span></li></ul>'
      );
    });

    it("names an other Sense's Part of speech and Pronunciation only when they differ", () => {
      const lead = { word: "lead", part_of_speech: "v.", pronunciation: "LEED", meaning_th: "นำ" };
      const metal = { meaning_th: "ตะกั่ว", part_of_speech: "n.", pronunciation: "LED" };
      expect(renderCard("vocabulary", lead, 0, [metal]).answer.at(-1)?.html).toBe(
        '<ul><li><i>n.</i> <span lang="th">ตะกั่ว</span> <span data-dim="">LED</span></li></ul>'
      );
      const english = { meaning: "a soft grey metal" };
      expect(renderCard("vocabulary", lead, 0, [english]).answer.at(-1)?.html).toBe("<ul><li>a soft grey metal</li></ul>");
    });

    it("without an Example, Recognition still shows the number of Senses", () => {
      const card = renderCard("vocabulary", { ...run, example: "" }, 0, [move]);
      expect(card.question.map((p) => p.field)).toEqual(["word", "part_of_speech", "sense_count"]);
    });

    it("Production is the same as for a word with one Sense", () => {
      expect(renderCard("vocabulary", run, 1, [move])).toEqual(renderCard("vocabulary", run, 1));
    });
  });

  it("an image-only field still shows", () => {
    const card = renderCard("vocabulary", { ...fabulous, image: '<img src="media/a.png">' }, 0);
    expect(card.answer.at(-1)).toEqual({ field: "image", html: '<img src="media/a.png">' });
  });
});

describe("blankExample", () => {
  it("blanks bold text first, so another form of the word can be marked", () => {
    expect(blankExample("Yesterday she <b>ran</b> home.", "run")).toBe('Yesterday she <span data-blank="">r</span> home.');
    expect(blankExample("<strong>Fabulous</strong>!", "fabulous")).toBe('<span data-blank="">F</span>!');
  });

  it("blanks whole-word matches of a Latin word, ignoring case", () => {
    expect(blankExample("Fabulous! Simply fabulous.", "fabulous")).toBe(`${BLANK_F}! Simply ${BLANK_F}.`);
    expect(blankExample("a catalog of cats", "cat")).toBeNull();
    expect(blankExample("look it up now", "look up")).toBeNull();
    expect(blankExample("I gave up", "give up")).toBeNull();
    expect(blankExample("Don't give  up!", "give up")).toBe('Don\'t <span data-blank="">g</span>!');
  });

  it("matches Thai, Chinese and Japanese words anywhere, without a hint for short words", () => {
    expect(blankExample("我的猫很可爱", "猫")).toBe('我的<span data-blank=""></span>很可爱');
    expect(blankExample("ฉันรักแมวของฉัน", "แมว")).toBe('ฉันรัก<span data-blank="">แ</span>ของฉัน');
  });

  it("finds words with & in the HTML-escaped Example", () => {
    expect(blankExample("I love rock &amp; roll.", "rock & roll")).toBe('I love <span data-blank="">r</span>.');
  });

  it("never touches tags or attributes", () => {
    expect(blankExample('<img alt="cat"> a cat', "cat")).toBe('<img alt="cat"> a <span data-blank="">c</span>');
  });

  it("returns null when there is nothing to blank", () => {
    expect(blankExample("Nothing here.", "")).toBeNull();
  });
});

describe("blankFor", () => {
  it("hints the first letter only for words of three letters or more", () => {
    expect(blankFor("fabulous")).toBe(BLANK_F);
    expect(blankFor("ox")).toBe('<span data-blank=""></span>');
    expect(blankFor("先生")).toBe('<span data-blank=""></span>');
  });

  it("escapes the hint", () => {
    expect(blankFor("<ab")).toBe('<span data-blank="">&lt;</span>');
  });
});

describe("exampleHasBlank", () => {
  it("is true only when the Example contains the word or bold text", () => {
    expect(exampleHasBlank(fabulous)).toBe(true);
    expect(exampleHasBlank({ ...fabulous, example: "What a dress!" })).toBe(false);
    expect(exampleHasBlank({ ...fabulous, example: "What a <b>dress</b>!" })).toBe(true);
    expect(exampleHasBlank({ ...fabulous, example: "" })).toBe(false);
  });
});

describe("missingFields", () => {
  it("Basic needs the Front; Basic (and reversed card) needs both", () => {
    expect(missingFields("basic", { front: "cat", back: "" })).toEqual([]);
    expect(missingFields("basic", { front: " <br> ", back: "x" })).toEqual(["front"]);
    expect(missingFields("basic_reversed", { front: "cat", back: "" })).toEqual(["back"]);
  });

  it("Vocabulary needs the Word and a meaning in either language", () => {
    expect(missingFields("vocabulary", fabulous)).toEqual([]);
    expect(missingFields("vocabulary", { word: "fabulous", meaning: "great" })).toEqual([]);
    expect(missingFields("vocabulary", { word: "fabulous" })).toEqual(["meaning_th"]);
    expect(missingFields("vocabulary", { meaning_th: "ยอดเยี่ยม" })).toEqual(["word"]);
  });
});

describe("fields", () => {
  it("normalizeNoteFields keeps exactly the Note Type's fields", () => {
    expect(normalizeNoteFields("basic", { front: "a", word: "x" } as NoteFields)).toEqual({ front: "a", back: "" });
    expect(Object.keys(normalizeNoteFields("vocabulary", {}))).toHaveLength(12);
    expect(normalizeNoteFields("vocabulary", { past_tense: "ran", past_participle: "run" })).toMatchObject({
      past_tense: "ran",
      past_participle: "run",
    });
  });

  it("firstField is the duplicate-check field", () => {
    expect(firstField("basic")).toBe("front");
    expect(firstField("vocabulary")).toBe("word");
  });

  it("fieldText strips tags and decodes entities", () => {
    expect(fieldText("<b>rock</b> &amp; roll<br>now")).toBe("rock & roll now");
    expect(fieldText(undefined)).toBe("");
  });
});

describe("guards", () => {
  it("isNoteType accepts only known Note Types", () => {
    expect(isNoteType("basic")).toBe(true);
    expect(isNoteType("basic_reversed")).toBe(true);
    expect(isNoteType("vocabulary")).toBe(true);
    expect(isNoteType("cloze")).toBe(false);
    expect(isNoteType(0)).toBe(false);
  });

  it("generatesOrd", () => {
    expect(generatesOrd("basic", 0)).toBe(true);
    expect(generatesOrd("basic", 1)).toBe(false);
    expect(generatesOrd("basic_reversed", 1)).toBe(true);
    expect(generatesOrd("vocabulary", 1)).toBe(true);
  });
});
