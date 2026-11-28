"use strict";

const tabs = {
  signals: "Сигналы", analysis: "Разбор", releases: "Релизы", report: "Анализ релиза",
  control: "Контроль", goals: "Цели и метрики", sources: "Источники", settings: "Настройки"
};
const releaseStatuses = {
  planned: "Запланирован", work: "В работе", released: "Выпущен",
  verified: "Успех подтверждён", closed: "Закрыт", postponed: "Отложен", cancelled: "Отменён"
};
const controlStatuses = {
  waiting: "Ожидает релиза исправления", work: "Исправление в работе", data: "Ожидает данных после выпуска",
  checking: "На проверке", success: "Цель достигнута", gap: "Цель не достигнута", closed: "Закрыта"
};
const hypothesisStatuses = {draft: "Черновик", agreed: "Согласована", checking: "На проверке", closed: "Закрыта"};
const sourceNames = {
  analytics: "Яндекс.Метрика · тестовая интеграция", sales: "Продажи и метрики · синтетический XLSX",
  releases: "Журнал релизов · синтетический снимок", backlog: "Бэклог · демо-задачи и локальные статусы",
  research: "Исследования и обратная связь · снимки JSON"
};
const defaultMetrics = [
  {id: "orders", title: "Индекс самостоятельных заказов", formula: "Среднее недельных индексов по полным неделям.", source: "Синтетический XLSX · Продажи", unit: "индекс", frequency: "Еженедельно"},
  {id: "share", title: "Доля самостоятельных типовых покупок", formula: "Самостоятельные типовые покупки / все типовые покупки × 100%.", source: "Заказы по всем каналам", unit: "%", frequency: "Еженедельно"},
  {id: "cart", title: "Полнота событий корзины", formula: "Добавления с событием / подтверждённые добавления × 100%.", source: "Проверка корзины и журнал событий", unit: "%", frequency: "После исправления"}
];
const storageKey = "pm-public-workspace-v1";
const defaults = {
  threshold: 20, release: {}, tasks: {}, jira: {}, hypotheses: [], sourceLog: [], uploads: [], researchId: "",
  goal: {title: "Больше типовых покупок через самообслуживание", metric: "share", branches: [
    {id: "selection", title: "Выбрать лицензию", metrics: ["cart"]}, {id: "sales", title: "Совершить покупку", metrics: ["orders"]}
  ]},
  metrics: defaultMetrics, digest: {recipient: "", time: "09:00"}
};
let state;
try { state = {...structuredClone(defaults), ...JSON.parse(localStorage.getItem(storageKey))}; }
catch { state = structuredClone(defaults); }
let storageAvailable = true;
function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(state)); }
  catch { storageAvailable = false; }
}

const tablist = document.querySelector("#workspace-tabs");
const panels = document.querySelector("#workspace-panels");
const number = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 2});
const fmt = value => typeof value === "number" ? number.format(value) : "Нет данных";
const safe = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[character]));
const options = (values, selected) => Object.entries(values).map(([id, label]) =>
  `<option value="${safe(id)}"${id === selected ? " selected" : ""}>${safe(label)}</option>`).join("");
const metricOptions = selected => options(Object.fromEntries(state.metrics.map(metric => [metric.id, metric.title])), selected);
const button = (label, attributes, primary = false) => `<button type="button" class="rw-map-open${primary ? " rw-primary" : ""}" ${attributes}>${label}</button>`;
const field = (label, value) => `<dt>${label}</dt><dd>${safe(value)}</dd>`;
const idOf = () => crypto.randomUUID();
const releaseRecords = () => card?.evidence.filter(item => item.source === "Релизы") ?? [];
const releaseStatus = id => state.release[id]?.status ?? "released";
const trackedStatus = id => state.tasks[id]?.status ?? "waiting";
let card;
let notice = "Загружаем расчёт…";
let active = "signals";
let selectedRelease = "";
let outcome = "";
let busy = false;
let generation = 0;

