/* =========================================================
   STELNOTE (스텔 노트) — admin.js
   사이트 설정(기록 이름·상단 공지) 불러오기와 관리자 패널
   설정은 stelnote-auth Worker(/api/site-config)에서 읽고,
   저장은 서버가 관리자 토큰을 확인한 뒤에만 받는다.
   ========================================================= */
(function () {
  "use strict";

  const API = "https://stelnote-auth.stelnote.workers.dev";
  const DEFAULT_TITLE = "내 스텔라이브 기록";
  const MAX_TITLE = 40;
  const MAX_NOTICE = 160;

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  let site = { recordsTitle: DEFAULT_TITLE, noticeEnabled: false, noticeText: "" };
  let adminBtn = null;
  let modal = null;
  let verifying = false;

  /* ---------------- 사이트 설정 반영 ---------------- */

  function recordTitle() {
    return site.recordsTitle || DEFAULT_TITLE;
  }

  function applyTitles() {
    $$("[data-records-nav]").forEach((a) => { a.textContent = recordTitle(); });
    $$("[data-records-title]").forEach((el) => { el.textContent = recordTitle(); });
    if (document.documentElement.hasAttribute("data-records-page")) {
      document.title = recordTitle() + " · StelNote — 스텔라이브 팔로우·구독 기록";
    }
  }

  function applyNotice() {
    const text = String(site.noticeText || "").trim();
    const on = !!site.noticeEnabled && !!text;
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
        '<p class="notice__text"></p>';
      document.body.insertBefore(bar, document.body.firstChild);
    }
    $(".notice__text", bar).textContent = text;
    bar.title = text;
    docEl.classList.add("has-notice");
  }

  function applySite(next) {
    if (next && typeof next === "object") {
      if (typeof next.recordsTitle === "string" && next.recordsTitle.trim()) site.recordsTitle = next.recordsTitle.trim();
      if (typeof next.noticeEnabled === "boolean") site.noticeEnabled = next.noticeEnabled;
      if (typeof next.noticeText === "string") site.noticeText = next.noticeText;
    }
    applyTitles();
    applyNotice();
  }

  function loadSite() {
    return fetch(API + "/api/site-config", { cache: "default" })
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
    return (u && u.adminToken) || "";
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

  function checkAdmin() {
    const token = adminToken();
    if (!token) { setAdmin(false); return; }
    if (verifying) return;
    verifying = true;
    fetch(API + "/api/admin/me", {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setAdmin(!!(data && data.admin === true)))
      .catch(() => setAdmin(false))
      .then(() => { verifying = false; });
  }

  /* ---------------- 관리자 패널 ---------------- */

  function buildPanel() {
    const wrap = document.createElement("div");
    wrap.id = "adminModal";
    wrap.className = "admin-modal";
    wrap.hidden = true;
    wrap.innerHTML =
      '<div class="admin-modal__backdrop" data-admin-close></div>' +
      '<div class="admin-card" role="dialog" aria-modal="true" aria-labelledby="adminPanelTitle">' +
        '<header class="admin-card__head">' +
          '<div><h2 id="adminPanelTitle">관리자 설정</h2>' +
          '<p>사이트에 바로 반영돼요.</p></div>' +
          '<button class="admin-card__x" type="button" data-admin-close aria-label="닫기">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke-linecap="round"/></svg>' +
          "</button>" +
        "</header>" +
        '<form id="adminForm" novalidate>' +
          '<div class="admin-field">' +
            '<label for="adminTitleInput">메뉴 · 페이지 이름</label>' +
            '<input id="adminTitleInput" type="text" maxlength="' + MAX_TITLE + '" autocomplete="off" spellcheck="false" placeholder="' + DEFAULT_TITLE + '">' +
            "<small>내비게이션과 기록 페이지 제목이 함께 바뀌어요.</small>" +
          "</div>" +
          '<div class="admin-field">' +
            '<label class="admin-check"><input id="adminNoticeOn" type="checkbox"><span>상단에 한 줄 공지 보여 주기</span></label>' +
            '<textarea id="adminNoticeText" rows="2" maxlength="' + MAX_NOTICE + '" placeholder="예) 12월 5일 생일 카운트다운 업데이트 예정!"></textarea>' +
            '<small class="admin-count"><b id="adminNoticeCount">0</b> / ' + MAX_NOTICE + "자</small>" +
          "</div>" +
          '<p class="admin-msg" id="adminMsg" role="status" aria-live="polite"></p>' +
          '<div class="admin-actions">' +
            '<button class="admin-save" type="submit">저장</button>' +
            '<button class="admin-reset" type="button" id="adminReset">기본값으로</button>' +
            '<button class="admin-close" type="button" data-admin-close>닫기</button>' +
          "</div>" +
        "</form>" +
      "</div>";
    document.body.appendChild(wrap);

    wrap.addEventListener("click", (e) => {
      if (e.target.closest("[data-admin-close]")) closePanel();
    });
    $("#adminForm", wrap).addEventListener("submit", (e) => {
      e.preventDefault();
      saveConfig({
        recordsTitle: $("#adminTitleInput", wrap).value,
        noticeEnabled: $("#adminNoticeOn", wrap).checked,
        noticeText: $("#adminNoticeText", wrap).value,
      });
    });
    $("#adminReset", wrap).addEventListener("click", () => saveConfig({ reset: true }));
    $("#adminNoticeText", wrap).addEventListener("input", (e) => {
      $("#adminNoticeCount", wrap).textContent = String(e.target.value.length);
    });
    $("#adminNoticeOn", wrap).addEventListener("change", (e) => {
      $("#adminNoticeText", wrap).disabled = !e.target.checked;
    });
    modal = wrap;
  }

  function fillForm() {
    if (!modal) return;
    $("#adminTitleInput", modal).value = recordTitle();
    $("#adminNoticeOn", modal).checked = !!site.noticeEnabled;
    $("#adminNoticeText", modal).value = site.noticeText || "";
    $("#adminNoticeText", modal).disabled = !site.noticeEnabled;
    $("#adminNoticeCount", modal).textContent = String((site.noticeText || "").length);
    setMsg("");
  }

  function setMsg(text, kind) {
    if (!modal) return;
    const el = $("#adminMsg", modal);
    el.textContent = text || "";
    el.className = "admin-msg" + (kind ? " is-" + kind : "");
  }

  function setBusy(busy) {
    if (!modal) return;
    $$("button, input, textarea", modal).forEach((el) => { el.disabled = busy || (el.id === "adminNoticeText" && !site.noticeEnabled); });
    if (!busy) {
      $("#adminNoticeText", modal).disabled = !site.noticeEnabled;
    }
  }

  function openPanel() {
    if (!modal) buildPanel();
    fillForm();
    modal.hidden = false;
    document.body.classList.add("admin-open");
    if (adminBtn) adminBtn.setAttribute("aria-expanded", "true");
    const first = $("#adminTitleInput", modal);
    setTimeout(() => { try { first.focus(); first.select(); } catch (e) {} }, 30);
  }

  function closePanel() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove("admin-open");
    if (adminBtn) {
      adminBtn.setAttribute("aria-expanded", "false");
      adminBtn.focus();
    }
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
        fillForm();
        setBusy(false);
        setMsg(body && body.reset === true ? "기본값으로 되돌렸어요." : "저장했어요.", "ok");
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

  loadSite();
  document.addEventListener("stelnote:auth", checkAdmin);
  checkAdmin();

  window.STELNOTE = window.STELNOTE || {};
  window.STELNOTE.reloadSiteConfig = loadSite;
})();
