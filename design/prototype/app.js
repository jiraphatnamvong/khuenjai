/* KhuenJai prototype: Home + Study Session, with the Assistant panel from assistant.js.
   Sample data only. Scheduling here is a stand-in for ts-fsrs. */
(function () {
  "use strict";

  // ── Language ──────────────────────────────────────────────
  const T = {
    home: ["หน้าหลัก", "Home"],
    browse: ["เรียกดู", "Browse"],
    assistant: ["ผู้ช่วย", "Assistant"],
    settings: ["ตั้งค่า", "Settings"],
    dueToday: ["ต้องทบทวนวันนี้", "To study today"],
    cards: ["ใบ", "cards"],
    new: ["ใหม่", "New"],
    learning: ["กำลังเรียน", "Learning"],
    due: ["ถึงกำหนด", "Due"],
    aboutMin: (n) => [`ประมาณ ${n} นาที`, `about ${n} min`],
    nextUp: ["ขบวนถัดไป", "Next up"],
    study: ["เริ่มทบทวน", "Study"],
    studyDeck: (d) => [`ทบทวน ${d}`, `Study ${d}`],
    myDecks: ["สำรับของฉัน", "My Decks"],
    createDeck: ["สร้างสำรับ", "Create Deck"],
    importAnki: ["นำเข้า .apkg", "Import .apkg"],
    notice: ["ประกาศ", "Notice"],
    leechMsg: (n, d) => [
      `มีการ์ด Leech ${n} ใบใน ${d} ที่คุณตอบผิดซ้ำหลายครั้ง ให้ผู้ช่วยช่วยเขียนใหม่ได้`,
      `${n} Leeches in ${d}: Cards you keep getting wrong. The Assistant can rewrite them.`,
    ],
    askAssistant: ["ถามผู้ช่วย", "Ask the Assistant"],
    done: ["ครบแล้ว", "Done"],
    allDone: ["วันนี้ครบแล้ว", "All done for today"],
    allDoneMsg: (n) => [`พรุ่งนี้มีการ์ดถึงกำหนด ${n} ใบ`, `${n} Cards are Due tomorrow.`],
    showAnswer: ["แสดงคำตอบ", "Show answer"],
    again: ["อีกครั้ง", "Again"],
    hard: ["ยาก", "Hard"],
    good: ["ดี", "Good"],
    easy: ["ง่าย", "Easy"],
    edit: ["แก้ไข", "Edit"],
    save: ["บันทึก", "Save"],
    cancel: ["ยกเลิก", "Cancel"],
    editNote: ["แก้ไขโน้ต การ์ดทุกใบของโน้ตนี้จะเปลี่ยนตาม", "Editing the Note. Its Siblings change too."],
    end: ["จบ", "End"],
    cardOf: (a, b) => [`ใบที่ ${a} จาก ${b}`, `Card ${a} of ${b}`],
    left: (n) => [`เหลือ ${n}`, `${n} left`],
    arrived: ["ถึงปลายทางแล้ว", "End of the line"],
    studied: ["ทบทวนแล้ว", "Studied"],
    time: ["เวลา", "Time"],
    againN: ["อีกครั้ง", "Again"],
    minutes: (n) => [`${n} นาที`, `${n} min`],
    nextDue: ["รอบถัดไป", "Next Due"],
    tomorrowN: (n) => [`พรุ่งนี้ ${n} ใบ`, `Tomorrow, ${n} cards`],
    backHome: ["กลับหน้าหลัก", "Back to Home"],
    sample: ["ข้อมูลตัวอย่าง ใช้สำหรับดูหน้าตาเท่านั้น", "Sample data, for design review only"],
    openDeck: ["เปิดสำรับย่อย", "Show Subdecks"],
    menu: ["เมนูหลัก", "Main menu"],
    lang: ["ภาษา", "Language"],
  };

  const store = {
    get(k) {
      try {
        return localStorage.getItem(k);
      } catch (e) {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, v);
      } catch (e) {}
    },
  };

  let lang = store.get("kj-lang") === "en" ? "en" : "th";
  const L = () => (lang === "th" ? 0 : 1);
  const tr = (key, ...args) => {
    const v = T[key];
    return typeof v === "function" ? v(...args) : v;
  };
  const t = (key, ...args) => tr(key, ...args)[L()];
  const t2 = (key, ...args) => tr(key, ...args)[1 - L()];
  const esc = (s) =>
    String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const sign = (key, ...args) =>
    `<span class="sign" lang="${lang}"><span class="sign-p">${esc(t(key, ...args))}</span><span class="sign-s" lang="${lang === "th" ? "en" : "th"}">${esc(t2(key, ...args))}</span></span>`;
  const icon = (id, cls = "") => `<svg class="icon ${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;

  // 5×7 dot-matrix digits, as on platform displays
  const DOTS = {
    0: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
    3: ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
    4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
    7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  };
  const led = (num, label) => {
    const digits = String(num).split("");
    const w = digits.length * 6 - 1;
    let dots = "";
    digits.forEach((ch, i) =>
      DOTS[ch].forEach((row, y) =>
        [...row].forEach((bit, x) => {
          dots += `<circle class="${bit === "1" ? "on" : "off"}" cx="${i * 6 + x + 0.5}" cy="${y + 0.5}" r="0.4"/>`;
        })
      )
    );
    return `<svg class="led" viewBox="0 0 ${w} 7" role="img" aria-label="${esc(label)}">${dots}</svg>`;
  };

  // ── Sample data ───────────────────────────────────────────
  const decks = [
    { id: "jp", code: "JP", name: "Japanese", line: "--line-green", subs: ["N5", "N4", "Verbs"] },
    { id: "en", code: "EN", name: "English", line: "--line-pink", subs: ["TOEIC", "Idioms", "Phrasal verbs"] },
    { id: "zh", code: "ZH", name: "Chinese", line: "--line-purple", subs: ["HSK 1", "HSK 2"] },
  ];

  // [deck, subdeck, front, reading, meaning(en), meaning(th), state, ivlDays, flags]
  const raw = [
    ["jp", "N5", "猫", "ねこ", "cat", "แมว", "new"],
    ["jp", "N5", "水", "みず", "water", "น้ำ", "new"],
    ["jp", "N5", "犬", "いぬ", "dog", "สุนัข", "new", 0, "rev"],
    ["jp", "N5", "本", "ほん", "book", "หนังสือ", "due", 4],
    ["jp", "N5", "学校", "がっこう", "school", "โรงเรียน", "due", 9],
    ["jp", "N5", "先生", "せんせい", "teacher", "ครู", "due", 2],
    ["jp", "N5", "友達", "ともだち", "friend", "เพื่อน", "due", 12],
    ["jp", "N5", "駅", "えき", "station", "สถานี", "due", 6, "rev"],
    ["jp", "N5", "電車", "でんしゃ", "train", "รถไฟ", "due", 3],
    ["jp", "N4", "明日", "あした", "tomorrow", "พรุ่งนี้", "new"],
    ["jp", "N4", "会議", "かいぎ", "meeting", "การประชุม", "new"],
    ["jp", "N4", "準備", "じゅんび", "preparation", "การเตรียมตัว", "due", 1, "leech"],
    ["jp", "N4", "説明", "せつめい", "explanation", "คำอธิบาย", "due", 1, "leech"],
    ["jp", "N4", "運動", "うんどう", "exercise", "การออกกำลังกาย", "due", 1, "leech"],
    ["jp", "N4", "旅行", "りょこう", "travel", "การท่องเที่ยว", "due", 8],
    ["jp", "N4", "天気", "てんき", "weather", "อากาศ", "due", 5],
    ["jp", "Verbs", "食べる", "たべる", "to eat", "กิน", "due", 7],
    ["jp", "Verbs", "飲む", "のむ", "to drink", "ดื่ม", "due", 3],
    ["jp", "Verbs", "行く", "いく", "to go", "ไป", "due", 15, "rev"],
    ["jp", "Verbs", "話す", "はなす", "to speak", "พูด", "due", 4],
    ["en", "TOEIC", "invoice", "(n.) ˈɪn.vɔɪs", "", "ใบแจ้งหนี้", "new"],
    ["en", "TOEIC", "reimburse", "(v.) ˌriː.ɪmˈbɜːs", "", "คืนเงินค่าใช้จ่าย", "new"],
    ["en", "TOEIC", "deadline", "(n.) ˈded.laɪn", "", "กำหนดส่ง", "due", 6],
    ["en", "TOEIC", "postpone", "(v.) pəʊstˈpəʊn", "", "เลื่อนออกไป", "due", 3],
    ["en", "TOEIC", "negotiate", "(v.) nəˈɡəʊ.ʃi.eɪt", "", "เจรจาต่อรอง", "due", 10],
    ["en", "TOEIC", "quarterly", "(adj.) ˈkwɔː.təl.i", "", "รายไตรมาส", "due", 2],
    ["en", "TOEIC", "itinerary", "(n.) aɪˈtɪn.ər.ər.i", "", "กำหนดการเดินทาง", "due", 5],
    ["en", "TOEIC", "warehouse", "(n.) ˈweə.haʊs", "", "คลังสินค้า", "due", 14],
    ["en", "Idioms", "break the ice", "", "", "เริ่มบทสนทนาให้บรรยากาศผ่อนคลาย", "due", 4],
    ["en", "Idioms", "under the weather", "", "", "รู้สึกไม่ค่อยสบาย", "due", 9],
    ["en", "Idioms", "a piece of cake", "", "", "ง่ายมาก", "due", 21],
    ["zh", "HSK 1", "你好", "nǐ hǎo", "hello", "สวัสดี", "due", 11],
    ["zh", "HSK 1", "谢谢", "xièxie", "thank you", "ขอบคุณ", "due", 6],
    ["zh", "HSK 1", "朋友", "péngyou", "friend", "เพื่อน", "due", 3],
  ];

  const cards = raw.map((r, i) => ({
    id: i,
    deck: r[0],
    sub: r[1],
    front: r[2],
    reading: r[3],
    en: r[4],
    th: r[5],
    state: r[6],
    ivl: r[7] || 0,
    rev: r[8] === "rev",
    leech: r[8] === "leech",
    doneToday: false,
  }));

  const deckById = (id) => decks.find((d) => d.id === id);
  const pending = (c) => !c.doneToday;
  const countOf = (list) => ({
    n: list.filter((c) => pending(c) && c.state === "new").length,
    d: list.filter((c) => pending(c) && c.state === "due").length,
  });
  const cardsIn = (deckId, sub) => cards.filter((c) => c.deck === deckId && (!sub || c.sub === sub));

  // ── Shared pieces ─────────────────────────────────────────
  const badge = (d, small) =>
    `<span class="badge${small ? " sm" : ""}" style="--line: var(${d.line})" aria-hidden="true">${d.code}</span>`;

  const counts = (c, extra = "") =>
    `<span class="counts ${extra}"><span class="${c.n ? "n" : "zero"}" title="${esc(t("new"))}">${c.n}</span><span class="${c.d ? "d" : "zero"}" title="${esc(t("due"))}">${c.d}</span></span>`;

  const langSwitch = () =>
    `<div class="lang" role="group" aria-label="${esc(t("lang"))}"><button type="button" data-lang="th" aria-pressed="${lang === "th"}" lang="th">ไทย</button><button type="button" data-lang="en" aria-pressed="${lang === "en"}" lang="en">EN</button></div>`;

  const navItems = [
    ["home", "i-home"],
    ["browse", "i-browse"],
    ["assistant", "i-assistant"],
    ["settings", "i-settings"],
  ];

  // ── Assistant (assistant.js) ──────────────────────────────
  let route = "home"; // "home" | "assistant"
  const addNote = (s) => {
    // Basic (and reversed card): one Note, two Sibling Cards
    [false, true].forEach((rev) =>
      cards.push({
        id: cards.length,
        deck: s.deck,
        sub: s.sub,
        front: s.front,
        reading: s.reading,
        en: s.en,
        th: s.th,
        state: "new",
        ivl: 0,
        rev,
        leech: false,
        doneToday: false,
      })
    );
  };
  const updateNote = (s) =>
    cards
      .filter((c) => c.deck === s.deck && c.front === s.front)
      .forEach((c) => Object.assign(c, { reading: s.reading, en: s.en, th: s.th }));
  const A = window.KJAssistant({
    L: () => L(),
    lang: () => lang,
    esc,
    icon,
    badge: (d, small) => badge(d, small),
    deckById: (id) => deckById(id),
    addNote,
    updateNote,
    rerender: (opts) => renderHome(opts),
  });

  function fmtDate() {
    const loc = lang === "th" ? "th-TH" : "en-GB";
    return new Intl.DateTimeFormat(loc, { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  }

  // ── Home ──────────────────────────────────────────────────
  const openDecks = new Set(["jp"]);

  function renderHome(opts) {
    const panel = route === "assistant";
    if (panel) A.beforeRender(root);
    const total = countOf(cards);
    const sum = total.n + total.d;
    const next = decks.find((d) => {
      const c = countOf(cardsIn(d.id));
      return c.n + c.d > 0;
    });
    const nextC = next ? countOf(cardsIn(next.id)) : null;
    const departures = decks
      .map((d) => ({ d, c: countOf(cardsIn(d.id)) }))
      .filter(({ c }) => c.n + c.d > 0);
    const leeches = cards.filter((c) => c.leech && c.deck === "jp");
    const mins = Math.max(1, Math.round((sum * 10) / 60));

    const studyBtn = (id) =>
      next
        ? `<button type="button" class="btn-study" data-study="${next.id}" ${id ? `id="${id}"` : ""}>
            ${sign("studyDeck", next.name)}
            <span class="count num">${nextC.n + nextC.d}</span>
            ${icon("i-arrow")}
          </button>`
        : "";

    const board = `
      <section class="board" aria-labelledby="board-h">
        <div class="board-top">
          <h1 id="board-h" style="margin:0;font-size:var(--t-md)">${sign("dueToday")}</h1>
          <div class="board-date">${esc(fmtDate())}</div>
        </div>
        <div class="led-row">
          ${led(sum, `${sum} ${t("cards")}`)}
          <div class="led-unit">${sign("cards")}</div>
        </div>
        <div class="board-split">
          <span><i class="dot-key" style="background:var(--count-new)"></i>${esc(t("new"))} <b class="num">${total.n}</b></span>
          <span><i class="dot-key" style="background:var(--count-due)"></i>${esc(t("due"))} <b class="num">${total.d}</b></span>
          ${sum ? `<span>${esc(t("aboutMin", mins))}</span>` : ""}
        </div>
        ${
          next
            ? `<div class="board-next">
                <ol class="departures" aria-label="${esc(t("nextUp"))}">
                  ${departures
                    .map(
                      ({ d, c }) => `<li class="departure">${badge(d)}<span class="deck">${esc(d.name)}</span>
                        <span class="dep-count num">${c.n + c.d}</span></li>`
                    )
                    .join("")}
                </ol>
                ${studyBtn("board-study")}
              </div>`
            : `<p class="board-empty"><b style="color:var(--board-ink)">${esc(t("allDone"))}</b><br>${esc(t("allDoneMsg", 12))}</p>`
        }
      </section>`;

    const notice =
      leeches.length && leeches.some(pending)
        ? `<aside class="notice" aria-label="${esc(t("notice"))}">
            ${icon("i-notice")}
            ${sign("notice")}
            <p>${esc(t("leechMsg", leeches.length, "Japanese::N4"))}</p>
            <a href="#assistant">${esc(t("askAssistant"))} ${icon("i-arrow")}</a>
          </aside>`
        : "";

    const routes = decks
      .map((d) => {
        const all = countOf(cardsIn(d.id));
        const open = openDecks.has(d.id);
        const deckDone = all.n + all.d === 0;
        const stations = d.subs
          .map((s) => {
            const c = countOf(cardsIn(d.id, s));
            const done = c.n + c.d === 0;
            return `<li class="station" ${done ? "data-done" : ""}>
                <i class="stop" aria-hidden="true"></i>
                <span class="station-name">${esc(s)}<small>${esc(d.name)}::${esc(s)}</small></span>
                ${done ? `<span class="done-mark">${icon("i-check")}${esc(t("done"))}</span>` : counts(c)}
                <button type="button" class="btn-go" data-study="${d.id}" data-sub="${esc(s)}" ${done ? "disabled" : ""}
                  aria-label="${esc(t("studyDeck", d.name + "::" + s))}">${icon("i-play")}</button>
              </li>`;
          })
          .join("");
        return `<li class="route" style="--line: var(${d.line})" data-open="${open}" ${deckDone ? "data-done" : ""}>
            <div class="route-head">
              <button type="button" class="route-toggle" data-toggle="${d.id}" aria-expanded="${open}" aria-controls="st-${d.id}">
                ${badge(d)}
                <span class="route-name">${esc(d.name)}</span>
                ${deckDone ? `<span class="done-mark">${icon("i-check")}${esc(t("done"))}</span>` : counts(all)}
                ${icon("i-chev", "chev")}
              </button>
              <button type="button" class="btn-go" data-study="${d.id}" ${deckDone ? "disabled" : ""}
                aria-label="${esc(t("studyDeck", d.name))}">${icon("i-play")}</button>
            </div>
            <div class="stations-wrap" id="st-${d.id}"><div><ol class="stations" aria-label="${esc(d.name)}">${stations}</ol></div></div>
          </li>`;
      })
      .join("");

    const routesBlock = `
      <section aria-labelledby="routes-h">
        <div class="routes-head">
          <h2 id="routes-h" style="margin:0;font-size:inherit">${sign("myDecks")}</h2>
          <div class="routes-actions">
            <button type="button" class="btn-ghost">${icon("i-import")}<span>${esc(t("importAnki"))}</span></button>
            <button type="button" class="btn-ghost">${icon("i-plus")}<span>${esc(t("createDeck"))}</span></button>
          </div>
        </div>
        <ul class="routes">${routes}</ul>
        <div class="legend">
          <span><i class="dot-key" style="background:var(--count-new)"></i>${esc(t("new"))}</span>
          <span><i class="dot-key" style="background:var(--count-due)"></i>${esc(t("due"))}</span>
        </div>
        ${notice}
        <p class="sample">${esc(t("sample"))}</p>
      </section>`;

    const rail = `
      <aside class="rail">
        <a class="brand" href="#home">
          <svg aria-hidden="true"><use href="#emblem"/></svg>
          <span class="brand-name"><b lang="th">ขึ้นใจ</b><small lang="en">KhuenJai</small></span>
        </a>
        <nav aria-label="${esc(t("menu"))}">
          ${navItems
            .map(
              ([k, ic]) =>
                `<a class="rail-item" href="#${k}" ${k === route ? 'aria-current="page"' : ""}>${icon(ic)}${sign(k)}</a>`
            )
            .join("")}
        </nav>
        <div class="rail-foot">
          <span class="avatar" aria-hidden="true">P</span>
          <span class="who">Ploy<small>ploy@example.com</small></span>
          ${langSwitch()}
        </div>
      </aside>`;

    const topbar = `
      <header class="topbar">
        <a class="brand" href="#home">
          <svg aria-hidden="true"><use href="#emblem"/></svg>
          <span class="brand-name"><b lang="th">ขึ้นใจ</b><small lang="en">KhuenJai</small></span>
        </a>
        ${langSwitch()}
        <span class="avatar" aria-hidden="true">P</span>
      </header>`;

    const tabbar = `
      <nav class="tabbar" aria-label="${esc(t("menu"))}">
        ${navItems
          .map(
            ([k, ic]) =>
              `<a class="tab" href="#${k}" ${k === route ? 'aria-current="page"' : ""}>${icon(ic)}<span>${esc(t(k))}</span></a>`
          )
          .join("")}
      </nav>`;

    root.innerHTML = `
      <div class="app" ${panel ? "data-panel" : ""}>
        ${topbar}
        ${rail}
        <main>
          <div class="home">
            <div class="home-left">${board}</div>
            ${routesBlock}
          </div>
        </main>
        ${panel ? A.html() : ""}
        ${tabbar}
      </div>
      ${next && !panel ? `<div class="dock">${studyBtn()}</div>` : ""}`;
    if (panel) A.afterRender(root, opts);
  }

  // ── Study Session ─────────────────────────────────────────
  let S = null;

  function startStudy(deckId, sub) {
    const d = deckById(deckId);
    const list = cardsIn(deckId, sub).filter(pending);
    // Anki order: learning first, then due reviews, then new
    const queue = [...list.filter((c) => c.state === "due"), ...list.filter((c) => c.state === "new")];
    if (!queue.length) return;
    S = {
      deck: d,
      sub,
      queue,
      total: queue.length,
      passed: 0,
      learning: new Set(),
      againCount: 0,
      studied: new Set(),
      revealed: false,
      editing: false,
      started: Date.now(),
    };
    renderStudy();
  }

  function intervals(c) {
    if (c.state === "new" || S.learning.has(c.id)) return [1, 6, 10, 4 * 1440];
    const i = c.ivl;
    return [10, Math.max(1, Math.round(i * 1.2)) * 1440, Math.round(i * 2.5 + 1) * 1440, Math.round(i * 3.6 + 2) * 1440];
  }
  function fmtIvl(m) {
    if (m < 60) return lang === "th" ? `${m} นาที` : `${m}m`;
    if (m < 1440) return lang === "th" ? `${Math.round(m / 60)} ชม.` : `${Math.round(m / 60)}h`;
    const d = Math.round(m / 1440);
    if (d < 31) return lang === "th" ? `${d} วัน` : `${d}d`;
    return lang === "th" ? `${(d / 30).toFixed(1)} เดือน` : `${(d / 30).toFixed(1)}mo`;
  }

  const scriptOf = (s) => (/[฀-๿]/.test(s) ? "thai" : /[぀-ヿ一-鿿]/.test(s) ? "cjk" : "latin");

  function studyCounts() {
    const rest = S.queue;
    const n = rest.filter((c) => c.state === "new" && !S.learning.has(c.id)).length;
    const l = rest.filter((c) => S.learning.has(c.id)).length;
    const d = rest.filter((c) => c.state === "due" && !S.learning.has(c.id)).length;
    const cur = rest[0];
    const which = !cur ? "" : S.learning.has(cur.id) ? "l" : cur.state === "new" ? "n" : "d";
    const span = (k, v, label) =>
      `<span class="${v ? k : "zero"} ${which === k ? "cur" : ""}" title="${esc(t(label))}">${v}</span>`;
    return `<span class="counts study-counts" aria-label="${esc(t("new"))} ${n}, ${esc(t("learning"))} ${l}, ${esc(t("due"))} ${d}">${span("n", n, "new")}${span("l", l, "learning")}${span("d", d, "due")}</span>`;
  }

  function rideBar() {
    const total = S.total;
    const pct = total ? (S.passed / total) * 100 : 0;
    const stops = total <= 40 ? Array.from({ length: total }, (_, i) => `<i ${i < S.passed ? "data-passed" : ""}></i>`).join("") : "";
    return `
      <div class="ride" aria-hidden="true">
        <div class="ride-track">
          <div class="ride-fill" style="transform:scaleX(${pct / 100})"></div>
          <div class="ride-stops">${stops}</div>
          <div class="ride-pos" style="transform:translateX(${pct}%)"><div class="ride-train"></div></div>
        </div>
        <div class="ride-meta"><span>${esc(t("cardOf", Math.min(S.passed + 1, total), total))}</span><span>${esc(t("left", S.queue.length))}</span></div>
      </div>`;
  }

  function cardHTML(c) {
    const front = c.rev ? c.th : c.front;
    const fs = scriptOf(front);
    let back;
    if (c.rev) {
      back = `<div class="meaning ${scriptOf(c.front) === "cjk" ? "cjk" : ""}" data-field="front">${esc(c.front)}</div>
        ${c.reading ? `<div class="reading" data-field="reading">${esc(c.reading)}</div>` : ""}
        ${c.en ? `<div class="meaning-2" data-field="en">${esc(c.en)}</div>` : ""}`;
    } else {
      back = `${c.reading ? `<div class="reading" data-field="reading">${esc(c.reading)}</div>` : ""}
        <div class="meaning" lang="th" data-field="th">${esc(c.th)}</div>
        ${c.en ? `<div class="meaning-2" lang="en" data-field="en">${esc(c.en)}</div>` : ""}`;
    }
    const noteType = c.rev || c.deck === "jp" ? "Basic (and reversed card)" : "Basic";
    const deckLang = { jp: "ja", zh: "zh-Hans", en: "en" }[c.deck];
    return `
      <article class="card" id="card" lang="${deckLang}" ${S.editing ? "data-editing" : ""} aria-live="polite">
        <div class="card-meta" lang="${lang}">
          <span class="station-tag">${esc(c.sub)}</span>
          <span class="note-type">${esc(noteType)}</span>
          ${c.leech ? `<span class="tag-leech">leech</span>` : ""}
          <button type="button" class="btn-edit" data-edit ${S.editing ? "hidden" : ""}>${icon("i-edit")}<span>${esc(t("edit"))}</span><kbd>E</kbd></button>
        </div>
        <div class="card-window">
          <div class="card-body">
            <div class="card-front" data-script="${fs}" ${fs === "thai" ? 'lang="th"' : ""} data-field="${c.rev ? "th" : "front"}">${esc(front)}</div>
            <div class="card-back" ${S.revealed || S.editing ? "" : "hidden"}>${back}</div>
          </div>
          ${
            S.editing
              ? `<div class="edit-bar" lang="${lang}"><p>${esc(t("editNote"))}</p>
                  <button type="button" class="btn-ghost" data-edit-cancel>${esc(t("cancel"))}</button>
                  <button type="button" class="btn-save" data-edit-save>${esc(t("save"))}</button></div>`
              : ""
          }
        </div>
      </article>`;
  }

  function answerHTML(c) {
    if (!S.revealed) {
      return `<button type="button" class="btn-reveal" data-reveal>${sign("showAnswer")}<kbd>Space</kbd></button>`;
    }
    const iv = intervals(c);
    const keys = ["again", "hard", "good", "easy"];
    return `<div class="ratings" role="group" aria-label="Rating">
      ${keys
        .map(
          (k, i) => `<button type="button" class="rate" data-r="${i + 1}">
          <span class="ivl">${esc(fmtIvl(iv[i]))}</span>${sign(k)}<kbd>${i + 1}</kbd></button>`
        )
        .join("")}
    </div>`;
  }

  function renderStudy(anim) {
    if (!S.queue.length) return renderArrive();
    const c = S.queue[0];
    const d = S.deck;
    root.innerHTML = `
      <div class="study" style="--line: var(${d.line})">
        <header class="study-bar">
          <button type="button" class="btn-end" data-end>${icon("i-close")}<span>${esc(t("end"))}</span></button>
          <div class="study-where">
            ${badge(d, true)}
            <span class="path">${esc(d.name)}${S.sub ? ` <span>› ${esc(S.sub)}</span>` : ""}</span>
          </div>
          ${studyCounts()}
        </header>
        ${rideBar()}
        <main class="stage">${cardHTML(c)}</main>
        ${S.editing ? "" : `<footer class="answer"><div class="answer-inner">${answerHTML(c)}</div></footer>`}
      </div>`;
    const card = document.getElementById("card");
    if (anim && card) {
      card.dataset.anim = anim;
      card.addEventListener("animationend", () => delete card.dataset.anim, { once: true });
    }
    if (S.editing) {
      card.querySelectorAll("[data-field]").forEach((el) => (el.contentEditable = "true"));
      const first = card.querySelector("[data-field]");
      if (first) first.focus();
    }
  }

  function reveal() {
    if (!S || S.revealed || S.editing) return;
    S.revealed = true;
    renderStudy();
    const first = root.querySelector('.rate[data-r="3"]');
    if (first) first.focus({ preventScroll: true });
  }

  let busy = false;
  function rate(r) {
    if (!S || !S.revealed || S.editing || busy) return;
    busy = true;
    const c = S.queue[0];
    const btn = root.querySelector(`.rate[data-r="${r}"]`);
    if (btn) btn.dataset.pressed = "";
    const card = document.getElementById("card");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (card) card.dataset.anim = "depart";
    setTimeout(
      () => {
        S.queue.shift();
        S.studied.add(c.id);
        if (r === 1) {
          S.againCount++;
          S.learning.add(c.id);
          S.queue.splice(Math.min(3, S.queue.length), 0, c);
          S.total++;
        } else {
          S.learning.delete(c.id);
          c.doneToday = true;
        }
        S.passed++;
        S.revealed = false;
        busy = false;
        renderStudy("arrive");
        const rv = root.querySelector("[data-reveal]");
        if (rv) rv.focus({ preventScroll: true });
      },
      reduce ? 120 : 190
    );
  }

  function saveEdit() {
    const c = S.queue[0];
    root.querySelectorAll("#card [data-field]").forEach((el) => {
      const v = el.textContent.trim();
      if (v) c[el.dataset.field] = v;
    });
    S.editing = false;
    renderStudy();
  }

  // ── End of the line ───────────────────────────────────────
  function renderArrive() {
    const d = S.deck;
    const mins = Math.max(1, Math.round((Date.now() - S.started) / 60000));
    const next = decks.find((x) => x.id !== d.id && countOf(cardsIn(x.id)).n + countOf(cardsIn(x.id)).d > 0);
    const nc = next ? countOf(cardsIn(next.id)) : null;
    const n = S.studied.size;
    root.innerHTML = `
      <main class="arrive" style="--line: var(${d.line})">
        <section class="arrive-panel" aria-labelledby="arr-h">
          <div class="arrive-terminus">${badge(d)}<span class="terminus-line" aria-hidden="true"></span></div>
          <h1 id="arr-h" class="arrive-title" style="margin:0">${sign("arrived")}</h1>
          <p style="margin:var(--s1) 0 0;color:var(--board-ink-2)">${esc(d.name)}${S.sub ? "::" + esc(S.sub) : ""}</p>
          <div class="led-row">
            ${led(n, `${n} ${t("studied")}`)}
            <div class="led-unit">${sign("studied")}</div>
          </div>
          <dl class="arrive-stats">
            <div><dt>${esc(t("time"))}</dt><dd>${esc(t("minutes", mins))}</dd></div>
            <div><dt>${esc(t("againN"))}</dt><dd style="color:${S.againCount ? "var(--again)" : "inherit"}">${S.againCount}</dd></div>
            <div><dt>${esc(t("nextDue"))}</dt><dd style="font-size:var(--t-md);padding-top:6px">${esc(t("tomorrowN", 12))}</dd></div>
          </dl>
          <div class="arrive-actions">
            ${
              next
                ? `<button type="button" class="btn-study" data-study="${next.id}" style="--line-kj: var(${next.line})">${sign("studyDeck", next.name)}<span class="count num">${nc.n + nc.d}</span>${icon("i-arrow")}</button>`
                : ""
            }
            <button type="button" class="btn-plain" data-home>${esc(t("backHome"))}</button>
          </div>
        </section>
      </main>`;
    const first = root.querySelector("[data-study], [data-home]");
    if (first) first.focus({ preventScroll: true });
  }

  // ── Events ────────────────────────────────────────────────
  const root = document.getElementById("root");

  function goHome() {
    S = null;
    route = "home";
    if (location.hash !== "#home") history.replaceState(null, "", "#home");
    renderHome();
    window.scrollTo(0, 0);
  }

  window.addEventListener("hashchange", () => {
    const h = location.hash.replace("#", "");
    if (h === "home" || h === "assistant") {
      S = null;
      route = h;
      renderHome(h === "assistant" ? { toEnd: true } : undefined);
    }
  });

  root.addEventListener("click", (e) => {
    const el = e.target.closest("button, a");
    if (!el) return;
    if (route === "assistant" && !S && A.onClick(el)) return;
    if (el.dataset.lang) {
      lang = el.dataset.lang;
      store.set("kj-lang", lang);
      document.documentElement.lang = lang;
      S ? renderStudy() : renderHome();
      return;
    }
    if (el.dataset.toggle) {
      const id = el.dataset.toggle;
      openDecks.has(id) ? openDecks.delete(id) : openDecks.add(id);
      const li = el.closest(".route");
      const open = openDecks.has(id);
      li.dataset.open = String(open);
      el.setAttribute("aria-expanded", String(open));
      return;
    }
    if (el.dataset.study) {
      route = "home";
      history.replaceState(null, "", "#home");
      startStudy(el.dataset.study, el.dataset.sub);
      window.scrollTo(0, 0);
      return;
    }
    if (el.hasAttribute("data-reveal")) return reveal();
    if (el.dataset.r) return rate(Number(el.dataset.r));
    if (el.hasAttribute("data-edit")) {
      S.editing = true;
      return renderStudy();
    }
    if (el.hasAttribute("data-edit-cancel")) {
      S.editing = false;
      return renderStudy();
    }
    if (el.hasAttribute("data-edit-save")) return saveEdit();
    if (el.hasAttribute("data-end") || el.hasAttribute("data-home")) return goHome();
    const href = el.getAttribute("href");
    if (href === "#browse" || href === "#settings") {
      e.preventDefault(); // Browse and Settings are not part of this prototype yet
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (!S) {
      if (route === "assistant") A.onKey(e);
      return;
    }
    if (S.editing) {
      if (e.key === "Escape") {
        S.editing = false;
        renderStudy();
      }
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) saveEdit();
      return;
    }
    if (!S.queue.length) return;
    if (e.key === " " || e.key === "Enter") {
      if (!S.revealed) {
        e.preventDefault();
        reveal();
      } else if (e.key === " ") {
        e.preventDefault();
        rate(3);
      }
    } else if (/^[1-4]$/.test(e.key) && S.revealed) {
      rate(Number(e.key));
    } else if (e.key.toLowerCase() === "e") {
      e.preventDefault();
      S.editing = true;
      renderStudy();
    } else if (e.key === "Escape") {
      goHome();
    }
  });

  // ── Boot (hash states make review screenshots reproducible) ──
  document.documentElement.lang = lang;
  const h = location.hash.replace("#", "");
  const params = new URLSearchParams(location.search);
  if (params.get("lang") === "en" || params.get("lang") === "th") {
    lang = params.get("lang");
    document.documentElement.lang = lang;
  }
  if (params.get("theme")) document.documentElement.dataset.theme = params.get("theme");
  if (h.startsWith("assistant")) {
    // #assistant, #assistant-new, #assistant-edit, #assistant-limit
    const preset = h.split("-")[1];
    A.preset(preset);
    route = "assistant";
    if (h !== "assistant") history.replaceState(null, "", location.search + "#assistant");
    // states whose news is at the end of the thread open scrolled to it
    renderHome(preset === "writing" || preset === "done" ? { toEnd: true } : undefined);
  } else if (h === "home-done") {
    // Chinese finished today: shows the struck-through done state
    cardsIn("zh").forEach((c) => (c.doneToday = true));
    openDecks.add("zh");
    renderHome();
  } else if (h.startsWith("study")) {
    startStudy(h === "study-zh" ? "zh" : "jp");
    if (h === "study-reveal" || h === "study-zh") reveal();
    if (h === "study-edit") {
      S.editing = true;
      renderStudy();
    }
  } else if (h === "arrive") {
    startStudy("zh");
    S.queue.forEach((c) => (c.doneToday = true));
    S.studied = new Set(S.queue.map((c) => c.id));
    S.againCount = 1;
    S.queue = [];
    renderArrive();
  } else {
    renderHome();
  }
})();