for (const [id, label] of Object.entries(tabs)) {
  tablist.insertAdjacentHTML("beforeend", `<button type="button" id="tab-${id}" role="tab" aria-controls="panel-${id}" aria-selected="false" tabindex="-1" data-tab="${id}">${label}</button>`);
  panels.insertAdjacentHTML("beforeend", `<section class="rw-main" id="panel-${id}" role="tabpanel" aria-labelledby="tab-${id}" hidden></section>`);
}
function openTab(id, focus = true) {
  if (!Object.hasOwn(tabs, id)) return;
  if (active !== id) document.querySelector(`#panel-${active}`).replaceChildren();
  active = id;
  for (const tab of tablist.children) {
    const selected = tab.dataset.tab === id;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !selected;
    if (selected && focus) tab.focus({preventScroll: true});
  }
  render();
}
tablist.addEventListener("keydown", event => {
  const ids = Object.keys(tabs);
  const step = {ArrowLeft: -1, ArrowRight: 1}[event.key];
  if (!step) return;
  event.preventDefault();
  openTab(ids[(ids.indexOf(active) + step + ids.length) % ids.length]);
});
async function loadAnalysis(live, threshold = state.threshold) {
  const request = ++generation;
  busy = true;
  notice = live ? "Запущен серверный разбор…" : "Загружаем расчёт…";
  render();
  try {
    const endpoint = live ? "run" : "preview";
    const response = await fetch(`/api/workspace/${endpoint}?threshold=${encodeURIComponent(threshold)}`, {method: live ? "POST" : "GET"});
    const result = await response.json();
    if (request !== generation) return;
    if (result.card) card = result.card;
    notice = result.message;
  } catch {
    if (request === generation) notice = "Сервер временно недоступен. Повторите запуск.";
  } finally {
    if (request === generation) {
      busy = false;
      render();
    }
  }
}
function orderTable(signal) {
  return `<div class="rw-control-table-wrap"><table class="rw-release-table">
    <thead><tr><th>Продукт</th><th>До</th><th>После</th><th>Изменение</th></tr></thead>
    <tbody>${[signal.product, signal.comparison].map(name => `<tr><th scope="row">${safe(name)}</th>
      <td>${fmt(signal.baseline.means[name])}</td><td>${fmt(signal.followup.means[name])}</td>
      <td>${signal.change_percent[name] === null ? "Нет базы" : fmt(signal.change_percent[name]) + "%"}</td></tr>`).join("")}</tbody>
    </table></div>
    <p class="rw-muted rw-spaced">База ${safe(signal.baseline.start)} – ${safe(signal.baseline.end)}, ${signal.baseline.weeks.length} полных недель.
      После выпуска ${safe(signal.followup.start)} – ${safe(signal.followup.end)}, ${signal.followup.weeks.length} полных недель.</p>`;
}
function signalsView() {
  const signal = card?.signal;
  return `<section class="rw-card rw-references"><h3>Индекс самостоятельных заказов</h3>
    <p role="status">${safe(notice)}</p>
    ${signal ? `<p><strong>${signal.signal_detected ? "Обнаружено отклонение" : "Порог сигнала не достигнут"}</strong> · порог ${fmt(signal.drop_threshold_percent)}%</p>${orderTable(signal)}` : ""}
    <div class="rw-shortcuts">
      ${button("Запустить агентный анализ", `data-run${busy ? " disabled" : ""}`, true)}
      ${button("Проверить порог 40%", `data-preview="40"${busy ? " disabled" : ""}`)}
      ${button("К разбору", 'data-tab="analysis"')}
    </div></section>`;
}
const taskChoices = {
  tracking: ["Корзина работает, события нет", "Проверить разметку корзины", "Сопоставить фактическое добавление с событием. Уточнить T-08."],
  broken: ["Корзина не работает", "Исправить добавление в корзину", "Повторить шаг добавления по приложенному сценарию."],
  both: ["Корзина и событие работают", "", "Проверить потери на оформлении и оплате."]
};
function taskActions() {
  if (!card?.backlog_draft) return "";
  const selected = taskChoices[outcome];
  return `<section class="rw-card rw-action rw-references"><h3>Следующие действия</h3>
    <p>${safe(card.agent_review?.recommended_action ?? card.next_action)}</p>
    <div class="rw-choices">${Object.entries(taskChoices).map(([id, [label]]) =>
      button(label, `data-outcome="${id}" aria-pressed="${id === outcome}"`)).join("")}</div>
    ${selected ? `<p class="rw-result">${safe(selected[2])}</p>` : ""}
    ${selected?.[1] ? `<div class="rw-shortcuts">
      ${button(state.jira[outcome] ? "Скачать черновик Jira" : "Отправить в Jira", "data-jira", true)}
      ${button(state.tasks[outcome] ? "Открыть контроль" : "Поставить на контроль", "data-track")}
    </div>` : ""}</section>`;
}
function analysisView() {
  if (!card) return signalsView();
  return `<section class="rw-card rw-references"><h3>Что известно</h3>
    <p>${safe(card.conclusion)}</p><p class="rw-muted" role="status">${safe(notice)}</p>
    ${orderTable(card.signal)}
    ${card.agent_review ? `<p class="rw-spaced"><b>Модель</b> · ${safe(card.agent_review.model)}</p>
      <ul class="rw-list">${card.agent_review.trace.map(step => `<li><b>${safe(step.title)}</b>${step.evidence.length
        ? `<ul>${step.evidence.map(item => `<li>${safe(item.id)} · ${safe(item.detail)}</li>`).join("")}</ul>` : " · данных нет"}</li>`).join("")}</ul>` : ""}
    <details class="rw-divider"><summary>Доказательства и ограничения</summary>
      <ul class="rw-list">${card.evidence.map(item => `<li>${safe(item.id)} · ${safe(item.detail)}</li>`).join("")}
      ${card.limitations.map(item => `<li>${safe(item)}</li>`).join("")}</ul></details></section>
    ${taskActions()}`;
}
function releasesView() {
  return `<div class="rw-grid rw-references">${releaseRecords().map(release => `<article class="rw-card">
    <p class="rw-meta">${safe(release.id)} · ${safe(release.date)}</p><h3>${safe(release.detail)}</h3>
    <p class="rw-health">${safe(releaseStatuses[releaseStatus(release.id)])}</p>
    ${button("Анализ релиза", `data-release="${safe(release.id)}"`)}
    </article>`).join("") || "<p>Данные о релизах загружаются.</p>"}</div>`;
}
function reportView() {
  const releases = releaseRecords();
  const release = releases.find(item => item.id === selectedRelease);
  const record = state.release[selectedRelease] ?? {status: "released", evidence: "", checks: []};
  const status = record.status;
  const locked = ["verified", "closed"].includes(status);
  const canVerify = locked || (status === "released" && record.evidence.trim() && record.checks.length === 3);
  const activeUpload = state.uploads.find(item => item.id === state.researchId);
  const matches = (activeUpload?.references ?? []).filter(reference => !reference.excluded && reference.release === selectedRelease);
  return `<section class="rw-card rw-references"><label>Релиз для анализа
    <select data-report-select><option value="">Выберите релиз</option>${options(Object.fromEntries(releases.map(item => [item.id, item.id])), selectedRelease)}</select></label>
    ${release ? `<h3 class="rw-spaced">${safe(release.id)} · ${safe(release.detail)}</h3>` : ""}</section>
    ${release ? `<section class="rw-card rw-references">
      <h3>Что показал релиз</h3>
      ${selectedRelease === "R-09" ? orderTable(card.signal) : "<p>Отдельного измерения эффекта в демонстрационных данных нет.</p>"}
      <form class="rw-form" data-form="release">
        <label>Статус<select name="status" data-release-status>
          ${Object.entries(releaseStatuses).map(([id, label]) => `<option value="${id}"${id === status ? " selected" : ""}${id === "verified" && !canVerify || id === "closed" && !locked ? " disabled" : ""}>${label}</option>`).join("")}
        </select></label>
        <label class="rw-full-width">Критерий и фактический результат<textarea name="evidence" ${locked ? "disabled" : ""}>${safe(record.evidence)}</textarea></label>
        <fieldset class="rw-full-width"><legend>Условия закрытия</legend>
          ${["Цель достигнута за согласованный период", "Ключевой сценарий и защитные метрики проверены", "Блокирующих проблем нет"].map((label, i) =>
            `<label class="rw-check"><input type="checkbox" name="checks" value="${i}"${record.checks.includes(String(i)) ? " checked" : ""}${locked || status !== "released" ? " disabled" : ""}> ${label}</label>`).join("")}
        </fieldset>
        <button type="submit" class="rw-map-open">Сохранить проверку</button>
      </form>
      <details class="rw-divider"><summary>Источники и методы расчёта</summary>
        <p>Источник · синтетический журнал релизов. Показатели рассчитаны по полным неделям.</p>
        ${[...new Set(matches.map(match => match.kind))].map(category => `<dl class="rw-details">
          ${field(category, matches.filter(match => match.kind === category).map(match => `${match.source} · строка ${match.row} · ${match.topic}`).join("; "))}</dl>`).join("")}</details></section>
      ${selectedRelease === "R-09" ? taskActions() : ""}` : ""}`;
}
function controlView() {
  return Object.keys(state.tasks).length ? `<div class="rw-control-table-wrap rw-references"><table class="rw-release-table rw-control-table">
    <thead><tr><th>Задача</th><th>Связано с</th><th>Статус</th><th>Что проверить</th><th>Переход</th></tr></thead>
    <tbody>${Object.keys(state.tasks).filter(id => taskChoices[id]?.[1]).map(id => `<tr><th scope="row">${taskChoices[id][1]}</th><td>R-09 · T-08</td>
      <td><select aria-label="Статус задачи" data-control-status="${id}">${options(controlStatuses, trackedStatus(id))}</select></td><td>${taskChoices[id][2]}</td>
      <td>${button("К анализу релиза", `data-release="R-09" data-outcome="${id}"`)}</td></tr>`).join("")}</tbody></table></div>`
    : "<p>Задачи появятся после нажатия «Поставить на контроль» в разборе или анализе релиза.</p>";
}
function goalsView() {
  const goal = state.goal;
  return `<section class="rw-card rw-references"><h3>${safe(goal.title)}</h3>
    <dl class="rw-details">${field("Метрика результата", state.metrics.find(metric => metric.id === goal.metric)?.title)}</dl>
    <details class="rw-divider"><summary>Настроить цель и метрики</summary>
      <form class="rw-form" data-form="goal">
        <label>Бизнес-цель<input name="title" required maxlength="160" value="${safe(goal.title)}"></label>
        <label>Метрика результата<select name="metric">${metricOptions(goal.metric)}</select></label>
        <button class="rw-map-open" type="submit">Сохранить цель</button></form>
      <form class="rw-form" data-form="branch">
        <label>Ветка<input name="title" required maxlength="120"></label><label>Метрики<select name="metrics" multiple required>${metricOptions("")}</select></label>
        <button class="rw-map-open" type="submit">Добавить ветку</button></form>
    </details>
    <h3 class="rw-spaced">Метрики воронки</h3>
    <ul class="rw-tree">${goal.branches.map(branch => `<li><details><summary>${safe(branch.title)}</summary>
      <ul>${branch.metrics.map(id => `<li>${safe(state.metrics.find(metric => metric.id === id)?.title)}</li>`).join("")}</ul>
      <details><summary>Настроить ветку</summary><form class="rw-form" data-form="branch-edit" data-id="${safe(branch.id)}">
        <label>Ветка<input name="title" value="${safe(branch.title)}" required maxlength="120"></label>
        <label>Метрики<select name="metrics" multiple required>${state.metrics.map(metric => `<option value="${safe(metric.id)}"${branch.metrics.includes(metric.id) ? " selected" : ""}>${safe(metric.title)}</option>`).join("")}</select></label>
        <button class="rw-map-open" type="submit">Сохранить ветку</button>
      </form></details></details></li>`).join("")}</ul>
  </section>
  <section class="rw-card rw-references"><h3>Гипотезы и проверки</h3>
    <div class="rw-shortcuts">${button("Предложить по текущему сигналу", "data-suggest")}</div>
    <form class="rw-form" data-form="hypothesis">
      <label>Гипотеза<input name="statement" required maxlength="500"></label>
      <label>Ветка<select name="branch">${options(Object.fromEntries(goal.branches.map(branch => [branch.id, branch.title])))}</select></label>
      <label>Метрика<select name="metric">${metricOptions("")}</select></label>
      <label>Основание<input name="evidence" maxlength="500"></label>
      <button type="submit" class="rw-map-open">Добавить гипотезу</button>
    </form>
    <div class="rw-grid rw-references">${state.hypotheses.map(item => `<article class="rw-card">
      <h3>${safe(item.statement)}</h3>${item.evidence ? `<p>${safe(item.evidence)}</p>` : ""}
      <p class="rw-muted">${safe(goal.branches.find(branch => branch.id === item.branch)?.title)} · ${safe(state.metrics.find(metric => metric.id === item.metric)?.title)}</p>
      <label>Статус <select data-hypothesis-status="${safe(item.id)}">${options(hypothesisStatuses, item.status)}</select></label>
      <details class="rw-divider"><summary>План и результат</summary><form class="rw-form" data-form="hypothesis-result" data-id="${safe(item.id)}">
        <label>Сегмент<input name="segment" value="${safe(item.segment)}"></label><label>Период<input name="period" value="${safe(item.period)}"></label>
        <label>План и критерии<textarea name="plan">${safe(item.plan)}</textarea></label><label>Результат и следующий шаг<textarea name="result">${safe(item.result)}</textarea></label>
        <button type="submit" class="rw-map-open">Сохранить</button></form></details>
      ${button("Удалить", `data-delete-hypothesis="${safe(item.id)}"`)}</article>`).join("")}</div></section>`;
}
function sourcesView() {
  return `<p>Проверки выполняются на синтетических снимках. Файлы исследований остаются в этом браузере.</p>
    ${button("Обновить все источники", 'data-source="all"', true)}
    <div class="rw-control-table-wrap rw-references"><table class="rw-release-table rw-control-table">
      <thead><tr><th>Источник</th><th>Последняя операция</th><th>Действие</th></tr></thead>
      <tbody>${Object.entries(sourceNames).map(([id, label]) => {
        const last = state.sourceLog.find(entry => entry.source === id);
        return `<tr><th scope="row">${label}</th><td>${last ? `${safe(last.message)} · ${safe(last.date)}` : "Ещё не проверялся"}</td>
          <td>${button("Обновить", `data-source="${id}"`)}</td></tr>`;
      }).join("")}</tbody>
    </table></div>
    <details class="rw-card rw-references"><summary>Журнал обновлений</summary><ul class="rw-list">
      ${state.sourceLog.map(item => `<li>${safe(sourceNames[item.source])} · ${safe(item.date)} · ${safe(item.message)}</li>`).join("")}</ul></details>
    <section class="rw-card rw-references"><h3>Исследования и история загрузок</h3>
      <p>Формат JSON · снимок версии 1 с разделами coverage и scopes.</p>
      <form class="rw-form" data-form="upload"><label>Файл снимка<input type="file" name="snapshot" accept=".json,application/json" required></label>
        <button type="submit" class="rw-map-open">Загрузить</button></form>
      ${state.uploads.map(item => `<details class="rw-divider"><summary>${safe(item.name)}${item.id === state.researchId ? " · используется в анализе" : ""}</summary>
        ${button("Использовать в анализе", `data-use-upload="${safe(item.id)}"`)}
        <ul class="rw-list">${item.references.map((reference, index) => `<li>${safe(reference.kind)} · ${safe(reference.source)}, строка ${reference.row} · ${safe(reference.topic)}
          <select aria-label="Релевантность" data-mark-upload="${safe(item.id)}" data-index="${index}">
            ${options({include: "Включить", exclude: "Исключить"}, reference.excluded ? "exclude" : "include")}</select></li>`).join("")}</ul></details>`).join("")}
    </section>`;
}
function settingsView() {
  return `<details class="rw-card rw-references" open><summary>Правило обнаружения сигнала</summary>
    <form class="rw-form" data-form="settings"><label>Порог падения, %<input name="threshold" type="number" min="0.01" max="100" step="0.01" value="${safe(state.threshold)}" required></label>
      <button type="submit" class="rw-map-open">Сохранить и проверить</button></form></details>
    <details class="rw-card rw-references"><summary>Справочник метрик</summary>
      <dl class="rw-details">${state.metrics.map(metric => field(safe(metric.title), `${metric.formula} · ${metric.source} · ${metric.unit} · ${metric.frequency}`)).join("")}</dl>
      <form class="rw-form" data-form="metric"><label>Название<input name="title" required maxlength="180"></label><label>Формула<input name="formula" required maxlength="500"></label>
        <label>Источник<input name="source" required maxlength="180"></label><label>Единица<input name="unit" required maxlength="60"></label>
        <label>Периодичность<input name="frequency" required maxlength="100"></label><label>Разрезы<input name="segments" maxlength="160"></label>
        <label>Целевое значение<input name="target" maxlength="120"></label>
        <button type="submit" class="rw-map-open">Добавить метрику</button></form></details>
    <details class="rw-card rw-references"><summary>Ежедневная сводка менеджеру</summary>
      <form class="rw-form" data-form="digest"><label>Почта<input name="recipient" type="email" required value="${safe(state.digest.recipient)}"></label>
        <label>Время, МСК<input name="time" type="time" required value="${safe(state.digest.time)}"></label>
        <button type="submit" class="rw-map-open">Сохранить параметры</button></form>
      ${button("Предпросмотр сводки", "data-digest")}
      <p class="rw-muted">Отправка в демо не запускается.</p><div id="digest-preview"></div></details>`;
}
const views = {signals: signalsView, analysis: analysisView, releases: releasesView, report: reportView,
  control: controlView, goals: goalsView, sources: sourcesView, settings: settingsView};
