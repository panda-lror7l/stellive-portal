/* =========================================================
   STELNOTE (스텔 노트) — updates.js
   업데이트 기록: 버전·키워드 검색과 종류(신규/개선/수정/문구) 거르기
   카드의 글자를 그대로 읽어 거르므로, 새 버전을 올리면 따로 손볼 곳이 없다.
   ========================================================= */
(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const list = $(".releases");
  if (!list) return;

  const cards = $$("li.rel", list);
  const input = $("#relSearch");
  const clearBtn = $("#relClear");
  const countBox = $("#relCount");
  const emptyBox = $("#relEmpty");
  const kindBox = $("#relKinds");

  const squash = (text) => String(text || "").replace(/\s+/g, " ").trim().toLowerCase();
  const KINDS = { all: "전체", new: "새 기능", improve: "개선", fix: "수정", copy: "문구" };

  // 카드마다 비교용 글자와 들어 있는 항목 종류를 미리 뽑아 둔다.
  cards.forEach((card) => {
    const kinds = $$(".upd__kind", card).map((el) => el.getAttribute("data-kind")).filter(Boolean);
    card.dataset.kinds = " " + kinds.join(" ") + " ";
    const version = (($(".rel__version", card) || {}).textContent || "").trim().toLowerCase();
    card.dataset.text = squash(card.textContent);
    card.dataset.version = version;
  });

  let kind = "all";

  function queryWords() {
    const raw = squash(input ? input.value : "").replace(/^v(?=\d)/, "");
    return raw ? raw.split(" ").filter(Boolean) : [];
  }

  function matches(card, words) {
    if (kind !== "all" && (card.dataset.kinds || "").indexOf(" " + kind + " ") === -1) return false;
    if (!words.length) return true;
    const text = card.dataset.text || "";
    const version = card.dataset.version || "";
    return words.every((w) => text.indexOf(w) !== -1 || version.indexOf(w) !== -1);
  }

  function apply() {
    const words = queryWords();
    let shown = 0;
    cards.forEach((card) => {
      const ok = matches(card, words);
      card.hidden = !ok;
      if (ok) shown += 1;
    });
    if (emptyBox) emptyBox.hidden = shown > 0;
    if (countBox) {
      const active = words.length > 0 || kind !== "all";
      countBox.textContent = (active ? "찾은 버전 " : "전체 ") + shown + "개" + (active ? "" : " 버전");
    }
    if (clearBtn) clearBtn.hidden = !(input && input.value);
  }

  if (input) {
    input.addEventListener("input", apply);
    input.addEventListener("search", apply);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && input.value) {
        e.stopPropagation();
        input.value = "";
        apply();
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      if (!input) return;
      input.value = "";
      input.focus();
      apply();
    });
  }

  if (kindBox) {
    kindBox.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-kind]");
      if (!btn) return;
      kind = btn.getAttribute("data-kind") || "all";
      if (!KINDS[kind]) kind = "all";
      $$("[data-kind]", kindBox).forEach((b) => {
        const on = b === btn;
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-selected", String(on));
      });
      apply();
    });
  }

  apply();
})();
