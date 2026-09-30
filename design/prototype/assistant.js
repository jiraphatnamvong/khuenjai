/* KhuenJai prototype: the Assistant panel (Chat + Suggestion board).
   Sample conversation only; real replies come from Claude (docs/stack.md). */
window.KJAssistant = function (ctx) {
  "use strict";
  const { esc, icon, badge, deckById } = ctx;

  const T = {
    assistant: ["ผู้ช่วย", "Assistant"],
    you: ["คุณ", "You"],
    left: (n, max) => [`เหลือ ${n}/${max} ครั้งวันนี้`, `${n} of ${max} left today`],
    leftShort: ["เหลือ", "left"],
    limitIcon: ["ถึงขีดจำกัดการใช้งาน", "Usage Limit reached"],
    newChat: ["แชทใหม่", "New Chat"],
    close: ["ปิดผู้ช่วย", "Close the Assistant"],
    suggestions: ["ข้อเสนอแนะ", "Suggestions"],
    waiting: ["รอ", "waiting"],
    tally: (a, r) => [`รับ ${a} · ไม่รับ ${r}`, `${a} accepted · ${r} rejected`],
    keyMove: ["เลื่อน", "Move"],
    goesTo: ["ลงใน", "Into"],
    kind_new: ["ใหม่", "New"],
    kind_edit: ["แก้ไข", "Edit"],
    accept: ["รับ", "Accept"],
    reject: ["ไม่รับ", "Reject"],
    accepted: ["รับแล้ว", "Accepted"],
    rejected: ["ไม่รับ", "Rejected"],
    addExample: ["เพิ่มประโยคตัวอย่าง", "Add an example sentence"],
    front: ["ด้านหน้า", "Front"],
    back: ["ด้านหลัง", "Back"],
    deck: ["สำรับ", "Deck"],
    tags: ["แท็ก", "Tags"],
    before: ["เดิม", "Before"],
    makesCards: (n) => [`สร้าง ${n} การ์ด`, `makes ${n} Cards`],
    cancel: ["ยกเลิก", "Cancel"],
    saveAccept: ["บันทึกและรับ", "Save and accept"],
    allHandled: (a, r) => [`ครบทุกรายการแล้ว · รับ ${a} ไม่รับ ${r}`, `All handled · ${a} accepted, ${r} rejected`],
    studyIt: (d) => [`ทบทวน ${d}`, `Study ${d}`],
    ask: ["ถามผู้ช่วย…", "Ask the Assistant…"],
    attach: ["แนบ PDF หรือรูปถ่าย", "Attach a PDF or photo"],
    send: ["ส่ง", "Send"],
    useAgain: ["ใช้อีกครั้ง", "Use again"],
    pages: (n) => [`${n} หน้า`, `${n} pages`],
    writing: (f) => [f ? `กำลังอ่าน ${f} และเขียนโน้ต…` : "กำลังเขียน…", f ? `Reading ${f} and writing Notes…` : "Writing…"],
    limitTitle: ["ใช้ครบแล้ววันนี้", "Daily limit reached"],
    limitMsg: (max) => [
      `คุณถามผู้ช่วยครบ ${max} ครั้งแล้ว ถามได้อีกหลังเที่ยงคืน ส่วนการทบทวนและแก้ไขการ์ดยังใช้ได้ตามปกติ`,
      `You've used all ${max} Assistant requests. More after midnight. Studying and editing still work as usual.`,
    ],
    introTitle: ["ให้ผู้ช่วยทำอะไรดี", "What should the Assistant do?"],
    introMsg: [
      "ผู้ช่วยจะเสนอการเปลี่ยนแปลงเป็นรายการ คุณเลือกรับหรือไม่รับทีละรายการ ไม่มีอะไรเปลี่ยนจนกว่าคุณจะกดรับ",
      "The Assistant lists its Suggestions. You accept or reject each one, and nothing changes until you accept it.",
    ],
    starter1: ["ทำการ์ดจาก PDF หรือรูปถ่าย", "Make Cards from a PDF or photo"],
    starter2: ["แก้การ์ด Leech 3 ใบใน Japanese::N4", "Fix the 3 Leeches in Japanese::N4"],
    starter3: ["ใส่แท็กให้โน้ตในสำรับ English", "Tag the Notes in my English Deck"],
    noMore: [
      "(ต้นแบบนี้ไม่มีคำตอบตัวอย่างเพิ่มแล้ว คำตอบจริงจะมาจาก Claude)",
      "(This prototype has no more sample replies. Real replies come from Claude.)",
    ],
    suggestionList: ["รายการข้อเสนอแนะ", "Suggestion list"],
  };
  const pick = (k, a) => (typeof T[k] === "function" ? T[k](...a) : T[k]);
  const t = (k, ...a) => pick(k, a)[ctx.L()];
  const t2 = (k, ...a) => pick(k, a)[1 - ctx.L()];
  const sign = (k, ...a) =>
    `<span class="sign"><span class="sign-p">${esc(t(k, ...a))}</span><span class="sign-s" lang="${ctx.lang() === "th" ? "en" : "th"}">${esc(t2(k, ...a))}</span></span>`;

  // ── Sample conversation ──────────────────────────────────
  const MAX = 20;
  const verbs = [
    ["来る", "くる", "to come", "มา"],
    ["見る", "みる", "to see, to watch", "ดู"],
    ["聞く", "きく", "to listen, to ask", "ฟัง, ถาม"],
    ["書く", "かく", "to write", "เขียน"],
    ["読む", "よむ", "to read", "อ่าน"],
    ["買う", "かう", "to buy", "ซื้อ"],
    ["会う", "あう", "to meet", "พบ"],
    ["待つ", "まつ", "to wait", "รอ"],
    ["帰る", "かえる", "to go home", "กลับบ้าน"],
    ["起きる", "おきる", "to wake up", "ตื่นนอน"],
    ["寝る", "ねる", "to sleep", "นอน"],
    ["使う", "つかう", "to use", "ใช้"],
    ["休む", "やすむ", "to rest", "พักผ่อน"],
    ["歩く", "あるく", "to walk", "เดิน"],
    ["走る", "はしる", "to run", "วิ่ง"],
    ["泳ぐ", "およぐ", "to swim", "ว่ายน้ำ"],
    ["教える", "おしえる", "to teach", "สอน"],
    ["習う", "ならう", "to learn", "เรียน"],
    ["分かる", "わかる", "to understand", "เข้าใจ"],
    ["始まる", "はじまる", "to begin", "เริ่ม"],
  ];
  const followUps = [
    {
      text: "เพิ่มอีก 3 คำกริยาเกี่ยวกับการจำ ใส่ใน Japanese::Verbs เหมือนเดิม",
      notes: [
        ["覚える", "おぼえる", "to memorize", "จำ"],
        ["忘れる", "わすれる", "to forget", "ลืม"],
        ["思い出す", "おもいだす", "to recall", "นึกออก"],
      ],
    },
  ];

  let nextId = 0;
  const newNote = (n) => ({
    id: nextId++,
    kind: "new",
    deck: "jp",
    sub: "Verbs",
    front: n[0],
    reading: n[1],
    en: n[2],
    th: n[3],
    tags: "verb ch2",
    status: "pending",
  });

  let st;
  function reset() {
    nextId = 0;
    const board = verbs.map(newNote);
    board.push(
      {
        id: nextId++,
        kind: "edit",
        deck: "jp",
        sub: "N4",
        front: "説明",
        reading: "せつめい",
        en: "explanation · 説明する = to explain",
        th: "คำอธิบาย",
        was: "explanation",
        why: [
          "คุณกด “อีกครั้ง” กับการ์ดนี้ 9 ครั้ง ประโยคตัวอย่างช่วยให้แยกออกจาก 準備 ได้ง่ายขึ้น",
          "You rated this Card Again 9 times. An example helps tell it apart from 準備.",
        ],
        tags: "leech",
        status: "pending",
      },
      {
        id: nextId++,
        kind: "edit",
        deck: "jp",
        sub: "N4",
        front: "準備",
        reading: "じゅんび",
        en: "preparation · 準備ができた = I'm ready",
        th: "การเตรียมตัว",
        was: "preparation",
        why: [
          "คุณกด “อีกครั้ง” กับการ์ดนี้ 8 ครั้ง ลองจำผ่านประโยคที่ใช้บ่อย",
          "You rated this Card Again 8 times. A common phrase makes it stick.",
        ],
        tags: "leech",
        status: "pending",
      }
    );
    st = {
      left: 18,
      messages: [
        {
          who: "user",
          text: "ทำการ์ดคำศัพท์จากบทที่ 2 ให้หน่อย เอาเฉพาะคำกริยา ใส่ใน Japanese::Verbs",
          source: { name: "minna-no-nihongo-bot2.pdf", pages: 14 },
        },
        {
          who: "assistant",
          text:
            "ได้คำกริยา 20 คำจากบทที่ 2 ทำเป็นโน้ตแบบ Basic (and reversed card) ใน Japanese::Verbs แต่ละโน้ตได้ 2 การ์ด (ญี่ปุ่น → ไทย และ ไทย → ญี่ปุ่น) และเจอ Leech 2 ใบใน N4 ที่น่าจะจำง่ายขึ้นถ้ามีประโยคตัวอย่าง",
          board,
        },
      ],
      reuse: { name: "minna-no-nihongo-bot2.pdf", on: false },
      attached: null,
      draft: "",
      open: null,
      writing: false,
      arriving: new Set(),
      followUp: 0,
      scroll: null,
    };
  }
  reset();

  const all = () => st.messages.flatMap((m) => m.board || []);
  const byId = (id) => all().find((s) => s.id === id);

  // ── Actions ──────────────────────────────────────────────
  function accept(s) {
    if (s.status !== "pending") return;
    s.status = "accepted";
    s.kind === "new" ? ctx.addNote(s) : ctx.updateNote(s);
  }
  function reject(s) {
    if (s.status === "pending") s.status = "rejected";
  }
  // the ✓ is thin at rest; it fills for a moment as the accept lands, then prints "accepted"
  function acceptPressed(s, then) {
    const b = document.querySelector(`[data-sacc="${s.id}"]`);
    if (b) b.dataset.pressed = "";
    setTimeout(
      () => {
        accept(s);
        then();
      },
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 140
    );
  }

  // ── Render ───────────────────────────────────────────────
  const cardLang = (s) => ({ jp: "ja", zh: "zh-Hans", en: "en" })[s.deck];
  const where = (s) => `${deckById(s.deck).name}::${s.sub}`;
  // the station most rows go to; only rows going elsewhere name their own
  const mainStop = (list) => {
    const n = {};
    list.forEach((s) => (n[where(s)] = (n[where(s)] || 0) + 1));
    return Object.keys(n).sort((a, b) => n[b] - n[a])[0];
  };

  function row(s, i, arriving, common) {
    const d = deckById(s.deck);
    const elsewhere = where(s) !== common ? `<b>${esc(s.sub)}</b> · ` : "";
    const back =
      s.kind === "edit"
        ? `${elsewhere}${esc(t("addExample"))}`
        : `${elsewhere}${esc(s.reading)} · ${esc(s.en)} · <span lang="th">${esc(s.th)}</span>`;
    const open = st.open === s.id;
    // while the editor is open, its Save and accept owns the decision
    const act = open
      ? ""
      : s.status === "pending"
        ? `<button type="button" class="s-btn s-rej" data-srej="${s.id}" aria-label="${esc(t("reject"))} ${esc(s.front)}">${icon("i-close")}</button>
           <button type="button" class="s-btn s-acc" data-sacc="${s.id}" aria-label="${esc(t("accept"))} ${esc(s.front)}">${icon("i-check")}</button>`
        : s.status === "accepted"
          ? `<span class="s-mark s-mark-ok">${icon("i-check")}${esc(t("accepted"))}</span>`
          : `<span class="s-mark">${esc(t("rejected"))}</span>`;
    return `<li class="srow" data-sid="${s.id}" data-status="${s.status}" ${arriving ? `data-arrive style="--i:${i}"` : ""}>
        <span class="kind">${esc(t("kind_" + s.kind))}</span>
        <button type="button" class="srow-main" data-sopen="${s.id}" aria-expanded="${open}" ${s.status !== "pending" ? "disabled" : ""}>
          <span class="srow-front" lang="${cardLang(s)}">${badge(d, true)}<span class="srow-word">${esc(s.front)}</span></span>
          <span class="srow-back">${back}</span>
        </button>
        <div class="srow-act">${act}</div>
        ${open ? editor(s, d) : ""}
      </li>`;
  }

  function editor(s, d) {
    const decks = ["Japanese::Verbs", "Japanese::N5", "Japanese::N4", "English::TOEIC", "Chinese::HSK 1"];
    const here = `${d.name}::${s.sub}`;
    return `<div class="sedit">
        ${s.why ? `<p class="sedit-why">${esc(s.why[ctx.L()])}</p>` : ""}
        <div class="sedit-grid">
          <label class="field"><span>${esc(t("front"))}</span><textarea rows="1" lang="${cardLang(s)}" data-f="front">${esc(s.front)}</textarea></label>
          <label class="field"><span>${esc(t("back"))}</span><textarea rows="3" data-f="back">${esc([s.reading, s.en, s.th].join("\n"))}</textarea></label>
          ${s.was ? `<p class="sedit-was"><span>${esc(t("before"))}</span> <s>${esc(s.was)}</s></p>` : ""}
          <label class="field"><span>${esc(t("deck"))}</span><select data-f="deck">${decks
            .map((x) => `<option ${x === here ? "selected" : ""}>${esc(x)}</option>`)
            .join("")}</select></label>
          <label class="field"><span>${esc(t("tags"))}</span><input data-f="tags" value="${esc(s.tags)}" /></label>
        </div>
        <p class="sedit-note">Basic (and reversed card) · ${esc(t("makesCards", 2))}</p>
        <div class="sedit-act">
          <button type="button" class="btn-ghost" data-sclose>${esc(t("cancel"))}</button>
          <button type="button" class="btn-save" data-ssave="${s.id}">${esc(t("saveAccept"))}</button>
        </div>
      </div>`;
  }

  function boardHTML(list, arriving) {
    const waiting = list.filter((s) => s.status === "pending").length;
    const acc = list.filter((s) => s.status === "accepted").length;
    const rej = list.filter((s) => s.status === "rejected").length;
    const newIn = list.find((s) => s.kind === "new");
    const common = mainStop(list);
    const k = (key) => `<kbd>${key}</kbd>`;
    const keys = [
      [k("J") + k("K"), t("keyMove")],
      [k("A"), t("accept")],
      [k("R"), t("reject")],
      [k("E"), t("kind_edit")],
    ]
      .map(([kk, label]) => `<span>${kk} ${esc(label)}</span>`)
      .join("");
    return `<section class="sboard" aria-label="${esc(t("suggestionList"))}">
        <header class="sboard-head">
          ${sign("suggestions")}
          <span class="sboard-wait"><span class="dep-count num">${waiting}</span><span>${esc(t("waiting"))}</span></span>
        </header>
        <div class="sboard-meta">
          <span>${esc(t("goesTo"))} <b>${esc(common)}</b></span>
          <span>${esc(t("tally", acc, rej))}</span>
          <span class="keys">${keys}</span>
        </div>
        <ol class="srows">${list.map((s, i) => row(s, i, arriving, common)).join("")}</ol>
        ${
          waiting === 0 && acc && newIn
            ? `<footer class="sboard-foot"><p>${esc(t("allHandled", acc, rej))}</p>
                <button type="button" class="btn-study" data-study="${newIn.deck}" data-sub="${esc(newIn.sub)}">${sign("studyIt", deckById(newIn.deck).name + "::" + newIn.sub)}${icon("i-arrow")}</button></footer>`
            : ""
        }
      </section>`;
  }

  function msgHTML(m) {
    if (m.who === "user") {
      return `<article class="msg msg-user">
          <div class="msg-who">${esc(t("you"))}</div>
          <div class="msg-body"><p>${esc(m.text)}</p>
            ${m.source ? `<span class="src-chip">${icon("i-doc")}<span>${esc(m.source.name)}</span><small>${esc(t("pages", m.source.pages))}</small></span>` : ""}
          </div>
        </article>`;
    }
    const arriving = m.board && m.board.some((s) => st.arriving.has(s.id));
    return `<article class="msg msg-asst">
        <div class="msg-who"><svg aria-hidden="true"><use href="#emblem"/></svg>${esc(t("assistant"))}</div>
        <div class="msg-body">
          ${m.writing ? `<p class="writing"><span class="writing-line" aria-hidden="true"></span>${esc(t("writing", m.reading))}</p>` : `<p>${esc(m.text)}</p>`}
          ${m.board && m.board.length ? boardHTML(m.board, arriving) : ""}
        </div>
      </article>`;
  }

  function introHTML() {
    return `<div class="intro">
        <h2>${sign("introTitle")}</h2>
        <p>${esc(t("introMsg"))}</p>
        <ul class="starters">
          ${["starter1", "starter2", "starter3"]
            .map((k) => `<li><button type="button" class="starter" data-starter="${k}">${esc(t(k))}${icon("i-arrow")}</button></li>`)
            .join("")}
        </ul>
      </div>`;
  }

  function usageLabel() {
    const n = `<b class="num">${Math.max(0, st.left)}</b>/${MAX}`;
    return `<span title="${esc(t("left", st.left, MAX))}">${ctx.lang() === "th" ? `${esc(t("leftShort"))} ${n}` : `${n} ${esc(t("leftShort"))}`}</span>`;
  }

  function composerHTML() {
    if (st.left <= 0) {
      return `<aside class="notice limit" role="status" aria-label="${esc(t("limitIcon"))}">
          ${icon("i-notice")}
          ${sign("limitIcon")}
          <p>${esc(t("limitMsg", MAX))}</p>
        </aside>`;
    }
    const chip = st.attached
      ? `<span class="src-chip is-on">${icon("i-doc")}<span>${esc(st.attached)}</span><button type="button" class="chip-x" data-unattach aria-label="${esc(t("cancel"))}">${icon("i-close")}</button></span>`
      : st.reuse
        ? `<button type="button" class="src-chip reuse" data-reuse aria-pressed="${st.reuse.on}">${icon(st.reuse.on ? "i-check" : "i-doc")}<span>${esc(st.reuse.name)}</span><small>${esc(t("useAgain"))}</small></button>`
        : "";
    return `<form class="composer" data-compose>
        ${chip ? `<div class="composer-chips">${chip}</div>` : ""}
        <div class="composer-row">
          <button type="button" class="c-btn" data-attach aria-label="${esc(t("attach"))}">${icon("i-clip")}</button>
          <textarea rows="1" data-draft placeholder="${esc(t("ask"))}" aria-label="${esc(t("ask"))}">${esc(st.draft)}</textarea>
          <button type="submit" class="c-send" aria-label="${esc(t("send"))}">${icon("i-arrow")}</button>
        </div>
        <input type="file" data-file accept="application/pdf,image/*" hidden />
      </form>`;
  }

  function html() {
    const empty = st.messages.length === 0;
    return `<section class="apanel" aria-labelledby="apanel-h">
        <header class="apanel-head">
          <h1 id="apanel-h">${sign("assistant")}</h1>
          <span class="usage">${usageLabel()}</span>
          <button type="button" class="btn-ghost" data-newchat>${icon("i-plus")}<span>${esc(t("newChat"))}</span></button>
          <a class="apanel-close" href="#home" aria-label="${esc(t("close"))}">${icon("i-close")}</a>
        </header>
        <div class="thread" data-thread>${empty ? introHTML() : st.messages.map(msgHTML).join("")}</div>
        ${composerHTML()}
      </section>`;
  }

  // ── Wiring ───────────────────────────────────────────────
  function beforeRender(root) {
    // the draft is kept in sync by the textarea's input listener
    const th = root.querySelector("[data-thread]");
    if (th) st.scroll = th.scrollTop;
  }

  function afterRender(root, { focusRow, toEnd } = {}) {
    const th = root.querySelector("[data-thread]");
    if (th) {
      if (toEnd) th.scrollTop = th.scrollHeight;
      else if (st.scroll != null) th.scrollTop = st.scroll;
    }
    const ta = root.querySelector("[data-draft]");
    if (ta) {
      autosize(ta);
      ta.addEventListener("input", () => {
        st.draft = ta.value;
        autosize(ta);
      });
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          send();
        }
      });
    }
    const form = root.querySelector("[data-compose]");
    if (form) form.addEventListener("submit", (e) => (e.preventDefault(), send()));
    const file = root.querySelector("[data-file]");
    if (file)
      file.addEventListener("change", () => {
        if (file.files[0]) {
          st.attached = file.files[0].name;
          rerender();
        }
      });
    if (focusRow != null) {
      const b = root.querySelector(`.srow[data-sid="${focusRow}"] .srow-main`);
      if (b) b.focus({ preventScroll: false });
    }
    if (st.arriving.size) setTimeout(() => st.arriving.clear(), 50);
    if (st.open != null) {
      const ed = root.querySelector(".sedit");
      if (ed) ed.scrollIntoView({ block: "center" });
      const f = root.querySelector(".sedit textarea");
      if (f && !focusRow) f.focus({ preventScroll: true });
    }
  }

  function autosize(ta) {
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 160) + "px";
  }

  const rerender = (opts) => ctx.rerender(opts);

  function send() {
    const text = (st.draft || "").trim();
    if (!text || st.left <= 0 || st.writing) return;
    const src = st.attached ? { name: st.attached, pages: 1 } : st.reuse && st.reuse.on ? { name: st.reuse.name, pages: 14 } : null;
    st.messages.push({ who: "user", text, source: src });
    if (st.attached) st.reuse = { name: st.attached, on: false };
    else if (st.reuse) st.reuse.on = false;
    st.attached = null;
    st.draft = "";
    st.left--;
    st.writing = true;
    const reply = { who: "assistant", writing: true, reading: src && src.name };
    st.messages.push(reply);
    rerender({ toEnd: true });
    setTimeout(() => {
      const batch = followUps[st.followUp++];
      reply.writing = false;
      if (batch) {
        reply.text = batch.text;
        reply.board = batch.notes.map((n) => Object.assign(newNote(n), { tags: "verb memory" }));
        reply.board.forEach((s) => st.arriving.add(s.id));
      } else {
        reply.text = t("noMore");
      }
      st.writing = false;
      rerender({ toEnd: true });
    }, 1100);
  }

  function nextPending(fromId, dir = 1) {
    const list = all();
    const i = list.findIndex((s) => s.id === fromId);
    for (let j = i + dir; j >= 0 && j < list.length; j += dir) if (list[j].status === "pending") return list[j].id;
    return null;
  }

  function onClick(el) {
    const d = el.dataset;
    if (d.sacc != null) {
      const s = byId(+d.sacc);
      st.open = null;
      acceptPressed(s, () => rerender({ focusRow: nextPending(s.id) }));
      return true;
    }
    if (d.srej != null) {
      const s = byId(+d.srej);
      reject(s);
      st.open = null;
      rerender({ focusRow: nextPending(s.id) });
      return true;
    }
    if (d.sopen != null) {
      st.open = st.open === +d.sopen ? null : +d.sopen;
      rerender();
      return true;
    }
    if (el.hasAttribute("data-sclose")) {
      const id = st.open;
      st.open = null;
      rerender({ focusRow: id });
      return true;
    }
    if (d.ssave != null) {
      const s = byId(+d.ssave);
      const box = el.closest(".sedit");
      const v = (f) => box.querySelector(`[data-f="${f}"]`).value.trim();
      const lines = v("back").split("\n");
      s.front = v("front") || s.front;
      [s.reading, s.en, s.th] = [lines[0] || "", lines[1] || "", lines.slice(2).join(" ")];
      const [, sub] = v("deck").split("::");
      const dk = { Japanese: "jp", English: "en", Chinese: "zh" }[v("deck").split("::")[0]];
      if (s.kind === "new") Object.assign(s, { deck: dk, sub });
      s.tags = v("tags");
      accept(s);
      st.open = null;
      rerender({ focusRow: nextPending(s.id) });
      return true;
    }
    if (el.hasAttribute("data-reuse")) {
      st.reuse.on = !st.reuse.on;
      rerender();
      return true;
    }
    if (el.hasAttribute("data-unattach")) {
      st.attached = null;
      rerender();
      return true;
    }
    if (el.hasAttribute("data-attach")) {
      const f = document.querySelector("[data-file]");
      if (f) f.click();
      return true;
    }
    if (d.starter) {
      st.draft = t(d.starter);
      rerender();
      const ta = document.querySelector("[data-draft]");
      if (ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
      return true;
    }
    if (el.hasAttribute("data-newchat")) {
      st.messages = [];
      st.reuse = null;
      st.attached = null;
      st.draft = "";
      st.open = null;
      rerender();
      return true;
    }
    return false;
  }

  function onKey(e) {
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "textarea" || tag === "input" || tag === "select") {
      if (e.key === "Escape" && st.open != null) {
        const id = st.open;
        st.open = null;
        rerender({ focusRow: id });
      }
      return;
    }
    const rowEl = e.target.closest && e.target.closest(".srow");
    if (!rowEl) return;
    const id = +rowEl.dataset.sid;
    const s = byId(id);
    const k = e.key.toLowerCase();
    const move = (dir) => {
      const list = all();
      const i = list.findIndex((x) => x.id === id) + dir;
      if (list[i]) {
        const b = document.querySelector(`.srow[data-sid="${list[i].id}"] .srow-main`);
        if (b) b.disabled ? rowFocus(b) : b.focus();
      }
    };
    if (k === "j" || e.key === "ArrowDown") (e.preventDefault(), move(1));
    else if (k === "k" || e.key === "ArrowUp") (e.preventDefault(), move(-1));
    else if (k === "a" && s.status === "pending" && st.open !== id)
      acceptPressed(s, () => rerender({ focusRow: nextPending(id) || id }));
    else if (k === "r" && s.status === "pending" && st.open !== id) (reject(s), rerender({ focusRow: nextPending(id) || id }));
    else if (k === "e" && s.status === "pending") (e.preventDefault(), (st.open = id), rerender());
  }
  // handled rows keep their place in the J/K order through the row itself
  function rowFocus(btn) {
    const li = btn.closest(".srow");
    li.tabIndex = -1;
    li.focus();
  }

  return {
    html,
    onClick,
    onKey,
    beforeRender,
    afterRender,
    preset(name) {
      reset();
      if (name === "new") {
        st.messages = [];
        st.reuse = null;
        return;
      }
      if (name === "limit") st.left = 0;
      // two handled rows at the top so both printed states show
      accept(byId(0));
      reject(byId(1));
      if (name === "edit") st.open = 2;
      else if (name === "done") all().forEach((s, i) => (i % 9 === 4 ? reject(s) : accept(s)));
      else if (name === "writing") {
        st.messages.push(
          { who: "user", text: "ทำเพิ่มอีกสักหน่อย เรื่องการจำ", source: { name: "minna-no-nihongo-bot2.pdf", pages: 14 } },
          { who: "assistant", writing: true, reading: "minna-no-nihongo-bot2.pdf" }
        );
        st.left = 17;
      } else st.messages[1].board.forEach((s) => st.arriving.add(s.id));
    },
  };
};
