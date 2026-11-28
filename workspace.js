(() => {
  const root = document.getElementById('release-workspace');
  const tabs = [...root.querySelectorAll('[role="tab"]')];
  function openTab(selected) {
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
    }
    selected.focus();
    if (selected.id === 'rw-data-tab') renderSourceOverview();
  }
  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener('click', () => openTab(tab));
    tab.addEventListener('keydown', event => {
      const next = {ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1}[event.key];
      if (next === undefined) return;
      event.preventDefault();
      openTab(tabs[next]);
    });
  }
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-open-tab], [data-focus-section]');
    if (!button) return;
    if (button.dataset.controlRelease) {
      selectedReleaseOutcomes.set(button.dataset.controlRelease, Number(button.dataset.releaseOutcome));
      showReleaseReport(button.dataset.controlRelease);
    }
    if (button.dataset.analysis) {
      if (button.dataset.taskOutcome) selectedOutcomes.set(button.dataset.analysis, button.dataset.taskOutcome);
      selectAnalysis(button.dataset.analysis);
    }
    if (button.dataset.openTab) openTab(document.getElementById(button.dataset.openTab));
    if (button.dataset.ruleMetric && metric.value !== button.dataset.ruleMetric) {
      metric.value = button.dataset.ruleMetric;
      metric.dispatchEvent(new Event('input', {bubbles: true}));
      metric.dispatchEvent(new Event('change'));
    }
    if (button.dataset.focusSection) {
      const section = document.getElementById(button.dataset.focusSection);
      if (section instanceof HTMLDetailsElement) {
        section.open = true;
        section.querySelector('summary').focus();
      } else {
        section.querySelector('button').focus();
      }
    }
  });
  for (const button of root.querySelectorAll('[data-close-dialog]')) {
    button.addEventListener('click', () => button.closest('dialog').close());
  }
  const releaseProduct = root.querySelector('#rw-release-product');
  const releaseAnalysis = root.querySelector('#rw-release-analysis');
  const releaseCount = root.querySelector('#rw-release-count');
  const releaseStatusFilter = root.querySelector('#rw-release-status-filter');
  const releaseRows = [...root.querySelectorAll('[data-release-product]')];
  const demoReleaseId = 'ДЕМО-R-12';
  const releaseStatuses = {
    planned: ['Запланирован', 'low_volume'],
    in_progress: ['В работе', 'rule'],
    released: ['Выпущен', 'normal'],
    verified: ['Успех подтверждён', 'normal'],
    closed: ['Закрыт', 'normal'],
    postponed: ['Отложен', 'rule'],
    cancelled: ['Отменён', 'problem'],
    held: ['Проведена', 'normal']
  };
  const releaseStatusStorageKey = 'softline-release-statuses-v1';
  const releaseStatusOverrides = new Map();
  const releaseReviews = new Map();
  for (const [status, [label]] of Object.entries(releaseStatuses)) releaseStatusFilter.append(new Option(label, status));
  const journalSnapshots = {
    original: {task: 'T-08 открыта. Релиз исправления не назначен.'},
    planned: {task: 'Демо: T-08 запланирована в ДЕМО-R-12.', release: 'Запланирован', control: 'Ожидает релиза исправления', next: 'Подготовить проверку корзины и контрольный замер после выпуска.'},
    released: {task: 'Демо: T-08 выпущена в ДЕМО-R-12. Нужен повторный замер.', release: 'Выпущен', control: 'Ожидает данных после выпуска', next: 'Проверить событие корзины и дождаться четырёх полных недель для замера индекса.'}
  };
  let journalName = 'original';
  try {
    const saved = JSON.parse(localStorage.getItem(releaseStatusStorageKey));
    if (Object.hasOwn(journalSnapshots, saved?.journal)) journalName = saved.journal;
    for (const row of releaseRows) {
      const id = row.dataset.releaseId;
      const status = saved?.statuses?.[id];
      if (statusOptions(id).includes(status)) releaseStatusOverrides.set(id, status);
      const review = saved?.reviews?.[id];
      if (review && typeof review.evidence === 'string' && Array.isArray(review.checks)) releaseReviews.set(id, review);
    }
  } catch {
    // The imported status remains available when browser storage cannot be read.
  }
  let journal = effectiveJournal();
  function statusOptions(id) {
    const campaign = id === 'R-10';
    return ['planned', 'in_progress', campaign ? 'held' : 'released', 'verified', 'closed', 'postponed', 'cancelled'];
  }
  function releaseStatus(id) {
    return releaseStatusOverrides.get(id) ?? (id === 'R-10' ? 'held' : id === demoReleaseId && journalName !== 'released' ? 'planned' : 'released');
  }
  function effectiveJournal() {
    if (journalName === 'original') return journalSnapshots.original;
    const status = releaseStatus(demoReleaseId);
    if (['released', 'verified', 'closed'].includes(status)) return journalSnapshots.released;
    if (status === 'planned') return journalSnapshots.planned;
    return {
      task: 'Демо: T-08 связана с ДЕМО-R-12.',
      release: releaseStatuses[status][0],
      control: releaseStatuses[status][0],
      next: 'Сверить план выпуска исправления перед контрольным замером.'
    };
  }
  function saveReleaseStatuses() {
    try {
      localStorage.setItem(releaseStatusStorageKey, JSON.stringify({
        journal: journalName,
        statuses: Object.fromEntries(releaseStatusOverrides),
        reviews: Object.fromEntries(releaseReviews)
      }));
      return true;
    } catch {
      return false;
    }
  }
  function filterReleases() {
    let visibleCount = 0;
    let availableCount = 0;
    for (const row of releaseRows) {
      const id = row.dataset.releaseId;
      const available = id !== demoReleaseId || Boolean(journal.release);
      if (available) availableCount++;
      const sameProduct = releaseProduct.value === 'all' || row.dataset.releaseProduct === releaseProduct.value;
      const status = releaseStatus(id);
      const badge = row.querySelector('.rw-health');
      [badge.textContent, badge.dataset.health] = releaseStatuses[status];
      const sameStatus = releaseStatusFilter.value === 'all' || releaseStatusFilter.value === status;
      row.hidden = !available || !sameProduct || !sameStatus || (releaseAnalysis.checked && !releaseReports[id]);
      if (!row.hidden) visibleCount++;
    }
    releaseCount.textContent = `Показано ${visibleCount} из ${availableCount}`;
  }
  releaseProduct.addEventListener('change', filterReleases);
  releaseStatusFilter.addEventListener('change', filterReleases);
  releaseAnalysis.addEventListener('change', filterReleases);
  const releaseReports = {
    'R-09': {
      goal: 'Упростить самостоятельный подбор и покупку лицензии Kaspersky.',
      quality: 'Индекс рассчитан по сопоставимым полным неделям. Событие корзины почти не фиксируется. На анализ визитов влияют смена учёта R-08 и рассылка R-10.',
      result: 'Индекс самостоятельных заказов: 165,85 → 109,67 (−33,9%). Начала недель: база 29.06–21.09, после релиза 05.10–09.11. Порог сигнала 20% превышен. Цель успеха на запуск в выгрузке не зафиксирована.',
      path: 'Выбор лицензии → корзина → заказ. Картина до корзины неполная. У Astra индекс вырос на 3,0%, но это сравнение для контекста.',
      verdict: 'Сначала проверить корзину и разметку',
      next: 'Пройти покупательский путь и сверить событие. T-07 закрыта, T-08 открыта. После исправления проверить корзину и повторить расчёт индекса за четыре полные недели.',
      analysis: 'orders'
    },
    'R-11': {
      goal: 'Измерять вывод, просмотр и переходы по рекомендациям в личном кабинете.',
      quality: 'После релиза есть сопоставимые наблюдения по просмотрам и кликам. До новой разметки сопоставимой базы CTR нет. Заказы с показами не связаны.',
      result: '26.10–22.11, все устройства: 505 визитов с просмотром, 3 визита с кликом, CTR 0,59%. Разметка даёт наблюдаемый ряд, а объёма кликов мало для решения по эффективности блока.',
      path: 'Показ → просмотр → переход → заказ. Последний шаг пока нельзя связать с рекомендацией.',
      verdict: 'Продолжить измерение',
      next: 'Связать показ и переход с самостоятельным заказом, затем оценить воронку на сопоставимой выборке. T-05 завершена.',
      analysis: 'recommendations'
    },
    'R-08': {
      goal: 'Изменить механизм входа в интернет-магазин.',
      quality: 'По журналу релизов с 29.09 по 05.10 терялись источники трафика, с 06.10 визитные показатели несопоставимы с предыдущим режимом.',
      result: 'Зафиксирован разрыв ряда визитов. В текущем разборе долю визитов с подбором Astra сравниваем в пределах периода после перехода.',
      verdict: 'Сравнивать визиты внутри нового режима учёта',
      next: 'Сверить полноту источников в новых периодах и исключать переходные недели из базы. Для оценки самого механизма входа нужны показатели успешности авторизации.',
      analysis: 'cfg_reach_rate'
    },
    'R-07': {
      goal: 'Дать клиенту поиск товаров магазина из личного кабинета.',
      quality: 'Справочник описывает метрику поиска из ЛК, но ряд событий в исторической выгрузке отсутствует.',
      result: 'Эффект на использование поиска по имеющимся данным оценить нельзя. T-06 завершена.',
      verdict: 'Проверить разметку поиска',
      next: 'Воспроизвести поиск из ЛК и проверить поступление события. Затем измерять путь от поиска к странице товара.'
    },
    'R-06': {
      goal: 'Начать измерять клики по товарам и добавления в корзину из подбора Astra.',
      quality: 'События доступны с 24.08. Для сравнения с ноябрём используется база из полных недель после смены учёта R-08.',
      result: 'Десктоп, Astra: 47 добавлений из 523 открытий в базе (9,0%) и 20 из 231 за 16–22.11 (8,7%). Порог падения 3 п.п. не пересечён.',
      path: 'Открытие подбора → клик по товару → добавление. Статус основан на добавлениях, связь с покупкой требует отдельного измерения.',
      verdict: 'Оставить показатель в мониторинге',
      next: 'Проверять стабильность разметки и продолжить сверку конверсии в том же разрезе.'
    },
    'R-05': {
      goal: 'Улучшить просмотр рекомендаций в карусели, включая мобильные устройства.',
      quality: 'Разметка показов и просмотров появилась позже в R-11. Для оценки этой правки нужна сопоставимая мобильная воронка до и после R-05.',
      result: 'Для R-05 отдельный эффект на мобильное использование в выгрузке не выделен. Поздний CTR относится ко всем устройствам и периоду после R-11.',
      verdict: 'Проверить мобильный сценарий',
      next: 'Сверить работу прокрутки в тестовом ЛК. Для будущих правок заранее зафиксировать метрики просмотра и перехода по устройствам.',
      analysis: 'recommendations'
    },
    'R-04': {
      goal: 'Помочь покупателям найти дополняющий товар среди рекомендаций в ЛК.',
      quality: 'Клики собираются с R-04. Сопоставимые показы и просмотры доступны после R-11. Связь с самостоятельной покупкой пока не измеряется.',
      result: 'В позднем окне 26.10–22.11 по всем устройствам есть 3 визита с кликом из 505 с просмотром. Это наблюдение по работающему блоку, эффект запуска R-04 отдельно оценить нельзя.',
      path: 'Рекомендация → переход → самостоятельная покупка. Покупка остаётся ключевым недостающим шагом.',
      verdict: 'Проверить путь от рекомендации к заказу',
      next: 'Восстановить связь с заказом и проверить, понимают ли пользователи, почему предложен товар. T-04 и T-05 завершены.',
      analysis: 'recommendations'
    },
    'R-03': {
      goal: 'Перевести аналитику конфигуратора на единое событие с параметром шага.',
      quality: 'По журналу релизов события конфигуратора до 04.06 недоступны. Новая схема позволяет локализовать наблюдаемые потери между шагами.',
      result: 'Astra, 16–22.11: на переход 1 → 2 приходится 25 из 72 наблюдаемых потерь (34,7%, ориентир 30%). Это сигнал, который виден новой разметке.',
      verdict: 'Сверить полноту событий на проблемном переходе',
      next: 'Пройти шаги вручную и проверить параметры событий. T-03 закрыта. Отдельные пропуски оформлять с воспроизведением.',
      analysis: 'cfg_step_dropoff'
    },
    'R-02': {
      goal: 'Упростить прохождение шагов Astra и выбор параметров.',
      quality: 'Сопоставимые события шагов доступны с R-03, после выпуска R-02. Для исторической оценки изменения шагов базы до R-02 нет.',
      result: 'В позднем окне 16–22.11 на переход 1 → 2 приходится 34,7% наблюдаемых потерь. Эта доля показывает место для проверки текущего интерфейса.',
      verdict: 'Проверить актуальный переход 1 → 2',
      next: 'Сверить вопрос и правила пропуска шага с требованиями T-02. При подтверждении проблемы подготовить отдельную задачу.',
      analysis: 'cfg_step_dropoff'
    },
    'R-01': {
      goal: 'Помочь клиентам подобрать нужную лицензию Astra через пошаговый конфигуратор.',
      quality: 'Разметка шагов доступна с R-03. Сопоставимых показателей входа в подбор до запуска R-01 в выгрузке нет.',
      result: 'В текущем десктопном мониторинге доля визитов с подбором в неделю 16–22.11 снизилась с базы 47,2% до 41,3%. Обе оценки относятся к периоду после R-08.',
      path: 'Страница семейства → вход в подбор → завершение. Доступное сравнение указывает на вход, а доля завершений осталась в пределах порога.',
      verdict: 'Проверить, как клиенты находят вход в подбор',
      next: 'Проверить видимость входа и регистрацию открытия. T-01 завершена.',
      analysis: 'cfg_reach_rate'
    }
  };
  const releaseEvidence = {
    'R-09': [
      ['«Продажи»', 'Kaspersky Endpoint Security, самостоятельные заказы. Среднее простых недельных индексов: 13 недель до и 6 недель после. Неделя с 28.09 исключена из-за выпуска внутри недели.'],
      ['Расчёт', 'Средние недельные индексы: база 2 156 / 13, после выпуска 658 / 6. В выгрузке представлены индексы самостоятельных заказов.'],
      ['«Релизы» и «Бэклог_задачи»', 'R-08/R-10 — сопутствующие изменения, T-08 — открытая задача по событию корзины.']
    ],
    'R-11': [
      ['«Метрики_данные»', 'lk_reco_ctr, все устройства. Единица наблюдения — визит.'],
      ['Как посчитан итог', 'Сумма кликов / сумма просмотров: 3/505 = 0,59%. Неделя выпуска с 19.10 исключена. Связи с заказом в ряду нет.']
    ],
    'R-08': [
      ['«Релизы», R-08', 'Смена входа 29.09. Запись о потере источников до 05.10 и несопоставимости визитов со старым режимом с 06.10.'],
      ['«Метрики_данные», cfg_reach_rate', 'Astra, десктоп: база 12–18.10 и 26.10–01.11 — 523/1109. Сравнение 16–22.11 — 231/559. И числитель, и знаменатель из нового режима учёта.']
    ],
    'R-07': [
      ['«Метрики_справочник» и «Метрики_данные»', 'lk_search_to_store описана в справочнике. В листе наблюдений нет строк с этим кодом.'],
      ['«Релизы» и «Бэклог_задачи»', 'R-07 выпущен 16.09, T-06 завершена. Записи подтверждают поставку функции.']
    ],
    'R-06': [
      ['«Метрики_данные», cfg_add_to_cart_rate', 'Astra, десктоп. База 12–18.10 и 26.10–01.11: 19/287 и 28/236. За 16–22.11: 20/231. Числитель — добавления, знаменатель — открытия.'],
      ['«Метрики_справочник»', 'Порог сигнала — падение больше 3 п.п. Расходящиеся режимы учёта до и после R-08 требуют отдельных баз.']
    ],
    'R-05': [
      ['«Релизы» и «Бэклог_задачи»', 'R-05 выпущен 20.08, T-05 охватывает несколько выпусков блока.'],
      ['«Метрики_данные»', 'lk_reco_click_visits доступна по устройствам. Сопоставимый знаменатель для CTR вокруг R-05 отсутствует. Итоговый ряд lk_reco_ctr после R-11 объединяет устройства.']
    ],
    'R-04': [
      ['«Релизы» и «Метрики_данные»', 'R-04, 06.08: запущен блок и сбор lk_reco_click_visits. Наблюдения относятся к более поздней разметке R-11.'],
      ['Позднее наблюдение', 'За 26.10–22.11: 3 визита с кликом из 505 с просмотром. Знаменатель вокруг самого запуска по той же методике недоступен.']
    ],
    'R-03': [
      ['«Метрики_данные»', 'cfg_step_dropoff, Astra, все устройства, неделя с 16.11. Шаг 1 — 252 визита, шаг 2 — 227, шаг 12 — 180.'],
      ['Как посчитаны потери', '25 = 252 − 227, 72 = 252 − 180, доля перехода в общих потерях — 25/72. Это не доля ушедших от всех посетителей первого шага.']
    ],
    'R-02': [
      ['«Релизы» и «Бэклог_задачи»', 'R-02 выпущен 12.05, T-02 завершена. События шагов доступны только с R-03 от 04.06.'],
      ['«Метрики_данные»', 'В ноябрьском наблюдении Astra шаг 1 достигли 252 визита, шаг 2 — 227, последний — 180. Эти числа описывают текущий путь.']
    ],
    'R-01': [
      ['«Релизы» и «Бэклог_задачи»', 'R-01 выпущен 06.04, T-01 завершена. События конфигуратора доступны с 04.06.'],
      ['«Метрики_данные», cfg_reach_rate', 'Astra, десктоп: 523 открытия из 1109 визитов в базе 12–18.10 и 26.10–01.11, 231 из 559 за 16–22.11. Это мониторинг после R-08.']
    ]
  };
  const recommendationRows = [
    ['26.10–01.11', '1 / 118', '0,85%'],
    ['02–08.11', '0 / 117', '0%'],
    ['09–15.11', '2 / 131', '1,53%'],
    ['16–22.11', '0 / 139', '0%'],
    ['Итого', '3 / 505', '0,59%']
  ];
  const astraReachRows = [
    ['База · 12–18.10 и 26.10–01.11', '523 / 1 109', '47,2%'],
    ['Сравнение · 16–22.11', '231 / 559', '41,3%']
  ];
  const astraStepRows = [
    ['Шаг 1', '252', 'Начали подбор'],
    ['Шаг 2', '227', '25 потерь на переходе'],
    ['Последний шаг', '180', '72 потери по всему пути']
  ];
  const releaseMeasurements = {
    'R-09': {
      source: 'Продажи · исторические агрегаты Softline · Kaspersky Endpoint Security',
      columns: ['Начало недели / окно', 'Недельные индексы', 'Индекс'],
      rows: [
        ['База · 29.06–21.09', '2 156 / 13 недель', '165,85'],
        ['05.10', '1 неделя', '123'], ['12.10', '1 неделя', '103'], ['19.10', '1 неделя', '82'],
        ['26.10', '1 неделя', '144'], ['02.11', '1 неделя', '62'], ['09.11', '1 неделя', '144'],
        ['Среднее после выпуска', '658 / 6 недель', '109,67']
      ]
    },
    'R-11': {source: 'Яндекс.Метрика · историческая выгрузка · ЛК, все устройства', columns: ['Неделя', 'Визиты с кликом / с просмотром', 'CTR'], rows: recommendationRows},
    'R-04': {source: 'Яндекс.Метрика · позднее окно после R-11 · ЛК, все устройства', columns: ['Неделя', 'Визиты с кликом / с просмотром', 'CTR'], rows: recommendationRows},
    'R-08': {source: 'Яндекс.Метрика · историческая выгрузка · Astra, десктоп после R-08', columns: ['Период', 'Открытия / визиты', 'Доля'], rows: astraReachRows},
    'R-01': {source: 'Яндекс.Метрика · позднее наблюдение после R-08 · Astra, десктоп', columns: ['Период', 'Открытия / визиты', 'Доля'], rows: astraReachRows},
    'R-03': {source: 'Яндекс.Метрика · историческая выгрузка · Astra, все устройства, 16–22.11', columns: ['Этап', 'Визиты', 'Наблюдение'], rows: astraStepRows},
    'R-02': {source: 'Яндекс.Метрика · позднее наблюдение после R-03 · Astra, все устройства, 16–22.11', columns: ['Этап', 'Визиты', 'Наблюдение'], rows: astraStepRows},
    'R-06': {
      source: 'Яндекс.Метрика · историческая выгрузка · Astra, десктоп',
      columns: ['Период', 'Добавления / открытия', 'Конверсия'],
      rows: [['12–18.10', '19 / 287', '6,6%'], ['26.10–01.11', '28 / 236', '11,9%'], ['Итого по базе', '47 / 523', '9,0%'], ['16–22.11', '20 / 231', '8,7%']]
    }
  };
  function releaseDataTable(columns, rows) {
    return `<table class="rw-release-table"><thead><tr>${columns.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([label, ...values]) => `<tr><th scope="row">${label}</th>${values.map(value => `<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  const reportSelect = root.querySelector('#rw-release-report-select');
  const reportEmpty = root.querySelector('#rw-release-report-empty');
  const reportContent = root.querySelector('#rw-release-report-content');
  reportSelect.append(new Option('Выберите релиз', ''));
  reportSelect.addEventListener('change', () => showReleaseReport(reportSelect.value));
  for (const row of releaseRows) {
    const id = row.dataset.releaseId;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'rw-map-open';
    button.dataset.releaseReport = id;
    button.textContent = 'Анализ релиза';
    row.querySelector('article').append(button);
    if (id !== demoReleaseId) reportSelect.append(new Option(`${id} · ${row.querySelector('h3').textContent}`, id));
    button.addEventListener('click', () => {
      showReleaseReport(id);
      openTab(root.querySelector('#rw-release-report-tab'));
      reportContent.querySelector('h2').focus();
    });
  }
  function updateDemoReleaseOption() {
    const option = Array.from(reportSelect.options).find(item => item.value === demoReleaseId);
    if (journal.release && !option) reportSelect.append(new Option(`${demoReleaseId} · Исправление события корзины`, demoReleaseId));
    if (!journal.release && option) option.remove();
  }
  function bindReleaseStatus(id) {
    const editor = reportContent.querySelector('#rw-release-status-editor');
    const select = editor.querySelector('select');
    const feedback = editor.querySelector('output');
    const checks = reportContent.querySelector('#rw-release-checks');
    const evidence = checks.querySelector('textarea');
    const items = [...checks.querySelectorAll('input')];
    const guidance = reportContent.querySelector('#rw-release-review-guidance');
    const launchStatus = id === 'R-10' ? 'held' : 'released';
    const review = releaseReviews.get(id) ?? {evidence: '', checks: []};
    evidence.value = review.evidence;
    for (const item of items) item.checked = review.checks.includes(item.value);
    for (const status of statusOptions(id)) select.append(new Option(releaseStatuses[status][0], status));
    function refresh() {
      const current = releaseStatus(id);
      const locked = ['verified', 'closed'].includes(current);
      const ready = Boolean(evidence.value.trim()) && items.every(item => item.checked);
      select.value = current;
      select.querySelector('[value="verified"]').disabled = !locked && !(current === launchStatus && ready);
      select.querySelector('[value="closed"]').disabled = !locked;
      checks.disabled = locked;
      for (const item of items) item.disabled = current !== launchStatus && !locked;
      guidance.textContent = current === 'closed' ? 'Релиз закрыт.'
        : current === 'verified' ? 'Успех подтверждён. Теперь можно выбрать «Закрыт».'
        : current !== launchStatus ? `Проверку можно подготовить заранее. Подтверждение успеха доступно после статуса «${releaseStatuses[launchStatus][0]}».`
        : ready ? 'Проверка заполнена. Теперь можно выбрать «Успех подтверждён».'
        : 'Запишите критерий и фактический результат, затем подтвердите все три пункта.';
    }
    function saveReview() {
      releaseReviews.set(id, {evidence: evidence.value, checks: items.filter(item => item.checked).map(item => item.value)});
      const saved = saveReleaseStatuses();
      feedback.textContent = saved ? '' : 'Проверка сохранится до закрытия страницы.';
      refresh();
    }
    evidence.addEventListener('input', saveReview);
    for (const item of items) item.addEventListener('change', saveReview);
    select.addEventListener('change', () => {
      if (!select.selectedOptions.length || select.selectedOptions[0].disabled) {
        refresh();
        return;
      }
      const next = select.value;
      const previous = releaseStatus(id);
      if ((['verified', 'closed'].includes(previous) && !['verified', 'closed'].includes(next))
        || (previous === launchStatus && next !== 'verified')) {
        for (const item of items) item.checked = false;
        releaseReviews.set(id, {evidence: evidence.value, checks: []});
      }
      releaseStatusOverrides.set(id, next);
      if (id === demoReleaseId) applyJournal();
      else filterReleases();
      const saved = saveReleaseStatuses();
      feedback.textContent = saved ? `Статус обновлён в сводке: ${releaseStatuses[next][0]}.`
        : 'Статус обновлён в сводке и сохранится до закрытия страницы.';
      refresh();
    });
    refresh();
  }
  function showReleaseReport(id) {
    const report = releaseReports[id];
    const row = releaseRows.find(item => item.dataset.releaseId === id && (id !== demoReleaseId || journal.release));
    reportSelect.value = row ? id : '';
    reportEmpty.hidden = Boolean(row);
    reportContent.hidden = !row;
    if (!row) return;
    const measurements = releaseMeasurements[id];
    const label = row.querySelector('h3').textContent;
    const date = row.querySelector('time')?.dateTime.split('-').reverse().join('.');
    const heading = `
      <div class="rw-heading">
        <div><p class="rw-meta">${id}${date ? ` · Дата в выгрузке ${date}` : ' · Демо-сценарий'}</p><h2 tabindex="-1">${label}</h2>
          ${report ? `<p class="rw-subtitle">${report.goal}</p>` : ''}</div>
        <div class="rw-analysis-tools rw-release-status-editor" id="rw-release-status-editor">
          <label>Статус <select aria-describedby="rw-release-review-guidance"></select></label><output class="rw-muted" aria-live="polite"></output>
        </div>
      </div>`;
    const verification = `
      <section class="rw-card rw-references" aria-labelledby="rw-release-review-title">
        <h3 id="rw-release-review-title">Проверка успешного запуска</h3>
        ${id === 'R-09' ? '<p class="rw-spaced">В выгрузке нет согласованного порога успеха запуска. Сначала зафиксируйте целевое значение и период проверки самостоятельных заказов.</p>' : ''}
        ${id === demoReleaseId ? '<p class="rw-spaced">Демо-критерий: событие корзины регистрируется, средний индекс самостоятельных заказов достигает 160 за четыре полные недели после недели исправления.</p>' : ''}
        <p id="rw-release-review-guidance" class="rw-muted rw-spaced" aria-live="polite"></p>
        <fieldset id="rw-release-checks">
          <legend>Условия закрытия</legend>
          <label class="rw-release-review-evidence">Критерий и фактический результат
            <textarea rows="2" maxlength="1000" placeholder="Метрика, целевое значение, факт, период и источник"></textarea>
          </label>
          <label><input type="checkbox" value="metric"> Цель достигнута на согласованном периоде после запуска</label>
          <label><input type="checkbox" value="health"> Ключевой сценарий работает, контрольные метрики в допустимых пределах</label>
          <label><input type="checkbox" value="followup"> Блокирующих проблем нет, оставшиеся действия зафиксированы</label>
        </fieldset>
      </section>`;
    if (!report) {
      reportContent.innerHTML = `${heading}
        <section class="rw-card rw-references"><h3>Контекст</h3><p data-release-journal-note></p>
        <p class="rw-muted rw-spaced">Расчёт эффекта для этой записи отсутствует. Критерий и результат проверки можно добавить ниже.</p></section>${verification}`;
      reportContent.querySelector('[data-release-journal-note]').textContent = row.querySelector('h3 + p').textContent;
      bindReleaseStatus(id);
      return;
    }
    const followupLink = !report.analysis ? '' : report.analysis === 'recommendations'
      ? '<button type="button" class="rw-map-open" data-open-tab="rw-goals-tab" data-focus-section="rw-recommendation-goal">К метрикам рекомендаций</button>'
      : `<button type="button" class="rw-map-open" data-open-tab="rw-card-tab" data-analysis="${report.analysis}">К разбору сигнала</button>`;
    const nextAction = followupLink || (id === 'R-07'
      ? '<button type="button" class="rw-map-open" data-show-metric="17">К метрике поиска</button>'
      : '<button type="button" class="rw-map-open" data-show-metric="9">К метрике корзины Astra</button>');
    reportContent.innerHTML = `${heading}
      <div class="rw-grid rw-references">
        <section class="rw-card"><h3>Что показал релиз</h3>
          <p><b>Качество данных.</b> ${report.quality}</p>
          <div class="rw-divider"><b>Фактический результат</b><p>${report.result}</p></div>
          ${report.path ? `<div class="rw-divider"><b>Путь пользователя</b><p>${report.path}</p></div>` : ''}
        </section>
        <section class="rw-card rw-action" id="rw-release-next-actions"><h3>Следующие действия</h3>
          <p><b>${report.verdict}</b></p>
          <p class="rw-spaced">${id === 'R-09' && journal.release ? `${journal.task} ${journal.next}` : report.next}</p>
          ${nextAction}</section>
      </div>
      <section class="rw-card rw-references" id="rw-release-data"><h3>Данные для вывода</h3>
        ${measurements
          ? `<p class="rw-muted">${measurements.source}</p>${releaseDataTable(measurements.columns, measurements.rows)}`
          : '<p class="rw-muted">Сопоставимого числового ряда для этого вывода в выгрузке нет.</p>'}
        <details${measurements ? '' : ' open'}><summary>Источники и методы расчёта</summary>
          ${releaseDataTable(['Источник', 'Как использован'], releaseEvidence[id])}
        </details>
      </section>${verification}`;
    const researchScope = id === 'R-09' ? 'orders' : id === 'R-07' ? 'lk_search' : id === 'R-08' ? 'login'
      : ['R-04', 'R-05', 'R-11'].includes(id) ? 'recommendations' : 'astra';
    const actions = reportContent.querySelector('#rw-release-next-actions');
    addReleaseOutcomes(id, actions);
    const evidence = reportContent.querySelector('#rw-release-data details');
    evidence.querySelector('tbody').dataset.releaseResearch = researchScope;
    evidence.querySelector('tbody').dataset.releaseId = id;
    renderReleaseResearch(evidence.querySelector('tbody'));
    bindReleaseStatus(id);
  }
  function downloadFile(filename, content, type) {
    const url = URL.createObjectURL(new Blob([content], {type}));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const analysisOutcomes = {
    orders: {
      tracking: ['Корзина работает, события нет', 'Уточнить T-08', 'Приложить воспроизведение и критерий приёмки для события корзины.'],
      cart: ['Лицензия не добавляется', 'Подготовить черновик задачи на корзину', 'Зафиксировать редакцию лицензии, устройство и шаг сбоя. Приложить результат воспроизведения.'],
      both: ['Корзина и событие работают', 'Расширить диагностику', 'Проверить оформление и оплату, сопоставить периоды R-08 и R-09. При наличии данных сверить клиентские сегменты.']
    },
    cfg_step_dropoff: {
      step_blocked: ['Шаг непонятен или переход не работает', 'Подготовить задачу на шаг подбора', 'Приложить воспроизведение и сослаться на завершённую T-02 как на контекст прежних изменений.'],
      step_event_missing: ['Переход работает, события нет', 'Подготовить задачу на разметку', 'Приложить запись фактического перехода и сверку события. Указать T-03 и R-03 как источник текущей разметки.'],
      step_verified: ['Переход и событие работают', 'Проверить, где люди останавливаются', 'Посмотреть ответы на первом шаге и сравнить потери по устройствам. Подтвердить, что отклонение повторяется на следующей полной неделе.']
    },
    cfg_reach_rate: {
      entry_blocked: ['Вход в подбор трудно найти или открыть', 'Подготовить задачу на вход в подбор', 'Приложить страницу, устройство и шаг воспроизведения. Указать T-01 как контекст запуска подбора.'],
      entry_event_missing: ['Подбор открывается, события нет', 'Подготовить задачу на учёт открытий', 'Сверить визит на страницу и фактическое открытие. Сослаться на T-03 и изменение учёта визитов в R-08.'],
      entry_verified: ['Вход и регистрация открытия работают', 'Проверить состав трафика', 'Сравнить источники визитов в том же десктопном разрезе и проверить долю открытий внутри каждого источника.']
    }
  };
  const releaseOutcomeLinks = {'R-01': 'cfg_reach_rate', 'R-02': 'cfg_step_dropoff', 'R-03': 'cfg_step_dropoff', 'R-09': 'orders'};
  const releaseCheckOutcomes = {
    'R-04': [
      ['Клики видны, заказы не связаны', 'Связать переход с самостоятельным заказом и повторить замер.', 'recommendation_orders'],
      ['Цепочка до заказа измеряется', 'Сравнить долю самостоятельных покупок в сопоставимых группах.']
    ],
    'R-05': [
      ['На мобильном воспроизводится сбой', 'Зафиксировать устройство, размер экрана и шаг прокрутки. Сверить с требованиями T-05.', 'recommendation_carousel'],
      ['Прокрутка работает', 'Следующее изменение оценивать по сопоставимым просмотрам и переходам на мобильных.']
    ],
    'R-06': [
      ['Добавление есть, событие пропадает', 'Зафиксировать расхождение и подготовить задачу на разметку. Повторить замер после исправления.', 'astra_cart_event'],
      ['Корзина и событие работают', 'Продолжить мониторинг конверсии в том же разрезе.']
    ],
    'R-07': [
      ['Поиск работает, события нет', 'Проверить настройки регистрации события и обновление выгрузки. Связать наблюдение с T-06.', 'lk_search_event'],
      ['Поиск не работает', 'Зафиксировать запрос и шаг сбоя для отдельной задачи.', 'lk_search_broken'],
      ['Поиск и событие работают', 'Собрать сопоставимые данные по переходам к товару и продолжить замер.']
    ],
    'R-08': [
      ['В новом режиме источники теряются', 'Зафиксировать воспроизведение и запросить проверку разметки входа.', 'login_attribution'],
      ['Источники в новом режиме полны', 'Сравнивать визиты внутри нового режима, исключая переходный период.']
    ],
    'R-11': [
      ['Показы и клики есть, связи с заказом нет', 'Добавить связь с самостоятельным заказом. Клики пока использовать как ранний показатель.', 'recommendation_orders'],
      ['Цепочка до заказа измеряется', 'Собрать достаточно наблюдений и проверить долю самостоятельных покупок.']
    ]
  };
  const selectedReleaseOutcomes = new Map();
  function addReleaseOutcomes(id, actions) {
    const linkedKey = releaseOutcomeLinks[id];
    const outcomes = linkedKey
      ? Object.entries(analysisOutcomes[linkedKey]).map(([key, [label, title, description]]) => [label, `${title}. ${description}`, key])
      : releaseCheckOutcomes[id];
    if (!outcomes) return;
    const panel = document.createElement('div');
    panel.className = 'rw-divider';
    panel.innerHTML = `<details class="rw-test-panel" open><summary>Выбрать исход проверки · макет</summary>
      <div class="rw-choices"></div><p class="rw-result" role="status" hidden></p></details>
      <div class="rw-divider" data-task-actions hidden>
        <b>Задача</b><p data-task-title></p>
        <div class="rw-shortcuts">
          <button class="rw-map-open rw-primary" type="button" data-task-jira>Отправить в Jira</button>
          <button class="rw-map-open" type="button" data-task-control>Поставить на контроль</button>
        </div>
        <p class="rw-muted" data-task-status role="status" hidden></p>
      </div>`;
    const choices = panel.querySelector('.rw-choices');
    choices.setAttribute('aria-label', 'Исход проверки после релиза');
    const result = panel.querySelector('[role="status"]');
    const taskActions = panel.querySelector('[data-task-actions]');
    const link = actions.querySelector('button');
    const buttons = outcomes.map(([label], index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', () => {
        selectedReleaseOutcomes.set(id, index);
        update(index);
      });
      return button;
    });
    function update(index) {
      const selected = outcomes[index];
      buttons.forEach((button, current) => button.setAttribute('aria-pressed', String(current === index)));
      result.hidden = !selected;
      result.textContent = selected?.[1] ?? '';
      setTaskActions(taskActions, selected?.[2], {analysis: linkedKey, release: id, releaseOutcome: index});
      if (linkedKey && selected) {
        link.dataset.taskOutcome = selected[2];
        link.textContent = 'Открыть исход в разборе';
      }
    }
    choices.append(...buttons);
    actions.append(panel, link);
    update(selectedReleaseOutcomes.get(id));
  }
  const jiraDrafts = {
    tracking: {
      title: 'Уточнить критерий приёмки T-08',
      link: 'Дополнение к существующей T-08 · разметка корзины Kaspersky, R-09.',
      acceptance: 'При успешном добавлении лицензии из конфигуратора в Метрике регистрируется событие электронной торговли.',
      receipt: 'ДЕМО-01 · подготовлено дополнение к T-08',
      release: 'R-09',
      relatedTask: 'T-08'
    },
    cart: {
      title: 'Проверить сбой добавления лицензии из конфигуратора Kaspersky',
      link: 'Отдельная задача о работе корзины, связана с R-09 и T-08.',
      acceptance: 'Выбранная редакция добавляется в корзину по приложенному сценарию. Устройство, редакция и шаг сбоя указаны в воспроизведении.',
      receipt: 'ДЕМО-02 · создана задача на корзину',
      release: 'R-09',
      relatedTask: 'T-08'
    },
    step_blocked: {
      title: 'Исправить переход 1 → 2 в подборе Astra',
      link: 'Новая задача · T-02 и R-02 описывают прежние изменения шагов.',
      acceptance: 'После допустимого ответа на первом шаге клиент может перейти на второй. Проверка повторяется по приложенному сценарию.',
      receipt: 'ДЕМО-03 · создана задача на переход 1 → 2',
      release: 'R-02',
      relatedTask: 'T-02'
    },
    step_event_missing: {
      title: 'Восстановить событие перехода 1 → 2 в подборе Astra',
      link: 'Новая задача · схема событий описана в T-03 и R-03.',
      acceptance: 'При прохождении шагов 1 и 2 Метрика регистрирует оба события с корректным параметром шага.',
      receipt: 'ДЕМО-04 · создана задача на событие шага',
      release: 'R-03',
      relatedTask: 'T-03'
    },
    entry_blocked: {
      title: 'Восстановить доступ к подбору Astra со страницы семейства',
      link: 'Новая задача · вход в подбор связан с T-01 и R-01.',
      acceptance: 'На десктопе вход на странице виден и открывает подбор по приложенному сценарию.',
      receipt: 'ДЕМО-05 · создана задача на вход в подбор',
      release: 'R-01',
      relatedTask: 'T-01'
    },
    entry_event_missing: {
      title: 'Восстановить учёт открытий подбора Astra',
      link: 'Новая задача · разметка T-03/R-03 и изменения учёта R-08.',
      acceptance: 'Метрика регистрирует визит на страницу семейства и фактическое открытие подбора в том же десктопном сценарии.',
      receipt: 'ДЕМО-06 · создана задача на учёт открытий',
      release: 'R-03',
      relatedTask: 'T-03'
    },
    recommendation_orders: {
      title: 'Связать рекомендации в ЛК с самостоятельными заказами',
      link: 'Новая задача · связана с T-05 и релизами R-04/R-11.',
      acceptance: 'В тестовом сценарии заказ сопоставляется с переходом по рекомендации, а канал покупки определяется.',
      receipt: 'ДЕМО-07 · создана задача на связь с заказом',
      release: 'R-11',
      relatedTask: 'T-05',
      metric: 'Переходы по рекомендациям и самостоятельные заказы',
      followup: 'После выпуска проверить сквозное событие и начать замер доли самостоятельных покупок среди увидевших блок.'
    },
    recommendation_carousel: {
      title: 'Исправить воспроизводимый сбой карусели рекомендаций на мобильных',
      link: 'Новая задача · T-05 и R-05 задают контекст мобильной карусели.',
      acceptance: 'Рекомендации доступны при прокрутке на устройстве и размере экрана из воспроизведения.',
      receipt: 'ДЕМО-08 · создана задача на мобильную карусель',
      release: 'R-05',
      relatedTask: 'T-05',
      metric: 'Просмотры рекомендаций и переходы на мобильных',
      followup: 'После выпуска повторить исходный сценарий и проверить регистрацию просмотра и перехода на мобильном.'
    },
    astra_cart_event: {
      title: 'Восстановить событие добавления в корзину из подбора Astra',
      link: 'Новая задача · сбор события начат в R-06.',
      acceptance: 'Фактическое добавление из Astra в воспроизводимом сценарии отражается в Метрике.',
      receipt: 'ДЕМО-09 · создана задача на разметку корзины Astra',
      release: 'R-06',
      metric: 'Конверсия в корзину · Astra, десктоп',
      followup: 'Перепроверить событие после выпуска, затем сравнить первую полную неделю с принятой базой по тому же разрезу.'
    },
    lk_search_event: {
      title: 'Восстановить учёт поиска из личного кабинета',
      link: 'Новая задача · связана с T-06 и R-07.',
      acceptance: 'Тестовый поиск регистрируется в Метрике и появляется в ряду lk_search_to_store.',
      receipt: 'ДЕМО-10 · создана задача на учёт поиска',
      release: 'R-07',
      relatedTask: 'T-06',
      metric: 'Поиски из шапки ЛК',
      followup: 'После выпуска убедиться, что тестовый поиск входит в следующую выгрузку.'
    },
    lk_search_broken: {
      title: 'Исправить воспроизводимый сбой поиска из личного кабинета',
      link: 'Новая задача · связана с T-06 и R-07.',
      acceptance: 'Запрос из карточки воспроизведения возвращает ожидаемый товар и позволяет открыть его страницу из ЛК.',
      receipt: 'ДЕМО-11 · создана задача на работу поиска',
      release: 'R-07',
      relatedTask: 'T-06',
      metric: 'Путь из поиска ЛК на страницу товара',
      followup: 'После выпуска повторить запрос и проверить переход из результата на карточку товара.'
    },
    login_attribution: {
      title: 'Восстановить учёт источника визита после входа',
      link: 'Новая задача · связана с изменением механизма входа в R-08.',
      acceptance: 'Источник тестового визита сохраняется после входа и отображается в отчёте Метрики.',
      receipt: 'ДЕМО-12 · создана задача на учёт источников визитов',
      release: 'R-08',
      metric: 'Полнота источников визитов после входа',
      followup: 'После выпуска проверить тестовые визиты из известных источников и полноту отчёта за следующую полную неделю.'
    }
  };
  const demoJiraEntries = new Set();
  const buttons = [...root.querySelectorAll('button[data-outcome]')];
  const title = root.querySelector('[data-result="title"]');
  const description = root.querySelector('[data-result="description"]');
  const analysisTaskActions = root.querySelector('#rw-jira-open').closest('[data-task-actions]');
  const controlQueue = root.querySelector('#rw-control-queue');
  const controlTable = root.querySelector('#rw-control-table-wrap');
  const controlEmpty = root.querySelector('#rw-control-empty');
  const demoReleaseControl = root.querySelector('#rw-demo-release-control');
  const controlFeedback = root.querySelector('#rw-control-feedback');
  const controlStorageKey = 'softline-control-queue-v1';
  const controlStatuses = {
    awaiting_release: 'Ожидает релиза исправления',
    in_progress: 'Исправление в работе',
    awaiting_data: 'Ожидает данных после выпуска',
    checking: 'На проверке',
    success: 'Цель достигнута',
    gap: 'Цель не достигнута',
    closed: 'Закрыта'
  };
  const trackedTasks = new Map();
  try {
    const saved = JSON.parse(localStorage.getItem(controlStorageKey));
    for (const task of saved?.tasks ?? []) {
      if (!task || !Object.hasOwn(jiraDrafts, task.id)) continue;
      const {id, release, analysis, releaseOutcome, status} = task;
      if (status !== '' && !Object.hasOwn(controlStatuses, status)) continue;
      if (release) {
        const linkedAnalysis = releaseOutcomeLinks[release];
        const taskIds = linkedAnalysis ? Object.keys(analysisOutcomes[linkedAnalysis]) : releaseCheckOutcomes[release]?.map(outcome => outcome[2]);
        if (!Number.isInteger(releaseOutcome) || taskIds?.[releaseOutcome] !== id) continue;
        trackedTasks.set(id, {release, releaseOutcome, analysis: linkedAnalysis ?? '', status});
      } else if (Object.hasOwn(analysisOutcomes, analysis) && Object.hasOwn(analysisOutcomes[analysis], id)) {
        trackedTasks.set(id, {analysis, status});
      }
    }
    for (const id of saved?.jira ?? []) if (Object.hasOwn(jiraDrafts, id)) demoJiraEntries.add(id);
  } catch {
    // The queue is available for this page even when browser storage is unavailable.
  }
  function saveControlQueue() {
    try {
      const tasks = [...trackedTasks].map(([id, task]) => ({id, ...task}));
      localStorage.setItem(controlStorageKey, JSON.stringify({tasks, jira: [...demoJiraEntries]}));
      return true;
    } catch {
      controlFeedback.textContent = 'Изменения сохранятся до закрытия страницы.';
      return false;
    }
  }
  function taskControlStatus(id, task) {
    return task.status || (id === 'tracking' && journal.control === 'Ожидает данных после выпуска' ? 'awaiting_data' : 'awaiting_release');
  }
  function renderControlQueue() {
    controlEmpty.hidden = trackedTasks.size > 0;
    controlTable.hidden = trackedTasks.size === 0;
    demoReleaseControl.hidden = !trackedTasks.has('tracking');
    controlQueue.innerHTML = [...trackedTasks].map(([id, origin]) => {
      const draft = jiraDrafts[id];
      const status = taskControlStatus(id, origin);
      const related = [origin.release || draft.release, draft.relatedTask].filter(Boolean).join(' · ');
      const followup = draft.followup ?? analysisPlans[origin.analysis].followup;
      const backLink = origin.release
        ? `<button class="rw-map-open" type="button" data-open-tab="rw-release-report-tab" data-control-release="${origin.release}" data-release-outcome="${origin.releaseOutcome}">К анализу релиза</button>`
        : `<button class="rw-map-open" type="button" data-open-tab="rw-card-tab" data-analysis="${origin.analysis}" data-task-outcome="${id}">К разбору задачи</button>`;
      return `<tr data-control-task="${id}">
        <th scope="row" id="rw-control-title-${id}">${draft.title}</th>
        <td>${related}</td>
        <td class="rw-analysis-tools">
          <select data-control-status="${id}" aria-labelledby="rw-control-status-label rw-control-title-${id}">
            ${Object.entries(controlStatuses).map(([value, label]) => `<option value="${value}"${value === status ? ' selected' : ''}>${label}</option>`).join('')}
          </select>
        </td>
        <td>${draft.acceptance}${followup ? `<details><summary>План замера</summary><p>${followup}</p></details>` : ''}</td>
        <td>${backLink}</td>
      </tr>`;
    }).join('');
  }
  controlQueue.addEventListener('change', event => {
    const {controlStatus: id} = event.target.dataset;
    const task = trackedTasks.get(id);
    if (!task || !Object.hasOwn(controlStatuses, event.target.value)) return;
    const previous = task.status;
    task.status = event.target.value;
    if (saveControlQueue()) controlFeedback.textContent = `Статус задачи обновлён: ${controlStatuses[task.status]}.`;
    if (task.status === 'gap' && previous !== 'gap') {
      const candidate = hypothesisCandidates('control').find(item => item.id === id);
      if (candidate && !findHypothesisBySource(candidate)) {
        createHypothesisDraft(candidate);
        controlFeedback.textContent += ' В «Целях и метриках» появился черновик следующей гипотезы.';
      }
    }
    if (hypothesisKind.value === 'control') refreshHypothesisSources();
  });
  function refreshTaskActions(container) {
    const id = container.dataset.taskId;
    const draft = jiraDrafts[id];
    container.hidden = !draft;
    const jira = container.querySelector('[data-task-jira]');
    const control = container.querySelector('[data-task-control]');
    const status = container.querySelector('[data-task-status]');
    jira.hidden = control.hidden = !draft;
    if (!draft) return;
    const preview = container.querySelector('[data-task-title]');
    if (preview) preview.textContent = draft.title;
    control.textContent = trackedTasks.has(id) ? 'Открыть контроль' : 'Поставить на контроль';
    status.hidden = !demoJiraEntries.has(id);
    status.textContent = status.hidden ? '' : draft.receipt;
  }
  function setTaskActions(container, id, origin) {
    container.dataset.taskId = id ?? '';
    container.dataset.taskAnalysis = origin.analysis ?? '';
    container.dataset.taskRelease = origin.release ?? '';
    container.dataset.taskReleaseOutcome = origin.releaseOutcome ?? '';
    refreshTaskActions(container);
  }
  function refreshTaskViews(id) {
    for (const container of root.querySelectorAll('[data-task-actions]')) {
      if (container.dataset.taskId === id) refreshTaskActions(container);
    }
    if (trackedTasks.has(id)) renderControlQueue();
  }
  const selectedOutcomes = new Map();
  function showOutcome(key, selected) {
    const response = analysisOutcomes[key]?.[selected];
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.outcome === selected));
    [, title.textContent, description.textContent] = response ?? ['', 'Выберите исход для предпросмотра', 'Покажем следующее действие для этого результата.'];
    setTaskActions(analysisTaskActions, selected, {analysis: key});
  }
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const key = analysisSelect.value;
      selectedOutcomes.set(key, button.dataset.outcome);
      showOutcome(key, button.dataset.outcome);
    });
  }
  const jiraDialog = root.querySelector('#rw-jira-dialog');
  const jiraForm = root.querySelector('#rw-jira-form');
  const jiraFeedback = root.querySelector('#rw-jira-feedback');
  const jiraSubmit = jiraForm.querySelector('[type="submit"]');
  let jiraRequest;
  function openJiraDraft(id, origin) {
    jiraRequest = {id, origin};
    const draft = jiraDrafts[id];
    root.querySelector('#rw-jira-task').textContent = draft.title;
    root.querySelector('#rw-jira-link').textContent = draft.link;
    root.querySelector('#rw-jira-acceptance').textContent = draft.acceptance;
    jiraSubmit.disabled = demoJiraEntries.has(id);
    jiraFeedback.hidden = !jiraSubmit.disabled;
    jiraFeedback.textContent = jiraSubmit.disabled ? draft.receipt : '';
    jiraDialog.showModal();
  }
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-task-jira], [data-task-control]');
    if (!button) return;
    const {taskId, taskAnalysis, taskRelease, taskReleaseOutcome} = button.closest('[data-task-actions]').dataset;
    if (!jiraDrafts[taskId]) return;
    const origin = {analysis: taskAnalysis, release: taskRelease, releaseOutcome: Number(taskReleaseOutcome)};
    if (button.hasAttribute('data-task-jira')) {
      openJiraDraft(taskId, origin);
    } else {
      if (!trackedTasks.has(taskId)) {
        trackedTasks.set(taskId, {...origin, status: ''});
        saveControlQueue();
      }
      refreshTaskViews(taskId);
      openTab(root.querySelector('#rw-followup-tab'));
    }
  });
  jiraForm.addEventListener('submit', event => {
    event.preventDefault();
    const {id} = jiraRequest;
    demoJiraEntries.add(id);
    saveControlQueue();
    jiraFeedback.textContent = jiraDrafts[id].receipt;
    jiraFeedback.hidden = false;
    jiraSubmit.disabled = true;
    refreshTaskViews(id);
  });
  root.querySelector('#rw-jira-export').addEventListener('click', () => {
    const {id, origin} = jiraRequest;
    const draft = jiraDrafts[id];
    downloadFile(`softline-${id}-jira.json`, JSON.stringify({
      title: draft.title,
      release: draft.release,
      related_task: draft.relatedTask ?? null,
      ...(origin.release ? {source_release: origin.release} : {}),
      action: id === 'tracking' ? 'propose_update' : 'create_task',
      acceptance_criteria: draft.acceptance,
      tag: 'сгенерирована ИИ-помощником'
    }, null, 2), 'application/json;charset=utf-8');
  });
  const form = root.querySelector('#rw-rule-form');
  const input = name => form.elements.namedItem(name);
  const metric = input('metric');
  const segment = input('segment');
  const rule = input('rule');
  const window = input('window');
  const threshold = input('threshold');
  const notification = input('notification');
  const recipient = input('recipient');
  const ruleResult = root.querySelector('#rw-rule-result');
  const ruleEmail = root.querySelector('[data-open-email="rule"]');
  const ruleEmailStatus = root.querySelector('#rw-rule-email-status');
  let ruleSignal;
  const sources = {
    orders: 'Исторические агрегаты Softline по продажам.',
    reach: 'Excel Softline, лист «Метрики_данные». Визиты с выбором опции среди визитов на страницу семейства. Нужны сопоставимые периоды.',
    ctr: 'Excel Softline, лист «Метрики_данные». Визиты с кликом среди визитов, где блок увидели. В выгрузке недельный CTR доступен только в общем разрезе.'
  };
  const ruleThresholds = {relative: threshold.value, level: '90'};
  let currentRuleKind = rule.value;
  let orderWindow = window.value;
  function updateRule() {
    rule.options[1].disabled = metric.value !== 'orders';
    if (rule.options[1].disabled && rule.value === 'level') rule.value = 'relative';
    const level = rule.value === 'level';
    window.options[0].disabled = metric.value !== 'orders' || level;
    window.options[1].textContent = metric.value === 'reach' ? '16–22.11 / база октября–ноября' : 'Последняя полная неделя / предыдущая';
    window.value = window.options[0].disabled ? 'weeks' : orderWindow;
    window.disabled = level;
    threshold.min = level ? '1' : '0.01';
    threshold.max = level ? '1000' : '100';
    threshold.step = level ? '1' : '0.01';
    if (currentRuleKind !== rule.value) {
      ruleThresholds[currentRuleKind] = threshold.value;
      currentRuleKind = rule.value;
      threshold.value = ruleThresholds[currentRuleKind];
    }
    ruleResult.textContent = 'Источник · ' + sources[metric.value];
  }
  metric.addEventListener('change', () => {
    segment.replaceChildren(new Option('Все доступные наблюдения', 'all'));
    if (metric.value === 'reach') {
      segment.append(new Option('Десктоп', 'desktop'), new Option('Мобильные', 'mobile'));
      segment.value = 'desktop';
    }
    updateRule();
  });
  window.addEventListener('change', () => {
    if (metric.value === 'orders' && !window.disabled) orderWindow = window.value;
  });
  rule.addEventListener('change', updateRule);
  notification.addEventListener('change', () => {
    recipient.disabled = notification.value !== 'email';
    recipient.required = !recipient.disabled;
  });
  form.addEventListener('input', () => {
    ruleEmail.hidden = true;
    ruleEmailStatus.hidden = true;
    ruleSignal = undefined;
    ruleResult.textContent = 'Параметры изменились. Запустите предпросмотр.';
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const limit = Number(threshold.value);
    let fired = false;
    let result = 'Для проверки нужны сопоставимые значения по выбранной метрике, периоду и разрезу.';
    if (metric.value === 'orders' && rule.value === 'level') {
      fired = 62 < limit && 144 < limit;
      result = `Две последние полные недели: 62 и 144. Индекс ${fired ? 'ниже' : 'не был ниже'} ${limit} две недели подряд.`;
    } else if (metric.value === 'orders' && window.value === 'case') {
      fired = 33.87445887445887 >= limit;
      result = `Историческое падение на 33,9% (165,85 → 109,67). Порог ${limit}% ${fired ? 'достигнут' : 'не достигнут'}.`;
    } else if (metric.value === 'orders') {
      result = 'Последняя полная неделя против предыдущей: индекс вырос с 62 до 144. Порог падения не достигнут.';
    } else if (metric.value === 'reach' && segment.value === 'desktop') {
      result = `Доля визитов с подбором Kaspersky на десктопе выросла с 40,8% (292 из 716) до 41,9% за 16–22.11. База: 19–25.10 и 02–08.11. Порог падения ${limit}% не достигнут.`;
    } else if (metric.value === 'ctr') {
      result = 'Две последние полные недели: 2 клика из 131 просмотра → 0 из 139. Перед включением сигнала согласуйте минимальный объём наблюдений и сопоставимую базу.';
    }
    const delivery = notification.value === 'off' ? 'Уведомление выключено.' : fired ? 'Письмо менеджеру готово к просмотру.' : 'Письмо не сформировано.';
    ruleSignal = fired ? {result, historical: rule.value === 'relative', recipient: recipient.value} : undefined;
    ruleEmail.hidden = !fired || notification.value !== 'email';
    ruleResult.textContent = `${result} ${delivery} Режим: ${input('schedule').value.toLowerCase()}.`;
  });
  const emailDialog = root.querySelector('#rw-email-dialog');
  const emailForm = root.querySelector('#rw-email-form');
  const emailRecipient = emailForm.elements.namedItem('recipient');
  const emailFeedback = root.querySelector('#rw-email-feedback');
  const emailSubject = root.querySelector('#rw-email-subject');
  const emailBody = root.querySelector('#rw-email-body');
  const emailCaseLink = root.querySelector('#rw-email-case-link');
  const digestForm = root.querySelector('#rw-digest-form');
  const digestStatus = root.querySelector('#rw-digest-status');
  const digestSummary = root.querySelector('#rw-digest-settings summary');
  const digestTime = digestForm.elements.namedItem('time');
  const digestRecipient = digestForm.elements.namedItem('recipient');
  const digestStorageKey = 'softline-digest-settings-v1';
  const savedDigest = readGoalStorage(digestStorageKey, {});
  function updateDigestSummary() {
    digestSummary.textContent = `Ежедневная сводка менеджеру · ${digestTime.value} МСК`;
  }
  if (typeof savedDigest.time === 'string' && typeof savedDigest.recipient === 'string') {
    digestTime.value = savedDigest.time;
    digestRecipient.value = savedDigest.recipient;
    if (digestForm.checkValidity()) {
      updateDigestSummary();
      digestStatus.textContent = `Сохранено: ежедневно в ${digestTime.value} МСК на ${digestRecipient.value}. Для просмотра откройте предпросмотр сводки.`;
    } else {
      digestTime.value = '09:00';
      digestRecipient.value = '';
    }
  }
  digestForm.addEventListener('submit', event => {
    event.preventDefault();
    updateDigestSummary();
    saveGoalStorage(digestStorageKey, {time: digestTime.value, recipient: digestRecipient.value}, digestStatus,
      `Сохранено: ежедневно в ${digestTime.value} МСК на ${digestRecipient.value}. Для просмотра откройте предпросмотр сводки.`);
  });
  digestForm.addEventListener('input', () => {
    digestStatus.textContent = 'Параметры изменились. Сохраните расписание в макете.';
  });
  const emailStatuses = {
    rule: ruleEmailStatus,
    digest: root.querySelector('#rw-digest-mail-status')
  };
  let emailSource;
  for (const button of root.querySelectorAll('[data-open-email]')) {
    button.addEventListener('click', () => {
      const source = button.dataset.openEmail;
      emailSource = source;
      const preview = source === 'rule' ? ruleSignal : undefined;
      const historical = preview?.historical ?? true;
      const fact = preview?.result || 'Индекс самостоятельных заказов снизился на 33,9%: 165,85 → 109,67. Порог 20% достигнут.';
      const action = historical ? 'Проверить фактическое добавление лицензии и получение события в Метрике. Сверить с T-08.'
          : 'Проверить сопоставимость недель и выяснить, какие изменения совпали со снижением индекса.';
      const digest = source === 'digest';
      root.querySelector('#rw-email-title').textContent = digest ? 'Ежедневная сводка менеджеру' : 'Письмо менеджеру';
      emailSubject.textContent = digest ? 'Softline · ежедневная сводка по сигналам и релизам' : historical
        ? 'Kaspersky · индекс заказов снизился на 33,9%'
        : 'Kaspersky · индекс заказов ниже недельного порога';
      emailBody.textContent = (digest ? [
        `Ежедневно в ${digestTime.value || '09:00'} МСК. Пример по исторической выгрузке Softline.`,
        'Сигнал · Kaspersky. Индекс самостоятельных заказов снизился на 33,9% (165,85 → 109,67). Событие корзины фиксируется ненадёжно. Следующий шаг — проверить добавление и сверить событие в Метрике.',
        'Сигнал · Astra. На переходе 1 → 2 сосредоточено 25 из 72 наблюдаемых потерь (34,7%, ориентир 30%). Следующий шаг — проверить вопрос на переходе.',
        'Сигнал · Astra. Доля визитов с подбором на десктопе снизилась с 47,2% до 41,3%. Следующий шаг — проверить вход в подбор и регистрацию открытий.',
        `Релизы · R-09 — ${releaseStatuses[releaseStatus('R-09')][0]}, R-11 — ${releaseStatuses[releaseStatus('R-11')][0]}. ${journal.task}`,
        trackedTasks.size ? `Контроль\n${[...trackedTasks].map(([id, task]) =>
          `${jiraDrafts[id].title} · ${controlStatuses[taskControlStatus(id, task)]}`).join('\n')}` : 'Контроль · задач нет.',
        'Рекомендации ЛК · 3 визита с кликом из 505 с просмотром (26.10–22.11.2026, все устройства). Следующий шаг — связать переход с заказом.',
        'Поиск из ЛК · В выгрузке нет ряда событий поиска. Следующий шаг — проверить разметку R-07 и поступление события.'
      ] : [
        fact,
        historical ? 'Источник: Исторические агрегаты Softline по продажам. Событие корзины фиксируется ненадёжно, причина падения пока не установлена.' : 'Источник: Исторические агрегаты Softline по продажам.',
        `Следующий шаг: ${action}`
      ]).join('\n\n');
      emailCaseLink.hidden = !historical;
      emailRecipient.value = digest ? digestRecipient.value : preview?.recipient || (!recipient.disabled ? recipient.value : '');
      emailFeedback.hidden = true;
      emailDialog.showModal();
      emailRecipient.focus();
    });
  }
  emailRecipient.addEventListener('input', () => { emailFeedback.hidden = true; });
  emailForm.addEventListener('submit', event => {
    event.preventDefault();
    const message = `Имитация отправки на ${emailRecipient.value} завершена.`;
    for (const status of [emailFeedback, emailStatuses[emailSource]]) {
      status.textContent = message;
      status.hidden = false;
    }
  });
  root.querySelector('#rw-email-export').addEventListener('click', () => {
    const content = `Кому: ${emailRecipient.value}\nТема: ${emailSubject.textContent}\n\n${emailBody.textContent}`;
    const suffix = emailCaseLink.hidden ? '' : '\n\nРазбор в макете: R-09 · Конфигуратор Kaspersky.';
    downloadFile(emailSource === 'digest' ? 'softline-daily-digest.txt' : 'softline-signal.txt', '\uFEFF' + content + suffix, 'text/plain;charset=utf-8');
  });
  const statusLabels = {all:'Все оценки', problem:'Отклонение', normal:'Норма', rule:'Нужен порог', low_volume:'Мало наблюдений', missing:'Нет данных'};
  const metrics = [
    ['family_orders_idx', 'Индекс заказов · Kaspersky', 'sales', 'problem', '165,85 → 109,67 (−33,9%)', 'Сравнение окон кейса, порог падения 20%. R-09 — контекст, T-08 — задача по разметке.', 'case'],
    ['family_orders_idx', 'Индекс заказов · Kaspersky', 'sales', 'normal', '62 → 144', 'Недели с 02.11 и 09.11 — последние две полные недели. Правило клиента «ниже 90 две недели подряд» не сработало.', 'weeks'],
    ['cfg_family_views', 'Визиты на страницы семейств', 'selection', 'normal', 'Десктоп · Kaspersky −10,4%, Astra +6,9%', '09–15.11 → 16–22.11. Ни одно из двух десктопных семейств не упало больше чем на 20%. Оба окна после изменения входа R-08.'],
    ['cfg_open', 'Начало подбора', 'selection', 'normal', 'Десктоп · Kaspersky 156 → 163, Astra 222 → 231', '09–15.11 → 16–22.11. Нет падения больше 20%. У Kaspersky считаются визиты с выбором хотя бы одной опции, у Astra — открытия.'],
    ['cfg_reach_rate', 'Доля визитов с подбором · Astra', 'selection', 'problem', 'Десктоп · 47,2% → 41,3% (−5,8 п.п.)', '16–22.11 против базы. Падение больше 5 п.п. Проверить вход в подбор и регистрацию открытий.'],
    ['cfg_completion_rate', 'Завершение подбора · Astra', 'selection', 'normal', 'Десктоп · 71,9% → 72,7%', '16–22.11 против базы. Порог падения 5 п.п. не пересечён.'],
    ['cfg_step_dropoff', 'Шаг ухода из подбора · Astra', 'selection', 'problem', '16–22.11 · шаг 1 → 2, 25 из 72 наблюдаемых потерь', '25 / 72 = 34,7% потерь между первым и последним шагом, выше ориентира 30%. Источник — недельные счётчики шагов. Проверить вопрос на переходе 1 → 2.'],
    ['cfg_back_reset_rate', 'Возвраты и сбросы · Astra', 'selection', 'normal', 'Десктоп · возвраты 19,5% → 19,0%', '16–22.11 против базы. Относительный рост на 30% не зафиксирован. В оценке используются возвраты.'],
    ['cfg_option_share', 'Популярность вариантов · Kaspersky', 'selection', 'rule', 'Академическая организация · 60,8% → 73,5% (25 из 34)', '16–22.11 против базы. Нужно задать порог смены распределения.'],
    ['cfg_add_to_cart_rate', 'Конверсия в корзину · Astra', 'cart', 'normal', 'Десктоп · 9,0% → 8,7%', '16–22.11 против базы. Порог падения 3 п.п. не пересечён.'],
    ['cfg_add_to_cart_rate', 'Конверсия в корзину · Kaspersky', 'cart', 'missing', 'Значение отсутствует', 'В исторической выгрузке событие из конфигуратора почти не фиксируется. На момент выгрузки T-08 открыта, релиз исправления не назначен.'],
    ['lk_home_views', 'Просмотры главной ЛК', 'recommend', 'normal', 'Десктоп · 2452 → 2216 (−9,6%)', '09–15.11 → 16–22.11. Порог «падение больше 30%» не пересечён.'],
    ['lk_reco_status_visits', 'Визиты с попыткой вывода рекомендаций', 'recommend', 'normal', 'Десктоп · 300 → 310 (+3,3%)', '09–15.11 → 16–22.11. Порог падения 30% не пересечён.'],
    ['lk_reco_viewed_visits', 'Доля визитов, где рекомендации увидели', 'recommend', 'normal', 'Десктоп · 76,6% → 75,3% (−1,4 п.п.)', '09–15.11 → 16–22.11. Визиты с просмотром / визиты с показом: 128/167 и 134/178. Порог падения 10 п.п. не пересечён.'],
    ['lk_reco_shown_share', 'Доля визитов с показом рекомендаций', 'recommend', 'normal', 'Десктоп · 55,5% → 56,9%', '09–15.11 → 16–22.11. 167/301 и 178/313. Падения больше 10 п.п. к предыдущей неделе нет.'],
    ['lk_reco_click_visits', 'Визиты с кликом по рекомендации', 'recommend', 'low_volume', 'Десктоп · 2 → 0 визитов с кликом', '09–15.11 → 16–22.11. Показы при этом 167 → 178. Для правила «ноль кликов при неизменных показах» нужно согласовать допустимое изменение показов, выборка мала.'],
    ['lk_reco_ctr', 'CTR блока рекомендаций', 'recommend', 'low_volume', 'Все устройства · 2/131 → 0/139', '09–15.11 → 16–22.11. Клики редкие, до R-11 нет сопоставимой базы просмотров. Нужна база и минимальное число наблюдений до сигнала.'],
    ['lk_search_to_store', 'Поиски из шапки ЛК', 'search', 'missing', 'Есть связь с релизом R-07', 'Ряд отсутствует в листе «Метрики_данные». Проверить разметку поиска и поступление события в выгрузку.'],
    ['cfg_reach_rate', 'Доля визитов с подбором · Kaspersky', 'selection', 'normal', 'Десктоп · 40,8% → 41,9%', '16–22.11 против базы после запуска. Порог падения 5 п.п. не пересечён.']
  ];
  const entries = metrics.map(([code, name, group, status, value, note, windowKey], index) => ({code, name, group, status, value, note, windowKey, index}));
  const branches = [
    ['sales', 'Совершить самостоятельную типовую покупку', []],
    ['selection', 'Найти и подобрать подходящую лицензию', []],
    ['cart', 'Добавить решение в корзину и завершить заказ', ['Конверсия «корзина → оформленный заказ» · нужны события обоих шагов', 'Полнота разметки корзины · нужно сверить фактические добавления и события']],
    ['recommend', 'Найти подходящую допокупку в личном кабинете', ['Конверсия рекомендации в самостоятельный заказ · нужна атрибуция перехода к заказу']],
    ['search', 'Перейти из поиска ЛК к покупкам в магазине', []]
  ];
  const filters = root.querySelector('#rw-metric-filters');
  const list = root.querySelector('#rw-metric-list');
  const baselines = {
    cfg_reach_rate: 'Astra: 12–18.10 и 26.10–01.11, 523 из 1109 (47,2%). Kaspersky: 19–25.10 и 02–08.11, 292 из 716 (40,8%). Это первые две недели с записями за каждый день после переходного периода R-08/R-10, отдельно по продуктам на десктопе.',
    cfg_completion_rate: 'Astra, десктоп, 12–18.10 и 26.10–01.11: 376 завершений из 523 открытий (71,9%).',
    cfg_back_reset_rate: 'Astra, десктоп, 12–18.10 и 26.10–01.11: 102 возврата на 523 открытия (19,5%).',
    cfg_add_to_cart_rate: 'Astra, десктоп, 12–18.10 и 26.10–01.11: 47 добавлений из 523 открытий (9,0%).',
    cfg_option_share: 'Kaspersky, 12–25.10, тип организации: академическая — 45 из 74 (60,8%), коммерческая — 29 из 74 (39,2%).'
  };
  function baselineNote(entry) {
    const basis = baselines[entry.code];
    return entry.status !== 'missing' && basis ? `<p class="rw-divider"><b>База сравнения.</b> ${basis}</p>` : '';
  }
  const analysisPlans = {
    orders: {
      scope: 'Kaspersky · R-09 · самостоятельные заказы',
      fact: 'Падение выше порога 20%. Событие добавления в корзину фиксируется ненадёжно, поэтому причина падения пока неизвестна.',
      basis: 'Excel Softline, «Продажи». Начала полных недель: база 29.06–21.09, после релиза 05.10–09.11.',
      check: 'Добавить лицензию и сверить событие в Метрике.',
      followup: 'После исправления проверить работу корзины и разметки. Затем пересчитать индекс за четыре полные недели.'
    },
    cfg_step_dropoff: {
      scope: 'Astra · 16–22.11 · переход 1 → 2',
      check: 'Пройти первый шаг подбора и сверить переход с событиями в Метрике.',
      followup: 'За следующую полную неделю проверить, снизилась ли доля потерь на переходе 1 → 2 до 30% или ниже. Отдельно сверить долю завершённых подборов.'
    },
    cfg_reach_rate: {
      scope: 'Astra · десктоп · 16–22.11 против принятой базы',
      check: 'Проверить, виден ли вход в подбор, открывается ли он и приходит ли событие в Метрику.',
      followup: 'После изменения сравнить долю визитов с подбором с той же базой для десктопа. Порог падения — 5 п.п.'
    }
  };
  const analysisContext = {
    orders: {
      releases: 'R-09 · 01.10: выпущен конфигуратор Kaspersky. R-08 · 29.09: изменён учёт визитов. R-10 · 08.10: разовая рассылка.',
      backlog: 'T-07 завершена в R-09. T-08 открыта и покрывает передачу событий в Метрику. Релиз исправления не назначен. Работу самой корзины нужно проверить отдельно.'
    },
    cfg_step_dropoff: {
      releases: 'R-02 · 12.05: изменена логика шагов Astra. R-03 · 04.06: введено событие с параметром шага. Оба релиза дают контекст для проверки ноябрьского сигнала.',
      backlog: 'T-02 (логика шагов) и T-03 (аналитика) завершены. В выгрузке нет открытой задачи по переходу 1 → 2.'
    },
    cfg_reach_rate: {
      releases: 'R-01 · 06.04: запущен пошаговый подбор Astra. R-03 · 04.06: настроен сбор событий конфигуратора. R-08 · 29.09: изменён учёт визитов. База и сравниваемая неделя относятся к периоду после перехода.',
      backlog: 'T-01 (запуск подбора) и T-03 (аналитика) завершены. В выгрузке нет открытой задачи по падению доли визитов с подбором Astra.'
    }
  };
  function releaseAndBacklog(key) {
    const context = analysisContext[key];
    if (!context) return '';
    return `<div class="rw-divider"><b>Связанные релизы</b><p>${context.releases}</p></div>
      <div class="rw-divider"><b>Сверка с бэклогом</b><p>${key === 'orders' && journal.release ? `T-07 завершена в R-09. ${journal.task}` : context.backlog}</p>
      <p class="rw-muted rw-spaced">Источник — Excel Softline, листы «Релизы» и «Бэклог_задачи».</p></div>`;
  }
  const analysisKey = entry => entry.windowKey === 'case' ? 'orders' : entry.code;
  const problemEntries = entries.filter(entry => entry.status === 'problem');
  const analysisSelect = root.querySelector('#rw-analysis-select');
  const analysisEmpty = root.querySelector('#rw-analysis-empty');
  const analysisMetric = root.querySelector('#rw-analysis-metric');
  const outcomesPanel = root.querySelector('#rw-analysis-outcomes');
  const analysisScope = root.querySelector('#rw-analysis-scope');
  const analysisTitle = root.querySelector('#rw-analysis-title');
  const analysisFact = root.querySelector('#rw-analysis-fact');
  const analysisAction = root.querySelector('#rw-analysis-action');
  const analysisFollowup = root.querySelector('#rw-analysis-followup');
  analysisSelect.append(new Option('Выберите показатель', ''));
  for (const entry of problemEntries) analysisSelect.append(new Option(entry.name, analysisKey(entry)));
  analysisSelect.addEventListener('change', () => selectAnalysis(analysisSelect.value));
  function selectAnalysis(key) {
    const entry = problemEntries.find(item => analysisKey(item) === key);
    const plan = analysisPlans[key];
    analysisSelect.value = key;
    analysisEmpty.hidden = Boolean(entry);
    analysisMetric.hidden = !entry;
    const choices = Object.entries(analysisOutcomes[key] ?? {});
    outcomesPanel.hidden = choices.length === 0;
    choices.forEach(([id, [label]], index) => {
      buttons[index].dataset.outcome = id;
      buttons[index].textContent = label;
    });
    showOutcome(key, selectedOutcomes.get(key));
    if (!entry) return;
    analysisScope.textContent = plan?.scope ?? 'Данные сигнала';
    analysisTitle.textContent = entry.name;
    analysisFact.innerHTML = `
      <h3>Анализ отклонения</h3>
      <p><b>${entry.value}</b></p>
      <p class="rw-spaced">${plan?.fact ?? entry.note}</p>
      ${plan?.basis ? `<p class="rw-muted rw-spaced">${plan.basis}</p>` : baselineNote(entry)}
      ${releaseAndBacklog(key)}`;
    const researchScope = key === 'orders' ? 'orders' : 'astra';
    analysisAction.innerHTML = `
      <h3>Следующее действие</h3>
      ${plan ? `<p><b>${plan.check}</b></p>`
        : '<p>Сверить показатель с исходными данными и подтвердить отклонение.</p>'}`;
    if (key === 'orders') {
      const liveAnalysis = document.createElement('a');
      liveAnalysis.href = '/demo';
      liveAnalysis.className = 'rw-map-open';
      liveAnalysis.textContent = 'Запустить агентный разбор';
      analysisAction.append(liveAnalysis);
    }
    analysisAction.append(researchAppliedPanel(researchScope));
    analysisFollowup.hidden = !plan?.followup;
    analysisFollowup.querySelector('p').textContent = plan?.followup ?? '';
  }
  const badges = entry => `<span class="rw-health" data-health="${entry.status}">${statusLabels[entry.status]}</span>`;
  function filterMetrics(status) {
    for (const button of filters.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.status === status));
    for (const row of list.children) row.hidden = status !== 'all' && row.dataset.status !== status;
  }
  function analysisLink(entry) {
    if (entry.code === 'lk_reco_ctr') return '<button type="button" class="rw-map-open" data-open-tab="rw-settings-tab" data-focus-section="rw-rule-settings" data-rule-metric="ctr">Настроить правило для CTR</button>';
    if (entry.group === 'recommend') return '<button type="button" class="rw-map-open" data-open-tab="rw-goals-tab" data-focus-section="rw-recommendation-goal">К метрикам рекомендаций</button>';
    if (entry.status === 'problem') return `<button type="button" class="rw-map-open" data-open-tab="rw-card-tab" data-analysis="${analysisKey(entry)}">Разобрать показатель</button>`;
    if (entry.code === 'cfg_add_to_cart_rate' && entry.status === 'missing') return '<button type="button" class="rw-map-open" data-open-tab="rw-card-tab" data-analysis="orders" data-focus-section="rw-check-outcome">К проверке корзины T-08</button>';
    return '';
  }
  list.innerHTML = entries.map(entry => `<details class="rw-card" id="rw-metric-${entry.index}" data-status="${entry.status}"><summary><b>${entry.name}</b>${badges(entry)}<span class="rw-metric-value">${entry.value}</span></summary><div class="rw-metric-notes"><p>${entry.note}</p><p class="rw-muted">${entry.code} · Excel Softline, лист «${entry.group === 'sales' ? 'Продажи' : 'Метрики_данные'}»${entry.status === 'missing' ? ' / справочник' : ''}</p>${analysisLink(entry)}${baselineNote(entry)}</div></details>`).join('');
  filters.innerHTML = Object.entries(statusLabels).map(([key, label]) => `<button type="button" data-status="${key}" aria-pressed="${key === 'all'}">${label} · ${entries.filter(entry => key === 'all' || entry.status === key).length}</button>`).join('');
  filters.addEventListener('click', event => {
    const button = event.target.closest('button[data-status]');
    if (button) filterMetrics(button.dataset.status);
  });
  const tree = root.querySelector('#rw-goal-tree');
  const goalForm = root.querySelector('#rw-goal-form');
  const goalTitle = root.querySelector('#rw-self-service-goal');
  const goalMetric = root.querySelector('#rw-goal-metric');
  const goalData = root.querySelector('#rw-goal-data');
  const goalFeedback = root.querySelector('#rw-goal-feedback');
  const goalBranchEditor = root.querySelector('#rw-goal-branches');
  const goalAssignments = root.querySelector('#rw-goal-assignments');
  const goalStorageKey = 'softline-goal-settings-v1';
  const metricStorageKey = 'softline-metric-catalog-v1';
  const metricDefinitionForm = root.querySelector('#rw-metric-definition-form');
  const metricDefinitionFeedback = root.querySelector('#rw-metric-definition-feedback');
  const escapeGoalText = value => String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
  function readGoalStorage(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }
  function saveGoalStorage(key, value, feedback, message) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      feedback.textContent = message;
    } catch {
      feedback.textContent = `${message} Доступно до закрытия страницы.`;
    }
  }
  const defaultGoal = {
    goal: goalTitle.textContent, metric: goalMetric.textContent, data: goalData.textContent,
    branches: branches.map(([id, title, planned]) => ({id, title, planned})),
    assignments: entries.map(entry => entry.group)
  };
  let goalSettings = readGoalStorage(goalStorageKey, defaultGoal);
  if (!Array.isArray(goalSettings.branches) || !goalSettings.branches.length ||
    !Array.isArray(goalSettings.assignments) || goalSettings.assignments.length !== entries.length ||
    !goalSettings.branches.every(branch => branch && typeof branch.title === 'string' && Array.isArray(branch.planned) && /^[a-z0-9-]+$/.test(branch.id)) ||
    !goalSettings.assignments.every(id => !id || goalSettings.branches.some(branch => branch.id === id))) goalSettings = structuredClone(defaultGoal);
  else goalSettings = structuredClone(goalSettings);
  const metricLabel = entry => `${entry.name}${entry.windowKey ? ` · ${entry.windowKey === 'case' ? 'окна кейса' : 'недельное правило'}` : ''}`;
  const storedDefinitions = readGoalStorage(metricStorageKey, {});
  const metricDefinitions = new Map(Object.entries(storedDefinitions).filter(([id, item]) =>
    /^[a-z0-9-]+$/.test(id) && item && typeof item.title === 'string'));
  const baseMetrics = new Map([
    ['self-service-share', {title: 'Доля самостоятельных типовых покупок', unit: '%',
      formula: defaultGoal.metric, source: 'Заказы по каналам. Нужны данные о покупках через менеджеров.'}],
    ['reco-view-order', {title: 'Доля самостоятельных заказов после показа рекомендации', unit: '%',
      formula: 'Клиенты, самостоятельно оформившие заказ после показа / уникальные клиенты, увидевшие рекомендацию × 100%.',
      source: 'Показы в Метрике и заказы магазина. Требуется атрибуция показа к заказу.'}],
    ...entries.map(entry => [`source-${entry.index}`, {title: metricLabel(entry), entryIndex: entry.index, rule: entry.note,
      source: `Excel Softline · ${entry.group === 'sales' ? 'Продажи' : 'Метрики_данные'}`}]),
    ...branches.flatMap(([branch, , planned]) => planned.map((label, index) => {
      const [title, rule] = label.split(' · ');
      return [`planned-${branch}-${index}`, {title, rule, legacyLabel: label}];
    }))
  ]);
  const metricRecord = id => ({...baseMetrics.get(id), ...metricDefinitions.get(id)});
  const catalogIds = () => [...new Set([...baseMetrics.keys(), ...metricDefinitions.keys()])];
  const metricValues = ['title', 'unit', 'formula', 'source', 'frequency', 'segments', 'target'];
  goalSettings.customAssignments ??= {};
  for (const branch of goalSettings.branches) {
    for (const [index, label] of branch.planned.entries()) {
      const known = [...baseMetrics].find(([, metric]) => metric.legacyLabel === label);
      const id = known?.[0] ?? `legacy-${branch.id}-${index}`;
      if (!known && !metricDefinitions.has(id)) metricDefinitions.set(id, {title: label});
      if (!Object.hasOwn(goalSettings.customAssignments, id)) goalSettings.customAssignments[id] = branch.id;
    }
  }
  if (!goalSettings.resultMetricId || !catalogIds().includes(goalSettings.resultMetricId)) {
    goalSettings.resultMetricId = 'self-service-share';
    if (goalSettings.metric && goalSettings.metric !== defaultGoal.metric) {
      goalSettings.resultMetricId = 'legacy-result';
      if (!metricDefinitions.has('legacy-result')) metricDefinitions.set('legacy-result', {title: goalSettings.metric});
    }
  }
  const goalDraft = structuredClone(goalSettings);
  function metricOptions(selected, placeholder) {
    return `${placeholder ? `<option value="">${placeholder}</option>` : ''}${catalogIds().map(id =>
      `<option value="${id}"${id === selected ? ' selected' : ''}>${escapeGoalText(metricRecord(id).title)}</option>`).join('')}`;
  }
  function metricTreeItem(id) {
    const record = metricRecord(id);
    const entry = entries[record.entryIndex];
    if (entry) return `<li><button type="button" data-show-metric="${entry.index}">${escapeGoalText(record.title)}</button> ${badges(entry)}</li>`;
    return `<li>${escapeGoalText(record.title)}${record.rule ? ` <span class="rw-muted">· ${escapeGoalText(record.rule)}</span>` : ''}
      <button type="button" data-open-tab="rw-settings-tab" data-focus-section="rw-metric-settings" data-open-metric-record="${id}">Описание</button></li>`;
  }
  function renderGoalTree() {
    const openBranches = new Set([...tree.querySelectorAll('details[open]')].map(branch => branch.dataset.goalBranch));
    const recommendationIndex = entries.findIndex(entry => entry.code === 'lk_reco_ctr');
    goalTitle.textContent = goalSettings.goal;
    const resultMetric = metricRecord(goalSettings.resultMetricId);
    goalMetric.textContent = [resultMetric.title, resultMetric.formula].filter(Boolean).join(' · ');
    goalData.textContent = goalSettings.data || 'Требования к расчёту пока не указаны.';
    tree.innerHTML = `
    <h3 id="rw-funnel-metrics">Метрики воронки</h3>
    <ul class="rw-tree">${goalSettings.branches.map(({id, title}) => `
      <li><details data-goal-branch="${id}"${openBranches.has(id) ? ' open' : ''}${(goalSettings.assignments[recommendationIndex] || 'recommend') === id ? ' id="rw-recommendation-goal"' : ''}>
        <summary>${escapeGoalText(title)}</summary>
        <ul class="rw-tree">
          ${catalogIds().filter(metricId => {
            const entryIndex = baseMetrics.get(metricId)?.entryIndex;
            return (entryIndex === undefined ? goalSettings.customAssignments[metricId] : goalSettings.assignments[entryIndex]) === id;
          }).map(metricTreeItem).join('') || '<li class="rw-muted">Метрики не выбраны.</li>'}
        </ul>
      </details></li>`).join('')}</ul>
    <button type="button" class="rw-map-open" data-open-tab="rw-signals-tab" data-focus-section="rw-metric-catalog">Посмотреть состояние метрик</button>`;
  }
  function branchOptions(available, selected) {
    return available.map(branch => `<option value="${branch.id}"${branch.id === selected ? ' selected' : ''}>${escapeGoalText(branch.title || 'Новая ветка')}</option>`).join('');
  }
  function renderGoalEditor() {
    goalForm.elements.namedItem('metric').innerHTML = metricOptions(goalDraft.resultMetricId);
    goalBranchEditor.innerHTML = goalDraft.branches.map((branch, index) => `
      <div class="rw-form rw-divider" data-edit-goal-branch="${branch.id}">
        <label>Название ветки<input data-branch-title required maxlength="120" value="${escapeGoalText(branch.title)}"></label>
        <div class="rw-shortcuts rw-full-width">
          <button type="button" class="rw-map-open" data-branch-move="-1"${index === 0 ? ' disabled' : ''}>Выше</button>
          <button type="button" class="rw-map-open" data-branch-move="1"${index === goalDraft.branches.length - 1 ? ' disabled' : ''}>Ниже</button>
        </div>
      </div>`).join('');
    goalAssignments.innerHTML = catalogIds().map(id => {
      const index = baseMetrics.get(id)?.entryIndex;
      const branch = index === undefined ? goalDraft.customAssignments[id] : goalDraft.assignments[index];
      return `<label>${escapeGoalText(metricRecord(id).title)}<select data-assign-metric="${id}">
        <option value="">Не включать в дерево</option>${branchOptions(goalDraft.branches, branch)}
      </select></label>`;
    }).join('');
  }
  for (const name of ['goal', 'data']) goalForm.elements.namedItem(name).value = goalSettings[name];
  goalForm.elements.namedItem('metric').addEventListener('change', event => { goalDraft.resultMetricId = event.target.value; });
  goalBranchEditor.addEventListener('input', event => {
    const branch = goalDraft.branches.find(item => item.id === event.target.closest('[data-edit-goal-branch]')?.dataset.editGoalBranch);
    if (!branch) return;
    if (event.target.hasAttribute('data-branch-title')) {
      branch.title = event.target.value;
      for (const option of goalAssignments.querySelectorAll(`option[value="${branch.id}"]`)) option.textContent = branch.title || 'Новая ветка';
    }
  });
  goalAssignments.addEventListener('change', event => {
    const id = event.target.dataset.assignMetric;
    const index = baseMetrics.get(id)?.entryIndex;
    if (index === undefined) goalDraft.customAssignments[id] = event.target.value;
    else goalDraft.assignments[index] = event.target.value;
  });
  goalBranchEditor.addEventListener('click', event => {
    const button = event.target.closest('[data-branch-move]');
    if (!button) return;
    const id = button.closest('[data-edit-goal-branch]').dataset.editGoalBranch;
    const index = goalDraft.branches.findIndex(branch => branch.id === id);
    const [branch] = goalDraft.branches.splice(index, 1);
    goalDraft.branches.splice(index + Number(button.dataset.branchMove), 0, branch);
    renderGoalEditor();
    goalBranchEditor.querySelector(`[data-edit-goal-branch="${id}"] input`).focus();
  });
  root.querySelector('#rw-add-goal-branch').addEventListener('click', () => {
    const id = `branch-${Date.now()}`;
    goalDraft.branches.push({id, title: '', planned: []});
    renderGoalEditor();
    goalBranchEditor.querySelector(`[data-edit-goal-branch="${id}"] input`).focus();
  });
  goalForm.addEventListener('submit', event => {
    event.preventDefault();
    for (const name of ['goal', 'data']) goalDraft[name] = goalForm.elements.namedItem(name).value.trim();
    goalDraft.resultMetricId = goalForm.elements.namedItem('metric').value;
    if (!goalDraft.goal || !catalogIds().includes(goalDraft.resultMetricId) || goalDraft.branches.some(branch => !branch.title.trim())) {
      goalFeedback.textContent = 'Укажите цель, метрику результата и названия веток.';
      return;
    }
    for (const branch of goalDraft.branches) {
      branch.title = branch.title.trim();
    }
    goalSettings = structuredClone(goalDraft);
    saveGoalStorage(goalStorageKey, goalSettings, goalFeedback, 'Настройки сохранены.');
    renderGoalTree();
    renderHypotheses();
  });
  const metricDefinitionSelect = metricDefinitionForm.elements.namedItem('record');
  function openMetricDefinition(id = '') {
    metricDefinitionSelect.innerHTML = metricOptions(id, 'Добавить новую метрику');
    const record = metricRecord(id);
    for (const key of metricValues) metricDefinitionForm.elements.namedItem(key).value = record[key] ?? '';
  }
  metricDefinitionSelect.addEventListener('change', () => {
    metricDefinitionFeedback.textContent = '';
    openMetricDefinition(metricDefinitionSelect.value);
  });
  metricDefinitionForm.addEventListener('submit', event => {
    event.preventDefault();
    const current = metricDefinitionSelect.value;
    const record = Object.fromEntries(metricValues.map(key => [key, metricDefinitionForm.elements.namedItem(key).value.trim()]));
    if (['title', 'unit', 'formula', 'source', 'frequency'].some(key => !record[key])) {
      metricDefinitionFeedback.textContent = 'Заполните название, единицу, формулу, источник и периодичность.';
      return;
    }
    if (catalogIds().some(id => id !== current && metricRecord(id).title.toLocaleLowerCase('ru-RU') === record.title.toLocaleLowerCase('ru-RU'))) {
      metricDefinitionFeedback.textContent = 'Метрика с таким названием уже есть в справочнике.';
      return;
    }
    const id = current || `metric-${Date.now()}`;
    metricDefinitions.set(id, record);
    saveGoalStorage(metricStorageKey, Object.fromEntries(metricDefinitions), metricDefinitionFeedback, 'Метрика сохранена в справочнике.');
    openMetricDefinition(id);
    renderGoalEditor();
    renderGoalTree();
    renderHypotheses();
    if (!hypothesisEditor.hidden) {
      const select = hypothesisForm.elements.namedItem('metricId');
      select.innerHTML = metricOptions(select.value, 'Выберите метрику');
    }
  });
  root.addEventListener('click', event => {
    const id = event.target.closest('[data-open-metric-record]')?.dataset.openMetricRecord;
    if (id) openMetricDefinition(id);
  });
  openMetricDefinition();
  renderGoalTree();
  renderGoalEditor();
  root.addEventListener('click', event => {
    const link = event.target.closest('button[data-show-metric]');
    if (!link) return;
    openTab(document.getElementById('rw-signals-tab'));
    filterMetrics('all');
    const row = document.getElementById('rw-metric-' + link.dataset.showMetric);
    row.open = true;
    row.querySelector('summary').focus();
  });
  const importForm = root.querySelector('#rw-import');
  const selectedFile = importForm.elements.namedItem('files');
  const importResult = root.querySelector('#rw-import-result');
  const activeResearch = root.querySelector('#rw-active-research');
  const researchCategories = {interviews: 'Интервью', market: 'Конкурентное исследование', feedback: 'Обратная связь и обращения'};
  const researchTopics = {
    orders: 'Покупка и корзина Kaspersky',
    astra: 'Подбор лицензии Astra',
    recommendations: 'Рекомендации в личном кабинете',
    lk_search: 'Поиск из личного кабинета',
    login: 'Вход в личный кабинет'
  };
  const sourceStorageKey = 'softline-public-research-history-v1';
  const seed = {name: 'Демонстрационный снимок исследований', snapshot: JSON.parse(root.querySelector('#rw-research-seed').textContent), reviews: {}, notes: {}};
  let uploads = [seed];
  let activeUploadIndex = 0;
  try {
    const saved = JSON.parse(localStorage.getItem(sourceStorageKey));
    if (saved?.uploads?.length && saved.uploads.every(entry => validResearchSnapshot(entry.snapshot))
      && Number.isInteger(saved.activeUploadIndex) && saved.uploads[saved.activeUploadIndex]) {
      uploads = saved.uploads;
      activeUploadIndex = saved.activeUploadIndex;
    }
  } catch {
    // Keep the bundled snapshot available when storage cannot be read.
  }
  const activeUpload = () => uploads[activeUploadIndex];
  const reviewOptions = {auto: 'Автоматически', relevant: 'Применимо к гипотезе', unrelated: 'Не относится'};
  const releaseResearchTopics = {
    'R-01': /подбор|совместимост|конфигуратор/i,
    'R-02': /шаг|переход|параметр/i,
    'R-03': /шаг|параметр|разметк/i,
    'R-04': /рекомендац|допродаж/i,
    'R-05': /карусел|прокрут|мобильн/i,
    'R-06': /корзин|добавлен/i,
    'R-07': /поиск|найти|навигац/i,
    'R-08': /авторизац|вход|войти|регистрац/i,
    'R-09': /корзин|оформлен|сч[её]т|самостоятельн/i,
    'R-11': /рекомендац|допродаж|показ|клик|заказ/i
  };
  const researchSuggestions = {
    orders: [
      ['Демо-интервью.json', 1, 'Демо: участник возвращается к корзине после входа.'],
      ['Демо-рынок.json', 1, 'Демо: альтернативный сценарий предлагает подсказку перед покупкой.']
    ],
    astra: [['Демо-интервью.json', 2, 'Демо: участнику нужна подсказка о совместимости.']],
    recommendations: [['Демо-рынок.json', 2, 'Демо: рекомендацию можно связать с заказом через идентификатор показа.']],
    lk_search: [['Демо-интервью.json', 3, 'Демо: участник пробует поиск по части названия.']],
    login: [['Демо-рынок.json', 3, 'Демо: в альтернативном сценарии вход предлагается при оформлении.']]
  };
  function researchReferenceKey(scope, match) {
    return JSON.stringify([scope, match.kind, match.source, match.row]);
  }
  function suggestedResearchNote(entry, scope, match) {
    if (entry.date) return '';
    return researchSuggestions[scope]?.find(([source, row]) => source === match.source && row === match.row)?.[2] ?? '';
  }
  function researchReviewState(entry, scope, match) {
    return entry.reviews[researchReferenceKey(scope, match)] ?? 'auto';
  }
  function researchNoteText(entry, scope, match) {
    return entry.notes[researchReferenceKey(scope, match)]?.trim() || suggestedResearchNote(entry, scope, match);
  }
  function relevantResearch(scope, releaseId) {
    const entry = activeUpload();
    return entry.snapshot.scopes[scope].filter(match => {
      const state = researchReviewState(entry, scope, match);
      if (state !== 'auto') return state === 'relevant';
      const observation = suggestedResearchNote(entry, scope, match);
      return releaseId ? releaseResearchTopics[releaseId].test(`${match.topic} ${observation}`) : Boolean(observation);
    });
  }
  function researchCitation(scope, match) {
    const note = researchNoteText(activeUpload(), scope, match);
    return `${note || `Материал для проверки темы «${match.topic}».`} ${match.source}, строка ${match.row}.`;
  }
  function renderReleaseResearch(body) {
    const {releaseResearch: scope, releaseId} = body.dataset;
    for (const row of body.querySelectorAll('[data-research-row]')) row.remove();
    const applicable = relevantResearch(scope, releaseId);
    for (const [kind, label] of Object.entries(researchCategories)) {
      const matches = applicable.filter(match => match.kind === kind);
      if (!matches.length) continue;
      const row = body.insertRow();
      row.dataset.researchRow = kind;
      const heading = document.createElement('th');
      heading.scope = 'row';
      heading.textContent = label;
      row.append(heading);
      const cell = row.insertCell();
      const list = document.createElement('ul');
      list.className = 'rw-list';
      for (const match of matches) {
        const item = document.createElement('li');
        item.textContent = researchCitation(scope, match);
        list.append(item);
      }
      cell.append(list);
    }
  }
  function renderAppliedResearch(panel) {
    const scope = panel.dataset.appliedResearch;
    const applicable = relevantResearch(scope);
    panel.hidden = applicable.length === 0;
    panel.replaceChildren();
    if (panel.hidden) return;
    const heading = document.createElement('b');
    heading.textContent = 'Что учесть из исследований';
    const list = document.createElement('ul');
    list.className = 'rw-list';
    for (const match of applicable) {
      const item = document.createElement('li');
      item.textContent = researchCitation(scope, match);
      list.append(item);
    }
    panel.append(heading, list);
  }
  function researchAppliedPanel(scope) {
    const panel = document.createElement('div');
    panel.className = 'rw-divider rw-research-applied';
    panel.dataset.appliedResearch = scope;
    renderAppliedResearch(panel);
    return panel;
  }
  function refreshAppliedResearch() {
    for (const panel of root.querySelectorAll('[data-applied-research]')) renderAppliedResearch(panel);
    for (const body of root.querySelectorAll('[data-release-research]')) renderReleaseResearch(body);
    if (hypothesisKind.value === 'research') refreshHypothesisSources();
  }
  function researchPanel(entry, scope) {
    const section = document.createDocumentFragment();
    const matches = entry.snapshot.scopes[scope];
    for (const [key, label] of Object.entries(researchCategories)) {
      const heading = document.createElement('p');
      heading.className = 'rw-spaced';
      heading.textContent = label;
      section.append(heading);
      const list = document.createElement('ul');
      list.className = 'rw-list rw-research-references';
      const references = matches.filter(match => match.kind === key);
      for (const match of references) {
        const row = document.createElement('li');
        row.textContent = `${match.source} · строка ${match.row} · поисковый маркер «${match.topic}»`;
        const reviewKey = researchReferenceKey(scope, match);
        const review = document.createElement('select');
        review.dataset.researchReview = reviewKey;
        review.setAttribute('aria-label', `Применимость: ${match.source}, строка ${match.row}`);
        for (const [value, label] of Object.entries(reviewOptions)) review.append(new Option(label, value));
        review.value = researchReviewState(entry, scope, match);
        const note = document.createElement('textarea');
        note.dataset.researchNote = reviewKey;
        note.setAttribute('aria-label', `Наблюдение по источнику: ${match.source}, строка ${match.row}`);
        note.placeholder = 'Что именно подтвердилось в источнике?';
        note.maxLength = 350;
        note.value = entry.notes[reviewKey] ?? suggestedResearchNote(entry, scope, match);
        note.hidden = review.value === 'unrelated';
        row.append(review, note);
        list.append(row);
      }
      if (!references.length) {
        const row = document.createElement('li');
        row.textContent = entry.snapshot.coverage[key].length ? 'Совпадений по теме нет.' : 'Материалы этого типа не добавлены.';
        list.append(row);
      }
      section.append(list);
    }
    return section;
  }
  const signalCards = [...root.querySelectorAll('.rw-deviation-grid article')];
  function refreshSignalResearch() {
    for (const card of signalCards) {
      const scope = card.querySelector('[data-analysis]').dataset.analysis === 'orders' ? 'orders' : 'astra';
      card.append(researchAppliedPanel(scope));
    }
  }
  function validResearchSnapshot(data) {
    if (data?.version !== 1) return false;
    return Object.keys(researchCategories).every(key => Array.isArray(data.coverage?.[key])
      && data.coverage[key].every(value => typeof value === 'string'))
      && Object.keys(researchTopics).every(scope => Array.isArray(data.scopes?.[scope])
        && data.scopes[scope].length <= 6
        && data.scopes[scope].every(item => item && Object.hasOwn(researchCategories, item.kind)
          && typeof item.source === 'string' && typeof item.topic === 'string' && Number.isInteger(item.row) && item.row > 0));
  }
  function showResearchState() {
    const {name, snapshot: {coverage: {interviews, market, feedback}}} = activeUpload();
    activeResearch.textContent = `Активный снимок: ${name}. Файлы по категориям: интервью — ${interviews.length}, конкурентные исследования — ${market.length}, обратная связь — ${feedback.length}.`;
  }
  function showResearchImportMessage(message) {
    importResult.hidden = !message;
    importResult.textContent = message;
  }
  const uploadHistory = root.querySelector('#rw-import-history');
  const researchEditor = root.querySelector('#rw-research-editor');
  const editorTitle = root.querySelector('#rw-research-editor-title');
  const editorScope = root.querySelector('#rw-research-scope');
  const editorContent = root.querySelector('#rw-research-editor-content');
  let editingUploadIndex;
  for (const [scope, label] of Object.entries(researchTopics)) editorScope.append(new Option(label, scope));
  function renderResearchHistory() {
    const list = document.createElement('ul');
    list.className = 'rw-list';
    for (const [index, entry] of [...uploads.entries()].reverse()) {
      const item = document.createElement('li');
      const name = document.createElement('b');
      name.textContent = entry.name;
      const meta = document.createElement('p');
      meta.className = 'rw-muted';
      meta.textContent = [entry.date ? new Date(entry.date).toLocaleString('ru-RU') : 'Встроенный снимок',
        index === activeUploadIndex ? 'Используется в анализе' : ''].filter(Boolean).join(' · ');
      const files = document.createElement('details');
      const filesSummary = document.createElement('summary');
      filesSummary.textContent = 'Файлы в снимке';
      const fileList = document.createElement('ul');
      for (const [key, label] of Object.entries(researchCategories)) {
        const names = entry.snapshot.coverage[key];
        if (!names.length) continue;
        const fileGroup = document.createElement('li');
        fileGroup.textContent = `${label}: ${names.join(', ')}`;
        fileList.append(fileGroup);
      }
      if (fileList.children.length) files.append(filesSummary, fileList);
      const actions = document.createElement('div');
      actions.className = 'rw-shortcuts';
      const mark = document.createElement('button');
      mark.type = 'button';
      mark.className = 'rw-map-open';
      mark.textContent = 'Разметить';
      mark.dataset.markUpload = index;
      mark.setAttribute('aria-controls', 'rw-research-editor');
      mark.setAttribute('aria-expanded', String(index === editingUploadIndex));
      mark.addEventListener('click', () => {
        editingUploadIndex = index;
        updateEditor();
        renderResearchHistory();
        editorTitle.focus();
      });
      actions.append(mark);
      if (index !== activeUploadIndex) {
        const use = document.createElement('button');
        use.type = 'button';
        use.className = 'rw-map-open';
        use.textContent = 'Использовать в анализе';
        use.addEventListener('click', () => {
          activateUpload(index);
          uploadHistory.querySelector(`[data-mark-upload="${index}"]`).focus();
        });
        actions.append(use);
      }
      item.append(name, meta);
      if (fileList.children.length) item.append(files);
      item.append(actions);
      list.append(item);
    }
    uploadHistory.replaceChildren(list);
  }
  function updateEditor() {
    const entry = uploads[editingUploadIndex];
    researchEditor.hidden = !entry;
    if (!entry) {
      editorContent.replaceChildren();
      return;
    }
    editorTitle.textContent = `Разметка · ${entry.name}`;
    editorContent.replaceChildren(researchPanel(entry, editorScope.value));
  }
  function saveResearchHistory() {
    try {
      localStorage.setItem(sourceStorageKey, JSON.stringify({uploads, activeUploadIndex}));
      return true;
    } catch {
      showResearchImportMessage('История и разметка доступны до закрытия страницы. Браузер не смог их сохранить.');
      return false;
    }
  }
  function activateUpload(index, action = 'Выбран снимок') {
    activeUploadIndex = index;
    showResearchState();
    showResearchImportMessage('');
    const saved = saveResearchHistory();
    renderResearchHistory();
    refreshAppliedResearch();
    addSourceEvents([{source: 'research', ...sourceFeeds.research.check(), message: `${action}: ${activeUpload().name}.`}]);
    return saved;
  }
  editorScope.addEventListener('change', updateEditor);
  root.querySelector('#rw-research-editor-close').addEventListener('click', () => {
    const index = editingUploadIndex;
    editingUploadIndex = undefined;
    updateEditor();
    renderResearchHistory();
    uploadHistory.querySelector(`[data-mark-upload="${index}"]`)?.focus();
  });
  refreshSignalResearch();
  showResearchState();
  renderResearchHistory();
  const journalForm = root.querySelector('#rw-journal-form');
  const journalSelect = journalForm.elements.namedItem('snapshot');
  const journalStatus = root.querySelector('#rw-journal-status');
  function applyJournal() {
    journal = effectiveJournal();
    root.querySelector('#rw-demo-release-note').textContent = journal.task;
    root.querySelector('#rw-r09-task-status').textContent = journal.task;
    if (reportSelect.value === demoReleaseId) {
      const note = reportContent.querySelector('[data-release-journal-note]');
      if (note) note.textContent = journal.task;
    }
    updateDemoReleaseOption();
    filterReleases();
    renderControlQueue();
    if (analysisSelect.value) selectAnalysis(analysisSelect.value);
  }
  journalSelect.value = journalName;
  applyJournal();
  if (journal.release) journalStatus.textContent = journal.task;
  journalForm.addEventListener('submit', event => {
    event.preventDefault();
    const currentReport = reportSelect.value;
    journalName = journalSelect.value;
    releaseStatusOverrides.delete(demoReleaseId);
    releaseReviews.delete(demoReleaseId);
    applyJournal();
    if (currentReport) showReleaseReport(currentReport);
    journalStatus.textContent = journal.release
      ? `Применён демонстрационный снимок. ${journal.task}`
      : 'Восстановлен исходный снимок журнала релизов и бэклога.';
    if (!saveReleaseStatuses()) journalStatus.textContent += ' Снимок сохранится до закрытия страницы.';
    addSourceEvents(['releases', 'backlog'].map(source => ({source, ...sourceFeeds[source].check()})));
  });
  editorContent.addEventListener('change', event => {
    const key = event.target.dataset.researchReview;
    if (!key) return;
    uploads[editingUploadIndex].reviews[key] = event.target.value;
    event.target.nextElementSibling.hidden = event.target.value === 'unrelated';
    saveResearchHistory();
    refreshAppliedResearch();
  });
  editorContent.addEventListener('input', event => {
    const key = event.target.dataset.researchNote;
    if (!key) return;
    uploads[editingUploadIndex].notes[key] = event.target.value;
    saveResearchHistory();
    refreshAppliedResearch();
  });
  importForm.addEventListener('submit', async event => {
    event.preventDefault();
    const file = selectedFile.files[0];
    if (!file) return;
    const submit = importForm.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      const data = JSON.parse(await file.text());
      if (!validResearchSnapshot(data)) throw new Error('Unsupported snapshot shape');
      uploads.push({name: file.name, date: new Date().toISOString(), snapshot: data, reviews: {}, notes: {}});
      if (activateUpload(uploads.length - 1, 'Загружен снимок')) showResearchImportMessage('Снимок загружен и используется в анализе.');
      importForm.reset();
    } catch {
      showResearchImportMessage('Не удалось загрузить снимок. Проверьте JSON, сформированный обработчиком исследований.');
      addSourceEvents([{source: 'research', state: 'error',
        message: `Файл ${file.name} отклонён. Активный снимок: ${activeUpload().name}.`}]);
    } finally {
      submit.disabled = false;
    }
  });
  const sourceList = root.querySelector('#rw-source-list');
  const sourceLogList = root.querySelector('#rw-source-log-items');
  const sourceLogEmpty = root.querySelector('#rw-source-log-empty');
  const sourceSyncStatus = root.querySelector('#rw-source-sync-status');
  const sourceLogStorageKey = 'softline-source-updates-v1';
  const sourceStates = {
    ready: ['Данные доступны', 'normal'],
    test: ['Тестовый снимок', 'low_volume'],
    attention: ['Нужны данные', 'rule'],
    error: ['Ошибка последней загрузки', 'problem']
  };
  const sourceFeeds = {
    analytics: {
      title: 'Яндекс.Метрика', mode: 'Тестовый снимок API',
      description: 'Визиты, переходы и целевые события.',
      link: ['rw-signals-tab', 'К сигналам'],
      check: () => ({state: 'test', message: 'Доступен демонстрационный снимок Метрики.'})
    },
    sales: {
      title: 'Продажи и продуктовые метрики', mode: 'Исторические агрегаты',
      description: 'Заказы, конфигураторы, рекомендации и поиск. Данные питают сигналы и метрики воронки.',
      link: ['rw-goals-tab', 'К метрикам'],
      check: () => ({state: entries.length ? 'ready' : 'attention',
        message: `В каталоге наблюдений доступно ${entries.filter(entry => entry.status !== 'missing').length} из ${entries.length} рядов. Охвачены Kaspersky, Astra и личный кабинет.`})
    },
    releases: {
      title: 'Журнал релизов', mode: 'Снимок журнала',
      description: 'Изменения продукта, даты выпуска и связь с анализом релизов.',
      link: ['rw-map-tab', 'К релизам'],
      check: () => ({state: 'ready', message: `В текущем снимке ${releaseRows.filter(row => row.dataset.releaseId !== demoReleaseId || journal.release).length} записей о релизах. Анализ доступен для ${Object.keys(releaseReports).length} релизов.`})
    },
    backlog: {
      title: 'Бэклог задач', mode: 'Снимок бэклога и локальные статусы',
      description: 'Связи задач с релизами и статус повторной проверки.',
      link: ['rw-followup-tab', 'К контролю'],
      check: () => ({state: 'ready',
        message: `Проверены связи с задачами в исходном снимке. В локальном списке контроля: ${trackedTasks.size}.`})
    },
    research: {
      title: 'Исследования и обратная связь', mode: 'Загрузка подготовленных снимков JSON',
      description: 'Интервью, конкурентные исследования и обращения для анализа релизов и гипотез.',
      link: ['rw-data-tab', 'К загрузкам', 'rw-research-upload'],
      check: () => {
        const {name, snapshot} = activeUpload();
        const files = Object.keys(researchCategories).reduce((total, key) => total + snapshot.coverage[key].length, 0);
        return {state: files ? 'ready' : 'attention',
          message: `Активный снимок: ${name}. Файлов в снимке: ${files}.`};
      }
    }
  };
  const savedSourceEvents = readGoalStorage(sourceLogStorageKey, []);
  const sourceEvents = Array.isArray(savedSourceEvents) ? savedSourceEvents.filter(event => event &&
    Object.hasOwn(sourceFeeds, event.source) && Object.hasOwn(sourceStates, event.state) &&
    Number.isFinite(Date.parse(event.date)) && typeof event.message === 'string').slice(0, 40) : [];
  const sourceDate = new Intl.DateTimeFormat('ru-RU', {dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Moscow'});
  function renderSourceOverview() {
    const formatDate = date => `${sourceDate.format(new Date(date))} МСК`;
    sourceList.innerHTML = Object.entries(sourceFeeds).map(([id, feed]) => {
      const observed = sourceEvents.find(event => event.source === id);
      const current = feed.check();
      const [label, health] = sourceStates[observed?.state ?? current.state];
      const [tab, linkLabel, anchor] = feed.link;
      return `<tr data-source-row="${id}">
        <th scope="row">${feed.title}<p class="rw-muted">${feed.mode}</p></th>
        <td>${feed.description}<p class="rw-muted rw-spaced">${escapeGoalText(current.message)}</p></td>
        <td><span class="rw-health" data-health="${health}">${label}</span></td>
        <td>${observed ? `<time datetime="${escapeGoalText(observed.date)}">${formatDate(observed.date)}</time>` : 'Ещё не проверялся'}</td>
        <td><button type="button" class="rw-map-open" data-sync-source="${id}" aria-label="Обновить ${feed.title}">Обновить</button>
          <button type="button" class="rw-map-open" data-open-tab="${tab}"${anchor ? ` data-focus-section="${anchor}"` : ''}>${linkLabel}</button></td>
      </tr>`;
    }).join('');
    sourceLogEmpty.hidden = sourceEvents.length > 0;
    sourceLogList.innerHTML = sourceEvents.map(event => `<li>
      <b>${sourceFeeds[event.source].title}</b> · ${formatDate(event.date)} · ${sourceStates[event.state][0]}
      <p>${escapeGoalText(event.message)}</p></li>`).join('');
  }
  function addSourceEvents(updates) {
    const date = new Date().toISOString();
    sourceEvents.unshift(...updates.map(event => ({...event, date})));
    sourceEvents.splice(40);
    renderSourceOverview();
    const message = updates.length === 1 ? updates[0].message : `Проверено источников: ${updates.length}. Результаты добавлены в журнал.`;
    saveGoalStorage(sourceLogStorageKey, sourceEvents, sourceSyncStatus, message);
  }
  function refreshSources(ids) {
    if (ids.includes('research')) refreshAppliedResearch();
    addSourceEvents(ids.map(source => ({source, ...sourceFeeds[source].check()})));
  }
  root.querySelector('#rw-refresh-all-sources').addEventListener('click', () => refreshSources(Object.keys(sourceFeeds)));
  sourceList.addEventListener('click', event => {
    const button = event.target.closest('[data-sync-source]');
    if (!button) return;
    const id = button.dataset.syncSource;
    refreshSources([id]);
    sourceList.querySelector(`[data-sync-source="${id}"]`).focus();
  });
  renderSourceOverview();
  const hypothesisList = root.querySelector('#rw-hypothesis-list');
  const hypothesisEditor = root.querySelector('#rw-hypothesis-editor');
  const hypothesisForm = root.querySelector('#rw-hypothesis-form');
  const hypothesisResultEditor = root.querySelector('#rw-hypothesis-result-editor');
  const hypothesisResultForm = root.querySelector('#rw-hypothesis-result-form');
  const hypothesisDeleteDialog = root.querySelector('#rw-hypothesis-delete');
  const hypothesisSuggest = root.querySelector('#rw-hypothesis-suggest');
  const hypothesisKind = hypothesisSuggest.elements.namedItem('kind');
  const hypothesisSource = hypothesisSuggest.elements.namedItem('source');
  const hypothesisFeedback = root.querySelector('#rw-hypothesis-feedback');
  const hypothesisStorageKey = 'softline-hypotheses-v1';
  const hypothesisFields = {
    statement: 'Гипотеза', metric: 'Как измеряем', evidence: 'Основание', segment: 'Сегмент',
    period: 'Период проверки', plan: 'План проверки', success: 'Критерий успеха', failure: 'Критерий отказа', limits: 'Защитные метрики и условия'
  };
  const hypothesisStatuses = {draft: 'Черновик', approved: 'Согласована', testing: 'На проверке', closed: 'Закрыта'};
  const hypothesisOutcomes = {supported: 'Подтвердилась', rejected: 'Не подтвердилась', inconclusive: 'Данных недостаточно'};
  const hypothesisSteps = {
    draft: ['approve', 'Согласовать', 'После согласования здесь появится кнопка «Начать проверку».'],
    approved: ['start', 'Начать проверку', 'Кнопка переведёт гипотезу в статус «На проверке».'],
    testing: ['result', 'Зафиксировать результат', 'Можно записать результат проверки и следующий шаг.']
  };
  const orderHypothesis = {
    branch: 'cart',
    metricId: 'planned-cart-1',
    statement: 'Покупатель может добавить лицензию Kaspersky в корзину, но часть успешных добавлений теряется в аналитике.',
    metric: 'Доля подтверждённых добавлений, для которых зарегистрировано событие Метрики.',
    segment: 'Покупатели Kaspersky Endpoint Security, которые прошли конфигуратор.',
    plan: 'Добавить лицензию из конфигуратора и сверить факт добавления с событием в Метрике.',
    success: 'Лицензия добавляется в корзину, но событие отсутствует: уточнить T-08.',
    failure: 'Корзина не работает — задача на корзину. Корзина и событие работают — проверить оформление и оплату.'
  };
  const recommendationHypothesis = {
    branch: 'recommend',
    metricId: 'reco-view-order',
    statement: 'Если показать покупателям понятный пакет совместимого расширения, они будут чаще оформлять заказ самостоятельно.',
    metric: 'Доля клиентов с самостоятельным заказом после показа пакета или обычной рекомендации.',
    segment: 'Малый бизнес с действующей лицензией.',
    plan: 'Сравнить в A/B-тесте пакет и обычную рекомендацию. Связать показ в каждой группе с самостоятельным заказом.',
    limits: 'Отмены, обращения из-за несовместимости и маржа. До теста связать показ с заказом.'
  };
  const seedHypotheses = [
    {id: 'kaspersky', status: 'draft', ...orderHypothesis, title: 'Разметка корзины Kaspersky',
      source: {kind: 'signal', id: 'orders', label: 'Сигнал · индекс заказов Kaspersky · R-09 / T-08'},
      evidence: 'Индекс самостоятельных заказов снизился с 165,85 до 109,67. Событие корзины регистрируется ненадёжно.'},
    {id: 'recommendations', status: 'draft', ...recommendationHypothesis, title: 'Пакет расширения в личном кабинете',
      source: {kind: 'recommendation', label: 'Предложение продакта · рекомендации в личном кабинете'},
      evidence: 'Гипотеза из плана эксперимента. В истории есть просмотры и клики, связь с самостоятельными заказами пока отсутствует.'}
  ];
  const savedHypotheses = readGoalStorage(hypothesisStorageKey, seedHypotheses);
  const hypotheses = Array.isArray(savedHypotheses) ? savedHypotheses.filter(item => item && Object.hasOwn(hypothesisStatuses, item.status)) : seedHypotheses;
  let editingHypothesis;
  let pendingHypothesisApproval = false;
  let reviewingHypothesis;
  let deletingHypothesis;
  let suggestions = [];
  function metricBranch(code, defaultBranch, product = '') {
    const entry = entries.find(item => item.code === code && item.group === defaultBranch && item.name.includes(product));
    return entry && goalSettings.assignments[entry.index] || defaultBranch;
  }
  const kasperskyCartBranch = () => metricBranch('cfg_add_to_cart_rate', 'cart', 'Kaspersky');
  const releaseHypotheses = {
    'R-01': ['selection', 'Падение доли открытий подбора Astra связано с тем, что посетители не находят вход на странице семейства.', 'Доля визитов со страницы Astra, в которых открыли подбор.'],
    'R-02': ['selection', 'Часть пользователей не переходит на второй шаг Astra из-за непонятного вопроса или перехода.', 'Доля пользователей первого шага, дошедших до второго.'],
    'R-03': ['selection', 'Часть переходов на второй шаг Astra не попадает в аналитику из-за неверного параметра шага.', 'Доля воспроизведённых переходов с корректным параметром шага в Метрике.'],
    'R-04': ['recommend', 'Покупатели редко переходят к товару, потому что причина рекомендации в личном кабинете неясна.', 'CTR рекомендаций после показа пояснения и в группе сравнения.'],
    'R-05': ['recommend', 'На части мобильных устройств прокрутка карусели мешает увидеть рекомендации.', 'Доля визитов с просмотром рекомендаций по устройствам и разрешениям экрана.'],
    'R-06': ['cart', 'Часть фактических добавлений лицензии Astra в корзину не регистрируется в Метрике.', 'Доля подтверждённых добавлений Astra, для которых зарегистрировано событие.'],
    'R-07': ['search', 'Поиск из личного кабинета может работать, но его событие не попадает в ряд Метрики.', 'Доля воспроизведённых поисков, для которых зарегистрировано событие.'],
    'R-08': ['sales', 'При входе в личный кабинет часть тестовых визитов теряет сведения об источнике.', 'Доля тестовых визитов с известным источником до входа, где он сохранился после входа.'],
    'R-11': ['recommend', 'Связь с покупкой теряется в аналитике между кликом по рекомендации и оформлением самостоятельного заказа.', 'Доля тестовых самостоятельных заказов, которые удалось связать с кликом по рекомендации.']
  };
  function hypothesisCandidates(kind) {
    if (kind === 'signal') return problemEntries.map(entry => {
      const id = analysisKey(entry);
      const template = id === 'orders' ? orderHypothesis : {
        statement: id === 'cfg_reach_rate' ? 'Часть посетителей страницы Astra не находит вход в подбор, поэтому доля открытий снижается.'
          : 'Пользователи Astra останавливаются на первом шаге, потому что им непонятно, как перейти дальше.',
        metric: entry.name,
        metricId: `source-${entry.index}`,
        success: id === 'cfg_reach_rate' ? 'При ручной проверке вход трудно найти или открыть.' : 'Ручная проверка подтверждает проблему на переходе с первого шага.',
        failure: 'Путь воспроизводится без затруднений. Проверить полноту событий и изменения состава трафика.'
      };
      return {kind, id, label: `Сигнал · ${entry.name}`, title: entry.name, ...template,
        evidence: `${entry.value}. ${entry.note}`, branch: id === 'orders' ? kasperskyCartBranch() : goalSettings.assignments[entry.index]};
    });
    if (kind === 'release') return Object.entries(releaseReports).map(([id, report]) => {
      const [branch, statement, metric] = releaseHypotheses[id] ?? [];
      return {kind, id, label: `Анализ · ${id} · ${releaseRows.find(row => row.dataset.releaseId === id).querySelector('h3').textContent}`,
        title: `Следующая проверка по ${id}`, evidence: `${report.result} ${report.quality}`, limits: report.next,
        ...(id === 'R-09' ? {...orderHypothesis, branch: kasperskyCartBranch()} : {branch, statement, metric})};
    });
    if (kind === 'control') return [...trackedTasks].filter(([, task]) => task.status === 'gap').map(([id]) => {
      const draft = jiraDrafts[id];
      return {kind, id, label: `Контроль · ${draft.title}`, title: `Следующая гипотеза · ${draft.title}`,
        evidence: `В контроле указан статус «Цель не достигнута». Проверка: ${draft.acceptance}`,
        ...(id === 'tracking' ? {branch: kasperskyCartBranch(),
          statement: 'Если корзина и событие работают, снижение самостоятельных заказов Kaspersky может быть связано с потерями на оформлении или оплате.',
          metricId: 'planned-cart-0', metric: 'Конверсия из корзины в оформленный и оплаченный заказ.'}
          : {statement: 'Потери могут возникать на следующем шаге сценария. Выделите шаг с наибольшим отклонением и сформулируйте проверяемую причину.', metric: draft.metric})
      };
    });
    const scopes = {orders: 'R-09', astra: 'R-01', recommendations: 'R-11', lk_search: 'R-07', login: 'R-08'};
    const researchTemplates = {
      orders: {...orderHypothesis, branch: kasperskyCartBranch()},
      astra: {branch: 'selection', statement: 'Если показать условия совместимости до начала подбора Astra, больше клиентов завершат подбор.', metricId: 'source-5', metric: 'Доля завершённых подборов среди открывших конфигуратор.'},
      recommendations: recommendationHypothesis,
      lk_search: {branch: 'search', statement: 'Если исправить путь из поиска в личном кабинете, больше пользователей смогут перейти к подходящему товару.', metric: 'Доля поисков из ЛК с переходом на карточку товара.'},
      login: {branch: 'sales', statement: 'Требование входа может мешать части клиентов завершить заказ самостоятельно.', metric: 'Доля клиентов, завершивших заказ после начала входа.'}
    };
    return Object.entries(scopes).flatMap(([scope, release]) => relevantResearch(scope, release).map(match => ({
      kind, id: researchReferenceKey(scope, match), label: `Исследование · ${match.source} · строка ${match.row}`,
      title: researchTopics[scope], evidence: researchCitation(scope, match), ...researchTemplates[scope]
    })));
  }
  function refreshHypothesisSources() {
    const selected = suggestions[Number(hypothesisSource.value)];
    suggestions = hypothesisCandidates(hypothesisKind.value);
    hypothesisSource.replaceChildren(...suggestions.map((source, index) => new Option(source.label, String(index))));
    const selectedIndex = suggestions.findIndex(source => source.kind === selected?.kind && source.id === selected.id);
    if (selectedIndex !== -1) hypothesisSource.value = String(selectedIndex);
    if (!suggestions.length) hypothesisSource.append(new Option('Подходящих источников пока нет', ''));
    hypothesisSuggest.querySelector('[type="submit"]').disabled = !suggestions.length;
  }
  function hypothesisSourceButton(source) {
    if (source?.kind === 'signal' && problemEntries.some(entry => analysisKey(entry) === source.id)) {
      return `<button class="rw-map-open" type="button" data-open-tab="rw-card-tab" data-analysis="${source.id}">К разбору сигнала</button>`;
    }
    if (source?.kind === 'release' && Object.hasOwn(releaseReports, source.id)) {
      return `<button class="rw-map-open" type="button" data-open-tab="rw-release-report-tab" data-hypothesis-release="${source.id}">К анализу релиза</button>`;
    }
    if (source?.kind === 'recommendation') {
      return '<button class="rw-map-open" type="button" data-open-tab="rw-release-report-tab" data-hypothesis-release="R-11">К анализу R-11</button>';
    }
    if (source?.kind === 'research') {
      return '<button class="rw-map-open" type="button" data-open-tab="rw-data-tab" data-focus-section="rw-research-history">К истории загрузок</button>';
    }
    const destinations = {
      control: ['rw-followup-tab', 'К задачам на контроле']
    };
    const destination = destinations[source?.kind];
    return Array.isArray(destination) ? `<button class="rw-map-open" type="button" data-open-tab="${destination[0]}">${destination[1]}</button>` : '';
  }
  function renderHypotheses() {
    hypothesisList.innerHTML = hypotheses.map(item => {
      const title = item.title || item.statement;
      const branch = goalSettings.branches.find(branch => branch.id === item.branch);
      const metric = metricRecord(item.metricId);
      const step = hypothesisSteps[item.status];
      return `<article class="rw-card" data-hypothesis-card="${escapeGoalText(item.id)}">
        <div class="rw-heading"><span class="rw-meta">${escapeGoalText(branch?.title || 'Ветка не выбрана')}</span>
          <div class="rw-analysis-tools rw-release-status-editor"><label>Статус <select data-hypothesis-status aria-describedby="rw-hypothesis-title-${escapeGoalText(item.id)}">
            ${Object.entries(hypothesisStatuses).map(([value, label]) => `<option value="${value}"${value === item.status ? ' selected' : ''}>${label}</option>`).join('')}
          </select></label></div></div>
        <h3 tabindex="-1" id="rw-hypothesis-title-${escapeGoalText(item.id)}">${escapeGoalText(title)}</h3>
        <p class="rw-muted rw-spaced">${escapeGoalText(item.source?.label || 'Предложение продакта')}</p>
        ${step ? `<div class="rw-divider">
          <button type="button" class="rw-map-open rw-primary" data-hypothesis-action="${step[0]}">${step[1]}</button>
          <p class="rw-muted rw-spaced">${step[2]}</p>
        </div>` : ''}
        <dl class="rw-details">${metric.title ? `<dt>Метрика проверки</dt><dd>${escapeGoalText(metric.title)}</dd>` : ''}
          ${Object.entries(hypothesisFields).map(([key, label]) =>
          item[key] && (key !== 'statement' || item.title) ? `<dt>${label}</dt><dd>${escapeGoalText(item[key])}</dd>` : '').join('')}</dl>
        ${item.result ? `<dl class="rw-details rw-divider">
          <dt>Фактический результат и источник</dt><dd>${escapeGoalText(item.result.actual)}</dd>
          <dt>Вывод</dt><dd>${escapeGoalText(hypothesisOutcomes[item.result.outcome])}</dd>
          <dt>Следующий шаг</dt><dd>${escapeGoalText(item.result.next)}</dd>
        </dl>` : ''}
        <div class="rw-shortcuts">
          ${hypothesisSourceButton(item.source)}
          ${['draft', 'approved'].includes(item.status) ? '<button type="button" class="rw-map-open" data-hypothesis-action="edit">Редактировать</button>' : ''}
          ${item.status === 'closed' && !item.result ? '<button type="button" class="rw-map-open" data-hypothesis-action="result">Добавить результат</button>' : ''}
          <button type="button" class="rw-map-open" data-hypothesis-action="delete">Удалить</button>
        </div>
      </article>`;
    }).join('');
  }
  function focusHypothesis(item, statusSelect = false) {
    const card = [...hypothesisList.children].find(row => row.dataset.hypothesisCard === item.id);
    (card?.querySelector(statusSelect ? '[data-hypothesis-status]' : '.rw-primary') ?? card?.querySelector('h3'))?.focus();
  }
  function missingHypothesisFields(item) {
    const missing = ['branch', 'evidence'].filter(key => !item[key]?.trim());
    if (!catalogIds().includes(item.metricId)) missing.unshift('metricId');
    return missing;
  }
  function hypothesisRequirements(missing) {
    const labels = {branch: 'ветку цели', metricId: 'метрику проверки', evidence: 'основание'};
    return `Чтобы согласовать гипотезу, заполните: ${missing.map(key => labels[key]).join(', ')}.`;
  }
  function markPendingHypothesisApproval(pending) {
    pendingHypothesisApproval = pending;
    hypothesisForm.querySelector('[type="submit"]').textContent = pending ? 'Сохранить и согласовать' : 'Сохранить';
  }
  function editHypothesis(item, hint, action) {
    editingHypothesis = item.id;
    markPendingHypothesisApproval(action === 'approve');
    hypothesisResultEditor.hidden = true;
    hypothesisEditor.querySelector('h3').textContent = item.status === 'approved' ? 'План проверки гипотезы' : 'Черновик гипотезы';
    root.querySelector('#rw-hypothesis-editor-hint').textContent = hint ?? (item.status === 'approved'
      ? 'После сохранения плана нажмите «Начать проверку». Изменение формулировки, ветки, метрики, способа измерения или основания потребует повторного согласования.'
      : 'Для согласования заполните формулировку, основание и выберите ветку и метрику.');
    for (const key of Object.keys(hypothesisFields)) hypothesisForm.elements.namedItem(key).value = item[key] ?? '';
    hypothesisForm.elements.namedItem('branch').innerHTML = branchOptions(goalSettings.branches, item.branch);
    hypothesisForm.elements.namedItem('metricId').innerHTML = metricOptions(item.metricId, 'Выберите метрику');
    hypothesisEditor.hidden = false;
    hypothesisEditor.querySelector('h3').focus();
  }
  function saveHypotheses(message) {
    saveGoalStorage(hypothesisStorageKey, hypotheses, hypothesisFeedback, message);
    renderHypotheses();
  }
  root.querySelector('#rw-hypothesis-suggestions').addEventListener('toggle', refreshHypothesisSources);
  hypothesisKind.addEventListener('change', refreshHypothesisSources);
  function findHypothesisBySource(candidate) {
    return hypotheses.find(item => item.source?.kind === candidate.kind && item.source.id === candidate.id);
  }
  function createHypothesisDraft(candidate) {
    const {kind, id, label, ...draft} = candidate;
    const item = {...draft, id: `hypothesis-${Date.now()}`, status: 'draft', source: {kind, id, label}};
    hypotheses.unshift(item);
    saveHypotheses('Агент предложил черновик. Проверьте формулировку и метрику.');
    return item;
  }
  hypothesisSuggest.addEventListener('submit', event => {
    event.preventDefault();
    const selected = suggestions[Number(hypothesisSource.value)];
    const candidate = hypothesisCandidates(hypothesisKind.value).find(item => item.id === selected?.id);
    if (!candidate) {
      refreshHypothesisSources();
      return;
    }
    const existing = findHypothesisBySource(candidate);
    if (existing) {
      hypothesisFeedback.textContent = 'По этому источнику уже есть гипотеза.';
      if (['draft', 'approved'].includes(existing.status)) editHypothesis(existing);
      return;
    }
    editHypothesis(createHypothesisDraft(candidate));
  });
  root.querySelector('#rw-add-hypothesis').addEventListener('click', () => editHypothesis({}));
  root.querySelector('#rw-close-hypothesis-editor').addEventListener('click', () => {
    hypothesisEditor.hidden = true;
    markPendingHypothesisApproval(false);
    const item = hypotheses.find(candidate => candidate.id === editingHypothesis);
    if (item) focusHypothesis(item);
    else root.querySelector('#rw-add-hypothesis').focus();
  });
  hypothesisForm.addEventListener('submit', event => {
    event.preventDefault();
    const draft = Object.fromEntries([...new FormData(hypothesisForm)].map(([key, value]) => [key, value.trim()]));
    if (!draft.statement) {
      root.querySelector('#rw-hypothesis-editor-hint').textContent = 'Укажите формулировку гипотезы.';
      return;
    }
    const approveOnSave = pendingHypothesisApproval;
    if (approveOnSave) {
      const missing = missingHypothesisFields(draft);
      if (missing.length) {
        root.querySelector('#rw-hypothesis-editor-hint').textContent = hypothesisRequirements(missing);
        hypothesisForm.elements.namedItem(missing[0]).focus();
        return;
      }
    }
    let item = hypotheses.find(candidate => candidate.id === editingHypothesis);
    const needsApproval = item?.status === 'approved' &&
      ['statement', 'metric', 'metricId', 'branch', 'evidence'].some(key => (item[key] ?? '') !== draft[key]);
    if (item) {
      Object.assign(item, draft);
      if (needsApproval) item.status = 'draft';
    } else {
      item = {...draft, id: `hypothesis-${Date.now()}`, status: 'draft'};
      hypotheses.unshift(item);
    }
    if (approveOnSave) item.status = 'approved';
    hypothesisEditor.hidden = true;
    markPendingHypothesisApproval(false);
    saveHypotheses(approveOnSave ? 'Гипотеза сохранена и согласована. Следующий шаг — «Начать проверку».'
      : needsApproval ? 'Гипотеза изменена. Согласуйте её повторно, затем начните проверку.'
        : item.status === 'approved' ? 'План сохранён. Следующий шаг — «Начать проверку».' : 'Черновик сохранён. Следующий шаг — «Согласовать».');
    focusHypothesis(item);
  });
  hypothesisList.addEventListener('change', event => {
    const status = event.target;
    if (!status.matches('[data-hypothesis-status]') || !Object.hasOwn(hypothesisStatuses, status.value)) return;
    const id = status.closest('[data-hypothesis-card]').dataset.hypothesisCard;
    const item = hypotheses.find(candidate => candidate.id === id);
    if (!item || item.status === status.value) return;
    item.status = status.value;
    if (editingHypothesis === id) hypothesisEditor.hidden = true;
    if (reviewingHypothesis === id) hypothesisResultEditor.hidden = true;
    saveHypotheses(`Статус сохранён: ${hypothesisStatuses[item.status]}.`);
    focusHypothesis(item, true);
  });
  hypothesisList.addEventListener('click', event => {
    const release = event.target.dataset.hypothesisRelease;
    if (release) showReleaseReport(release);
    const action = event.target.dataset.hypothesisAction;
    if (!action) return;
    const item = hypotheses.find(item => item.id === event.target.closest('[data-hypothesis-card]').dataset.hypothesisCard);
    if (!item) return;
    if (action === 'edit') {
      editHypothesis(item);
      return;
    }
    if (action === 'delete') {
      deletingHypothesis = item.id;
      root.querySelector('#rw-hypothesis-delete-name').textContent = item.title || item.statement;
      hypothesisDeleteDialog.showModal();
      return;
    }
    if (action === 'result') {
      reviewingHypothesis = item.id;
      hypothesisEditor.hidden = true;
      hypothesisResultForm.reset();
      root.querySelector('#rw-hypothesis-result-criteria').textContent = [
        metricRecord(item.metricId).title, item.success && `Успех: ${item.success}`, item.failure && `Отказ: ${item.failure}`
      ].filter(Boolean).join(' · ');
      hypothesisResultEditor.hidden = false;
      hypothesisResultEditor.querySelector('h3').focus();
      return;
    }
    if (action === 'approve' && editingHypothesis === item.id && !hypothesisEditor.hidden) {
      markPendingHypothesisApproval(true);
      hypothesisForm.requestSubmit();
      return;
    }
    const missing = action === 'approve' ? missingHypothesisFields(item) : [];
    if (missing.length) {
      editHypothesis(item, hypothesisRequirements(missing), action);
      return;
    }
    if (editingHypothesis === item.id) hypothesisEditor.hidden = true;
    item.status = action === 'approve' ? 'approved' : 'testing';
    saveHypotheses(action === 'approve' ? 'Гипотеза согласована продактом.' : 'Статус сохранён: На проверке.');
    focusHypothesis(item);
  });
  root.querySelector('#rw-close-hypothesis-result').addEventListener('click', () => {
    hypothesisResultEditor.hidden = true;
    hypothesisList.querySelector(`[data-hypothesis-card="${reviewingHypothesis}"] [data-hypothesis-action="result"]`)?.focus();
  });
  hypothesisResultForm.addEventListener('submit', event => {
    event.preventDefault();
    const item = hypotheses.find(candidate => candidate.id === reviewingHypothesis && ['testing', 'closed'].includes(candidate.status));
    if (!item) return;
    const result = Object.fromEntries([...new FormData(hypothesisResultForm)].map(([key, value]) => [key, value.trim()]));
    if (!result.actual || !result.next || !Object.hasOwn(hypothesisOutcomes, result.outcome)) {
      hypothesisFeedback.textContent = 'Для закрытия укажите фактический результат, вывод и следующий шаг.';
      return;
    }
    Object.assign(item, {result, status: 'closed'});
    hypothesisResultEditor.hidden = true;
    saveHypotheses('Гипотеза закрыта. Результат и следующий шаг сохранены в карточке.');
    focusHypothesis(item);
  });
  root.querySelector('#rw-hypothesis-delete-form').addEventListener('submit', event => {
    event.preventDefault();
    const index = hypotheses.findIndex(item => item.id === deletingHypothesis);
    if (index === -1) return;
    if (editingHypothesis === deletingHypothesis) hypothesisEditor.hidden = true;
    if (reviewingHypothesis === deletingHypothesis) hypothesisResultEditor.hidden = true;
    hypotheses.splice(index, 1);
    hypothesisDeleteDialog.close();
    saveHypotheses('Гипотеза удалена.');
    root.querySelector('#rw-add-hypothesis').focus();
  });
  renderHypotheses();
  refreshHypothesisSources();
})();
