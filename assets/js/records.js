/* 스텔 노트 (StelNote) — records.js
   내 스텔라이브 기록: 치지직 로그인 계정으로 15명(활동 14명 + 강지)의
   팔로우 시작일·D+일수, 구독 개월·티어를 한 번에 불러와 보여 준다. */
(function () {
  "use strict";

  const $ = (sel) => document.querySelector(sel);
  const DATA = window.PORTAL_DATA || {};
  const API = "https://stelnote-auth.stelnote.workers.dev/api/follow-status/all";

  const el = {
    bar: $("#recBar"),
    nick: $("#recNick"),
    stamp: $("#recStamp"),
    refresh: $("#recRefresh"),
    summary: $("#recSummary"),
    followNum: $("#recFollowNum"),
    subNum: $("#recSubNum"),
    longNum: $("#recLongNum"),
    longName: $("#recLongName"),
    toolbar: $("#recToolbar"),
    count: $("#recCount"),
    sort: $("#recSort"),
    grid: $("#recGrid"),
    loading: $("#recLoading"),
    guest: $("#recGuest"),
    error: $("#recError"),
    retry: $("#recRetry"),
    login: $("#recLogin"),
  };

  const FOUNDER_FALLBACK = {
    id: "gangji",
    name: "강지",
    gen: "설립자",
    unit: "스텔라이브",
    color: "#8182b8",
    img: "assets/img/members/gangji.webp",
    emoji: "🥔",
    chzzk: "https://chzzk.naver.com/b5ed5db484d04faf4d150aedd362f34b",
  };

  function memberList() {
    const list = Array.isArray(DATA.members) ? DATA.members.slice() : [];
    list.push(DATA.founder || FOUNDER_FALLBACK);
    return list;
  }

  function escapeHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  const num = (n) => Number(n || 0).toLocaleString("ko-KR");
  const fmtDate = (d) => String(d || "").replace(/-/g, ".");

  /* ---------------- 팔로우 기념일 ----------------
     팔로우한 날부터 오늘까지 일수(KST)로 100일 단위·1주년(365일)·2주년(730일)… 중
     가장 가까운 다가오는 기념일을 계산한다. 오늘이 기념일이면 축하 문구를 보여 준다. */
  const annivLabel = (n) => (n >= 365 && n % 365 === 0 ? n / 365 + "주년" : num(n) + "일");

  function followAnniv(following) {
    if (!following) return null;
    const raw = following.days;
    const days = typeof raw === "number" && isFinite(raw) ? Math.max(0, Math.floor(raw)) : null;
    if (days === null) return null;
    const base = Math.max(days, 1);
    const next = Math.min(Math.ceil(base / 100) * 100, Math.ceil(base / 365) * 365);
    const label = annivLabel(next);
    if (next === days) return { label: label, text: "🎉 오늘 팔로우 " + label + "!", today: true };
    return { label: label, text: "다음 기념일 · " + label + "까지 D-" + num(next - days), today: false };
  }

  function chzzkUser() {
    const api = window.STELNOTE;
    try { return api && typeof api.getUser === "function" ? api.getUser() : null; } catch (e) { return null; }
  }

  let rows = [];      // [{ member, result }]
  let loadedAt = "";

  // 세션에 붙은 인증 머리말(서버가 토큰의 주인으로만 조회한다)
  function authHeaders() {
    const api = window.STELNOTE;
    try { return api && typeof api.authHeaders === "function" ? api.authHeaders() : {}; } catch (e) { return {}; }
  }

  // 인증이 통하지 않으면(구버전 세션·만료) 세션을 정리하고 다시 로그인하도록 안내한다.
  function needRelogin() {
    const api = window.STELNOTE;
    show("guest");
    if (api && typeof api.relogin === "function") api.relogin("보안 업데이트로 다시 로그인해 주세요.");
  }

  function show(which) {
    if (el.bar) el.bar.hidden = which !== "ready";
    if (el.summary) el.summary.hidden = which !== "ready";
    if (el.toolbar) el.toolbar.hidden = which !== "ready";
    if (el.grid) el.grid.hidden = which !== "ready";
    if (el.loading) el.loading.hidden = which !== "loading";
    if (el.guest) el.guest.hidden = which !== "guest";
    if (el.error) el.error.hidden = which !== "error";
  }

  function renderSummary() {
    const followed = rows.filter((x) => x.result && x.result.following);
    const subs = rows.filter((x) => x.result && x.result.subscription);
    const longest = followed.reduce((best, cur) => {
      const d = Number((cur.result.following || {}).days || -1);
      return !best || d > Number((best.result.following || {}).days || -1) ? cur : best;
    }, null);

    if (el.followNum) el.followNum.innerHTML = num(followed.length) + "<small>명</small>";
    if (el.subNum) el.subNum.innerHTML = num(subs.length) + "<small>명</small>";
    if (longest) {
      const f = longest.result.following;
      if (el.longNum) el.longNum.textContent = "D+" + num(f.days);
      if (el.longName) el.longName.textContent = longest.member.name;
    } else {
      if (el.longNum) el.longNum.textContent = "-";
      if (el.longName) el.longName.textContent = "아직 팔로우한 멤버가 없어요";
    }
    if (el.count) {
      el.count.innerHTML =
        "팔로우 <b>" + num(followed.length) + "</b>명 · 구독 <b>" + num(subs.length) +
        "</b>명 <span class=\"rec-count__dim\">/ 전체 " + rows.length + "명</span>";
    }
    if (el.stamp && loadedAt) {
      const t = String(loadedAt).slice(0, 16).replace("T", " ");
      el.stamp.textContent = t.replace(/-/g, ".") + " 기준";
    }
  }

  function cardHtml(row) {
    const m = row.member;
    const r = row.result;
    const color = m.color || "#ad97f3";
    const avatar = m.img
      ? '<img src="' + escapeHtml(m.img) + '" alt="" loading="lazy" decoding="async">'
      : '<span aria-hidden="true">' + escapeHtml(m.emoji || "✦") + "</span>";

    let followCell;
    let subCell;
    let off = false;

    if (!r) {
      followCell = "지금은 불러오지 못했어요";
      subCell = "-";
      off = true;
    } else {
      const f = r.following;
      followCell = f
        ? escapeHtml(fmtDate(f.date)) + "부터 <b class=\"rec-card__dday\">D+" + num(f.days) + "</b>"
        : "아직 팔로우하지 않았어요";
      if (!f) off = true;
      const s = r.subscription;
      subCell = s
        ? "<b>" + num(s.months) + "개월</b>" + (s.tierName ? " · " + escapeHtml(s.tierName) : s.tier ? " · 티어 " + escapeHtml(s.tier) : "")
        : "구독 중이 아니에요";
    }

    const gen = [m.gen, m.unit && m.unit !== "스텔라이브" ? m.unit : ""].filter(Boolean).join(" · ");
    const url = m.chzzk || ("https://chzzk.naver.com/" + (m.id || ""));
    const anniv = r ? followAnniv(r.following) : null;

    return (
      '<article class="rec-card' + (off ? " is-off" : "") + '" style="--c:' + escapeHtml(color) + '">' +
        '<div class="rec-card__avatar">' + avatar + "</div>" +
        '<div class="rec-card__main">' +
          '<p class="rec-card__name">' + escapeHtml(m.name) +
            (gen ? '<span class="rec-card__gen">' + escapeHtml(gen) + "</span>" : "") +
          "</p>" +
          '<p class="rec-card__row"><span class="rec-card__label">팔로우</span>' +
            '<span class="rec-card__val">' + followCell + "</span></p>" +
          '<p class="rec-card__row"><span class="rec-card__label">구독</span>' +
            '<span class="rec-card__val">' + subCell + "</span></p>" +
          (anniv ? '<p class="rec-card__anniv"' + (anniv.today ? ' data-today="1"' : "") + ">" + escapeHtml(anniv.text) + "</p>" : "") +
        "</div>" +
        '<a class="rec-card__go" href="' + escapeHtml(url) + '" target="_blank" rel="noopener" ' +
          'aria-label="' + escapeHtml(m.name) + ' 치지직 채널">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>' +
        "</a>" +
      "</article>"
    );
  }

  function sortRows(mode) {
    const list = rows.slice();
    const order = new Map(memberList().map((m, i) => [m.id, i]));
    const daysOf = (x) => (x.result && x.result.following && typeof x.result.following.days === "number" ? x.result.following.days : null);
    const monthsOf = (x) => (x.result && x.result.subscription ? Number(x.result.subscription.months || 0) : 0);

    list.sort((a, b) => {
      const da = daysOf(a), db = daysOf(b);
      if (mode === "longest" || mode === "recent") {
        if (da === null && db === null) return order.get(a.member.id) - order.get(b.member.id);
        if (da === null) return 1;
        if (db === null) return -1;
        return mode === "longest" ? db - da : da - db;
      }
      if (mode === "sub") {
        const ma = monthsOf(a), mb = monthsOf(b);
        if (ma !== mb) return mb - ma;
        if ((da === null) !== (db === null)) return da === null ? 1 : -1;
        return order.get(a.member.id) - order.get(b.member.id);
      }
      return order.get(a.member.id) - order.get(b.member.id);
    });
    return list;
  }

  function renderGrid() {
    if (!el.grid) return;
    const mode = el.sort ? el.sort.value : "longest";
    el.grid.innerHTML = sortRows(mode).map(cardHtml).join("");
  }

  function paint(payload) {
    const byId = new Map();
    (payload && Array.isArray(payload.results) ? payload.results : []).forEach((r) => {
      if (r && r.memberId) byId.set(r.memberId, r.ok ? r : null);
    });
    rows = memberList().map((m) => {
      const r = byId.get(m.id);
      return { member: m, result: r || null };
    });
    loadedAt = (payload && payload.checkedAt) || "";

    const user = chzzkUser();
    if (el.nick) el.nick.textContent = (user && user.nickname) || (payload && payload.nickname) || "치지직 사용자";

    if (rows.every((x) => !x.result)) { show("error"); return; }
    renderSummary();
    renderGrid();
    show("ready");
  }

  let loading = false;
  function load(force) {
    const user = chzzkUser();
    if (!user || !user.channelId) { show("guest"); return; }
    if (loading) return;
    loading = true;
    show("loading");
    const url = API + (force ? "?fresh=1&_=" + Date.now() : "");
    fetch(url, { cache: "no-store", headers: authHeaders() })
      .then((res) => res.json().then((body) => ({ ok: res.ok, status: res.status, body })).catch(() => ({ ok: false, status: res.status, body: null })))
      .then((r) => {
        if (r.status === 401) { needRelogin(); return; }
        if (!r.ok || !r.body || !r.body.ok || !Array.isArray(r.body.results)) { show("error"); return; }
        paint(r.body);
      })
      .catch(() => show("error"))
      .then(() => { loading = false; });
  }

  if (el.sort) el.sort.addEventListener("change", renderGrid);
  if (el.refresh) el.refresh.addEventListener("click", () => load(true));
  if (el.retry) el.retry.addEventListener("click", () => load(true));

  (function setLoginHref() {
    const api = window.STELNOTE;
    if (!el.login || !api || typeof api.loginHref !== "function") return;
    try { el.login.href = api.loginHref(); } catch (e) {}
  })();

  document.addEventListener("stelnote:auth", () => load(true));

  // 로그인 콜백(코드 교환)이 끝난 뒤에 첫 조회를 시작한다.
  const ready = window.STELNOTE && window.STELNOTE.authReady;
  if (ready && typeof ready.then === "function") ready.then(() => load(false));
  else load(false);
})();
