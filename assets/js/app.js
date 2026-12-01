/* =========================================================
   STELNOTE (스텔 노트) — app.js
   비공식 팬 제작 노트의 모든 인터랙션
   ========================================================= */
(function () {
  "use strict";

  const DATA = window.PORTAL_DATA;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const pad = (n) => String(n).padStart(2, "0");
  const DAY = 86400000;

  /* ---------------- icons ---------------- */
  const ICON = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/>',
    cafe: '<path d="M4 8h12v5a6 6 0 0 1-12 0z"/><path d="M16 9h2.5a2.5 2.5 0 0 1 0 5H16"/><path d="M4 21h14"/>',
    youtube: '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10.5 9.5l5 2.5-5 2.5z" fill="currentColor" stroke="none"/>',
    x: '<path d="M4 4l7 8.4L4.6 20h2.2l5.2-6.2L16.8 20H20l-7.2-8.7L19.2 4H17l-4.9 5.8L8 4z" fill="currentColor" stroke="none"/>',
    shop: '<path d="M6 8V6.5a6 6 0 0 1 12 0V8"/><path d="M4 8h16l-1.3 12.2a1 1 0 0 1-1 .8H6.3a1 1 0 0 1-1-.8z"/>',
    chzzk: '<path d="M4 6h16v9.5a2.5 2.5 0 0 1-2.5 2.5H9l-4 3v-3H4z"/><path d="M9.5 10.5h5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="M8 14h2M14 14h2M8 17.5h2M14 17.5h2"/>',
    music: '<circle cx="7" cy="17.5" r="2.5"/><circle cx="18" cy="15.5" r="2.5"/><path d="M9.5 17.5V6.5L20.5 4v11.5"/>',
    bot: '<rect x="3.5" y="7" width="17" height="12" rx="4"/><path d="M12 3.5V7"/><circle cx="8.5" cy="13" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="13" r="1.2" fill="currentColor" stroke="none"/>',
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
    arrow: '<path d="M7 17 17 7"/><path d="M9 7h8v8"/>',
    cake: '<path d="M4 20h16"/><path d="M5 20v-6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6"/><path d="M12 8.5V6"/><circle cx="12" cy="4.6" r="1.2"/>',
    gamepad: '<rect x="2.5" y="7.5" width="19" height="9" rx="4.5"/><path d="M7 10.5v3M5.5 12h3M16 11.5h.01M18 13.5h.01"/>',
    link: '<path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.3-2.3a4 4 0 0 0-5.7-5.7L11.6 6.7"/><path d="M13.5 10.5a4 4 0 0 0-5.7 0l-2.3 2.3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>'
  };
  const svg = (name, cls) =>
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="' + (cls || "") + '" aria-hidden="true">' + (ICON[name] || ICON.link) + "</svg>";

  /* ---------------- theme ---------------- */
  const THEME_KEY = "stellive-portal-theme";
  const root = document.documentElement;
  const themeBtn = $("#themeToggle");

  function applyTheme(mode) {
    root.setAttribute("data-theme", mode);
    themeBtn.setAttribute("aria-pressed", String(mode === "light"));
    const meta = document.querySelector('meta[name="theme-color"]:not([media])') ||
      document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", mode === "light" ? "#f7f7ff" : "#05060f");
  }
  (function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) {}
    const prefersLight = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
    applyTheme(saved || (prefersLight ? "light" : "dark"));
  })();
  themeBtn.addEventListener("click", () => {
    const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
  });

  /* ---------------- toast ---------------- */
  let toastTimer;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-on"), 2000);
  }

  /* ---------------- dates ---------------- */
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  function nextBirthday(mmdd, from) {
    const [m, d] = mmdd.split("-").map(Number);
    const now = from || new Date();
    let target = new Date(now.getFullYear(), m - 1, d, 0, 0, 0, 0);
    if (target.getTime() <= now.getTime()) target = new Date(now.getFullYear() + 1, m - 1, d, 0, 0, 0, 0);
    return target;
  }
  function nextAnniversary(iso, from) {
    const [y, m, d] = iso.split("-").map(Number);
    const now = from || new Date();
    let target = new Date(now.getFullYear(), m - 1, d, 0, 0, 0, 0);
    if (target.getTime() <= now.getTime()) target = new Date(now.getFullYear() + 1, m - 1, d, 0, 0, 0, 0);
    target._origin = y;
    return target;
  }
  const daysUntil = (target, now) => Math.max(0, Math.ceil((startOfDay(target) - startOfDay(now || new Date())) / DAY));
  const fmtDate = (d) => d.getFullYear() + ". " + pad(d.getMonth() + 1) + ". " + pad(d.getDate());
  const fmtKD = (d, withYear) => (withYear ? d.getFullYear() + "년 " : "") + (d.getMonth() + 1) + "월 " + d.getDate() + "일";
  const fmtISO = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());

  /* ---------------- countdown ---------------- */
  const CENTER = (() => {
    const items = [];
    DATA.members.forEach((m) => {
      items.push({
        kind: "birthday",
        title: m.name + " 생일",
        short: m.name,
        color: m.color,
        target: nextBirthday(m.birthday),
        memberId: m.id
      });
    });
    DATA.units.forEach((u) => {
      const t = nextAnniversary(u.date);
      items.push({
        kind: "anniversary",
        title: u.name,
        short: u.short,
        color: "#ad97f3",
        target: t,
        originYear: t._origin
      });
    });
    return items;
  })();

  // 날짜가 바뀌면 target 을 다시 계산합니다.
  let lastDayKey = "";
  function recompute() {
    const now = new Date();
    const key = fmtISO(now);
    if (key === lastDayKey) return;
    lastDayKey = key;
    CENTER.forEach((it) => {
      if (it.kind === "birthday") {
        const m = DATA.members.find((x) => x.id === it.memberId);
        it.target = nextBirthday(m.birthday, now);
      } else {
        const u = DATA.units.find((x) => x.name === it.title);
        const t = nextAnniversary(u.date, now);
        it.target = t;
      }
    });
  }

  const upcomingEl = $("#upcoming");
  let activeTarget = null;

  function renderCountdown() {
    recompute();
    const now = new Date();
    const sorted = CENTER.slice().sort((a, b) => a.target - b.target);
    const main = sorted[0];
    activeTarget = main.target;

    const mainEl = $("#ddayMain");
    mainEl.style.setProperty("--c", main.color);

    const isBirthday = main.kind === "birthday";
    $("#ddayLabel").textContent = isBirthday ? "다음 생일 · BIRTHDAY" : "다음 기념일 · ANNIVERSARY";
    $("#ddayName").textContent = main.title;
    const y = main.target.getFullYear();
    const weekday = ["일", "월", "화", "수", "목", "금", "토"][main.target.getDay()];
    const detail = isBirthday
      ? fmtKD(main.target, true) + " (" + weekday + "요일)"
      : y + "년 " + (y - main.originYear) + "주년 · " + fmtKD(main.target, true) + " (" + weekday + "요일)";
    $("#ddayDate").textContent = detail;

    const d = daysUntil(main.target);
    $("#ddayPct").textContent = d === 0 ? "오늘은 그 날!" : "D-" + d;

    // 다음 3개
    const next3 = sorted.slice(0, 3);
    upcomingEl.innerHTML = next3.map((it, i) => {
      const dd = daysUntil(it.target);
      return (
        '<li style="--c:' + it.color + '">' +
          '<span class="rank">' + pad(i + 1) + "</span>" +
          '<span class="u-dot"></span>' +
          '<span class="u-body">' +
            '<span class="u-name">' + escapeHtml(it.title) + "</span>" +
            '<span class="u-date">' + fmtDate(it.target) + "</span>" +
          "</span>" +
          '<span class="u-dday">' + (dd === 0 ? "TODAY" : "D-" + dd) + "</span>" +
        "</li>"
      );
    }).join("");
  }

  function tick() {
    if (!activeTarget) return;
    const now = new Date();
    let diff = activeTarget - now;
    if (diff < 0) { renderCountdown(); diff = activeTarget - now; }
    const d = Math.floor(diff / DAY);
    const h = Math.floor((diff % DAY) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    setNum("#cdDays", d);
    setNum("#cdHours", pad(h));
    setNum("#cdMins", pad(m));
    setNum("#cdSecs", pad(s));
    const clock = $("#ddayClock");
    if (clock) clock.textContent = pad(now.getHours()) + ":" + pad(now.getMinutes()) + ":" + pad(now.getSeconds());
  }
  function setNum(sel, val) {
    const el = $(sel);
    if (!el) return;
    const str = String(val);
    if (el.textContent !== str) {
      el.textContent = str;
      el.classList.remove("tick");
      void el.offsetWidth;
      el.classList.add("tick");
    }
  }
  renderCountdown();
  tick();
  setInterval(tick, 1000);

  /* ---------------- unit bar ---------------- */
  (function renderUnits() {
    const now = new Date();
    $("#unitbar").innerHTML = DATA.units.map((u) => {
      const t = nextAnniversary(u.date, now);
      const dd = daysUntil(t, now);
      const years = t.getFullYear() - Number(u.date.slice(0, 4));
      return (
        '<div class="unit">' +
          '<div><div class="unit__name">' + escapeHtml(u.short) + "</div>" +
          '<div class="unit__when">' + u.date.replace(/-/g, ".") + " · " + years + "주년</div></div>" +
          '<div class="unit__dday">' + (dd === 0 ? "TODAY" : "D-" + dd) + "</div>" +
        "</div>"
      );
    }).join("");
  })();

  /* ---------------- links ---------------- */
  function renderLinks() {
    const card = (l) =>
      '<a class="linkcard" style="--c:' + l.color + '" href="' + l.url + '" target="_blank" rel="noopener">' +
        '<span class="linkcard__icon">' + svg(l.icon) + "</span>" +
        '<span class="linkcard__body">' +
          '<span class="linkcard__name">' + escapeHtml(l.name) + "</span>" +
          '<span class="linkcard__desc">' + escapeHtml(l.desc) + "</span>" +
        "</span>" +
        '<span class="linkcard__arrow">' + svg("arrow") + "</span>" +
      "</a>";
    $("#officialLinks").innerHTML = DATA.links.official.map(card).join("");
    $("#toolLinks").innerHTML = DATA.links.tools.map(card).join("");
  }
  renderLinks();

  /* ---------------- members ---------------- */
  const GEN_ORDER = { "1기": 1, "2기": 2, "3기": 3, "4기": 4 };
  const members = DATA.members.slice().sort((a, b) => {
    const g = (GEN_ORDER[a.gen] || 9) - (GEN_ORDER[b.gen] || 9);
    if (g) return g;
    if (a.debut !== b.debut) return a.debut < b.debut ? -1 : 1;
    return a.name.localeCompare(b.name, "ko");
  });

  const initials = (m) =>
    (m.nameEn || m.name).split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  // 공식 프로필 이미지 + (로드 실패 시) 이니셜 폴백
  function avatarInner(m) {
    return escapeHtml(initials(m)) +
      (m.img
        ? '<img src="' + escapeHtml(m.img) + '" alt="" width="480" height="480" loading="lazy" decoding="async">'
        : "");
  }
  function bindAvatarFallback(root) {
    $$("img", root).forEach((img) => {
      img.addEventListener("error", () => img.remove(), { once: true });
    });
  }

  function renderMembers(gen) {
    const list = gen === "all" ? members : members.filter((m) => m.gen === gen);
    $("#memberGrid").innerHTML = list.map((m) => {
      const dd = daysUntil(nextBirthday(m.birthday));
      return (
        '<button class="mcard" type="button" style="--c:' + m.color + '" data-member="' + m.id + '" ' +
          'aria-label="' + escapeHtml(m.name) + " 상세 보기\">" +
          '<span class="mcard__top">' +
            '<span class="mcard__gen">' + m.gen + " · " + escapeHtml(m.unit) + "</span>" +
            '<span class="mcard__dday">' + (dd === 0 ? "TODAY" : "D-" + dd) + "</span>" +
          "</span>" +
          '<span class="mcard__avatar" aria-hidden="true">' + avatarInner(m) + "</span>" +
          '<span class="mcard__name">' + escapeHtml(m.name) + "</span>" +
          '<span class="mcard__en">' + escapeHtml(m.nameEn) + "</span>" +
          '<span class="mcard__meta">' + svg("cake") + " " + Number(m.birthday.slice(0, 2)) + "월 " + Number(m.birthday.slice(3)) + "일</span>" +
        "</button>"
      );
    }).join("");
    $("#memberEmpty").hidden = list.length > 0;
    bindAvatarFallback($("#memberGrid"));
    $$(".mcard").forEach((btn) => btn.addEventListener("click", () => openMember(btn.dataset.member)));
  }
  renderMembers("all");

  $("#genFilters").addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    $$(".chip", $("#genFilters")).forEach((c) => {
      c.classList.toggle("is-active", c === btn);
      c.setAttribute("aria-selected", String(c === btn));
    });
    renderMembers(btn.dataset.gen);
  });

  /* ---------------- member modal ---------------- */
  const modal = $("#modal");
  const panel = $("#modalPanel");
  let lastFocused = null;

  const THEME_LABEL = { original: "오리지널", cover: "커버", group: "단체", hype: "신나는 곡", night: "새벽 감성" };

  function openMember(id) {
    const m = DATA.members.find((x) => x.id === id);
    if (!m) return;
    lastFocused = document.activeElement;

    panel.style.setProperty("--c", m.color);
    $("#modalHero").style.setProperty("--c", m.color);
    $("#modalAvatar").innerHTML = avatarInner(m);
    bindAvatarFallback($("#modalAvatar"));
    $("#modalBadge").textContent = m.gen + " · " + m.unit;
    $("#modalName").textContent = m.name;
    $("#modalEn").textContent = m.nameEn;
    $("#modalTag").textContent = m.tagline;

    const next = nextBirthday(m.birthday);
    const dd = daysUntil(next);
    const debut = new Date(m.debut + "T00:00:00");
    const days = Math.max(0, Math.floor((startOfDay(new Date()) - startOfDay(debut)) / DAY));
    const yearsSinceDebut = (new Date().getFullYear() - debut.getFullYear());

    const cells = [
      ["생일", Number(m.birthday.slice(0, 2)) + "월 " + Number(m.birthday.slice(3)) + "일", dd === 0 ? "오늘!" : "D-" + dd],
      ["데뷔일", m.debut.replace(/-/g, "."), days.toLocaleString("ko-KR") + "일째 · " + yearsSinceDebut + "년차"],
      ["팬네임", m.fan || "—", ""],
      ["키", m.height || "—", ""],
      ["나이", m.age || "—", ""],
      ["캐릭터 원화", m.mama || "—", m.mamaNote || ""]
    ];
    $("#modalGrid").innerHTML = cells.map(([k, v, note]) =>
      "<div><dt>" + k + "</dt><dd>" + escapeHtml(v) + (note ? "<small>" + note + "</small>" : "") + "</dd></div>"
    ).join("");

    $("#swatchChip").style.background = m.color;
    const hex = m.color.replace("#", "").toUpperCase();
    $("#swatchHex").textContent = "#" + hex;
    $("#modalSwatch").dataset.hex = m.color;
    $("#modalSwatch").setAttribute("aria-label", "상징색 #" + hex + " 복사");

    const links = [
      ["chzzk", "치지직", m.chzzk],
      ["youtube", "유튜브", m.yt],
      ["x", "X", m.x]
    ].filter((l) => l[2]);
    links.push(["home", "공식 프로필", m.profile]);
    $("#modalLinks").innerHTML = links.map(([ic, label, url]) =>
      '<a class="social" href="' + url + '" target="_blank" rel="noopener" style="--c:' + m.color + '">' +
        (ic === "youtube" ? svg("youtube") : ic === "x" ? svg("x") : ic === "chzzk" ? svg("chzzk") : svg("home")) +
        escapeHtml(label) + "</a>"
    ).join("");

    const mine = DATA.songs.filter((s) => s.artist.split("·").map((x) => x.trim()).includes(m.name));
    const orig = mine.filter((s) => s.themes.includes("original")).slice(0, 3);
    const cover = mine.filter((s) => !s.themes.includes("original")).slice(0, 2);
    const picks = orig.concat(cover);
    $("#modalSongs").innerHTML = picks.length
      ? picks.map((s) =>
          '<li><a class="songlink" href="https://www.youtube.com/watch?v=' + s.id + '" target="_blank" rel="noopener">' +
            '<span class="songlink__k">' + (s.themes.includes("original") ? "오리지널" : "커버") + "</span>" +
            '<span class="songlink__t">' + escapeHtml(s.title) + "</span>" +
            '<span class="songlink__go">YouTube ↗</span>' +
          "</a></li>").join("")
      : '<li><a class="songlink" href="https://www.youtube.com/@stellive_official" target="_blank" rel="noopener"><span class="songlink__t">공식 유튜브 채널에서 보기</span><span class="songlink__go">YouTube ↗</span></a></li>';

    modal.hidden = false;
    document.body.style.overflow = "hidden";
    panel.scrollTop = 0;
    panel.focus();
  }

  function closeModal() {
    modal.hidden = true;
    document.body.style.overflow = "";
    if (lastFocused && lastFocused.focus) lastFocused.focus();
  }

  modal.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (modal.hidden) return;
    if (e.key === "Escape") { closeModal(); return; }
    if (e.key === "Tab") {
      const focusables = $$('a[href],button:not([disabled])', panel).filter((el) => el.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0], last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  $("#modalSwatch").addEventListener("click", async () => {
    const hex = $("#modalSwatch").dataset.hex || "";
    try {
      await navigator.clipboard.writeText(hex);
      toast(hex.toUpperCase() + " 복사했어요");
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = hex;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); toast(hex.toUpperCase() + " 복사했어요"); }
      catch (err) { toast("복사가 안 돼요. " + hex.toUpperCase()); }
      ta.remove();
    }
  });

  /* ---------------- timeline ---------------- */
  const CAT = {
    debut: { label: "데뷔 · 기수", color: "var(--p1)" },
    music: { label: "음원 · 콘서트", color: "var(--p3)" },
    event: { label: "주요 이벤트", color: "var(--p4)" }
  };
  const CAT_HEX = { debut: "#a9e5ff", music: "#f4a5c2", event: "#ffc14b" };

  function renderTimeline() {
    $("#timelineList").innerHTML = DATA.timeline.map((t) => {
      const [y, m, d] = t.date.split("-");
      const cat = CAT[t.cat] || CAT.event;
      return (
        '<li class="tl" data-year="' + y + '" data-cat="' + t.cat + '" style="--cat:' + CAT_HEX[t.cat] + '">' +
          '<span class="tl__dot" aria-hidden="true"></span>' +
          '<article class="tl__card">' +
            '<div class="tl__meta">' +
              '<span class="tl__date">' + y + "." + m + "." + d + "</span>" +
              '<span class="tl__tag">' + cat.label + "</span>" +
            "</div>" +
            '<h3 class="tl__title">' + escapeHtml(t.title) + "</h3>" +
            '<p class="tl__desc">' + escapeHtml(t.desc) + "</p>" +
            '<div class="tl__src"><span>출처</span>' +
              t.sources.map((s) => '<a href="' + s.url + '" target="_blank" rel="noopener">' + escapeHtml(s.label) + "</a>").join("") +
            "</div>" +
          "</article>" +
        "</li>"
      );
    }).join("");
  }
  renderTimeline();

  const state = { year: "all", cat: "all" };
  function applyTimelineFilter() {
    let shown = 0;
    $$(".tl").forEach((li) => {
      const okYear = state.year === "all" || li.dataset.year === state.year;
      const okCat = state.cat === "all" || li.dataset.cat === state.cat;
      const ok = okYear && okCat;
      li.classList.toggle("is-hidden", !ok);
      if (ok) shown++;
    });
    $("#timelineEmpty").hidden = shown > 0;
    $("#timelineList").style.display = shown ? "" : "none";
  }
  $("#yearFilters").addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    state.year = btn.dataset.year;
    $$(".chip", $("#yearFilters")).forEach((c) => {
      c.classList.toggle("is-active", c === btn);
      c.setAttribute("aria-selected", String(c === btn));
    });
    applyTimelineFilter();
  });
  $("#catFilters").addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    state.cat = btn.dataset.cat;
    $$(".chip", $("#catFilters")).forEach((c) => {
      c.classList.toggle("is-active", c === btn);
      c.setAttribute("aria-selected", String(c === btn));
    });
    applyTimelineFilter();
  });

  /* ---------------- song widget ---------------- */
  const songs = DATA.songs;
  let currentSong = -1;

  function seedIndex() {
    const now = new Date();
    const key = fmtISO(now);
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 100000;
    return h % songs.length;
  }

  function renderSong(idx, isToday) {
    currentSong = idx;
    const s = songs[idx];
    $("#songTitle").textContent = s.title;
    $("#songArtist").textContent = s.artist;
    $("#songOrig").textContent = s.orig ? "『" + s.orig + "』" : "";
    $("#songBadge").textContent = isToday ? "TODAY'S PICK" : "RANDOM PICK";
    $("#songThemes").innerHTML = (s.themes || []).map((t) =>
      '<span class="theme-tag">' + (THEME_LABEL[t] || t) + "</span>"
    ).join("");
    $("#songLink").href = "https://www.youtube.com/watch?v=" + s.id;
    $("#videoBox").innerHTML = "";
    const poster = document.createElement("button");
    poster.type = "button";
    poster.className = "player__poster";
    poster.id = "posterBtn";
    poster.setAttribute("aria-label", s.title + " 영상 재생");
    poster.innerHTML =
      '<span class="poster__rings" aria-hidden="true"></span>' +
      '<svg class="poster__play" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72c0 .8.87 1.3 1.55.9l10.6-6.86a1.06 1.06 0 0 0 0-1.8L9.55 4.24A1.06 1.06 0 0 0 8 5.14z"/></svg>' +
      '<span class="poster__hint">눌러서 재생</span>';
    poster.addEventListener("click", () => playSong(s.id));
    $("#videoBox").appendChild(poster);
  }

  function playSong(videoId) {
    const box = $("#videoBox");
    box.innerHTML =
      '<iframe src="https://www.youtube-nocookie.com/embed/' + videoId +
      '?autoplay=1&rel=0&modestbranding=1" title="스텔라이브 공식 영상" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>';
  }

  renderSong(seedIndex(), true);

  $("#shuffleBtn").addEventListener("click", () => {
    if (songs.length < 2) return;
    let idx = currentSong;
    while (idx === currentSong) idx = Math.floor(Math.random() * songs.length);
    renderSong(idx, false);
  });

  /* ---------------- chrome: nav, spy, progress, reveal ---------------- */
  const nav = $("#nav");
  const progress = $("#progress");
  const links = $$(".nav__links a");

  function onScroll() {
    const y = window.scrollY;
    nav.classList.toggle("is-scrolled", y > 12);
    const h = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.width = (h > 0 ? (y / h) * 100 : 0) + "%";

    const sections = ["dday", "links", "members", "timeline", "song"];
    let current = "";
    sections.forEach((id) => {
      const el = document.getElementById(id);
      if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.35) current = id;
    });
    links.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === "#" + current));
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  $("#menuBtn").addEventListener("click", () => {
    const open = nav.classList.toggle("is-open");
    $("#menuBtn").setAttribute("aria-expanded", String(open));
    $("#menuBtn").setAttribute("aria-label", open ? "메뉴 닫기" : "메뉴 열기");
  });
  links.forEach((a) => a.addEventListener("click", () => {
    nav.classList.remove("is-open");
    $("#menuBtn").setAttribute("aria-expanded", "false");
  }));

  const io = "IntersectionObserver" in window
    ? new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 })
    : null;

  $$(".reveal").forEach((el, i) => {
    el.style.transitionDelay = Math.min(i % 6, 5) * 45 + "ms";
    if (io) io.observe(el); else el.classList.add("is-in");
  });

  /* ---------------- starfield ---------------- */
  (function starfield() {
    const canvas = $("#starfield");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, dpr = 1, stars = [], shooting = [], raf = 0;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(240, Math.max(80, (w * h) / 11000)));
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() * 1.25 + 0.25,
        a: Math.random() * 0.6 + 0.15,
        sp: Math.random() * 0.02 + 0.004,
        ph: Math.random() * Math.PI * 2,
        hue: Math.random()
      }));
    }

    function draw(t) {
      ctx.clearRect(0, 0, w, h);
      stars.forEach((s) => {
        const tw = reduce ? s.a : s.a + Math.sin(t * 0.0012 * (1 + s.sp * 30) + s.ph) * 0.28;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle =
          s.hue > 0.88 ? "rgba(244,165,194," + tw + ")" :
          s.hue > 0.74 ? "rgba(169,229,255," + tw + ")" :
          s.hue > 0.62 ? "rgba(200,190,255," + tw + ")" :
          "rgba(255,255,255," + tw + ")";
        ctx.fill();
      });

      if (!reduce) {
        if (Math.random() < 0.0035 && shooting.length < 2) {
          shooting.push({ x: Math.random() * w, y: Math.random() * h * 0.5, len: 90 + Math.random() * 90, life: 1, vx: 3.4 + Math.random() * 2, vy: 1.5 + Math.random() * 1.2 });
        }
        shooting.forEach((sh, i) => {
          sh.x += sh.vx; sh.y += sh.vy; sh.life -= 0.012;
          const g = ctx.createLinearGradient(sh.x, sh.y, sh.x - sh.len, sh.y - sh.len * 0.42);
          g.addColorStop(0, "rgba(255,255,255," + Math.max(sh.life, 0) + ")");
          g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.strokeStyle = g;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(sh.x, sh.y);
          ctx.lineTo(sh.x - sh.len, sh.y - sh.len * 0.42);
          ctx.stroke();
          if (sh.life <= 0 || sh.x > w + 120 || sh.y > h + 120) shooting.splice(i, 1);
        });
      }
      raf = requestAnimationFrame(draw);
    }

    resize();
    window.addEventListener("resize", debounce(resize, 180));
    if (reduce) { draw(0); cancelAnimationFrame(raf); }
    else raf = requestAnimationFrame(draw);

    document.addEventListener("visibilitychange", () => {
      if (reduce) return;
      if (document.hidden) cancelAnimationFrame(raf);
      else raf = requestAnimationFrame(draw);
    });
  })();

  /* ---------------- utils ---------------- */
  function debounce(fn, ms) {
    let t;
    return function () {
      clearTimeout(t);
      t = setTimeout(fn, ms);
    };
  }
  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // 연대기 개수 표시
  const evEl = $("#statEvents");
  if (evEl) evEl.textContent = String(DATA.timeline.length);
})();
