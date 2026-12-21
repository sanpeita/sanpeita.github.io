(function () {
  "use strict";

  function el(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
  function initializeWidget() {
    const widget = document.querySelector("[data-unotchi-nav]"); if (!widget) return;
    const launcher = widget.querySelector("[data-un-nav-launcher]");
    const panel = widget.querySelector("[data-un-nav-panel]");
    const close = widget.querySelector("[data-un-nav-close]");
    const content = widget.querySelector("[data-un-nav-content]");
    const form = widget.querySelector("[data-un-nav-form]");
    const input = widget.querySelector("[data-un-nav-input]");
    const submit = widget.querySelector("[data-un-nav-submit]");
    const mode = widget.querySelector("[data-un-nav-mode]");
    const tourApi = window.UnotchiNavTour;
    const searchApi = window.UnotchiNavSearch;
    const state = { panel: "closed", view: "loading", currentIntentId: null, tourId: null, tourIndex: null, previousAnswerIds: new Map() };
    let knowledge = null; let engine = null;

    function button(text, className, handler) { const node = el("button", className, text); node.type = "button"; node.addEventListener("click", handler); return node; }
    function setReadyState(ready) { input.disabled = !ready; submit.disabled = !ready; input.placeholder = ready ? "気になることを入力" : "読み込み中…"; }
    function setModeLabel(label) { mode.textContent = label; }
    function resetViewScroll() { content.scrollTop = 0; }
    function shell(eyebrow, title) { const card = el("article", "un-nav-card is-entering"); card.append(el("p", "un-nav-card-eyebrow", eyebrow), el("h3", "un-nav-card-title", title)); return card; }
    function safeLinks(links) { return (Array.isArray(links) ? links : []).filter((link) => link && link.url).slice(0, 8); }
    function relatedLinks(links) { const section = el("section", "un-nav-answer-section"); section.append(el("p", "un-nav-section-label", "関連作品・記事")); const list = el("div", "un-nav-link-list"); safeLinks(links).forEach((link) => { const a = el("a", "un-nav-related-link", link.label); a.href = link.url; if (link.type === "external") { a.target = "_blank"; a.rel = "noopener noreferrer"; a.append(el("span", "un-nav-external-mark", "↗")); } else a.addEventListener("click", closePanel); list.append(a); }); section.append(list); return section; }
    function intentButtons(ids, variant = "initial") { const list = el("div", "un-nav-question-list"); ids.slice(0, 4).forEach((id) => { const intent = knowledge.intents.find((item) => item.id === id); if (intent) list.append(button(intent.title, `un-nav-question un-nav-question-${variant}`, () => showAnswer(id))); }); return list; }
    function suggestions(items) { const section = el("section", "un-nav-answer-section"); section.append(el("p", "un-nav-section-label", "次におすすめ")); const list = el("div", "un-nav-question-list"); (items || []).slice(0, 3).forEach((question) => list.append(button(question, "un-nav-question", () => submitQuestion(question)))); section.append(list); return section; }
    function answerFor(intent, tourMode) { if (!intent) return null; if (tourMode) return intent.answers?.[0] || null; const previous = state.previousAnswerIds.get(intent.id); const answer = searchApi.chooseAnswer(intent, previous); if (answer) state.previousAnswerIds.set(intent.id, answer.id); return answer; }
    function answerCard(intent, answer, options = {}) { const card = shell(options.eyebrow || "PORTFOLIO GUIDE", intent?.title || "ご案内"); const body = el("p", "un-nav-answer-text", answer?.text || knowledge.fallbacks.unknown[0]); card.append(body); if (options.note) card.append(el("p", "un-nav-tour-note", options.note)); const links = safeLinks(intent?.links); const suggestionsList = intent?.suggestions || []; if (links.length) card.append(relatedLinks(links)); if (suggestionsList.length) card.append(suggestions(suggestionsList)); return card; }
    function createWelcomeCard() { const welcome = knowledge.welcome; const card = shell("PORTFOLIO GUIDE", "うのっちナビへようこそ"); card.append(el("p", "un-nav-answer-text", welcome.message)); card.append(button(welcome.primaryAction.label, "un-nav-primary-action", () => startTour(welcome.primaryAction.tourId))); card.append(el("p", "un-nav-section-label", "気になるテーマ"), intentButtons(welcome.intentIds)); return card; }
    function createTourCard(tour, index) { const step = tourApi.getTourStep(tour, index); const intent = knowledge.intents.find((item) => item.id === step.intentId); const card = shell(`おすすめツアー ${index + 1} / ${tour.steps.length}`, step.heading); card.append(answerFor(intent, true) ? el("p", "un-nav-answer-text", answerFor(intent, true).text) : el("p", "un-nav-answer-text", "ご案内を準備できませんでした。")); if (step.note) card.append(el("p", "un-nav-tour-note", step.note)); if (safeLinks(intent.links).length) card.append(relatedLinks(intent.links)); card.append(tourControls(tour, index)); return card; }
    function tourControls(tour, index) { const wrap = el("div", "un-nav-tour-controls"); const prev = button("ひとつ前に戻る", "un-nav-tour-back", () => moveTour(-1)); prev.disabled = tourApi.getPreviousIndex(index) === null; const next = button(index === tour.steps.length - 1 ? "ツアーを完了" : "次を見る", "un-nav-tour-next", () => moveTour(1)); const exit = button("ツアーを終了", "un-nav-tour-exit", completeTour); wrap.append(prev, next, exit); return wrap; }
    function completeCard() { const card = shell("おすすめツアー 完了", "ここまでのご案内は以上です"); card.append(el("p", "un-nav-answer-text", "作品・教育・V文化論がつながる活動です。気になるテーマをもう少し見てみてください。")); const actions = el("div", "un-nav-actions"); actions.append(button("最初から見る", "un-nav-tour-restart", () => startTour("recommended")), button("別のテーマを見る", "un-nav-tour-browse", showWelcome)); card.append(actions); return card; }
    function fallbackCard() { const card = shell("PORTFOLIO GUIDE", "まだうまくご案内できないようです"); card.append(el("p", "un-nav-answer-text", knowledge.fallbacks.unknown[0]), el("p", "un-nav-section-label", "おすすめのテーマ"), intentButtons(knowledge.welcome.intentIds, "fallback")); return card; }
    function errorCard() { const card = shell("PORTFOLIO GUIDE", "読み込めませんでした"); card.append(el("p", "un-nav-answer-text", "うのっちナビを読み込めませんでした。ページを再読み込みしてください。")); return card; }
    function renderCurrentView() { let card; if (state.view === "welcome") { setModeLabel("PORTFOLIO GUIDE"); card = createWelcomeCard(); } else if (state.view === "answer") { setModeLabel("PORTFOLIO GUIDE"); const intent = knowledge.intents.find((item) => item.id === state.currentIntentId); card = answerCard(intent, answerFor(intent, false)); } else if (state.view === "tour") { setModeLabel("おすすめツアー"); card = createTourCard(tourApi.getTourById(knowledge.tours, state.tourId), state.tourIndex); } else if (state.view === "tour-complete") { setModeLabel("おすすめツアー"); card = completeCard(); } else if (state.view === "error") { setModeLabel("PORTFOLIO GUIDE"); card = errorCard(); } else return; content.replaceChildren(card); resetViewScroll(); }
    function showWelcome() { state.view = "welcome"; state.currentIntentId = null; state.tourId = null; state.tourIndex = null; renderCurrentView(); }
    function showAnswer(id) { state.view = "answer"; state.currentIntentId = id; state.tourId = null; state.tourIndex = null; renderCurrentView(); }
    function startTour(id) { const tour = tourApi.getTourById(knowledge.tours, id); if (!tour) return; state.view = "tour"; state.tourId = id; state.tourIndex = 0; state.currentIntentId = null; renderCurrentView(); }
    function moveTour(direction) { const tour = tourApi.getTourById(knowledge.tours, state.tourId); if (!tour) return; const next = direction < 0 ? tourApi.getPreviousIndex(state.tourIndex) : tourApi.getNextIndex(tour, state.tourIndex); if (next === null) { completeTour(); return; } state.tourIndex = next; renderCurrentView(); }
    function completeTour() { state.view = "tour-complete"; state.tourId = null; state.tourIndex = null; renderCurrentView(); }
    function submitQuestion(raw) { const question = String(raw || "").trim(); if (!question) { input.setCustomValidity(knowledge.fallbacks.empty); input.reportValidity(); return; } input.setCustomValidity(""); input.value = ""; const result = engine.search(question); if (result) showAnswer(result.intent.id); else { state.view = "answer"; state.currentIntentId = null; state.tourId = null; state.tourIndex = null; content.replaceChildren(fallbackCard()); resetViewScroll(); } }
    function openPanel() { state.panel = "open"; panel.hidden = false; launcher.setAttribute("aria-expanded", "true"); widget.classList.add("is-open"); input.focus({ preventScroll: true }); }
    function closePanel() { state.panel = "closed"; panel.hidden = true; launcher.setAttribute("aria-expanded", "false"); widget.classList.remove("is-open"); requestAnimationFrame(() => launcher.focus({ preventScroll: true })); }
    launcher.addEventListener("click", () => panel.hidden ? openPanel() : closePanel()); close.addEventListener("click", closePanel); form.addEventListener("submit", (event) => { event.preventDefault(); submitQuestion(input.value); }); document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !panel.hidden) closePanel(); });
    setReadyState(false);
    if (!searchApi || !tourApi || typeof window.Fuse !== "function") { state.view = "error"; content.replaceChildren(errorCard()); return; }
    fetch(widget.dataset.knowledgeUrl, { credentials: "same-origin" }).then((response) => { if (!response.ok) throw new Error(`knowledge.json: ${response.status}`); return response.json(); }).then((data) => { const validation = tourApi.validateTours(data.tours, data.intents); if (!validation.ok) throw new Error(validation.error); knowledge = data; engine = searchApi.createSearchEngine(window.Fuse, data.intents); setReadyState(true); showWelcome(); window.UnotchiNav = Object.freeze({ version: data.version, intentCount: data.intents.length, findIntent: (query) => engine.search(query)?.intent.id || null }); }).catch((error) => { console.error("うのっちナビの初期化に失敗しました。", error); state.view = "error"; setReadyState(false); content.replaceChildren(errorCard()); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initializeWidget, { once: true }); else initializeWidget();
})();
