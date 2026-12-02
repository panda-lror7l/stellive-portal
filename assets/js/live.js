/* =========================================================
   STELNOTE (스텔 노트) — live.js
   라이브 페이지: 치지직 생방송 상태 + 확정 방송 일정
   상태는 chrome.js 의 loadLive() 가 stelnote-auth Worker(/live)에서 받아 옵니다.
   ========================================================= */
(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const grid = $("#liveGrid");
  const empty = $("#liveEmpty");
  const count = $("#onAirCount");
  const stamp = $("#liveStamp");
  const errBox = $("#liveError");
  const btn = $("#liveRefresh");
  const schedWrap = $("#schedWrap");

  const STAR =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.6l2.3 6.6 6.6 2.3-6.6 2.3L12 20.4l-2.3-6.6L3.1 11.5l6.6-2.3z"/></svg>';
  const EYE =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const GO =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M9 7h8v8"/></svg>';
  const REFRESH =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/></svg>';

  const pad = (n) => String(n).padStart(2, "0");
  const esc = (v) =>
    String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtViewers = (n) => (Number(n) || 0).toLocaleString("ko-KR");

  /* ---------------- KST 날짜 도우미 ---------------- */
  function kstToday(offsetDays) {
    const d = new Date(Date.now() + (offsetDays || 0) * 86400000);
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit"
      }).formatToParts(d);
      const get = (t) => parts.find((p) => p.type === t).value;
      return get("year") + "-" + get("month") + "-" + get("day");
    } catch (e) {
      const k = new Date(d.getTime() + 9 * 3600000);
      return k.getUTCFullYear() + "-" + pad(k.getUTCMonth() + 1) + "-" + pad(k.getUTCDate());
    }
  }

  function longDay(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 3, 0, 0)); // KST 정오 무렵
    const wd = ["일", "월", "화", "수", "목", "금", "토"][dt.getUTCDay()];
    return m + "월 " + d + "일 (" + wd + ")";
  }

  function dayLabel(dateStr) {
    if (dateStr === kstToday(0)) return "오늘";
    if (dateStr === kstToday(1)) return "내일";
    return "예정";
  }

  const timeStr = (iso) => (iso && iso.length >= 16 ? iso.slice(11, 16) : "");

  /* ---------------- 지금 생방송 ---------------- */
  function renderLive(live) {
    const n = live.length;
    if (count) {
      count.dataset.onair = String(n);
      count.innerHTML =
        '<span class="live-dot" aria-hidden="true"></span>' +
        "ON AIR <strong>" + n + "</strong>명";
    }

    if (!n) {
      grid.innerHTML = "";
      grid.hidden = true;
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    grid.hidden = false;
    grid.innerHTML = live.map((row) => {
      const color = /^#[0-9a-f]{3,8}$/i.test(row.color || "") ? row.color : "#ad97f3";
      const who = row.name + (row.gen ? " · " + row.gen + (row.unit && row.gen !== "설립자" ? " " + row.unit : "") : "");
      return (
        '<article class="livecard" style="--c:' + color + '">' +
          '<div class="livecard__thumb">' +
            (row.img
              ? '<img src="' + esc(row.img) + '" alt="" width="480" height="480" loading="lazy" decoding="async">'
              : '<span class="livecard__star">' + STAR + "</span>") +
            '<span class="livecard__tag"><span class="dot" aria-hidden="true"></span>ON AIR</span>' +
            '<span class="livecard__viewers" title="시청자 수">' + EYE + fmtViewers(row.viewers) + "</span>" +
          "</div>" +
          '<div class="livecard__body">' +
            '<p class="livecard__who"><i aria-hidden="true"></i>' + esc(who) + "</p>" +
            '<p class="livecard__title">' + esc(row.title) + "</p>" +
            (row.category ? '<p class="livecard__cat">' + esc(row.category) + "</p>" : "") +
            '<div class="livecard__actions">' +
              '<a class="livecard__btn" href="' + esc(row.url || "https://chzzk.naver.com/") + '" target="_blank" rel="noopener">' +
                "치지직에서 보기 " + GO + "</a>" +
            "</div>" +
          "</div>" +
        "</article>"
      );
    }).join("");
    bindThumbs();
  }

  // 사진이 안 뜨면 별 아이콘으로 대체
  function bindThumbs() {
    $$(".livecard__thumb img").forEach((img) => {
      img.addEventListener("error", () => {
        const wrap = img.parentNode;
        img.remove();
        if (wrap && !$(".livecard__star", wrap)) {
          const star = document.createElement("span");
          star.className = "livecard__star";
          star.innerHTML = STAR;
          wrap.insertBefore(star, wrap.firstChild);
        }
      }, { once: true });
    });
  }

  /* ---------------- 확정 방송 일정 ---------------- */
  function renderSchedules(rows) {
    if (!schedWrap) return;
    if (!rows || !rows.length) {
      schedWrap.innerHTML = '<p class="sched__none">아직 확정된 일정이 없어요. 새 일정이 올라오면 여기에 표시돼요.</p>';
      return;
    }
    const groups = [];
    const byDay = {};
    rows.forEach((row) => {
      const day = String(row.start || "").slice(0, 10);
      if (!day) return;
      if (!byDay[day]) {
        byDay[day] = [];
        groups.push(day);
      }
      byDay[day].push(row);
    });

    schedWrap.innerHTML = groups.map((day) => {
      const items = byDay[day].map((row) => {
        const color = /^#[0-9a-f]{3,8}$/i.test(row.color || "") ? row.color : "#ad97f3";
        return (
          '<li class="sched__item" style="--c:' + color + '">' +
            '<span class="sched__time">' + esc(timeStr(row.start)) + "</span>" +
            '<span class="sched__body">' +
              '<span class="sched__who"><i aria-hidden="true"></i>' + esc(row.member) +
                (row.name && row.name !== row.member ? " · " + esc(row.name) : "") + "</span>" +
              '<span class="sched__title">' + esc(row.title) + "</span>" +
              (row.remark ? '<span class="sched__remark">' + esc(row.remark) + "</span>" : "") +
            "</span>" +
          "</li>"
        );
      }).join("");
      return (
        '<div class="sched__group">' +
          '<div class="sched__head">' +
            '<h3 class="sched__day"><b>' + dayLabel(day) + "</b>" + longDay(day) + "</h3>" +
            '<span class="sched__count">' + byDay[day].length + "건</span>" +
          "</div>" +
          '<ul class="sched__items">' + items + "</ul>" +
        "</div>"
      );
    }).join("");
  }

  /* ---------------- 그리기 ---------------- */
  function render(data) {
    const live = (data && data.live) || [];
    renderLive(live);
    renderSchedules((data && data.schedules) || []);

    if (errBox) errBox.hidden = !(data && data.ok === false) || live.length > 0;
    if (stamp) {
      stamp.textContent = data && data.checkedAt
        ? "마지막 확인 " + String(data.checkedAt).slice(11, 16) + " (KST)"
        : "";
    }
    document.title = (live.length ? "🔴 " + live.length + "명 방송 중 · " : "") + "라이브 · StelNote";
  }

  function setBusy(on) {
    if (btn) btn.classList.toggle("is-busy", !!on);
  }

  function refresh() {
    if (!window.STELNOTE || !window.STELNOTE.loadLive) return;
    setBusy(true);
    Promise.resolve(window.STELNOTE.loadLive(true))
      .then((data) => render(data))
      .finally(() => setBusy(false));
  }

  // 첫 데이터는 chrome.js 가 이미 요청해 두었다. 도착 전에 열어도 놓치지 않게 둘 다 받는다.
  let painted = false;
  document.addEventListener("stelnote:live", (e) => {
    painted = true;
    setBusy(false);
    render(e.detail || {});
  });
  if (window.STELNOTE && window.STELNOTE.loadLive) {
    window.STELNOTE.loadLive().then((data) => {
      if (!painted) render(data || {});
    });
  }

  if (btn) {
    btn.innerHTML = REFRESH + "새로고침";
    btn.addEventListener("click", refresh);
    btn.removeAttribute("aria-busy");
  }

  // 탭으로 돌아왔을 때 6분 넘게 지났으면 한 번 새로 받는다.
  let last = Date.now();
  document.addEventListener("stelnote:live", () => { last = Date.now(); });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (Date.now() - last > 6 * 60000) refresh();
  });
})();
