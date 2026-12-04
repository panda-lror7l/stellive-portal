/* =========================================================
   STELNOTE (스텔 노트) — admin.js
   사이트 설정(상단 메뉴 이름 8개 · 한 줄 공지) 불러오기와 관리자 패널
   설정은 stelnote-auth Worker(/api/site-config)에서 읽고,
   저장은 서버가 관리자 토큰을 확인한 뒤에만 받는다.
   ========================================================= */
(function () {
  "use strict";

  const API = "https://stelnote-auth.stelnote.workers.dev";
  const SITE_BASE = "https://panda-lror7l.github.io/stellive-portal/";
  const NAV_ORDER = ["dday", "links", "members", "timeline", "live", "updates"];
  const NAV_DEFAULT = {
    dday: "D-DAY",
    links: "링크",
    members: "멤버",
    timeline: "연혁",
    live: "라이브",
    records: "내 스텔라이브 기록",
    song: "추천곡",
    updates: "업데이트"
  };
  const NAV_FIELD = {
    dday: { label: "D-DAY 칸", hint: "" },
    links: { label: "링크 칸", hint: "" },
    members: { label: "멤버 칸", hint: "" },
    timeline: { label: "연혁 칸", hint: "" },
    live: { label: "라이브 칸", hint: "ON AIR 숫자 배지는 그대로 붙어요." },
    updates: { label: "업데이트 칸", hint: "" },
    records: { label: "기록 페이지 이름", hint: "계정 메뉴와 기록 페이지 큰 제목·탭 제목에 함께 쓰여요." }
  };
  const MAX_NAV = 20;
  const MAX_NOTICE = 160;
  // 공지 배너의 포인트 색 — 서버가 같은 다섯 가지만 받는다.
  const NOTICE_TONES = {
    default: { label: "기본", hint: "최애 상징색" },
    red: { label: "빨강", hint: "점검·긴급" },
    purple: { label: "보라", hint: "축하·이벤트" },
    green: { label: "초록", hint: "안내·복구" },
    blue: { label: "파랑", hint: "공지" }
  };
  const TONE_KEYS = Object.keys(NOTICE_TONES);
  const toneOf = (v) => (Object.prototype.hasOwnProperty.call(NOTICE_TONES, v) ? v : "default");
  const STATE_KEY = "stelnote_admin_state";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const emptyNav = () => Object.assign({}, NAV_DEFAULT);
  let site = { nav: emptyNav(), recordsTitle: NAV_DEFAULT.records, noticeEnabled: false, noticeText: "", noticeSource: "admin", noticeUpdatedAt: "", noticeFromNotion: false, noticeBlockEditedAt: "", noticeStartAt: "", noticeEndAt: "", noticeLink: "", noticeTone: "default", noticeState: "", noticeNextChangeAt: "", noticeFromQueue: false, changeLog: [], maintenanceEnabled: false, maintenanceMessage: "" };
  // 패널 입력칸은 서버(KV)에 저장된 원본을 따로 들고 있는다(예약 대기·만료여도 문구가 보이게).
  let formNotice = { enabled: false, text: "", startAt: "", endAt: "", link: "", tone: "default" };
  // 공지 예약 큐 — 서버에 저장된 원본. 저장 버튼을 누를 때 통째로 보낸다.
  let formQueue = [];
  let lastStats = null;
  let resetTimer = 0;
  let formBaseline = null;
  let adminBtn = null;
  // 관리자로 확인됐는지 — null 이면 아직 모름, true/false 는 서버 확인 결과
  let adminVerified = null;
  let modal = null;
  let verifying = false;
  let noticeTimer = 0;
  let stateTimer = 0;
  const NOTICE_STATE_TEXT = { live: "게시 중", scheduled: "예약 대기", expired: "기간 만료", empty: "비어 있음" };

  /* ---------------- 사이트 설정 반영 ---------------- */

  function navOf(cfg) {
    const out = emptyNav();
    const src = (cfg && cfg.nav) || {};
    NAV_ORDER.forEach((k) => {
      const v = src[k];
      if (typeof v === "string" && v.trim()) out[k] = v.trim();
    });
    if (typeof (cfg && cfg.recordsTitle) === "string" && cfg.recordsTitle.trim()) out.records = cfg.recordsTitle.trim();
    return out;
  }

  function applySite(next) {
    if (next && typeof next === "object") {
      site.nav = navOf(next);
      site.recordsTitle = site.nav.records;
      if (typeof next.noticeEnabled === "boolean") site.noticeEnabled = next.noticeEnabled;
      if (typeof next.noticeText === "string") site.noticeText = next.noticeText;
      if (next.noticeSource === "notion" || next.noticeSource === "admin") site.noticeSource = next.noticeSource;
      if (typeof next.noticeUpdatedAt === "string") site.noticeUpdatedAt = next.noticeUpdatedAt;
      site.noticeFromNotion = !!next.noticeFromNotion;
      if (typeof next.noticeBlockEditedAt === "string") site.noticeBlockEditedAt = next.noticeBlockEditedAt;
      if (typeof next.noticeStartAt === "string") site.noticeStartAt = next.noticeStartAt;
      if (typeof next.noticeEndAt === "string") site.noticeEndAt = next.noticeEndAt;
      if (typeof next.noticeLink === "string") site.noticeLink = next.noticeLink;
      if (typeof next.noticeTone === "string") site.noticeTone = toneOf(next.noticeTone);
      if (Array.isArray(next.changeLog)) site.changeLog = next.changeLog.slice(0, 3);
      if (typeof next.noticeState === "string") site.noticeState = next.noticeState;
      else if (next && typeof next === "object") site.noticeState = noticeStateOf(site.noticeEnabled, site.noticeText, site.noticeStartAt, site.noticeEndAt);
      if (typeof next.noticeNextChangeAt === "string") site.noticeNextChangeAt = next.noticeNextChangeAt;
      site.noticeFromQueue = !!next.noticeFromQueue;
      if (typeof next.maintenanceEnabled === "boolean") site.maintenanceEnabled = next.maintenanceEnabled;
      if (typeof next.maintenanceMessage === "string") site.maintenanceMessage = next.maintenanceMessage;
    }
    const api = window.STELNOTE;
    if (api && typeof api.applySiteConfig === "function") api.applySiteConfig(siteSnapshot());
    applyNotice();
    paintMaintenance();
    scheduleNoticeTick();
  }

  // 지금 화면에 보이는 공지 상태 — chrome.js 의 공지 판별과 같은 모양으로 넘긴다.
  function siteSnapshot() {
    return {
      nav: site.nav,
      recordsTitle: site.recordsTitle,
      noticeEnabled: site.noticeEnabled,
      noticeText: site.noticeText,
      noticeStartAt: site.noticeStartAt,
      noticeEndAt: site.noticeEndAt,
      noticeLink: site.noticeLink,
      noticeTone: site.noticeTone,
      noticeState: site.noticeState,
      noticeNextChangeAt: site.noticeNextChangeAt,
      noticeFromQueue: site.noticeFromQueue
    };
  }

  // 저장 응답의 noticeView(예약 큐까지 반영)로 배너를 바로 맞춘다.
  function applyNoticeView(view) {
    if (!view || typeof view !== "object") return;
    site.noticeEnabled = !!view.enabled && !!view.text;
    site.noticeText = view.enabled ? (view.text || "") : "";
    site.noticeLink = view.link || "";
    site.noticeTone = toneOf(view.tone);
    site.noticeStartAt = view.startAt || "";
    site.noticeEndAt = view.endAt || "";
    site.noticeState = view.state || "empty";
    site.noticeNextChangeAt = view.nextChangeAt || "";
    site.noticeFromQueue = !!view.fromQueue;
    applyNotice();
    const api = window.STELNOTE;
    if (api && typeof api.applySiteConfig === "function") api.applySiteConfig(siteSnapshot());
    scheduleNoticeTick();
  }

  /* ---------------- 잠깐 점검 중 -------------
     켜 두면 관리자로 확인된 브라우저를 뺀 방문자에게 점검 안내가 보인다.
     메뉴와 왕관 버튼은 안내 위로 그대로 남겨 두어, 점검 중에도 다시 끌 수 있다. */

  const MAINT_TITLE = "잠깐 업데이트 준비 중이에요";
  const MAINT_DEFAULT = "더 좋은 모습으로 다시 열게요. 조금만 기다려 주세요.";
  let maintGate = null;

  function buildMaintenance() {
    const wrap = document.createElement("div");
    wrap.id = "maintGate";
    wrap.className = "maint";
    wrap.setAttribute("data-no-i18n", "");
    wrap.setAttribute("role", "status");
    wrap.setAttribute("aria-live", "polite");
    wrap.hidden = true;
    wrap.innerHTML =
      '<div class="maint__card">' +
        '<span class="maint__star" aria-hidden="true">✦</span>' +
        '<p class="maint__eyebrow">MAINTENANCE</p>' +
        '<h2 class="maint__title">' + MAINT_TITLE + "</h2>" +
        '<p class="maint__msg" id="maintMsg"></p>' +
        '<p class="maint__hint">준비가 끝나면 새로고침 한 번으로 다시 열려요.</p>' +
        '<div class="maint__actions"><button class="btn btn--primary btn--sm" type="button" id="maintReload">새로고침</button></div>' +
        '<button class="maint__admin" type="button" id="maintAdmin" hidden>관리자로 확인</button>' +
      "</div>";
    document.body.appendChild(wrap);
    const reload = $("#maintReload", wrap);
    if (reload) reload.addEventListener("click", () => location.reload());
    const admin = $("#maintAdmin", wrap);
    if (admin) admin.addEventListener("click", () => checkAdmin(true));
    maintGate = wrap;
    return wrap;
  }

  function paintMaintenance() {
    const on = !!site.maintenanceEnabled;
    const token = adminToken();
    const cached = readVerified();
    const trusted = !!(token && cached && cached.token === token);
    const hide = !on || adminVerified === true || (adminVerified === null && trusted);
    if (hide) {
      if (maintGate) maintGate.hidden = true;
      document.body.classList.remove("is-maint");
      return;
    }
    const gate = maintGate || buildMaintenance();
    const msg = $("#maintMsg", gate);
    if (msg) msg.textContent = String(site.maintenanceMessage || "").trim() || MAINT_DEFAULT;
    const admin = $("#maintAdmin", gate);
    if (admin) admin.hidden = !token;
    gate.hidden = false;
    document.body.classList.add("is-maint");
  }

  window.STELNOTE = window.STELNOTE || {};
  window.STELNOTE.paintMaintenance = paintMaintenance;

  /* ---------------- 공지 예약 기간 ----------------
     시작·종료 일시는 한국 시간(KST) 기준으로 입력·표시한다. 비우면 지금처럼 바로/계속 보인다. */

  function noticeStateOf(enabled, text, startRaw, endRaw) {
    if (!enabled || !String(text || "").trim()) return "empty";
    const s = parseFormTime(startRaw);
    const e = parseFormTime(endRaw);
    const now = Date.now();
    if (isFinite(s) && now < s) return "scheduled";
    if (isFinite(e) && now >= e) return "expired";
    return "live";
  }

  // 입력칸(datetime-local, 예: 2026-12-05T21:00)은 한국 시간으로 읽는다.
  function parseFormTime(v) {
    const s = String(v || "").trim();
    if (!s) return NaN;
    const t = Date.parse(s.length === 16 ? s + ":00+09:00" : s);
    return isFinite(t) ? t : NaN;
  }

  function kstStampLabel(ms) {
    if (!isFinite(ms)) return "";
    const k = new Date(ms + 9 * 3600 * 1000);
    const y = k.getUTCFullYear();
    const nowY = new Date(Date.now() + 9 * 3600 * 1000).getUTCFullYear();
    const mm = String(k.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(k.getUTCDate()).padStart(2, "0");
    const hh = String(k.getUTCHours()).padStart(2, "0");
    const mi = String(k.getUTCMinutes()).padStart(2, "0");
    return (y === nowY ? "" : y + ".") + mm + "." + dd + " " + hh + ":" + mi;
  }

  // 남은 시간을 "1일 5시간"처럼 짧게 적는다.
  function remainText(ms) {
    const min = Math.max(0, Math.round(ms / 60000));
    const d = Math.floor(min / 1440);
    const h = Math.floor((min % 1440) / 60);
    const m = min % 60;
    if (d > 0) return d + "일" + (h > 0 ? " " + h + "시간" : "");
    if (h > 0) return h + "시간" + (m > 0 ? " " + m + "분" : "");
    return Math.max(1, m) + "분";
  }

  // 예약 시작·종료까지 남은 시간 문구("약 14시간 20분 후 시작", "약 1일 5시간 남음")
  function remainPhrase(ms, kind) {
    if (!isFinite(ms) || ms <= 0) return "";
    if (ms < 60000) return "곧 " + (kind === "end" ? "내려감" : "시작");
    return "약 " + remainText(ms) + (kind === "end" ? " 남음" : " 후 시작");
  }

  // 저장된 ISO 시각 → datetime-local 값(한국 시간 기준)
  function toKstInput(iso) {
    const t = Date.parse(iso || "");
    if (!isFinite(t)) return "";
    return new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 16);
  }

  // 다음 경계(시작·종료) 시각에 공지 상태를 다시 확인한다.
  function scheduleNoticeTick() {
    clearTimeout(noticeTimer);
    const now = Date.now();
    let next = NaN;
    [site.noticeStartAt, site.noticeEndAt, site.noticeNextChangeAt].forEach((raw) => {
      const ms = Date.parse(raw || "");
      if (isFinite(ms) && ms > now && (!isFinite(next) || ms < next)) next = ms;
    });
    if (!isFinite(next)) return;
    const delay = Math.max(1500, Math.min(next - now + 1500, 6 * 3600 * 1000));
    noticeTimer = setTimeout(() => { loadSite().then(scheduleNoticeTick); }, delay);
  }

  // 사이트 안 경로(/live.html)는 스텔 노트 주소에 이어 붙인다.
  function noticeHref(link) {
    const s = String(link || "").trim();
    if (!s) return "";
    if (s.charAt(0) === "/") return SITE_BASE + s.slice(1);
    return s;
  }

  // 지금 시각에 보여 줄 공지 — chrome.js 의 판별(예약 큐 포함)을 쓰고, 없으면 같은 규칙으로 직접 본다.
  function activeNoticeNow() {
    const api = window.STELNOTE;
    if (api && typeof api.activeNotice === "function") return api.activeNotice(siteSnapshot());
    const text = String(site.noticeText || "").trim();
    const state = site.noticeState || noticeStateOf(site.noticeEnabled, text, site.noticeStartAt, site.noticeEndAt);
    if (!site.noticeEnabled || !text || state !== "live") return null;
    return { text: text, tone: site.noticeTone, link: site.noticeLink };
  }

  function applyNotice() {
    const active = activeNoticeNow();
    const text = active ? active.text : "";
    const on = !!active;
    let bar = $("#siteNotice");
    const docEl = document.documentElement;

    if (!on) {
      if (bar) bar.remove();
      docEl.classList.remove("has-notice");
      return;
    }
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "siteNotice";
      bar.className = "notice";
      bar.innerHTML =
        '<span class="notice__dot" aria-hidden="true"></span>' +
        '<p class="notice__text"></p>' +
        '<span class="notice__more" hidden aria-hidden="true">바로가기 ›</span>';
      document.body.insertBefore(bar, document.body.firstChild);
    }
    $(".notice__text", bar).textContent = text;
    bar.title = text;
    bar.dataset.tone = toneOf(active.tone);
    const href = noticeHref(active.link);
    const more = $(".notice__more", bar);
    if (href) {
      bar.classList.add("notice--link");
      bar.setAttribute("role", "link");
      bar.tabIndex = 0;
      bar.onclick = () => { location.href = href; };
      bar.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); location.href = href; }
      };
      if (more) more.hidden = false;
    } else {
      bar.classList.remove("notice--link");
      bar.removeAttribute("role");
      bar.removeAttribute("tabindex");
      bar.onclick = null;
      bar.onkeydown = null;
      if (more) more.hidden = true;
    }
    docEl.classList.add("has-notice");
  }

  function loadSite() {
    // 방금 저장한 이름이 다른 페이지에서도 바로 보이도록 사이트 설정은 캐시를 건너뛰고 받는다.
    return fetch(API + "/api/site-config?t=" + Date.now(), { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.config) applySite(data.config);
      })
      .catch(() => {});
  }

  /* ---------------- 관리자 확인 ---------------- */

  function user() {
    try {
      return window.STELNOTE && window.STELNOTE.getUser ? window.STELNOTE.getUser() : null;
    } catch (e) {
      return null;
    }
  }

  function adminToken() {
    const u = user();
    if (u && u.adminToken) return u.adminToken;
    try {
      return (window.STELNOTE && window.STELNOTE.getToken ? window.STELNOTE.getToken() : "") || "";
    } catch (e) {
      return "";
    }
  }

  // 서버가 확인해 준 결과를 잠시 남겨 둔다. 새로고침 직후 확인 요청이 늦거나 잠깐 실패해도
  // 왕관 버튼이 사라지지 않게 하는 장치이고, 실제 권한 확인은 저장할 때 서버가 다시 한다.
  const store = () => (window.STELNOTE && window.STELNOTE.store) || null;

  function cacheGet() {
    try {
      const s = store();
      const raw = s ? s.get(STATE_KEY) : localStorage.getItem(STATE_KEY);
      const c = JSON.parse(raw || "null");
      if (c && typeof c.token === "string" && c.token && typeof c.expiresAt === "string") {
        const until = Date.parse(c.expiresAt);
        if (!isNaN(until) && until > Date.now()) return c;
      }
    } catch (e) {}
    return null;
  }
  function readVerified() {
    return cacheGet();
  }
  function writeVerified(token, expiresAt) {
    try {
      const fallback = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      const raw = JSON.stringify({ token: token, expiresAt: expiresAt || fallback });
      const s = store();
      if (s) s.set(STATE_KEY, raw);
      else localStorage.setItem(STATE_KEY, raw);
    } catch (e) {}
  }
  function clearVerified() {
    try {
      const s = store();
      if (s) s.del(STATE_KEY);
      else localStorage.removeItem(STATE_KEY);
    } catch (e) {}
  }

  function mountAdminBtn() {
    if (adminBtn) return;
    const actions = $(".nav__actions");
    if (!actions) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "adminBtn";
    btn.className = "icon-btn admin-btn";
    btn.title = "관리자 설정";
    btn.setAttribute("aria-label", "관리자 설정");
    btn.setAttribute("aria-haspopup", "dialog");
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">' +
        '<path d="M4 8.6l3.9 2.9L12 5.2l4.1 6.3L20 8.6l-1.7 10H5.7z" stroke-linejoin="round"/>' +
        '<path d="M7.4 21h9.2" stroke-linecap="round"/>' +
      "</svg>";
    btn.addEventListener("click", openPanel);
    const before = $("#favBtn") || $("#themeToggle");
    if (before && before.parentNode === actions) actions.insertBefore(btn, before);
    else actions.insertBefore(btn, actions.firstChild);
    adminBtn = btn;
  }

  function unmountAdminBtn() {
    if (adminBtn && adminBtn.parentNode) adminBtn.parentNode.removeChild(adminBtn);
    adminBtn = null;
    closePanel();
  }

  function setAdmin(on) {
    if (on) mountAdminBtn();
    else unmountAdminBtn();
  }

  function checkAdmin(force) {
    const token = adminToken();
    if (!token) { clearVerified(); adminVerified = false; setAdmin(false); paintMaintenance(); return; }
    const cached = readVerified();
    const trusted = !!(cached && cached.token === token);
    // 확인된 적이 있는 토큰이면 먼저 보여 주고, 서버 확인은 뒤에서 다시 한다.
    if (trusted) setAdmin(true);
    if (verifying && !force) return;
    verifying = true;
    fetch(API + "/api/admin/me", {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
      .then((res) => {
        if (res.ok) return res.json().then((data) => ({ ok: !!(data && data.admin === true), data: data, status: res.status }));
        return { ok: false, status: res.status };
      })
      .then((out) => {
        if (out.ok) {
          adminVerified = true;
          writeVerified(token, out.data && out.data.expiresAt);
          if (window.STELNOTE && window.STELNOTE.markOwnerDevice) window.STELNOTE.markOwnerDevice();
          setAdmin(true);
          renderSession();
        } else if (out.status === 401) {
          adminVerified = false;
          clearVerified();
          setAdmin(false);
        } else if (!trusted) {
          adminVerified = false;
          setAdmin(false);
        }
      })
      .catch(() => {
        // 연결이 잠깐 끊긴 것만으로 관리자 버튼을 지우지는 않는다.
        if (!trusted) { adminVerified = false; setAdmin(false); }
      })
      .then(() => { verifying = false; paintMaintenance(); });
  }

  /* ---------------- 관리자 패널 ---------------- */

  /* ---------------- 빠른 공지 템플릿 ----------------
     자주 쓰는 세 가지만 한 번에 넣어 준다. ○ 표시(날짜·이름)만 고치면 바로 저장할 수 있다. */
  const NOTICE_TEMPLATES = {
    maint: { label: "점검 안내", text: "잠깐 점검하고 돌아올게요! ○월 ○일 ○시부터 다시 열려요. 조금만 기다려 주세요.", pick: "○월 ○일 ○시" },
    birthday: { label: "생일 축하", text: "오늘은 ○○ 생일이에요. 별의 날을 함께 축하해 주세요! 🎂", pick: "○○" },
    update: { label: "업데이트", text: "○월 ○일에 새 업데이트가 들어왔어요. 업데이트 기록에서 무엇이 바뀌었는지 확인해 보세요.", pick: "○월 ○일" }
  };

  function applyNoticeTemplate(key) {
    if (!modal) return;
    const tpl = NOTICE_TEMPLATES[key];
    if (!tpl) return;
    const ta = $("#adminNoticeText", modal);
    if (!ta) return;
    const on = $("#adminNoticeOn", modal);
    ta.value = tpl.text;
    ta.disabled = false;
    if (on) on.checked = true;
    $("#adminNoticeCount", modal).textContent = String(tpl.text.length);
    paintNoticeState();
    setMsg("템플릿을 넣었어요. ○ 표시만 바꾸고 저장을 눌러 주세요.", "");
    ta.focus();
    const at = tpl.text.indexOf(tpl.pick);
    if (at >= 0) { try { ta.setSelectionRange(at, at + tpl.pick.length); } catch (e) {} }
  }

  /* ---------------- 공지 예약 큐 ----------------
     시각이 다른 공지를 여러 개 넣어 두면, 서버가 지금 시각(KST)에 맞는 하나를 골라
     상단 배너로 보낸다. 패널은 목록과 편집기를 그릴 뿐이고, 실제 저장·선택은
     POST /api/admin/config 의 noticeQueue 와 /api/site-config 의 noticeState 를 따른다. */

  const QUEUE_MAX = 20;
  let queueEditId = null;
  let queueEditing = false;
  let queueDraftTone = "default";

  function queueSig(list) {
    return JSON.stringify((list || []).map((it) => [it.id, it.text || "", it.startAt || "", it.endAt || "", it.link || "", toneOf(it.tone)]));
  }

  // 시작 시각 오름차순(시작 없는 항목이 맨 앞), 같은 시각이면 먼저 끝나는 항목.
  function sortQueueList(list) {
    return (list || []).map((it, i) => ({ it: it, i: i })).sort((a, b) => {
      const as = parseFormTime(a.it.startAt);
      const bs = parseFormTime(b.it.startAt);
      const av = isFinite(as) ? as : -Infinity;
      const bv = isFinite(bs) ? bs : -Infinity;
      if (av !== bv) return av < bv ? -1 : 1;
      const ae = parseFormTime(a.it.endAt);
      const be = parseFormTime(b.it.endAt);
      const aev = isFinite(ae) ? ae : Infinity;
      const bev = isFinite(be) ? be : Infinity;
      if (aev !== bev) return aev < bev ? -1 : 1;
      return a.i - b.i;
    }).map((row) => row.it);
  }

  function queueItemState(it) {
    if (!it || !String(it.text || "").trim()) return "empty";
    const s = parseFormTime(it.startAt);
    const e = parseFormTime(it.endAt);
    const now = Date.now();
    if (isFinite(s) && now < s) return "scheduled";
    if (isFinite(e) && now >= e) return "expired";
    return "live";
  }

  // 서버와 같은 규칙으로 지금 뜰 항목을 고른다 — 가장 최근에 시작한 것, 같으면 먼저 끝나는 것.
  function activeQueueItem() {
    let pick = null;
    formQueue.forEach((it) => {
      if (queueItemState(it) !== "live") return;
      const s = parseFormTime(it.startAt);
      const e = parseFormTime(it.endAt);
      const sv = isFinite(s) ? s : -Infinity;
      const ev = isFinite(e) ? e : Infinity;
      if (!pick || sv > pick.s || (sv === pick.s && ev < pick.e)) pick = { s: sv, e: ev, item: it };
    });
    return pick ? pick.item : null;
  }

  function queueRangeText(it) {
    const s = parseFormTime(it.startAt);
    const e = parseFormTime(it.endAt);
    const from = isFinite(s) ? kstStampLabel(s) : "";
    const to = isFinite(e) ? kstStampLabel(e) : "";
    if (from && to) return from + " ~ " + to;
    if (from) return from + "부터 계속";
    if (to) return to + "까지";
    return "지금부터 계속";
  }

  function paintQueue() {
    if (!modal) return;
    const list = $("#queueList", modal);
    if (!list) return;
    formQueue = sortQueueList(formQueue);
    const empty = $("#queueEmpty", modal);
    if (!formQueue.length) {
      list.innerHTML = "";
      if (empty) empty.hidden = false;
    } else {
      if (empty) empty.hidden = true;
      list.innerHTML = formQueue.map((it) => {
        const st = queueItemState(it);
        const e = parseFormTime(it.endAt);
        const left = st === "live" && isFinite(e) ? remainPhrase(e - Date.now(), "end") : "";
        const link = String(it.link || "");
        const tone = toneOf(it.tone);
        return (
          '<li class="qitem' + (st === "live" ? " is-live" : "") + '" data-qid="' + escapeText(it.id) + '">' +
            '<div class="qitem__head">' +
              '<span class="notice-sched__badge is-' + st + '">' + (NOTICE_STATE_TEXT[st] || "") + "</span>" +
              '<span class="qitem__when">' + escapeText(queueRangeText(it)) + "</span>" +
              (left ? '<span class="qitem__left">' + escapeText(left) + "</span>" : "") +
            "</div>" +
            '<p class="qitem__text">' + escapeText(it.text) + "</p>" +
            '<div class="qitem__foot">' +
              '<span class="qitem__tone" data-qtone-label="' + tone + '"><i aria-hidden="true"></i>' + NOTICE_TONES[tone].label + "</span>" +
              (link ? '<span class="qitem__link">' + escapeText(link) + "</span>" : "") +
              '<span class="qitem__acts">' +
                '<button class="qbtn" type="button" data-qedit>수정</button>' +
                '<button class="qbtn qbtn--del" type="button" data-qdel>삭제</button>' +
              "</span>" +
            "</div>" +
          "</li>"
        );
      }).join("");
    }
    paintQueueGlance();
  }

  // '지금 상태' 칸의 예약 큐 줄 — 지금 게시 중인 개수와 다음 경계를 한 줄로.
  function paintQueueGlance() {
    if (!modal) return;
    const badges = $$("[data-queue-state]", modal);
    const whens = $$("[data-queue-when]", modal);
    const live = activeQueueItem();
    const now = Date.now();
    let state = "empty";
    let text = "없음";
    let when = "";
    if (live) {
      state = "live";
      text = "게시 중";
      const e = parseFormTime(live.endAt);
      when = formQueue.length + "개 중 1개" + (isFinite(e) ? " · " + kstStampLabel(e) + "에 내려감" : "");
    } else if (formQueue.length) {
      const nexts = formQueue.map((it) => parseFormTime(it.startAt)).filter((t) => isFinite(t) && t > now);
      const next = nexts.length ? Math.min.apply(null, nexts) : NaN;
      state = isFinite(next) ? "scheduled" : "expired";
      text = isFinite(next) ? "예약 대기" : "지난 공지만";
      when = formQueue.length + "개" + (isFinite(next) ? " · " + kstStampLabel(next) + "부터" : "");
    }
    badges.forEach((b) => {
      b.textContent = text;
      b.className = "notice-sched__badge is-" + state;
    });
    whens.forEach((w) => { w.textContent = when; });
    const nowLine = $("#queueLiveNow", modal);
    if (nowLine) {
      if (live) {
        const short = live.text.length > 24 ? live.text.slice(0, 24) + "…" : live.text;
        nowLine.textContent = "지금 상단에는 예약 큐의 ‘" + short + "’ 공지가 떠 있어요.";
        nowLine.hidden = false;
      } else {
        nowLine.hidden = true;
      }
    }
  }

  function paintQueueEditor() {
    if (!modal || !queueEditing) return;
    paintQueueEditorState();
    paintQueueTone();
    paintQueuePreview();
  }

  function paintQueueEditorState() {
    if (!modal) return;
    const badges = $$("[data-queue-item-state]", modal);
    const whens = $$("[data-queue-item-when]", modal);
    if (!badges.length && !whens.length) return;
    const text = $("#queueText", modal).value;
    const s = parseFormTime($("#queueStart", modal).value);
    const e = parseFormTime($("#queueEnd", modal).value);
    const st = String(text || "").trim() ? queueItemState({ text: text, startAt: $("#queueStart", modal).value, endAt: $("#queueEnd", modal).value }) : "empty";
    badges.forEach((b) => {
      b.textContent = NOTICE_STATE_TEXT[st] || "";
      b.className = "notice-sched__badge is-" + st;
    });
    whens.forEach((w) => paintNoticeWhen(w, st, s, e));
  }

  function paintQueuePreview() {
    if (!modal || !queueEditing) return;
    const box = $("#queuePreviewBar", modal);
    const tone = toneOf(queueDraftTone);
    if (box) box.dataset.tone = tone;
    const text = $("#queueText", modal).value.trim();
    const link = $("#queueLink", modal).value.trim();
    const textEl = $("#queuePreviewText", modal);
    if (textEl) {
      textEl.textContent = text || "공지 문구를 입력하면 여기에 보여요.";
      textEl.classList.toggle("is-empty", !text);
    }
    const more = $("#queuePreviewMore", modal);
    if (more) more.hidden = !link;
    if (box) box.classList.toggle("notice--link", !!link);
    const hint = $("#queuePreviewLink", modal);
    if (hint) {
      hint.textContent = link
        ? "누르면 " + (link.charAt(0) === "/" ? SITE_BASE + link.slice(1) : link) + " 로 이동해요"
        : "링크를 넣으면 배너를 눌러 이동할 수 있어요";
    }
    const st = text ? queueItemState({ text: text, startAt: $("#queueStart", modal).value, endAt: $("#queueEnd", modal).value }) : "empty";
    const badge = $("#queuePreviewState", modal);
    if (badge) {
      badge.textContent = NOTICE_STATE_TEXT[st] || "";
      badge.className = "notice-preview__state is-" + st;
    }
  }

  function paintQueueTone() {
    if (!modal) return;
    $$(".notice-tone--queue [data-qtone]", modal).forEach((b) => {
      const on = b.getAttribute("data-qtone") === toneOf(queueDraftTone);
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", String(on));
    });
  }

  function openQueueEditor(id) {
    if (!modal) return;
    const item = id ? formQueue.find((it) => it.id === id) : null;
    queueEditId = item ? item.id : null;
    queueEditing = true;
    queueDraftTone = toneOf(item ? item.tone : site.noticeTone);
    const box = $("#queueEditor", modal);
    if (!box) return;
    $("#queueEditorTitle", modal).textContent = item ? "예약 공지 수정" : "새 예약 공지";
    $("#queueText", modal).value = item ? item.text : "";
    $("#queueCount", modal).textContent = String((item ? item.text : "").length);
    $("#queueStart", modal).value = item ? toKstInput(item.startAt) : "";
    $("#queueEnd", modal).value = item ? toKstInput(item.endAt) : "";
    $("#queueLink", modal).value = item ? (item.link || "") : "";
    box.hidden = false;
    paintQueueEditor();
    const ta = $("#queueText", modal);
    setTimeout(() => { try { ta.focus(); } catch (e) {} }, 20);
  }

  function closeQueueEditor() {
    queueEditing = false;
    queueEditId = null;
    if (!modal) return;
    const box = $("#queueEditor", modal);
    if (box) box.hidden = true;
  }

  // 편집기 값 → 저장 형태(시작·종료는 KST ISO 문자열)
  function queueDraft() {
    const s = parseFormTime($("#queueStart", modal).value);
    const e = parseFormTime($("#queueEnd", modal).value);
    return {
      id: queueEditId || ("q" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)),
      text: $("#queueText", modal).value.trim(),
      startAt: isFinite(s) ? new Date(s + 9 * 3600 * 1000).toISOString().slice(0, 19) + "+09:00" : "",
      endAt: isFinite(e) ? new Date(e + 9 * 3600 * 1000).toISOString().slice(0, 19) + "+09:00" : "",
      link: $("#queueLink", modal).value.trim(),
      tone: toneOf(queueDraftTone)
    };
  }

  // 편집기를 목록에 반영한다. 값이 잘못되면 메시지를 남기고 false.
  function commitQueueDraft() {
    if (!modal || !queueEditing) return true;
    const draft = queueDraft();
    if (!draft.text) {
      // 빈 새 항목은 그냥 접고 저장을 계속한다. 고치던 항목을 비웠으면 알려 준다.
      if (!queueEditId) {
        closeQueueEditor();
        return true;
      }
      setMsg("예약 공지 문구가 비었어요. 지우려면 목록의 ‘삭제’를 눌러 주세요.", "error");
      $("#queueText", modal).focus();
      return false;
    }
    const s = parseFormTime($("#queueStart", modal).value);
    const e = parseFormTime($("#queueEnd", modal).value);
    if (isFinite(s) && isFinite(e) && e <= s) {
      setMsg("예약 종료 일시가 시작 일시보다 빨라요. 다시 확인해 주세요.", "error");
      return false;
    }
    const link = draft.link;
    if (link && !/^https:\/\//i.test(link) && !(link.charAt(0) === "/" && link.charAt(1) !== "/")) {
      setMsg("링크는 /live.html 같은 사이트 안 경로나 https:// 주소로 적어 주세요.", "error");
      return false;
    }
    const exists = formQueue.some((it) => it.id === draft.id);
    if (!exists && formQueue.length >= QUEUE_MAX) {
      setMsg("예약 공지는 " + QUEUE_MAX + "개까지 넣을 수 있어요.", "error");
      return false;
    }
    formQueue = exists ? formQueue.map((it) => (it.id === draft.id ? draft : it)) : formQueue.concat([draft]);
    formQueue = sortQueueList(formQueue);
    closeQueueEditor();
    paintQueue();
    refreshChangeSummary();
    setMsg("예약 공지를 목록에 담았어요. 저장을 눌러야 사이트에 적용돼요.", "");
    return true;
  }

  function deleteQueueItem(id) {
    if (!id) return;
    formQueue = formQueue.filter((it) => it.id !== id);
    if (queueEditing && queueEditId === id) closeQueueEditor();
    paintQueue();
    refreshChangeSummary();
    setMsg("예약 공지를 목록에서 뺐어요. 저장을 눌러야 적용돼요.", "");
  }

  function fieldHtml(key) {
    const meta = NAV_FIELD[key] || { label: key, hint: "" };
    return (
      '<div class="admin-field">' +
        '<label for="adminNav-' + key + '">' + meta.label + "</label>" +
        '<input id="adminNav-' + key + '" data-nav="' + key + '" type="text" maxlength="' + MAX_NAV + '"' +
          ' autocomplete="off" spellcheck="false" placeholder="' + NAV_DEFAULT[key] + '">' +
        (meta.hint ? "<small>" + meta.hint + "</small>" : "") +
      "</div>"
    );
  }

  function buildPanel() {
    const wrap = document.createElement("div");
    wrap.id = "adminModal";
    wrap.className = "admin-modal";
    wrap.setAttribute("data-no-i18n", "");
    wrap.hidden = true;
    wrap.innerHTML =
      '<div class="admin-modal__backdrop" data-admin-close></div>' +
      '<div class="admin-card" role="dialog" aria-modal="true" aria-labelledby="adminPanelTitle">' +
        '<header class="admin-card__head">' +
          '<div><h2 id="adminPanelTitle">관리자 설정</h2>' +
          '<p>지금 사이트 상태와 한 줄 공지, 상단 메뉴 이름이에요. 아래로 내리면 점검과 시스템 상태도 있어요.</p></div>' +
          '<button class="admin-card__x" type="button" data-admin-close aria-label="닫기">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke-linecap="round"/></svg>' +
          "</button>" +
        "</header>" +
        '<form id="adminForm" novalidate>' +
          '<fieldset class="admin-set admin-set--glance">' +
            '<legend>지금 상태</legend>' +
            '<div class="aglance">' +
              '<div class="aglance__row">' +
                '<span class="aglance__label">사이트 공지</span>' +
                '<span class="notice-sched__badge" data-notice-state>비어 있음</span>' +
                '<span class="notice-sched__when" data-notice-when></span>' +
              "</div>" +
              '<div class="notice-preview" id="noticePreviewBox">' +
                '<div class="notice-preview__head"><span>사이트 상단 미리보기</span><span class="notice-preview__state" id="noticePreviewState"></span></div>' +
                '<div class="notice notice--preview" id="noticePreview">' +
                  '<span class="notice__dot" aria-hidden="true"></span>' +
                  '<p class="notice__text" id="noticePreviewText"></p>' +
                  '<span class="notice__more" id="noticePreviewMore" hidden aria-hidden="true">바로가기 ›</span>' +
                "</div>" +
                '<small class="notice-preview__link" id="noticePreviewLink"></small>' +
              "</div>" +
              '<div class="aglance__row">' +
                '<span class="aglance__label">예약 큐</span>' +
                '<span class="notice-sched__badge" data-queue-state>없음</span>' +
                '<span class="notice-sched__when" data-queue-when></span>' +
              "</div>" +
              '<p class="admin-session" id="adminSession"></p>' +
            "</div>" +
          "</fieldset>" +
          '<fieldset class="admin-set admin-set--stats">' +
            '<legend>접속 통계</legend>' +
            '<div class="astat-grid">' +
              '<div class="astat"><span class="astat__label">오늘 접속</span><b class="astat__num" data-stat="todayVisits">–</b></div>' +
              '<div class="astat"><span class="astat__label">누적 접속</span><b class="astat__num" data-stat="totalVisits">–</b></div>' +
              '<div class="astat"><span class="astat__label">오늘 로그인</span><b class="astat__num" data-stat="todayLogins">–</b></div>' +
              '<div class="astat"><span class="astat__label">누적 로그인</span><b class="astat__num" data-stat="totalLogins">–</b></div>' +
            "</div>" +
            '<div class="astat-foot">' +
              '<small class="admin-note" id="statNote">숫자만 익명으로 세요. 누가·어디서 왔는지는 저장하지 않아요.</small>' +
              '<button class="astat-refresh" type="button" id="statCopy">통계 텍스트 복사</button>' +
              '<button class="astat-refresh" type="button" id="statReset">0으로 초기화</button>' +
              '<button class="astat-refresh" type="button" id="statRefresh">새로고침</button>' +
            "</div>" +
          "</fieldset>" +
          '<fieldset class="admin-set"><legend>상단 메뉴 이름</legend>' +
            '<div class="admin-grid">' + NAV_ORDER.map(fieldHtml).join("") + "</div>" +
            '<small class="admin-note">비우고 저장하면 그 칸은 기본 이름으로 돌아가요.</small>' +
          "</fieldset>" +
          '<fieldset class="admin-set"><legend>기록 페이지 이름</legend>' +
            '<div class="admin-grid">' + fieldHtml("records") + "</div>" +
            '<small class="admin-note">상단 바 대신 닉네임 계정 메뉴로 들어가는 페이지 이름이에요. 비우면 기본 이름으로 돌아가요.</small>' +
          "</fieldset>" +
          '<fieldset class="admin-set"><legend>한 줄 공지</legend>' +
            '<div class="notice-tpl" role="group" aria-label="빠른 공지 템플릿">' +
              '<span class="notice-tpl__label">빠른 템플릿</span>' +
              Object.keys(NOTICE_TEMPLATES).map((key) =>
                '<button class="notice-tpl__btn" type="button" data-tpl="' + key + '">' + NOTICE_TEMPLATES[key].label + "</button>"
              ).join("") +
            "</div>" +
            '<div class="admin-field">' +
              '<label class="admin-check"><input id="adminNoticeOn" type="checkbox"><span>상단에 한 줄 공지 보여 주기</span></label>' +
              '<textarea id="adminNoticeText" rows="2" maxlength="' + MAX_NOTICE + '" placeholder="예) 12월 5일 생일 카운트다운 업데이트 예정!"></textarea>' +
              '<small class="admin-count"><b id="adminNoticeCount">0</b> / ' + MAX_NOTICE + "자</small>" +
            "</div>" +
            '<div class="admin-field">' +
              '<label for="adminNoticeLink">공지 클릭 이동 링크 (선택)</label>' +
              '<input id="adminNoticeLink" type="text" maxlength="300" autocomplete="off" spellcheck="false" placeholder="/live.html 또는 https://...">' +
              '<small class="admin-note">사이트 안 페이지는 <b>/live.html</b>처럼, 바깥 주소는 <b>https://</b>로 시작해요. 비우면 눌러도 이동하지 않아요.</small>' +
            "</div>" +
            '<div class="notice-tone" role="group" aria-label="공지 포인트 색">' +
              '<span class="notice-tone__label">포인트 색</span>' +
              TONE_KEYS.map((k) =>
                '<button class="notice-tone__chip" type="button" data-tone="' + k + '" aria-pressed="false" title="' + NOTICE_TONES[k].label + ' — ' + NOTICE_TONES[k].hint + '">' +
                  '<i aria-hidden="true"></i>' + NOTICE_TONES[k].label + "</button>"
              ).join("") +
            "</div>" +
            '<div class="notice-sched">' +
              '<div class="notice-sched__head">' +
                '<span class="notice-sched__badge" data-notice-state>비어 있음</span>' +
                '<span class="notice-sched__when" data-notice-when></span>' +
              "</div>" +
              '<div class="notice-sched__grid">' +
                '<div class="admin-field admin-field--time">' +
                  '<label for="adminNoticeStart">시작 일시 (선택)</label>' +
                  '<input id="adminNoticeStart" type="datetime-local" step="60">' +
                "</div>" +
                '<div class="admin-field admin-field--time">' +
                  '<label for="adminNoticeEnd">종료 일시 (선택)</label>' +
                  '<input id="adminNoticeEnd" type="datetime-local" step="60">' +
                "</div>" +
              "</div>" +
              '<div class="notice-sched__foot">' +
                '<button class="sys-btn" type="button" id="adminNoticeSchedClear">예약 초기화</button>' +
                '<small class="admin-note">비워 두면 바로 계속 보여요. 한국 시간(KST) 기준이에요.</small>' +
              "</div>" +
            "</div>" +
            '<p class="admin-session" id="queueLiveNow" hidden></p>' +
          "</fieldset>" +
          '<fieldset class="admin-set admin-set--queue"><legend>공지 예약 큐</legend>' +
            '<small class="admin-note">시각이 다른 공지를 여러 개 넣어 두면, 지금 시각에 맞는 하나가 위 한 줄 공지 대신 사이트 상단에 떠요. 겹치면 가장 최근에 시작한 항목이 이겨요.</small>' +
            '<ul class="qlist" id="queueList"></ul>' +
            '<p class="qempty" id="queueEmpty">아직 예약한 공지가 없어요.</p>' +
            '<div class="qeditor" id="queueEditor" hidden>' +
              '<div class="qeditor__head">' +
                '<span class="qeditor__title" id="queueEditorTitle">새 예약 공지</span>' +
                '<button class="qbtn" type="button" id="queueCancel">닫기</button>' +
              "</div>" +
              '<div class="notice-tpl" id="queueTpl" role="group" aria-label="예약 공지 빠른 템플릿">' +
                '<span class="notice-tpl__label">빠른 템플릿</span>' +
                Object.keys(NOTICE_TEMPLATES).map((key) =>
                  '<button class="notice-tpl__btn" type="button" data-qtpl="' + key + '">' + NOTICE_TEMPLATES[key].label + "</button>"
                ).join("") +
              "</div>" +
              '<div class="admin-field">' +
                '<label for="queueText">공지 문구</label>' +
                '<textarea id="queueText" rows="2" maxlength="' + MAX_NOTICE + '" placeholder="예) 12월 6일 20시, 생방송으로 만나요!"></textarea>' +
                '<small class="admin-count"><b id="queueCount">0</b> / ' + MAX_NOTICE + "자</small>" +
              "</div>" +
              '<div class="notice-sched">' +
                '<div class="notice-sched__head">' +
                  '<span class="notice-sched__badge" data-queue-item-state>비어 있음</span>' +
                  '<span class="notice-sched__when" data-queue-item-when></span>' +
                "</div>" +
                '<div class="notice-sched__grid">' +
                  '<div class="admin-field admin-field--time">' +
                    '<label for="queueStart">시작 일시</label>' +
                    '<input id="queueStart" type="datetime-local" step="60">' +
                  "</div>" +
                  '<div class="admin-field admin-field--time">' +
                    '<label for="queueEnd">종료 일시 (선택)</label>' +
                    '<input id="queueEnd" type="datetime-local" step="60">' +
                  "</div>" +
                "</div>" +
                '<div class="notice-sched__foot">' +
                  '<small class="admin-note">시작을 비우면 지금부터, 종료를 비우면 계속 보여요. 한국 시간(KST) 기준이에요.</small>' +
                "</div>" +
              "</div>" +
              '<div class="admin-field">' +
                '<label for="queueLink">클릭 이동 링크 (선택)</label>' +
                '<input id="queueLink" type="text" maxlength="300" autocomplete="off" spellcheck="false" placeholder="/live.html 또는 https://...">' +
              "</div>" +
              '<div class="notice-tone notice-tone--queue" role="group" aria-label="예약 공지 포인트 색">' +
                '<span class="notice-tone__label">포인트 색</span>' +
                TONE_KEYS.map((k) =>
                  '<button class="notice-tone__chip" type="button" data-qtone="' + k + '" aria-pressed="false" title="' + NOTICE_TONES[k].label + ' — ' + NOTICE_TONES[k].hint + '">' +
                    '<i aria-hidden="true"></i>' + NOTICE_TONES[k].label + "</button>"
                ).join("") +
              "</div>" +
              '<div class="notice-preview" id="queuePreviewBox">' +
                '<div class="notice-preview__head"><span>상단 미리보기</span><span class="notice-preview__state" id="queuePreviewState"></span></div>' +
                '<div class="notice notice--preview" id="queuePreviewBar">' +
                  '<span class="notice__dot" aria-hidden="true"></span>' +
                  '<p class="notice__text" id="queuePreviewText"></p>' +
                  '<span class="notice__more" id="queuePreviewMore" hidden aria-hidden="true">바로가기 ›</span>' +
                "</div>" +
                '<small class="notice-preview__link" id="queuePreviewLink"></small>' +
              "</div>" +
              '<div class="qeditor__acts">' +
                '<button class="qcommit" type="button" id="queueCommit">이 공지 넣기</button>' +
                '<button class="sys-btn" type="button" id="queueDiscard">취소</button>' +
              "</div>" +
            "</div>" +
            '<div class="qfoot">' +
              '<button class="sys-btn" type="button" id="queueAdd">+ 예약 공지 추가</button>' +
              '<small class="admin-note">최대 ' + QUEUE_MAX + '개 · 저장을 누르면 사이트에 적용돼요.</small>' +
            "</div>" +
          "</fieldset>" +
          '<fieldset class="admin-set"><legend>잠깐 점검 중</legend>' +
            '<label class="admin-check"><input id="adminMaintOn" type="checkbox"><span>방문자에게 점검 안내 보여 주기</span></label>' +
            '<div class="admin-field" style="margin-top:10px">' +
              '<label for="adminMaintMsg">안내 문구 (선택)</label>' +
              '<input id="adminMaintMsg" type="text" maxlength="120" autocomplete="off" spellcheck="false" placeholder="비우면 기본 문구로 보여요">' +
              '<small class="admin-count"><b id="adminMaintCount">0</b> / 120자</small>' +
            "</div>" +
            '<small class="admin-note">켜 두면 관리자로 로그인한 이 브라우저를 뺀 방문자에게 점검 안내가 떠요. 상단 메뉴와 왕관 버튼은 안내 위에 그대로 남아서, 점검 중에도 여기서 다시 끌 수 있어요.</small>' +
          "</fieldset>" +
          '<fieldset class="admin-set"><legend>공지 출처</legend>' +
            '<div class="notice-src">' +
              '<span class="notice-src__badge" id="noticeSrcBadge">왕관 패널</span>' +
              '<span class="notice-src__time" id="noticeSrcTime"></span>' +
            "</div>" +
            '<label class="admin-check"><input id="adminNoticeNotion" type="checkbox"><span>노션 콜아웃을 항상 우선하기</span></label>' +
            '<div class="sys-actions" style="margin-top:10px">' +
              '<button class="sys-btn" type="button" id="adminNoticePull">노션에서 지금 가져오기</button>' +
            "</div>" +
            '<small class="admin-note">노션 가이드 맨 위의 ‘📢 사이트 공지’ 콜아웃과 여기 저장한 문구 중 <b>더 최근에 고친 쪽</b>이 사이트 공지가 돼요. 체크하면 콜아웃을 항상 먼저 써요. 콜아웃이 없으면 여기 문구를 그대로 써요.</small>' +
          "</fieldset>" +
          '<fieldset class="admin-set"><legend>시스템 상태</legend>' +
            '<div class="sysgrid" id="sysGrid"></div>' +
            '<div class="sys-actions">' +
              '<button class="sys-btn" type="button" id="sysRefresh">상태 새로고침</button>' +
              '<button class="sys-btn" type="button" id="sysWebhook">디스코드 웹훅 테스트</button>' +
            "</div>" +
            '<p class="sys-note" id="sysNote"></p>' +
          "</fieldset>" +
          '<fieldset class="admin-set"><legend>최근 변경</legend>' +
            '<ul class="admin-changes" id="recentChanges"></ul>' +
            '<small class="admin-note">관리자 패널에서 저장한 마지막 3건이에요.</small>' +
          "</fieldset>" +
          '<p class="admin-msg" id="adminMsg" role="status" aria-live="polite"></p>' +
          '<p class="admin-summary" id="adminChangeSummary">변경 없음</p>' +
          '<div class="admin-actions">' +
            '<button class="admin-save" type="submit">저장</button>' +
            '<button class="admin-reset" type="button" id="adminReset">전체 기본값으로</button>' +
            '<button class="admin-close" type="button" data-admin-close>닫기</button>' +
          "</div>" +
          '<div class="admin-danger">' +
            '<button class="admin-revoke" type="button" id="adminRevoke">모든 기기 관리자 로그아웃</button>' +
            '<small class="admin-note">이 기기를 포함해 지금까지 발급한 관리자 권한을 모두 끊어요. 다시 쓰려면 치지직 로그인이 필요해요.</small>' +
          "</div>" +
        "</form>" +
      "</div>";
    document.body.appendChild(wrap);

    wrap.addEventListener("click", (e) => {
      if (e.target.closest("[data-admin-close]")) closePanel();
    });
    $("#adminForm", wrap).addEventListener("submit", (e) => {
      e.preventDefault();
      // 작성 중이던 예약 공지가 있으면 그것까지 담고 저장한다(입력한 것을 잃지 않게).
      if (!commitQueueDraft()) return;
      const nav = Object.assign({}, site.nav);
      $$("[data-nav]", wrap).forEach((input) => {
        const key = input.getAttribute("data-nav");
        const value = input.value.trim();
        nav[key] = value || NAV_DEFAULT[key];
      });
      const startVal = $("#adminNoticeStart", wrap).value;
      const endVal = $("#adminNoticeEnd", wrap).value;
      const s = parseFormTime(startVal);
      const t = parseFormTime(endVal);
      if (isFinite(s) && isFinite(t) && t <= s) {
        setMsg("종료 일시가 시작 일시보다 빨라요. 다시 확인해 주세요.", "error");
        return;
      }
      saveConfig({
        nav: nav,
        noticeEnabled: $("#adminNoticeOn", wrap).checked,
        noticeText: $("#adminNoticeText", wrap).value,
        noticeSource: $("#adminNoticeNotion", wrap).checked ? "notion" : "admin",
        noticeStartAt: isFinite(s) ? new Date(s + 9 * 3600 * 1000).toISOString().slice(0, 19) + "+09:00" : "",
        noticeEndAt: isFinite(t) ? new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 19) + "+09:00" : "",
        noticeLink: $("#adminNoticeLink", wrap).value.trim(),
        noticeTone: toneOf(formNotice.tone),
        noticeQueue: formQueue.map((it) => ({ id: it.id, text: it.text, startAt: it.startAt || "", endAt: it.endAt || "", link: it.link || "", tone: toneOf(it.tone) })),
        maintenanceEnabled: $("#adminMaintOn", wrap).checked,
        maintenanceMessage: $("#adminMaintMsg", wrap).value,
      });
    });
    $("#adminReset", wrap).addEventListener("click", () => saveConfig({ reset: true }));
    const tplBox = $(".notice-tpl", wrap);
    if (tplBox) {
      tplBox.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-tpl]");
        if (!btn) return;
        applyNoticeTemplate(btn.getAttribute("data-tpl"));
      });
    }
    const revokeBtn = $("#adminRevoke", wrap);
    if (revokeBtn) {
      let armTimer = 0;
      const disarm = () => {
        clearTimeout(armTimer);
        revokeBtn.removeAttribute("data-armed");
        revokeBtn.textContent = "모든 기기 관리자 로그아웃";
      };
      // 실수로 누르지 않도록 두 번 누르게 한다(누른 채 5초 지나면 풀림).
      revokeBtn.addEventListener("click", () => {
        if (!revokeBtn.hasAttribute("data-armed")) {
          revokeBtn.setAttribute("data-armed", "1");
          revokeBtn.textContent = "한 번 더 누르면 로그아웃";
          setMsg("모든 기기에서 관리자 로그아웃할까요? 한 번 더 눌러 주세요.", "");
          clearTimeout(armTimer);
          armTimer = setTimeout(disarm, 8000);
          return;
        }
        disarm();
        revokeAll();
      });
    }
    $("#statRefresh", wrap).addEventListener("click", loadStats);
    $("#statCopy", wrap).addEventListener("click", copyStats);
    $("#statReset", wrap).addEventListener("click", resetStats);
    $("#sysRefresh", wrap).addEventListener("click", loadSystemStatus);
    const linkInput = $("#adminNoticeLink", wrap);
    if (linkInput) {
      linkInput.addEventListener("input", () => { paintNoticePreview(); refreshChangeSummary(); });
      linkInput.addEventListener("change", () => { paintNoticePreview(); refreshChangeSummary(); });
    }
    const toneBox = $(".notice-tone", wrap);
    if (toneBox) {
      toneBox.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-tone]");
        if (!btn) return;
        formNotice.tone = toneOf(btn.getAttribute("data-tone"));
        paintNoticeTone();
        refreshChangeSummary();
      });
    }
    $("#adminForm", wrap).addEventListener("input", () => { paintNoticePreview(); refreshChangeSummary(); });
    $("#adminForm", wrap).addEventListener("change", () => { paintNoticePreview(); refreshChangeSummary(); });
    const pullBtn = $("#adminNoticePull", wrap);
    if (pullBtn) pullBtn.addEventListener("click", pullNotionNotice);
    const hookBtn = $("#sysWebhook", wrap);
    if (hookBtn) hookBtn.addEventListener("click", testWebhook);
    $("#adminNoticeNotion", wrap).addEventListener("change", (e) => {
      setNoticeSourceBadge(e.target.checked ? "notion" : "admin", "");
    });
    $("#adminNoticeText", wrap).addEventListener("input", (e) => {
      $("#adminNoticeCount", wrap).textContent = String(e.target.value.length);
    });
    $("#adminNoticeOn", wrap).addEventListener("change", (e) => {
      $("#adminNoticeText", wrap).disabled = !e.target.checked;
      paintNoticeState();
    });
    /* ---- 공지 예약 큐 ---- */
    const queueList = $("#queueList", wrap);
    if (queueList) {
      queueList.addEventListener("click", (e) => {
        const row = e.target.closest("[data-qid]");
        if (!row) return;
        const id = row.getAttribute("data-qid");
        if (e.target.closest("[data-qedit]")) openQueueEditor(id);
        else if (e.target.closest("[data-qdel]")) deleteQueueItem(id);
      });
    }
    const queueAdd = $("#queueAdd", wrap);
    if (queueAdd) queueAdd.addEventListener("click", () => openQueueEditor(null));
    const queueCommit = $("#queueCommit", wrap);
    if (queueCommit) queueCommit.addEventListener("click", commitQueueDraft);
    ["#queueCancel", "#queueDiscard"].forEach((sel) => {
      const btn = $(sel, wrap);
      if (btn) btn.addEventListener("click", closeQueueEditor);
    });
    const queueToneBox = $(".notice-tone--queue", wrap);
    if (queueToneBox) {
      queueToneBox.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-qtone]");
        if (!btn) return;
        queueDraftTone = toneOf(btn.getAttribute("data-qtone"));
        paintQueueTone();
        paintQueuePreview();
      });
    }
    const queueTpl = $("#queueTpl", wrap);
    if (queueTpl) {
      queueTpl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-qtpl]");
        if (!btn) return;
        const tpl = NOTICE_TEMPLATES[btn.getAttribute("data-qtpl")];
        if (!tpl) return;
        const ta = $("#queueText", wrap);
        ta.value = tpl.text;
        $("#queueCount", wrap).textContent = String(tpl.text.length);
        paintQueueEditor();
        setMsg("템플릿을 넣었어요. ○ 표시만 바꾸고 ‘이 공지 넣기’를 눌러 주세요.", "");
        ta.focus();
        const at = tpl.text.indexOf(tpl.pick);
        if (at >= 0) { try { ta.setSelectionRange(at, at + tpl.pick.length); } catch (err) {} }
      });
    }
    const queueTextEl = $("#queueText", wrap);
    if (queueTextEl) {
      queueTextEl.addEventListener("input", () => {
        $("#queueCount", wrap).textContent = String(queueTextEl.value.length);
      });
    }
    ["#queueText", "#queueStart", "#queueEnd"].forEach((sel) => {
      const el = $(sel, wrap);
      if (!el) return;
      el.addEventListener("input", paintQueueEditor);
      el.addEventListener("change", paintQueueEditor);
    });
    ["#queueLink"].forEach((sel) => {
      const el = $(sel, wrap);
      if (!el) return;
      el.addEventListener("input", paintQueuePreview);
      el.addEventListener("change", paintQueuePreview);
    });
    const maintOn = $("#adminMaintOn", wrap);
    const maintMsg = $("#adminMaintMsg", wrap);
    if (maintOn && maintMsg) {
      maintMsg.disabled = !maintOn.checked;
      maintOn.addEventListener("change", () => { maintMsg.disabled = !maintOn.checked; });
      maintMsg.addEventListener("input", () => {
        $("#adminMaintCount", wrap).textContent = String(maintMsg.value.length);
      });
    }
    ["#adminNoticeText", "#adminNoticeStart", "#adminNoticeEnd"].forEach((sel) => {
      const el = $(sel, wrap);
      if (el) el.addEventListener("input", paintNoticeState);
      if (el) el.addEventListener("change", paintNoticeState);
    });
    const schedClear = $("#adminNoticeSchedClear", wrap);
    if (schedClear) {
      schedClear.addEventListener("click", () => {
        $("#adminNoticeStart", wrap).value = "";
        $("#adminNoticeEnd", wrap).value = "";
        paintNoticeState();
        setMsg("예약 기간을 비웠어요. 저장을 누르면 적용돼요.", "");
      });
    }
    modal = wrap;
    paintNoticePreview();
    paintQueue();
    renderSession();
  }

  /* ---------------- 접속 통계 ---------------- */

  function fmtCount(n) {
    const v = Number(n);
    return Number.isFinite(v) && v > 0 ? v.toLocaleString("ko-KR") : "0";
  }

  function setStatNote(text, kind) {
    if (!modal) return;
    const el = $("#statNote", modal);
    if (!el) return;
    el.textContent = text || "";
    el.className = "admin-note" + (kind ? " is-" + kind : "");
  }

  // 패널을 열 때마다 서버에서 오늘·누적 숫자를 다시 받아 온다.
  function loadStats() {
    if (!modal) return;
    const btn = $("#statRefresh", modal);
    const token = adminToken();
    if (!token) {
      $$("[data-stat]", modal).forEach((el) => { el.textContent = "–"; });
      setStatNote("치지직 로그인이 필요해요.", "error");
      return;
    }
    if (btn) btn.disabled = true;
    setStatNote("불러오는 중…");
    fetch(API + "/api/admin/stats", {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
      .then((res) => res.json().then((data) => ({ res: res, data: data })).catch(() => ({ res: res, data: null })))
      .then((out) => {
        if (out.res.status === 401) {
          setStatNote("관리자 로그인이 만료됐어요. 치지직으로 다시 로그인해 주세요.", "error");
          return;
        }
        if (!out.res.ok || !out.data || !out.data.ok) {
          setStatNote("통계를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.", "error");
          return;
        }
        const d = out.data;
        ["todayVisits", "totalVisits", "todayLogins", "totalLogins"].forEach((key) => {
          const el = $('[data-stat="' + key + '"]', modal);
          if (el) el.textContent = fmtCount(d[key]);
        });
        lastStats = {
          date: d.date || "",
          at: Date.now(),
          todayVisits: fmtCount(d.todayVisits),
          totalVisits: fmtCount(d.totalVisits),
          todayLogins: fmtCount(d.todayLogins),
          totalLogins: fmtCount(d.totalLogins),
          errors: fmtCount(d.errors24h)
        };
        setStatNote((d.date ? d.date + " 기준 · " : "") + "누가 왔는지는 저장하지 않아요.");
      })
      .catch(() => {
        setStatNote("연결이 불안정해요. 새로고침을 눌러 주세요.", "error");
      })
      .then(() => {
        if (btn) btn.disabled = false;
      });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise((resolve, reject) => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      ok ? resolve() : reject(new Error("copy_failed"));
    });
  }

  // 지금 보이는 숫자를 그대로 글로 복사한다 — 기준 시각까지 함께.
  function copyStats() {
    if (!lastStats) {
      setStatNote("통계를 먼저 불러와 주세요.", "error");
      loadStats();
      return;
    }
    const k = new Date(lastStats.at + 9 * 3600 * 1000);
    const stamp = k.getUTCFullYear() + "-" + String(k.getUTCMonth() + 1).padStart(2, "0") + "-" + String(k.getUTCDate()).padStart(2, "0") +
      " " + String(k.getUTCHours()).padStart(2, "0") + ":" + String(k.getUTCMinutes()).padStart(2, "0") + " KST";
    const text = "스텔 노트 접속 통계\n" +
      "기준: " + stamp + (lastStats.date ? " (" + lastStats.date + ")" : "") + "\n" +
      "오늘 접속 " + lastStats.todayVisits + " · 누적 접속 " + lastStats.totalVisits + "\n" +
      "오늘 로그인 " + lastStats.todayLogins + " · 누적 로그인 " + lastStats.totalLogins;
    copyText(text)
      .then(() => setStatNote("통계를 글로 복사했어요. 원하는 곳에 붙여 넣으세요.", "ok"))
      .catch(() => setStatNote("복사하지 못했어요. 숫자를 직접 선택해 주세요.", "error"));
  }

  // 숫자를 0으로 되돌린다. 되돌릴 수 없어서 두 번 누르게 한다(누른 채 8초 지나면 풀림).
  function resetStats() {
    if (!modal) return;
    const btn = $("#statReset", modal);
    const token = adminToken();
    if (!token) {
      setStatNote("치지직 로그인이 필요해요.", "error");
      return;
    }
    if (!btn) return;
    if (!btn.hasAttribute("data-armed")) {
      btn.setAttribute("data-armed", "1");
      btn.textContent = "한 번 더 누르면 초기화";
      setStatNote("오늘·누적 접속과 로그인 수를 모두 0으로 되돌릴까요? 한 번 더 눌러 주세요.", "error");
      clearTimeout(resetTimer);
      resetTimer = setTimeout(disarmReset, 8000);
      return;
    }
    disarmReset();
    btn.disabled = true;
    setStatNote("0으로 되돌리는 중…");
    fetch(API + "/api/admin/stats/reset", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
      .then((res) => res.json().then((data) => ({ res: res, data: data })).catch(() => ({ res: res, data: null })))
      .then((out) => {
        if (out.res.status === 401) {
          setStatNote("관리자 로그인이 만료됐어요. 치지직으로 다시 로그인해 주세요.", "error");
          return;
        }
        if (!out.res.ok || !out.data || !out.data.ok) {
          setStatNote("초기화하지 못했어요. 잠시 뒤 다시 시도해 주세요.", "error");
          return;
        }
        setStatNote("통계를 0으로 되돌렸어요.", "ok");
        loadStats();
      })
      .catch(() => setStatNote("연결이 불안정해요. 다시 시도해 주세요.", "error"))
      .then(() => { btn.disabled = false; });
  }

  function disarmReset() {
    if (!modal) return;
    const btn = $("#statReset", modal);
    if (!btn) return;
    btn.removeAttribute("data-armed");
    btn.textContent = "0으로 초기화";
  }

  // 패널을 열 때 KV 에 저장된 원본 값을 받아 온다(예약 대기·만료여도 공지 문구가 보이게).
  function loadAdminConfig() {
    if (!modal) return Promise.resolve(false);
    const token = adminToken();
    if (!token) return Promise.resolve(false);
    return fetch(API + "/api/admin/config", {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
      .then((res) => res.json().then((data) => ({ res: res, data: data })).catch(() => ({ res: res, data: null })))
      .then((out) => {
        if (!out.res.ok || !out.data || !out.data.ok) return false;
        const cfg = out.data.config || {};
        formNotice = {
          enabled: !!cfg.noticeEnabled,
          text: cfg.noticeText || "",
          startAt: cfg.noticeStartAt || "",
          endAt: cfg.noticeEndAt || "",
          link: cfg.noticeLink || "",
          tone: toneOf(cfg.noticeTone)
        };
        formQueue = Array.isArray(cfg.noticeQueue) ? cfg.noticeQueue.map((it) => ({
          id: String(it.id || ""),
          text: String(it.text || ""),
          startAt: it.startAt || "",
          endAt: it.endAt || "",
          link: it.link || "",
          tone: toneOf(it.tone)
        })) : [];
        // 예약 큐를 모르는 예전 서버이면 칸을 감춘다(적어 둔 큐가 조용히 사라지지 않게).
        const queueField = $(".admin-set--queue", modal);
        if (queueField) queueField.hidden = !Array.isArray(cfg.noticeQueue);
        if (typeof cfg.noticeLink === "string") site.noticeLink = cfg.noticeLink;
        if (typeof cfg.noticeTone === "string") site.noticeTone = toneOf(cfg.noticeTone);
        if (Array.isArray(cfg.changeLog)) site.changeLog = cfg.changeLog.slice(0, 3);
        if (typeof cfg.maintenanceEnabled === "boolean") site.maintenanceEnabled = cfg.maintenanceEnabled;
        if (typeof cfg.maintenanceMessage === "string") site.maintenanceMessage = cfg.maintenanceMessage;
        fillNoticeForm();
        fillMaintenanceForm();
        paintQueue();
        renderChangeLog();
        captureBaseline();
        return true;
      })
      .catch(() => false);
  }

  function fillForm() {
    if (!modal) return;
    $$("[data-nav]", modal).forEach((input) => {
      const key = input.getAttribute("data-nav");
      input.value = site.nav[key] || NAV_DEFAULT[key];
      input.placeholder = NAV_DEFAULT[key];
    });
    fillNoticeForm();
    fillMaintenanceForm();
    paintQueue();
    renderChangeLog();
    $("#adminNoticeNotion", modal).checked = site.noticeSource === "notion";
    setNoticeSourceBadge(site.noticeFromNotion ? "notion" : "admin", site.noticeFromNotion ? site.noticeBlockEditedAt : site.noticeUpdatedAt);
    setMsg("");
    captureBaseline();
  }

  // 공지 칸은 KV 에 저장된 원본(formNotice)으로 채운다 — 예약 대기·만료여도 문구가 보인다.
  function fillNoticeForm() {
    if (!modal) return;
    $("#adminNoticeOn", modal).checked = !!formNotice.enabled;
    $("#adminNoticeText", modal).value = formNotice.text || "";
    $("#adminNoticeText", modal).disabled = !formNotice.enabled;
    $("#adminNoticeCount", modal).textContent = String((formNotice.text || "").length);
    $("#adminNoticeStart", modal).value = toKstInput(formNotice.startAt);
    $("#adminNoticeEnd", modal).value = toKstInput(formNotice.endAt);
    $("#adminNoticeLink", modal).value = formNotice.link || "";
    paintNoticeState();
    paintNoticeTone();
    paintNoticePreview();
  }

  // 점검 중 칸 — 서버에 저장된 값 그대로 채운다.
  function fillMaintenanceForm() {
    if (!modal) return;
    const on = $("#adminMaintOn", modal);
    const msg = $("#adminMaintMsg", modal);
    const cnt = $("#adminMaintCount", modal);
    if (on) on.checked = !!site.maintenanceEnabled;
    if (msg) {
      msg.value = site.maintenanceMessage || "";
      msg.disabled = !site.maintenanceEnabled;
    }
    if (cnt) cnt.textContent = String((site.maintenanceMessage || "").length);
  }

  function paintNoticeState() {
    if (!modal) return;
    const badges = $$("[data-notice-state]", modal);
    const whens = $$("[data-notice-when]", modal);
    if (!badges.length && !whens.length) return;
    const st = noticeStateOf(
      $("#adminNoticeOn", modal).checked,
      $("#adminNoticeText", modal).value,
      $("#adminNoticeStart", modal).value,
      $("#adminNoticeEnd", modal).value
    );
    const s = parseFormTime($("#adminNoticeStart", modal).value);
    const e = parseFormTime($("#adminNoticeEnd", modal).value);
    badges.forEach((b) => {
      b.textContent = NOTICE_STATE_TEXT[st] || "";
      b.className = "notice-sched__badge is-" + st;
    });
    whens.forEach((w) => paintNoticeWhen(w, st, s, e));
  }

  // 상태 배지 옆 한 줄 — 예약 대기·게시 중이면 남은 시간을 함께 보여 준다.
  function paintNoticeWhen(when, st, s, e) {
    if (!when) return;
    when.textContent = "";
    const now = Date.now();
    let head = "";
    let left = "";
    if (st === "scheduled" && isFinite(s)) {
      head = kstStampLabel(s) + "부터";
      left = remainPhrase(s - now, "start");
    } else if (st === "expired" && isFinite(e)) {
      head = kstStampLabel(e) + "에 내려감";
    } else if (st === "live" && isFinite(e)) {
      head = kstStampLabel(e) + "에 내려감";
      left = remainPhrase(e - now, "end");
    } else if (st === "live") {
      head = "지금부터 계속";
    }
    when.textContent = head;
    if (!left) return;
    when.appendChild(document.createTextNode(" "));
    const tag = document.createElement("b");
    tag.className = "notice-sched__left";
    tag.textContent = "(" + left + ")";
    when.appendChild(tag);
  }

  function setNoticeSourceBadge(source, updatedAt) {
    if (!modal) return;
    const badge = $("#noticeSrcBadge", modal);
    const time = $("#noticeSrcTime", modal);
    if (badge) {
      const notion = source === "notion";
      badge.textContent = notion ? "노션 콜아웃" : "왕관 패널";
      badge.className = "notice-src__badge" + (notion ? " is-notion" : "");
    }
    if (time) {
      time.textContent = updatedAt ? "마지막 변경 " + String(updatedAt).slice(0, 16).replace("T", " ") : "";
    }
  }

  /* ---------------- 공지 미리보기 · 변경 요약 ---------------- */

  // 실제 사이트 상단 배너와 같은 모양으로 입력 중인 문구를 보여 준다.
  function paintNoticePreview() {
    if (!modal) return;
    const textEl = $("#noticePreviewText", modal);
    if (!textEl) return;
    const tone = toneOf(formNotice.tone || site.noticeTone);
    const box = $("#noticePreview", modal);
    if (box) box.dataset.tone = tone;
    const text = $("#adminNoticeText", modal).value.trim();
    const link = $("#adminNoticeLink", modal).value.trim();
    textEl.textContent = text || "공지 문구를 입력하면 여기에 보여요.";
    textEl.classList.toggle("is-empty", !text);
    const more = $("#noticePreviewMore", modal);
    if (more) more.hidden = !link;
    $("#noticePreview", modal).classList.toggle("notice--link", !!link);
    const when = $("#noticePreviewLink", modal);
    if (when) {
      when.textContent = link
        ? "누르면 " + (link.charAt(0) === "/" ? SITE_BASE + link.slice(1) : link) + " 로 이동해요"
        : "링크를 넣으면 배너를 눌러 이동할 수 있어요";
    }
    const st = noticeStateOf(
      $("#adminNoticeOn", modal).checked,
      $("#adminNoticeText", modal).value,
      $("#adminNoticeStart", modal).value,
      $("#adminNoticeEnd", modal).value
    );
    const badge = $("#noticePreviewState", modal);
    if (badge) {
      badge.textContent = NOTICE_STATE_TEXT[st] || "";
      badge.className = "notice-preview__state is-" + st;
    }
  }

  // 포인트 색 칩 — 저장된 값과 미리보기 색을 함께 맞춘다.
  function paintNoticeTone() {
    if (!modal) return;
    const tone = toneOf(formNotice.tone || site.noticeTone);
    $$("[data-tone]", modal).forEach((b) => {
      if (b.parentNode !== $(".notice-tone", modal)) return;
      const on = b.getAttribute("data-tone") === tone;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    const box = $("#noticePreview", modal);
    if (box) box.dataset.tone = tone;
  }

  // 지금 양식의 값 — 저장 전 변경 요약과 비교하는 데 쓴다.
  function formState() {
    const nav = {};
    if (modal) {
      $$("[data-nav]", modal).forEach((input) => {
        nav[input.getAttribute("data-nav")] = input.value.trim();
      });
    }
    return {
      nav: nav,
      noticeEnabled: !!(modal && $("#adminNoticeOn", modal).checked),
      noticeText: modal ? $("#adminNoticeText", modal).value.trim() : "",
      noticeLink: modal ? $("#adminNoticeLink", modal).value.trim() : "",
      noticeTone: toneOf(formNotice.tone || site.noticeTone),
      noticeSource: modal && $("#adminNoticeNotion", modal).checked ? "notion" : "admin",
      noticeStart: modal ? $("#adminNoticeStart", modal).value : "",
      noticeEnd: modal ? $("#adminNoticeEnd", modal).value : "",
      noticeQueue: queueSig(formQueue),
      maintOn: !!(modal && $("#adminMaintOn", modal).checked),
      maintMsg: modal ? $("#adminMaintMsg", modal).value.trim() : ""
    };
  }

  function captureBaseline() {
    formBaseline = formState();
    refreshChangeSummary();
  }

  function refreshChangeSummary() {
    if (!modal) return;
    const el = $("#adminChangeSummary", modal);
    if (!el) return;
    if (!formBaseline) { el.textContent = ""; el.className = "admin-summary"; return; }
    const now = formState();
    const base = formBaseline;
    const diff = [];
    NAV_ORDER.concat(["records"]).forEach((k) => {
      if ((now.nav[k] || "") !== ((base.nav || {})[k] || "")) {
        diff.push(k === "records" ? "기록 페이지 이름" : (NAV_FIELD[k].label || k).replace(/ 칸$/, "") + " 이름");
      }
    });
    if (now.noticeEnabled !== base.noticeEnabled) diff.push("공지 표시");
    if (now.noticeText !== base.noticeText) diff.push("한 줄 공지");
    if (now.noticeLink !== base.noticeLink) diff.push("공지 링크");
    if (now.noticeTone !== base.noticeTone) diff.push("공지 포인트 색");
    if (now.noticeSource !== base.noticeSource) diff.push("공지 출처");
    if (now.noticeStart !== base.noticeStart || now.noticeEnd !== base.noticeEnd) diff.push("공지 기간");
    if (now.noticeQueue !== base.noticeQueue) {
      const before = JSON.parse(base.noticeQueue || "[]");
      const after = JSON.parse(now.noticeQueue || "[]");
      const added = after.length - before.length;
      diff.push("공지 예약 큐" + (added > 0 ? " +" + added : added < 0 ? " " + added : " 문구·시각"));
    }
    if (now.maintOn !== base.maintOn) diff.push("점검 중");
    if (now.maintMsg !== base.maintMsg) diff.push("점검 문구");
    if (!diff.length) {
      el.textContent = "변경 없음";
      el.className = "admin-summary";
      return;
    }
    el.textContent = "변경됨: " + diff.join(" · ");
    el.className = "admin-summary is-changed";
  }

  // 최근 변경 3줄 — 저장할 때마다 서버가 남긴 기록.
  function changeTime(at) {
    const t = Date.parse(at || "");
    if (!isFinite(t)) return String(at || "").slice(5, 16).replace("T", " ");
    const k = new Date(t + 9 * 3600 * 1000);
    return String(k.getUTCMonth() + 1).padStart(2, "0") + "." + String(k.getUTCDate()).padStart(2, "0") +
      " " + String(k.getUTCHours()).padStart(2, "0") + ":" + String(k.getUTCMinutes()).padStart(2, "0");
  }

  function renderChangeLog() {
    if (!modal) return;
    const ul = $("#recentChanges", modal);
    if (!ul) return;
    const rows = (site.changeLog || []).filter((r) => r && r.summary);
    if (!rows.length) {
      ul.innerHTML = '<li class="is-empty">아직 기록이 없어요.</li>';
      return;
    }
    ul.innerHTML = rows.map((r) =>
      '<li><time>' + escapeText(changeTime(r.at)) + "</time><span>" + escapeText(r.summary) + "</span></li>"
    ).join("");
  }

  /* ---------------- 관리자 로그인 남은 기간 ------------- */

  function tokenExpiry(token) {
    try {
      const part = String(token || "").split(".")[0];
      if (!part) return NaN;
      const s = part.replace(/-/g, "+").replace(/_/g, "/");
      const json = JSON.parse(atob(s + "===".slice((s.length + 3) % 4)));
      return json && typeof json.exp === "number" ? json.exp * 1000 : NaN;
    } catch (e) {
      return NaN;
    }
  }

  function renderSession() {
    if (!modal) return;
    const el = $("#adminSession", modal);
    if (!el) return;
    const token = adminToken();
    const until = tokenExpiry(token);
    if (!token) { el.textContent = "관리자 로그인 남은 기간: 치지직 로그인이 필요해요."; return; }
    if (!isFinite(until)) { el.textContent = "관리자 로그인 남은 기간: 이 기기에서는 알 수 없어요."; return; }
    const left = until - Date.now();
    if (left <= 0) { el.textContent = "관리자 로그인 남은 기간: 만료됨 — 치지직으로 다시 로그인해 주세요."; return; }
    const days = Math.floor(left / 86400000);
    const hours = Math.floor((left % 86400000) / 3600000);
    const mins = Math.floor((left % 3600000) / 60000);
    const span = days > 0 ? days + "일 " + hours + "시간" : hours > 0 ? hours + "시간 " + mins + "분" : Math.max(1, mins) + "분";
    const k = new Date(until + 9 * 3600 * 1000);
    const stamp = k.getUTCFullYear() + "." + String(k.getUTCMonth() + 1).padStart(2, "0") + "." + String(k.getUTCDate()).padStart(2, "0") +
      " " + String(k.getUTCHours()).padStart(2, "0") + ":" + String(k.getUTCMinutes()).padStart(2, "0");
    el.textContent = "관리자 로그인 남은 기간: 약 " + span + " (" + stamp + "까지)";
  }

  // 노션 가이드의 '📢 사이트 공지' 콜아웃을 지금 읽어 온다. 읽은 문구는 아래 입력칸에 바로 넣어 준다.
  function pullNotionNotice() {
    const token = adminToken();
    if (!token) { setMsg("치지직 로그인이 필요해요.", "error"); return; }
    const btn = $("#adminNoticePull", modal);
    if (btn) btn.disabled = true;
    setMsg("노션에서 공지를 읽는 중…");
    fetch(API + "/api/admin/notice-pull", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
      .then((res) => res.json().then((data) => ({ res: res, data: data })).catch(() => ({ res: res, data: null })))
      .then((out) => {
        if (out.res.status === 401) {
          setMsg("관리자 로그인이 만료됐어요. 치지직으로 다시 로그인해 주세요.", "error");
          return;
        }
        const d = out.data || {};
        if (!out.res.ok || !d.ok) {
          setMsg("노션을 읽지 못했어요." + (d.error ? " (" + d.error + ")" : " 가이드 페이지가 통합에 연결되어 있는지 확인해 주세요."), "error");
          return;
        }
        if (!d.found) {
          setMsg("‘📢 사이트 공지’ 콜아웃을 찾지 못했어요. 가이드 맨 위에 ‘📢 사이트 공지: (문구)’ 형식으로 한 줄 넣어 주세요.", "error");
          return;
        }
        $("#adminNoticeText", modal).value = d.text || "";
        $("#adminNoticeCount", modal).textContent = String((d.text || "").length);
        $("#adminNoticeOn", modal).checked = true;
        $("#adminNoticeText", modal).disabled = false;
        $("#adminNoticeNotion", modal).checked = true;
        setNoticeSourceBadge("notion", d.blockEditedAt || d.pageEditedAt || d.fetchedAt || "");
        paintNoticeState();
        setMsg("노션 공지를 가져왔어요. 저장을 누르면 이 문구로 적용돼요.", "ok");
      })
      .catch(() => setMsg("연결이 불안정해요. 다시 시도해 주세요.", "error"))
      .then(() => { if (btn) btn.disabled = false; });
  }

  /* ---------------- 시스템 상태 ---------------- */

  function sysBadge(kind, text) {
    return '<span class="sysbadge' + (kind ? " is-" + kind : "") + '">' + text + "</span>";
  }

  function agoText(mins) {
    if (mins === null || mins === undefined || !isFinite(mins)) return "기록 없음";
    if (mins < 1) return "방금";
    if (mins < 60) return mins + "분 전";
    const h = Math.floor(mins / 60);
    if (h < 24) return h + "시간 " + (mins % 60) + "분 전";
    return Math.floor(h / 24) + "일 전";
  }

  function runBadge(run) {
    if (!run) return sysBadge("off", "기록 없음");
    if (run.status !== "completed") return sysBadge("wait", run.status === "in_progress" ? "진행 중" : "대기");
    if (run.conclusion === "success") return sysBadge("ok", "성공");
    if (run.conclusion === "cancelled") return sysBadge("wait", "취소");
    return sysBadge("off", "실패");
  }

  // 최근 24시간 오류 건수 — 시스템 상태 맨 위에 한 줄로 보여 준다(0건 포함).
  function loadErrorRow(token) {
    fetch(API + "/api/admin/status", {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (!modal || !d || !d.ok) return;
        const grid = $("#sysGrid", modal);
        if (!grid) return;
        const e = d.errors || {};
        const n = Number(e.last24h) || 0;
        const last = e.lastAt
          ? agoText(Math.max(0, Math.round((Date.now() - Date.parse(e.lastAt)) / 60000)))
          : "없음";
        const row = document.createElement("div");
        row.className = "sysrow sysrow--errors";
        row.innerHTML =
          '<span class="sysrow__name">최근 오류<small>' +
            escapeText("최근 24시간 · 마지막 " + last) +
          "</small></span>" +
          (n === 0 ? sysBadge("ok", "0건") : sysBadge("off", n + "건"));
        const old = $(".sysrow--errors", grid);
        if (old) old.remove();
        grid.insertBefore(row, grid.firstChild);
      })
      .catch(() => {});
  }

  function loadSystemStatus() {
    if (!modal) return;
    const token = adminToken();
    const grid = $("#sysGrid", modal);
    const note = $("#sysNote", modal);
    const btn = $("#sysRefresh", modal);
    if (!token) { if (grid) grid.innerHTML = ""; if (note) note.textContent = "치지직 로그인이 필요해요."; return; }
    if (btn) btn.disabled = true;
    if (note) note.textContent = "상태를 확인하는 중…";
    fetch(API + "/api/admin/system-status", {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
      .then((res) => res.json().then((data) => ({ res: res, data: data })).catch(() => ({ res: res, data: null })))
      .then((out) => {
        if (out.res.status === 401) {
          if (note) note.textContent = "관리자 로그인이 만료됐어요. 치지직으로 다시 로그인해 주세요.";
          return;
        }
        const d = out.data || {};
        if (!out.res.ok || !d.ok && !(d.actions || []).length) {
          if (note) note.textContent = "상태를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.";
          loadErrorRow(token);
          return;
        }
        const rows = [];
        const cron = d.cron || {};
        rows.push(
          '<div class="sysrow"><span class="sysrow__name">' + escapeText(cron.name || "일정 캘린더 크론") +
            "<small>" + escapeText(cron.lastRunAt ? "마지막 실행 " + agoText(cron.minutesAgo) : "실행 기록 없음") + "</small></span>" +
            (cron.state === "ok" ? sysBadge("ok", "정상") : cron.state === "late" ? sysBadge("late", "지연") : sysBadge("wait", "모름")) +
          "</div>"
        );
        (d.actions || []).forEach((a) => {
          const run = a.run || null;
          rows.push(
            '<div class="sysrow"><span class="sysrow__name">' + escapeText(a.label || a.repo) +
              "<small>" + escapeText(a.repo + (run ? " · " + agoText(run.minutesAgo) : " · 기록 없음")) + "</small></span>" +
              runBadge(run) +
            "</div>"
          );
        });
        const w = d.worker || {};
        const link = (on, label) => '<div class="sysrow"><span class="sysrow__name">' + label + "</span>" + (on ? sysBadge("ok", "연결됨") : sysBadge("off", "미설정")) + "</div>";
        rows.push(link(w.kv, "KV 저장소"));
        rows.push(link(w.stats, "접속 통계(DO)"));
        rows.push(link(w.discord, "디스코드 웹훅"));
        rows.push(link(w.notion, "노션 토큰"));
        const nt = d.notice || {};
        if (nt.error) {
          rows.push('<div class="sysrow"><span class="sysrow__name">노션 공지 읽기<small>' + escapeText(nt.error) + "</small></span>" + sysBadge("off", "실패") + "</div>");
        } else if (nt.ok) {
          rows.push('<div class="sysrow"><span class="sysrow__name">노션 공지 읽기<small>' + (nt.found ? "📢 콜아웃 찾음" : "‘📢 사이트 공지’ 콜아웃 없음") + "</small></span>" + (nt.found ? sysBadge("ok", "정상") : sysBadge("wait", "없음")) + "</div>");
        }
        const ns = d.notionSync;
        if (ns) {
          const when = ns.at ? String(ns.at).slice(5, 16).replace("T", " ") : "";
          rows.push(
            '<div class="sysrow"><span class="sysrow__name">노션 가이드 동기화<small>' +
              escapeText((ns.guideError ? ns.guideError : (ns.guide ? "방금 맞춤" : "맞출 것 없음")) + (when ? " · " + when : "")) +
            "</small></span>" +
            (ns.guideError ? sysBadge("off", "실패") : sysBadge("ok", "정상")) +
            "</div>"
          );
        }
        rows.push(link(w.githubHook, "GitHub 웹훅 비밀"));
        if (grid) grid.innerHTML = rows.join("");
        // 목록을 새로 그린 뒤 맨 위에 오류 줄을 다시 붙인다(먼저 붙이면 덮어써진다).
        loadErrorRow(token);
        if (note) note.textContent = "Worker v" + (w.version || "?") + " · " + (d.cached ? "2분 캐시" : "방금 확인") + (d.checkedAt ? " · " + String(d.checkedAt).slice(11, 16) + " KST" : "");
      })
      .catch(() => { if (note) note.textContent = "연결이 불안정해요. 새로고침을 눌러 주세요."; })
      .then(() => { if (btn) btn.disabled = false; });
  }

  function testWebhook() {
    const token = adminToken();
    if (!token) { setMsg("치지직 로그인이 필요해요.", "error"); return; }
    const btn = $("#sysWebhook", modal);
    if (btn) btn.disabled = true;
    setMsg("디스코드로 시험 알림을 보내는 중…");
    fetch(API + "/api/admin/test-webhook", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
      .then((res) => res.json().then((data) => ({ res: res, data: data })).catch(() => ({ res: res, data: null })))
      .then((out) => {
        if (out.res.ok && out.data && out.data.ok) setMsg("디스코드로 시험 알림을 보냈어요. 채널을 확인해 보세요.", "ok");
        else if (out.data && out.data.error === "no_webhook") setMsg("디스코드 웹훅이 설정되지 않았어요.", "error");
        else setMsg("시험 알림을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.", "error");
      })
      .catch(() => setMsg("연결이 불안정해요. 다시 시도해 주세요.", "error"))
      .then(() => { if (btn) btn.disabled = false; });
  }

  function escapeText(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function setMsg(text, kind) {
    if (!modal) return;
    const el = $("#adminMsg", modal);
    el.textContent = text || "";
    el.className = "admin-msg" + (kind ? " is-" + kind : "");
  }

  function setBusy(busy) {
    if (!modal) return;
    $$("button, input, textarea", modal).forEach((el) => {
      el.disabled = busy || (el.id === "adminNoticeText" && !site.noticeEnabled);
    });
    if (!busy) {
      $("#adminNoticeText", modal).disabled = !site.noticeEnabled;
    }
  }

  function openPanel() {
    if (!modal) buildPanel();
    fillForm();
    loadAdminConfig();
    loadStats();
    loadSystemStatus();
    renderSession();
    modal.hidden = false;
    document.body.classList.add("admin-open");
    startStateTimer();
    if (adminBtn) adminBtn.setAttribute("aria-expanded", "true");
    const first = $("[data-nav]", modal);
    setTimeout(() => { try { first.focus(); first.select(); } catch (e) {} }, 30);
  }

  // 패널을 열어 둔 동안에도 남은 시간이 줄어들도록 30초마다 다시 칠한다.
  function startStateTimer() {
    clearInterval(stateTimer);
    stateTimer = setInterval(() => {
      if (!modal || modal.hidden) return;
      paintNoticeState();
      paintNoticePreview();
      paintQueue();
      paintQueueEditor();
    }, 30000);
  }

  function closePanel() {
    if (!modal || modal.hidden) return;
    clearInterval(stateTimer);
    modal.hidden = true;
    document.body.classList.remove("admin-open");
    if (adminBtn) {
      adminBtn.setAttribute("aria-expanded", "false");
      adminBtn.focus();
    }
  }

  /* ---------------- 모든 기기 관리자 로그아웃 ----------------
     서버가 지금까지의 관리자 토큰을 전부 무효로 만든다(이 기기 토큰 포함). */

  function revokeAll() {
    const token = adminToken();
    if (!token) { setMsg("치지직 로그인이 필요해요.", "error"); return; }
    setBusy(true);
    setMsg("모든 기기에서 로그아웃하는 중…");
    fetch(API + "/api/admin/revoke-all", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
      .then((res) => res.json().then((data) => ({ res: res, data: data })).catch(() => ({ res: res, data: null })))
      .then((out) => {
        if (out.res.status === 401) {
          clearVerified();
          setBusy(false);
          setMsg("관리자 로그인이 이미 만료됐거나 무효예요.", "error");
          setTimeout(() => setAdmin(false), 1400);
          return;
        }
        if (!out.res.ok || !out.data || !out.data.ok) {
          setBusy(false);
          setMsg("로그아웃하지 못했어요. 잠시 뒤 다시 시도해 주세요.", "error");
          return;
        }
        setBusy(false);
        setMsg("모든 기기에서 관리자 로그아웃했어요. 다시 쓰려면 치지직 로그인이 필요해요.", "ok");
        // 이 기기 세션도 정리해 상단에 "치지직 로그인"이 다시 나오게 한다.
        // (관리자 권한을 다시 얻으려면 로그인을 새로 해야 한다)
        setTimeout(() => {
          clearVerified();
          setAdmin(false);
          if (window.STELNOTE && typeof window.STELNOTE.relogin === "function") {
            window.STELNOTE.relogin("모든 기기에서 관리자 로그아웃했어요. 다시 쓰려면 로그인해 주세요.");
          }
        }, 1200);
      })
      .catch(() => {
        setBusy(false);
        setMsg("연결이 불안정해요. 다시 시도해 주세요.", "error");
      });
  }

  function saveConfig(body) {
    const token = adminToken();
    if (!token) { setMsg("치지직 로그인이 필요해요.", "error"); return; }
    setBusy(true);
    setMsg("저장하는 중…");
    fetch(API + "/api/admin/config", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify(body),
    })
      .then((res) => res.json().then((data) => ({ res: res, data: data })).catch(() => ({ res: res, data: null })))
      .then((out) => {
        if (out.res.status === 401) {
          setMsg("관리자 로그인이 만료됐어요. 치지직으로 다시 로그인해 주세요.", "error");
          clearVerified();
          setBusy(false);
          setAdmin(false);
          return;
        }
        if (!out.res.ok || !out.data || !out.data.ok) {
          setMsg("저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.", "error");
          setBusy(false);
          return;
        }
        applySite(out.data.config);
        const saved = out.data.config || {};
        formNotice = {
          enabled: !!saved.noticeEnabled,
          text: saved.noticeText || "",
          startAt: saved.noticeStartAt || "",
          endAt: saved.noticeEndAt || "",
          link: saved.noticeLink || "",
          tone: toneOf(saved.noticeTone)
        };
        formQueue = Array.isArray(saved.noticeQueue) ? saved.noticeQueue.map((it) => ({
          id: String(it.id || ""),
          text: String(it.text || ""),
          startAt: it.startAt || "",
          endAt: it.endAt || "",
          link: it.link || "",
          tone: toneOf(it.tone)
        })) : formQueue;
        closeQueueEditor();
        fillForm();
        captureBaseline();
        setBusy(false);
        setMsg(body && body.reset === true ? "전체 기본값으로 되돌렸어요." : "저장했어요.", "ok");
        // 저장 응답의 공지(예약 큐 반영)로 배너를 바로 그리고, 공개 설정으로 한 번 더 맞춘다.
        if (out.data.noticeView) applyNoticeView(out.data.noticeView);
        else loadSite().then(scheduleNoticeTick);
      })
      .catch(() => {
        setBusy(false);
        setMsg("연결이 불안정해요. 다시 시도해 주세요.", "error");
      });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closePanel();
  });

  /* ---------------- 시작 ---------------- */

  loadSite().then(scheduleNoticeTick);
  document.addEventListener("stelnote:auth", checkAdmin);
  // 뒤로 가기·탭 복귀·다른 탭에서의 로그인 변경에도 관리자 상태를 다시 맞춘다.
  window.addEventListener("pageshow", checkAdmin);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkAdmin(); });
  window.addEventListener("storage", (e) => { if (e.key === "stelnote_admin_token") checkAdmin(); });
  checkAdmin();

  window.STELNOTE = window.STELNOTE || {};
  window.STELNOTE.reloadSiteConfig = loadSite;
  window.STELNOTE.refreshAdmin = checkAdmin;
})();
