/* =========================================================
   STELNOTE (스텔 노트) — chrome.js
   메인 · 업데이트 기록 페이지가 함께 쓰는 공통 UI
   테마 전환 / 내비게이션 / 스크롤 진행률 / 등장 애니메이션 / 별 배경
   ========================================================= */
(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /* ---------------- theme ---------------- */
  const THEME_KEY = "stellive-portal-theme";
  const root = document.documentElement;
  const themeBtn = $("#themeToggle");

  function applyTheme(mode) {
    root.setAttribute("data-theme", mode);
    if (themeBtn) themeBtn.setAttribute("aria-pressed", String(mode === "light"));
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
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      applyTheme(next);
      try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    });
  }

  /* ---------------- chzzk login ---------------- */
  const AUTH_KEY = "stelnote_chzzk_user";
  const AUTH_LOGIN = "https://stelnote-auth.stelnote.workers.dev/auth/login";
  const HASH_KEY = "#chzzk_auth=";
  let authNode = $("#chzzkAuth");

  function readUser() {
    try {
      const u = JSON.parse(localStorage.getItem(AUTH_KEY) || "null");
      if (u && typeof u === "object" && typeof u.nickname === "string" && u.nickname) return u;
    } catch (e) {}
    return null;
  }
  function saveUser(u) {
    try { localStorage.setItem(AUTH_KEY, JSON.stringify(u)); } catch (e) {}
  }
  function dropUser() {
    try { localStorage.removeItem(AUTH_KEY); } catch (e) {}
  }
  function loginHref() {
    return AUTH_LOGIN + "?returnTo=" + encodeURIComponent(location.origin + location.pathname + location.search);
  }

  function mountAuth(node) {
    if (authNode && authNode.parentNode) authNode.parentNode.replaceChild(node, authNode);
    else {
      const actions = $(".nav__actions");
      if (!actions) return;
      actions.insertBefore(node, actions.firstChild);
    }
    authNode = node;
  }

  function authDot() {
    const dot = document.createElement("span");
    dot.className = "auth-chip__dot";
    dot.setAttribute("aria-hidden", "true");
    return dot;
  }

  function renderAuth() {
    if (!authNode) return;
    const user = readUser();
    document.dispatchEvent(new CustomEvent("stelnote:auth", { detail: user }));
    if (!user) {
      const link = document.createElement("a");
      link.className = "auth-chip";
      link.id = "chzzkAuth";
      link.href = loginHref();
      link.rel = "nofollow";
      link.title = "치지직 계정으로 로그인";
      const label = document.createElement("span");
      label.className = "auth-chip__label";
      label.textContent = "치지직 로그인";
      link.append(authDot(), label);
      mountAuth(link);
      return;
    }
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "auth-chip auth-chip--on";
    chip.id = "chzzkAuth";
    chip.title = user.nickname + " 님 · 누르면 로그아웃";
    chip.setAttribute("aria-label", user.nickname + " 님으로 로그인됨. 누르면 로그아웃");
    const label = document.createElement("span");
    label.className = "auth-chip__label";
    label.textContent = user.nickname + " 님";
    chip.append(authDot(), label);
    chip.addEventListener("click", () => {
      if (!window.confirm(user.nickname + " 님, 치지직 로그아웃할까요?")) return;
      dropUser();
      renderAuth();
    });
    mountAuth(chip);
  }

  (function takeHashUser() {
    const hash = location.hash || "";
    if (hash.indexOf(HASH_KEY) !== 0) return;
    const raw = hash.slice(HASH_KEY.length);
    let parsed = null;
    try { parsed = JSON.parse(decodeURIComponent(raw)); } catch (e) {
      try { parsed = JSON.parse(raw); } catch (e2) { parsed = null; }
    }
    if (parsed && typeof parsed === "object" && typeof parsed.nickname === "string" && parsed.nickname) {
      saveUser({
        channelId: String(parsed.channelId || ""),
        channelName: String(parsed.channelName || ""),
        nickname: String(parsed.nickname)
      });
    }
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
  })();

  renderAuth();

  /* ---------------- live status (ON AIR) ---------------- */
  // 모든 페이지가 한 번만 불러 쓰는 생방송 상태. 결과는 stelnote:live 이벤트로 알린다.
  const LIVE_API = "https://stelnote-auth.stelnote.workers.dev/live";
  let livePromise = null;

  function paintNavLive(data) {
    const n = data && data.live ? data.live.length : 0;
    $$("[data-live-nav]").forEach((a) => {
      const badge = $(".live-badge", a);
      if (badge) {
        badge.textContent = n > 0 ? String(n) : "";
        badge.classList.toggle("is-on", n > 0);
      }
      const base = a.getAttribute("data-live-nav") || "라이브";
      a.setAttribute("aria-label", n > 0 ? base + " · 지금 " + n + "명 방송 중" : base);
    });
  }

  function loadLive(force) {
    if (!livePromise || force) {
      livePromise = fetch(LIVE_API, { cache: force ? "no-store" : "default" })
        .then((res) => {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then((data) => {
          const payload = data && typeof data === "object" ? data : {};
          payload.live = Array.isArray(payload.live) ? payload.live : [];
          payload.schedules = Array.isArray(payload.schedules) ? payload.schedules : [];
          document.dispatchEvent(new CustomEvent("stelnote:live", { detail: payload }));
          return payload;
        })
        .catch(() => {
          const payload = { ok: false, live: [], schedules: [] };
          document.dispatchEvent(new CustomEvent("stelnote:live", { detail: payload }));
          return payload;
        });
    }
    return livePromise;
  }

  window.STELNOTE = window.STELNOTE || {};
  window.STELNOTE.loadLive = loadLive;
  window.STELNOTE.LIVE_API = LIVE_API;
  window.STELNOTE.getUser = readUser;
  window.STELNOTE.loginHref = loginHref;

  document.addEventListener("stelnote:live", (e) => paintNavLive(e.detail));
  loadLive();

  /* ---------------- nav · progress · section spy ---------------- */
  const nav = $("#nav");
  const progress = $("#progress");
  const links = $$(".nav__links a");
  const spyLinks = links.filter((a) => (a.getAttribute("href") || "").charAt(0) === "#");

  function onScroll() {
    const y = window.scrollY || window.pageYOffset || 0;
    if (nav) nav.classList.toggle("is-scrolled", y > 12);
    if (progress) {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      progress.style.width = (h > 0 ? (y / h) * 100 : 0) + "%";
    }
    if (spyLinks.length) {
      let current = "";
      spyLinks.forEach((a) => {
        const el = document.getElementById(a.getAttribute("href").slice(1));
        if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.35) current = a.getAttribute("href").slice(1);
      });
      spyLinks.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === "#" + current));
    }
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const menuBtn = $("#menuBtn");
  if (nav && menuBtn) {
    menuBtn.addEventListener("click", () => {
      const open = nav.classList.toggle("is-open");
      menuBtn.setAttribute("aria-expanded", String(open));
      menuBtn.setAttribute("aria-label", open ? "메뉴 닫기" : "메뉴 열기");
    });
    links.forEach((a) => a.addEventListener("click", () => {
      nav.classList.remove("is-open");
      menuBtn.setAttribute("aria-expanded", "false");
    }));
  }

  /* ---------------- reveal ---------------- */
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
})();