function render() {
  document.querySelector(`#panel-${active}`).innerHTML =
    `<div class="rw-heading"><h2>${tabs[active]}</h2></div><p class="rw-muted" id="workspace-feedback" role="status"></p>${views[active]()}`;
}
function feedback(message) {
  document.querySelector("#workspace-feedback").textContent = storageAvailable ? message : `${message} Изменения доступны до закрытия страницы.`;
}
function logSourceResults(results) {
  const date = new Date().toLocaleString("ru-RU", {timeZone: "Europe/Moscow"}) + " МСК";
  state.sourceLog = [...results.map(result => ({...result, date})), ...state.sourceLog].slice(0, 40);
}
function logSources(ids, message) {
  logSourceResults(ids.map(source => ({source, message})));
}
async function refreshSources(ids) {
  const serverSources = ["sales", "releases", "backlog"];
  let current;
  feedback("Проверяем источники…");
  if (ids.some(id => serverSources.includes(id))) {
    try {
      const response = await fetch(`/api/workspace/preview?threshold=${state.threshold}`);
      if (response.ok) current = (await response.json()).card;
    } catch {
      // The journal records the failure while the current analysis remains available.
    }
  }
  const messages = {
    analytics: "Тестовый контур · рабочий счётчик не подключён",
    sales: current ? `Проверены недельные индексы для двух семейств. Источник: ${current.signal.source}.` : "",
    releases: current ? `Проверено записей: ${current.evidence.filter(item => item.source === "Релизы").length}.` : "",
    backlog: current ? `Бэклог в снимке: ${current.evidence.filter(item => item.source === "Бэклог_задачи").length}. В списке контроля: ${Object.keys(state.tasks).length}.` : "",
    research: state.researchId ? "Проверен активный локальный снимок" : "Ожидается загрузка снимка"
  };
  logSourceResults(ids.map(source => ({source, message: messages[source] || "Снимок недоступен. Повторите проверку."})));
  commit("Результаты проверки добавлены в журнал.");
}
function commit(message) {
  save();
  render();
  feedback(message);
}
function suggest(evidence) {
  if (state.hypotheses.some(item => item.evidence === evidence)) {
    feedback("Гипотеза с таким основанием уже есть.");
    return;
  }
  state.hypotheses.unshift({id: idOf(), status: "draft", branch: "selection", metric: "cart", evidence,
    statement: "Часть успешных добавлений в корзину не регистрируется в аналитике."});
  commit("Черновик гипотезы добавлен.");
}
document.querySelector("#release-workspace").addEventListener("click", event => {
  const action = event.target.closest("button");
  if (!action || action.disabled) return;
  const data = action.dataset;
  if (data.tab) openTab(data.tab);
  if (data.outcome) outcome = data.outcome;
  if (data.release) { selectedRelease = data.release; openTab("report"); }
  else if (data.outcome) render();
  if (action.hasAttribute("data-run")) { openTab("analysis"); loadAnalysis(true); }
  if (data.preview) loadAnalysis(false, Number(data.preview));
  if (action.hasAttribute("data-track") && taskChoices[outcome]?.[1]) {
    state.tasks[outcome] ??= {status: "waiting"};
    save();
    openTab("control");
  }
  if (action.hasAttribute("data-jira") && taskChoices[outcome]?.[1]) {
    const [ , title, description] = taskChoices[outcome];
    const payload = {title, description, relatedTask: "T-08", release: "R-09", tag: "сгенерирована ИИ-помощником"};
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], {type: "application/json"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = "jira-draft.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    state.jira[outcome] = true;
    commit("Демонстрационный черновик Jira подготовлен.");
  }
  if (data.source) {
    refreshSources(data.source === "all" ? Object.keys(sourceNames) : [data.source]);
  }
  if (data.useUpload) {
    state.researchId = data.useUpload;
    logSources(["research"], "Выбран снимок");
    commit("Снимок применяется к анализу релизов.");
  }
  if (action.hasAttribute("data-suggest")) {
    if (card?.signal.signal_detected) suggest("Сигнал · индекс самостоятельных заказов");
    else feedback("Нет подтверждённого сигнала для черновика.");
  }
  if (data.deleteHypothesis && confirm("Удалить гипотезу?")) {
    state.hypotheses = state.hypotheses.filter(item => item.id !== data.deleteHypothesis);
    commit("Гипотеза удалена.");
  }
  if (action.hasAttribute("data-digest")) {
    const preview = document.querySelector("#digest-preview");
    preview.textContent = `Демо-сводка на ${state.digest.time} МСК. Получатель: ${state.digest.recipient || "ещё не указан"}. Задач на контроле: ${Object.keys(state.tasks).length}. ${notice}`;
  }
});
panels.addEventListener("change", event => {
  const element = event.target;
  const data = element.dataset;
  if (element.hasAttribute("data-report-select")) { selectedRelease = element.value; render(); }
  if (element.hasAttribute("data-release-status")) {
    const record = state.release[selectedRelease] ?? {evidence: "", checks: []};
    const form = new FormData(element.form);
    state.release[selectedRelease] = {status: element.value, evidence: form.get("evidence")?.trim() ?? record.evidence,
      checks: element.value === "released" ? [] : (form.getAll("checks").length ? form.getAll("checks") : record.checks)};
    commit("Статус релиза обновлён.");
  }
  if (data.controlStatus && state.tasks[data.controlStatus]) {
    state.tasks[data.controlStatus].status = element.value;
    if (element.value === "gap") suggest(`Контроль · цель не достигнута · ${taskChoices[data.controlStatus][1]}`);
    save();
  }
  if (data.hypothesisStatus) {
    const item = state.hypotheses.find(hypothesis => hypothesis.id === data.hypothesisStatus);
    if (item) { item.status = element.value; save(); feedback("Статус гипотезы обновлён."); }
  }
  if (data.markUpload) {
    const reference = state.uploads.find(item => item.id === data.markUpload)?.references[Number(data.index)];
    if (reference) { reference.excluded = element.value === "exclude"; save(); feedback("Разметка сохранена."); }
  }
});
async function importResearch(file) {
  try {
    if (!file?.name || file.size > 2_000_000) throw new Error();
    const data = JSON.parse(await file.text());
    if (data.version !== 1 || !data.coverage || !data.scopes || typeof data.scopes !== "object") throw new Error();
    const kinds = {interviews: "Интервью", market: "Конкурентное исследование", feedback: "Обратная связь"};
    const references = [];
    for (const [scope, rows] of Object.entries(data.scopes)) {
      if (!Array.isArray(rows)) throw new Error();
      for (const row of rows) {
        if (!row || !Object.hasOwn(kinds, row.kind) || typeof row.source !== "string" || typeof row.topic !== "string" ||
          !Number.isInteger(row.row) || row.row <= 0 || references.length >= 150) throw new Error();
        const release = typeof row.release === "string" ? row.release : ({orders: "R-09", login: "R-08"})[scope];
        references.push({release, kind: kinds[row.kind], source: row.source.slice(0, 200), row: row.row, topic: row.topic.slice(0, 250)});
      }
    }
    const item = {id: idOf(), name: file.name.slice(0, 180), references};
    state.uploads.unshift(item);
    state.researchId = item.id;
    logSources(["research"], `Загружен снимок ${item.name}`);
    commit("Снимок загружен.");
  } catch {
    logSources(["research"], "Ошибка загрузки. Сохранён активный снимок.");
    commit("Проверьте формат JSON и размер файла.");
  }
}
panels.addEventListener("submit", event => {
  const form = event.target;
  const kind = form.dataset.form;
  if (!kind) return;
  event.preventDefault();
  const data = new FormData(form);
  const fields = Object.fromEntries(data);
  if (kind === "upload") { importResearch(data.get("snapshot")); return; }
  if (kind === "goal") Object.assign(state.goal, fields);
  if (kind === "branch") state.goal.branches.push({id: idOf(), title: fields.title, metrics: data.getAll("metrics")});
  if (kind === "branch-edit") Object.assign(state.goal.branches.find(item => item.id === form.dataset.id), {title: fields.title, metrics: data.getAll("metrics")});
  if (kind === "metric") {
    if (state.metrics.some(metric => metric.title.toLocaleLowerCase("ru-RU") === fields.title.trim().toLocaleLowerCase("ru-RU"))) {
      feedback("Метрика с таким названием уже есть.");
      return;
    }
    state.metrics.push({id: idOf(), ...fields});
  }
  if (kind === "hypothesis") state.hypotheses.unshift({id: idOf(), status: "draft", ...fields});
  if (kind === "hypothesis-result") Object.assign(state.hypotheses.find(item => item.id === form.dataset.id), fields);
  if (kind === "digest") state.digest = fields;
  if (kind === "release" && fields.evidence !== undefined) state.release[selectedRelease] = {status: fields.status, evidence: fields.evidence.trim(), checks: data.getAll("checks")};
  if (kind === "settings") {
    state.threshold = Number(fields.threshold);
    save();
    openTab("signals");
    loadAnalysis(false);
    return;
  }
  commit("Сохранено.");
});

openTab("signals", false);
loadAnalysis(false);
