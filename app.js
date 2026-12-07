(() => {
  const $ = (s) => document.querySelector(s);
  const byId = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
  const STORE_KEY = 'holodilnik-produkty';

  const SHOPS = [
    { id: 'lavka', name: 'Купить в Яндекс Лавке', url: (q) => 'https://lavka.yandex.ru/search?text=' + encodeURIComponent(q) },
  ];

  // ----- фильтры -----
  // group: фильтры из одной группы взаимоисключающие (нельзя «до 30 минут» и «до часа» сразу)
  const FILTERS = [
    { id: 't30', name: '⏱ До 30 минут', group: 'time', test: (d) => d.time <= 30 },
    { id: 't60', name: '⏱ До часа', group: 'time', test: (d) => d.time <= 60 },
    { id: 'halal', name: '🌙 Халяль', test: (d) => isHalal(d) },
    { id: 'light', name: '🥗 Лёгкие — до 150 ккал', test: (d) => NUTRITION[d.id] && kcalOf(NUTRITION[d.id]) <= 150 },
    { id: 'veg', name: '🌱 Без мяса и рыбы', test: (d) => d.ing.every((i) => byId[i].g !== 'meat') },
    { id: 'kids', name: '👶 Детям', test: (d) => KIDS.includes(d.id) },
    { id: 'protein', name: '💪 Много белка — от 10 г', test: (d) => NUTRITION[d.id] && NUTRITION[d.id].b >= 10 },
  ];
  const FILTER_KEY = 'holodilnik-filtry';

  // ----- состояние -----
  let selected = new Set();
  let activeCat = 'all';
  let filters = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    if (Array.isArray(saved)) selected = new Set(saved.filter((id) => byId[id]));
    const savedF = JSON.parse(localStorage.getItem(FILTER_KEY) || '[]');
    if (Array.isArray(savedF)) filters = new Set(savedF.filter((id) => FILTERS.some((f) => f.id === id)));
  } catch (e) { /* хранилище недоступно — просто начинаем с нуля */ }

  const save = () => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify([...selected]));
      localStorage.setItem(FILTER_KEY, JSON.stringify([...filters]));
    } catch (e) { /* ничего */ }
  };
  const passFilters = (d) => FILTERS.every((f) => !filters.has(f.id) || f.test(d));

  const norm = (s) => s.toLowerCase().replace(/ё/g, 'е').trim();
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const minutes = (m) => (m >= 60 ? `${Math.floor(m / 60)} ч${m % 60 ? ' ' + (m % 60) + ' мин' : ''}` : `${m} мин`);
  const plural = (n, one, few, many) => {
    const a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return one;
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
    return many;
  };
  // «Хлеб / батон» → «Хлеб», «Пепперони (салями)» → «Пепперони» — чище поиск в магазине
  const searchName = (n) => n.split(' / ')[0].replace(/\s*\(.*\)/, '').trim();
  const shopsHTML = (productName) =>
    `<span class="shops">${SHOPS.map((s) =>
      `<a class="shop shop--${s.id}" href="${s.url(searchName(productName))}" target="_blank" rel="noopener" title="Найти «${esc(productName)}» в Яндекс Лавке">${s.name}</a>`
    ).join('')}</span>`;

  // ----- продукты -----
  function renderGroups() {
    $('#groups').innerHTML = GROUPS.map((g) => {
      const items = PRODUCTS.filter((p) => p.g === g.id);
      return `<div class="group" data-group="${g.id}">
        <h3><span aria-hidden="true">${g.icon}</span>${g.name}<small data-gcount="${g.id}"></small></h3>
        <div class="chips">${items.map((p) =>
          `<button type="button" class="chip" data-id="${p.id}" aria-pressed="${selected.has(p.id)}">${p.name}</button>`
        ).join('')}</div>
      </div>`;
    }).join('') + '<p class="empty-search" id="emptySearch">Такого продукта пока нет в списке.</p>';
  }

  function syncChips() {
    document.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', selected.has(c.dataset.id)));
    GROUPS.forEach((g) => {
      const n = PRODUCTS.filter((p) => p.g === g.id && selected.has(p.id)).length;
      const el = document.querySelector(`[data-gcount="${g.id}"]`);
      if (el) el.textContent = n ? `выбрано ${n}` : '';
    });
    const n = selected.size;
    $('#pickCount').textContent = n;
    $('#topCount').textContent = n;
    $('#mobileCount').textContent = n;
    $('#mobileBar').classList.toggle('show', n > 0);
  }

  function filterChips(q) {
    const nq = norm(q);
    let any = false;
    document.querySelectorAll('.group').forEach((g) => {
      let shown = 0;
      g.querySelectorAll('.chip').forEach((c) => {
        const ok = !nq || norm(c.textContent).includes(nq);
        c.classList.toggle('hide', !ok);
        if (ok) shown++;
      });
      g.style.display = shown ? '' : 'none';
      if (shown) any = true;
    });
    $('#emptySearch').style.display = any ? 'none' : 'block';
  }

  // ----- блюда -----
  // Необязательные продукты («по желанию») не мешают блюду попасть в «можно приготовить»
  const isOptional = (d, id) => (OPTIONAL[d.id] || []).includes(id);
  const missingOf = (d) => d.ing.filter((i) => !isOptional(d, i) && !selected.has(i));
  // Халяль: нет свинины/колбас/желатина (или они только «по желанию»)
  const isHalal = (d) => d.ing.every((i) => !HARAM.includes(i) || isOptional(d, i));  const catName = (id) => (CATEGORIES.find((c) => c.id === id) || {}).name;

  function cardHTML(d, mode) {
    const miss = missingOf(d);
    let status = '';
    let extra = '';
    if (mode === 'all') {
      status = `<span class="card__status neutral">${d.ing.length} ${plural(d.ing.length, 'продукт', 'продукта', 'продуктов')}</span>`;
    } else if (miss.length === 0) {
      status = '<span class="card__status ok">✓ Всё есть</span>';
    } else {
      status = `<span class="card__status miss">Не хватает: ${miss.length}</span>`;
      extra = `<div class="card__missing"><b>Докупить:</b>${miss.map((id) =>
        `<div class="miss-item"><span>${byId[id].name}</span>${shopsHTML(byId[id].name)}</div>`
      ).join('')}</div>`;
    }
    return `<article class="card" tabindex="0" role="button" data-dish="${d.id}" aria-label="Открыть рецепт: ${esc(d.name)}">
      <span class="card__tag">${catName(d.cat)}</span>
      <span class="card__time">${minutes(d.time)}</span>
      <div class="card__img"><img src="img/${d.id}.jpg?v=9" alt="${esc(d.name)}" loading="lazy"></div>
      <h4>${d.name}</h4>
      <p>${d.desc}</p>
      ${NUTRITION[d.id] ? `<span class="card__kcal">≈ ${kcalOf(NUTRITION[d.id])} ккал на 100 г</span>` : ''}
      <div class="card__foot">${status}<span class="card__go" aria-hidden="true">→</span></div>
      ${extra}
    </article>`;
  }

  function renderTabs(pool) {
    const count = (id) => pool.filter((d) => id === 'all' || d.cat === id).length;
    const tabs = [{ id: 'all', name: 'Все' }, ...CATEGORIES];
    $('#tabs').innerHTML = tabs.map((t) => {
      const n = count(t.id);
      return `<button type="button" class="tab" role="tab" data-cat="${t.id}" aria-selected="${activeCat === t.id}">${t.name}<sup>${n}</sup></button>`;
    }).join('');
  }

  function renderFilters() {
    const on = filters.size > 0;
    $('#filters').innerHTML =
      `<span class="filters__label">Фильтры:</span>` +
      FILTERS.map((f) => `<button type="button" class="filter" data-f="${f.id}" aria-pressed="${filters.has(f.id)}">${f.name}</button>`).join('') +
      (on ? '<button type="button" class="link filters__reset" id="filtersReset">Сбросить фильтры</button>' : '');
    $('#filtersNote').textContent = filters.has('halal')
      ? '🌙 Халяль — блюда без свинины, колбас, сосисок и желатина. Мясо, фарш и курицу бери с маркировкой «Халяль».'
      : '';
  }

  // Какой один продукт выгоднее всего докупить: сколько блюд он «откроет» целиком
  function bestBuysHTML(pool) {
    const gain = {};
    pool.forEach((d) => {
      const m = missingOf(d);
      if (m.length === 1) gain[m[0]] = (gain[m[0]] || 0) + 1;
    });
    const top = Object.entries(gain).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (!top.length) return '';
    return `<div class="bestbuy"><span class="bestbuy__label">💡 Выгоднее всего докупить:</span>${top.map(([id, n]) =>
      `<a class="bestbuy__item" href="https://lavka.yandex.ru/search?text=${encodeURIComponent(searchName(byId[id].name))}" target="_blank" rel="noopener" title="Найти в Яндекс Лавке">
        <b>${byId[id].name}</b> — откроется ещё ${n} ${plural(n, 'блюдо', 'блюда', 'блюд')}</a>`).join('')}</div>`;
  }

  // ----- поиск блюда -----
  // Сначала ищем в названии: точно → по основе слова («курица» ~ «курицей») → с одной опечаткой.
  // Отдельно — блюда, где слово есть в составе, разделе, кухне или описании.
  let dishQuery = '';
  const wordsOf = (s) => norm(s).split(/[^a-zа-я0-9]+/).filter(Boolean);
  const stem = (w) => (w.length >= 6 ? w.slice(0, -2) : w.length === 5 ? w.slice(0, -1) : w);
  // не больше одной ошибки: лишняя, пропущенная, другая буква или две соседние переставлены
  function nearly(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)
      || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  }
  function searchDishes(query) {
    let q = wordsOf(query);
    if (q.length > 1) q = q.filter((w, i) => w.length > 2 || i === q.length - 1); // «с», «по», «и» не важны
    if (!q.length) return { names: [], other: [] };
    const all = (test, text) => { const ws = wordsOf(text); return q.every((w) => ws.some((t) => test(t, w))); };
    const starts = (t, w) => t.startsWith(w);
    const has = (t, w) => (w.length > 2 ? t.includes(w) : t.startsWith(w)); // «бургер» найдёт и чизбургер
    const byStem = (t, w) => t.startsWith(stem(w));
    const typo = (t, w) => t.startsWith(w) || (w.length > 2 && [-1, 0, 1].some((k) => nearly(t.slice(0, w.length + k), w)));
    const find = (test) => DISHES.filter((d) => all(test, d.name));
    let names = find(has);
    names = [...names.filter((d) => all(starts, d.name)), ...names.filter((d) => !all(starts, d.name))];
    if (!names.length) names = find(byStem);
    const about = (d) => [d.name, d.desc, catName(d.cat), CUISINES[d.cui], ...d.ing.map((i) => byId[i].name)].join(' ');
    const other = q.join('').length > 2 ? DISHES.filter((d) => !names.includes(d) && all(byStem, about(d))) : [];
    if (!names.length && !other.length) names = find(typo);
    return { names, other };
  }
  function renderSearch() {
    const { names, other } = searchDishes(dishQuery);
    const n = names.length + other.length;
    $('#resultsHint').textContent = n
      ? `Нашли ${n} ${plural(n, 'блюдо', 'блюда', 'блюд')}. Ищем среди всех ${DISHES.length}${filters.size ? ', фильтры не учитываются' : ''}.`
      : 'Ничего не нашли.';
    const cards = (list) => `<div class="cards">${list.map((d) => cardHTML(d, selected.size && missingOf(d).length <= 2 ? 'match' : 'all')).join('')}</div>`;
    const reset = '<button type="button" class="link" data-reset-search>Показать все блюда</button>';
    $('#results').innerHTML = !n
      ? `<div class="nothing"><b>Такого блюда пока нет</b>Попробуй написать короче или по-другому, например «суп» или «курица».<br>${reset}</div>`
      : (names.length ? `<div class="block">${cards(names)}</div>` : '')
        + (other.length ? `<div class="block"><div class="block__head"><h3>${names.length ? 'Ещё <em>подходит</em>' : 'Вот что <em>подходит</em>'}</h3><span>по составу или разделу</span></div>${cards(other)}</div>` : '')
        + `<p class="search-reset">${reset}</p>`;
  }
  function setDishQuery(v) {
    dishQuery = v.trim();
    if (!dishQuery) $('#dishSearch').value = '';
    renderResults();
  }

  function renderResults() {
    // во время поиска прячем разделы, фильтры и меню на неделю, чтобы найденное было сразу под строкой
    document.getElementById('блюда').classList.toggle('searching', !!dishQuery);
    if (dishQuery) { renderSearch(); return; }
    const inCat = (d) => activeCat === 'all' || d.cat === activeCat;
    const out = $('#results');
    const pool = DISHES.filter(passFilters);
    const fNote = filters.size ? ' (с учётом фильтров)' : '';
    const noneForFilters = '<div class="nothing"><b>Под эти фильтры ничего нет</b>Попробуй снять один из фильтров.</div>';
    renderFilters();

    if (selected.size === 0) {
      renderTabs(pool);
      $('#resultsHint').textContent = filters.size
        ? `Продукты не выбраны — показываем все блюда под фильтры: ${pool.length}.`
        : 'Пока продукты не выбраны, показываем все блюда. Отметь продукты выше — и мы подберём подходящие.';
      const list = pool.filter(inCat);
      out.innerHTML = list.length
        ? `<div class="block"><div class="cards">${list.map((d) => cardHTML(d, 'all')).join('')}</div></div>`
        : noneForFilters;
      return;
    }

    const ready = pool.filter((d) => missingOf(d).length === 0);
    const almost = pool.filter((d) => { const m = missingOf(d).length; return m >= 1 && m <= 2; })
      .sort((a, b) => missingOf(a).length - missingOf(b).length || b.ing.length - a.ing.length);
    renderTabs([...ready, ...almost]);

    const r = ready.filter(inCat);
    const a = almost.filter(inCat);
    $('#resultsHint').textContent = ready.length
      ? `Из твоих продуктов получится ${ready.length} ${plural(ready.length, 'блюдо', 'блюда', 'блюд')}, и ещё ${almost.length} — если докупить немного${fNote}.`
      : `Готовых вариантов пока нет — но вот что получится, если докупить пару продуктов${fNote}.`;

    let html = '';
    html += `<div class="block"><div class="block__head"><h3>Можно приготовить <em>сейчас</em></h3><span>все продукты есть</span></div>`;
    html += r.length
      ? `<div class="cards">${r.map((d) => cardHTML(d, 'match')).join('')}</div>`
      : '<div class="nothing"><b>Пока ничего</b>Отметь ещё продукты или загляни в блок ниже.</div>';
    html += '</div>';
    html += `<div class="block"><div class="block__head"><h3>Докупи <em>1–2 продукта</em></h3><span>и можно готовить</span></div>`;
    html += bestBuysHTML(pool);
    html += a.length
      ? `<div class="cards">${a.map((d) => cardHTML(d, 'match')).join('')}</div>`
      : '<div class="nothing"><b>Тут пусто</b>В этой категории нет блюд, для которых не хватает одного-двух продуктов.</div>';
    html += '</div>';
    out.innerHTML = html;
  }

  // ----- окно рецепта -----
  const num = (x) => String(x).replace('.', ',');
  function nutritionHTML(id) {
    const n = NUTRITION[id];
    if (!n) return '';
    const tiles = [
      ['Калории', `≈ ${kcalOf(n)}`, 'ккал'],
      ['Белки', num(n.b), 'г'],
      ['Жиры', num(n.j), 'г'],
      ['Углеводы', num(n.u), 'г'],
    ];
    return `<div class="nutri">
      <h3>КБЖУ на 100 г</h3>
      <div class="nutri__tiles">${tiles.map(([t, v, u]) =>
        `<div class="nutri__tile"><small>${t}</small><b>${v}</b><span>${u}</span></div>`).join('')}</div>
      <p class="nutri__note">Цифры примерные. Это общепринятые средние значения из открытых таблиц калорийности.
        Настоящие КБЖУ зависят от самих продуктов (жирность мяса и сметаны, сорт муки, свежесть овощей),
        от количества масла и способа приготовления.</p>
    </div>`;
  }

  // ----- «Поделиться» -----
  // Ссылка ведёт сразу на рецепт: адрес сайта + #r=id (сайт откроет это блюдо)
  const siteURL = () => location.origin + location.pathname;
  const dishURL = (d) => `${siteURL()}#r=${d.id}`;
  const missingNames = (d) => missingOf(d).map((pid) => byId[pid].name);

  // ----- подробный рецепт: порции, плита, «Коротко / Подробно» (данные — в details.js) -----
  const COOK_KEY = 'holodilnik-gotovka';
  const cook = { mode: 'full', stove: 'any' };
  try {
    const s = JSON.parse(localStorage.getItem(COOK_KEY) || '{}') || {};
    if (s.mode === 'short') cook.mode = 'short';
    if (Object.keys(STOVES).includes(s.stove)) cook.stove = s.stove;
  } catch (e) { /* ничего */ }
  const saveCook = () => { try { localStorage.setItem(COOK_KEY, JSON.stringify(cook)); } catch (e) { /* ничего */ } };
  const portions = {}; // блюдо → сколько порций выбрано (до перезагрузки страницы)
  const portionsOf = (d) => portions[d.id] || DETAILS[d.id].base;
  const MAX_PORTIONS = 12;
  const minPortions = (det) => (det.base >= 6 && det.step === 1 ? 2 : det.step); // суп, плов и салат на одного не готовят
  const numText = (n) => {
    const r = Math.max(0.5, Math.round(n * 2) / 2);
    return r === 0.5 ? '½' : r % 1 ? Math.floor(r) + '½' : String(r);
  };
  // [сколько, единица, пометка, вес штуки] → «400 г (≈ 4 шт.)» с учётом порций
  function amountText([base, unit, , piece], d, pid) {
    if (!base) return unit;
    const n = base * portionsOf(d) / DETAILS[d.id].base;
    if (unit === 'г' || unit === 'мл') {
      // мелочь вроде дрожжей — точно до грамма, остальное округляем
      const r = n < 12 ? Math.max(1, Math.round(n)) : n < 100 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10;
      const big = r >= 1000 ? `${String(Math.round(r / 50) / 20).replace('.', ',')} ${unit === 'г' ? 'кг' : 'л'}` : `${r} ${unit}`;
      return big + (piece && n / piece >= 0.3 ? ` (≈ ${numText(n / piece)} шт.)` : '');
    }
    if (pid === 'eggs') return `${Math.ceil(n)} ${unit}`; // пол-яйца не бывает
    if (unit === 'пучок') { // бывает и половина: «½ пучка», «1½ пучка»
      const h = Math.max(0.5, Math.round(n * 2) / 2);
      return `${numText(h)} ${h % 1 ? 'пучка' : plural(h, 'пучок', 'пучка', 'пучков')}`;
    }
    const forms = {
      'зубчик': ['зубчик', 'зубчика', 'зубчиков'], 'головка': ['головка', 'головки', 'головок'],
      'ломтик': ['ломтик', 'ломтика', 'ломтиков'], 'лист': ['лист', 'листа', 'листов'],
    }[unit];
    if (forms) { const k = Math.max(1, Math.round(n)); return `${k} ${plural(k, ...forms)}`; }
    // ложки: до четверти, а меньше столовой — в чайных (1 ст. л. = 3 ч. л.), иначе соль округлится и выйдет пересол
    const [k, u] = unit === 'ст. л.' && n < 0.99 ? [n * 3, 'ч. л.'] : [n, unit];
    const quarters = Math.max(1, Math.round(k * 4));
    return `${Math.floor(quarters / 4) || ''}${['', '¼', '½', '¾'][quarters % 4]} ${u}`;
  }
  // в пометках {g250} — граммы, {e2} — яйца: тоже пересчитываются на порции
  const noteText = (s, d) => (s || '').replace(/\{([ge])(\d+)\}/g, (m, k, v) => (k === 'g' ? amountText([+v, 'г'], d) : String(Math.ceil(v * portionsOf(d) / DETAILS[d.id].base))));
  const qtyText = (q, d, pid) => amountText(q, d, pid) + (q[2] ? `, ${noteText(q[2], d)}` : '');
  const qtyHTML = (q, d, pid) => `<span class="qty"><b>${amountText(q, d, pid)}</b>${q[2] ? `<small>${noteText(q[2], d)}</small>` : ''}</span>`;
  // счётчик порций: «4 порции = 12 блинов, по 3 шт. на человека» или «6 порций, по 350 г»
  function portionsText({ out }, n) {
    const left = `<b>${n}</b> ${plural(n, 'порция', 'порции', 'порций')}`;
    if (typeof out === 'string') return `${left}<small>${out}</small>`;
    const k = n * out[0];
    return `${left} = <b class="portions__out">${k} ${plural(k, ...out.slice(1, 4))}</b><small>${out[4] || `по ${out[0]} шт. на человека`}</small>`;
  }
  const heatText = (s) => s.replace(/\{(low|mid|high)\}/g, (m, k) => STOVES[cook.stove][k]);
  const segHTML = (label, attr, items, cur) => `<div class="seg" role="group" aria-label="${label}">${items.map(([v, t]) =>
    `<button type="button" data-${attr}="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;

  function recipeText(d) {
    const det = DETAILS[d.id];
    const ings = d.ing.map((pid) => '• ' + byId[pid].name + (det ? ' — ' + qtyText(det.q[pid], d, pid) : '') + (isOptional(d, pid) ? ' (по желанию)' : '')).join('\n');
    const steps = d.steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
    return `🍲 ${d.name} — ${minutes(d.time)}\n\nПродукты:\n${ings}\n+ соль, перец, масло — по вкусу\n\nКак готовить:\n${steps}`;
  }
  // Готовое сообщение «купи, пожалуйста…» — без ссылки, чтобы человеку не нужно было ничего открывать
  const listText = (names, forWhat) =>
    `Привет! Купи, пожалуйста, по дороге 🛒\n\n${names.map((n) => '• ' + n).join('\n')}${forWhat ? `\n\nЭто для: ${forWhat}` : ''}`;

  // Кнопка «Поделиться»: на телефоне — системное меню (Телеграм, WhatsApp, ВК…),
  // на компьютере — раскрываются кнопки Телеграм / WhatsApp / Скопировать
  const canNativeShare = () => !!navigator.share && matchMedia('(pointer: coarse)').matches;
  function shareBlockHTML(kind, label) {
    return `<div class="share" data-kind="${kind}">
      <button type="button" class="btn share__btn" data-share="${kind}">↗ ${label}</button>
      <div class="share__opts" hidden>
        <a class="share__opt" data-to="tg" href="#" target="_blank" rel="noopener">Телеграм</a>
        <a class="share__opt" data-to="wa" href="#" target="_blank" rel="noopener">WhatsApp</a>
        <button type="button" class="share__opt" data-to="copy">Скопировать</button>
      </div>
    </div>`;
  }
  async function copyText(text, btn) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta);
      ta.select(); try { document.execCommand('copy'); } catch (e2) { /* ничего */ } ta.remove();
    }
    if (btn) { const old = btn.textContent; btn.textContent = 'Скопировано ✓'; setTimeout(() => (btn.textContent = old), 1600); }
  }
  // payload: { title, text, url } — что именно отправляем
  function wireShare(root, getPayload) {
    root.querySelectorAll('.share').forEach((box) => {
      const kind = box.dataset.kind;
      const opts = box.querySelector('.share__opts');
      box.querySelector('.share__btn').addEventListener('click', async () => {
        const p = getPayload(kind);
        if (canNativeShare()) {
          const data = { title: p.title, text: p.text };
          if (p.url) data.url = p.url;
          try { await navigator.share(data); } catch (e) { /* отменили */ }
          return;
        }
        const full = p.text + (p.url ? '\n\n' + p.url : '');
        // Телеграм: если ссылки нет — весь текст идёт прямо в поле сообщения, без превью сайта
        opts.querySelector('[data-to="tg"]').href = p.url
          ? `https://t.me/share/url?url=${encodeURIComponent(p.url)}&text=${encodeURIComponent(p.text)}`
          : `https://t.me/share/url?url=${encodeURIComponent(p.text)}`;
        opts.querySelector('[data-to="wa"]').href = `https://wa.me/?text=${encodeURIComponent(full)}`;
        opts.querySelector('[data-to="copy"]').onclick = (e) => copyText(full, e.currentTarget);
        opts.hidden = !opts.hidden;
      });
    });
  }

  function openRecipe(id, opts = {}) {
    const d = DISHES.find((x) => x.id === id);
    if (!d) return;
    const hasAny = selected.size > 0;
    // сначала обязательные, потом «по желанию»
    const order = [...d.ing.filter((i) => !isOptional(d, i)), ...d.ing.filter((i) => isOptional(d, i))];
    const ings = order.map((pid) => {
      const p = byId[pid];
      const have = selected.has(pid);
      const opt = isOptional(d, pid);
      const qty = DETAILS[d.id] ? qtyHTML(DETAILS[d.id].q[pid], d, pid) : '';
      const optTag = opt
        ? `<small class="opt">${HARAM.includes(pid) ? 'по желанию · для халяль не добавляй' : 'по желанию'}</small>`
        : '';
      if (!hasAny) return `<li class="have${opt ? ' optional' : ''}"><span class="mark">•</span><span>${p.name}</span>${qty}${optTag}</li>`;
      if (have) return `<li class="have"><span class="mark">✓</span><span>${p.name}</span>${qty}${optTag}</li>`;
      if (opt) return `<li class="optional"><span class="mark">–</span><span>${p.name}</span>${qty}${optTag}</li>`;
      return `<li class="need"><span class="mark">✕</span><span>${p.name}</span>${qty}${shopsHTML(p.name)}</li>`;
    }).join('');
    const det = DETAILS[d.id];
    const full = det && cook.mode === 'full';
    const n = det && portionsOf(d);
    const steps = full ? det.steps.map(heatText) : d.steps;
    const miss = hasAny ? missingNames(d) : [];
    $('#modalBody').innerHTML = `<div class="recipe">
      ${opts.back ? '<button type="button" class="link recipe__back" id="backToWeek">← К меню на неделю</button>' : ''}
      <div class="recipe__top">
        <div class="recipe__img"><img src="img/${d.id}.jpg?v=9" alt="${esc(d.name)}"></div>
        <div>
          <p class="eyebrow"><i></i>${CUISINES[d.cui]}</p>
          <h2 id="mTitle">${d.name}</h2>
          <div class="recipe__meta"><span class="pill">${catName(d.cat)}</span><span class="pill">⏱ ${minutes(d.time)}</span><span class="pill">${d.ing.length} ${plural(d.ing.length, 'продукт', 'продукта', 'продуктов')}</span>${isHalal(d) ? '<span class="pill pill--halal" title="Без свинины, колбас и желатина"><b lang="ar">حلال</b> Халяль</span>' : ''}</div>
          <p>${d.desc}</p>
          <div class="share-row">
            ${miss.length ? shareBlockHTML('list', '🛒 Попросить купить') : ''}
            ${shareBlockHTML('recipe', 'Поделиться рецептом')}
          </div>
        </div>
      </div>
      ${nutritionHTML(d.id)}
      <div class="recipe__cols">
        <div>
          <h3>Продукты</h3>
          ${det ? `<div class="portions" role="group" aria-label="Порции">
            <button type="button" data-por="-1" aria-label="Меньше порций"${n <= minPortions(det) ? ' disabled' : ''}>−</button>
            <span aria-live="polite">${portionsText(det, n)}</span>
            <button type="button" data-por="1" aria-label="Больше порций"${n + det.step > MAX_PORTIONS ? ' disabled' : ''}>+</button>
          </div>` : ''}
          <ul class="ings">${ings}</ul>
          ${det ? !det.extra.length ? '' : `<p class="staple staple--head">Обычно есть дома:</p><ul class="ings ings--home">${det.extra.map(([name, ...q]) =>
            `<li><span class="mark">•</span><span>${name}</span>${qtyHTML(q, d)}</li>`).join('')}</ul>`
          : '<p class="staple">+ соль, перец, сахар, масло и вода — по вкусу</p>'}

        </div>
        <div>
          <h3>Как готовить</h3>
          ${det ? segHTML('Вид рецепта', 'mode', [['full', 'Подробно'], ['short', 'Коротко']], cook.mode) : ''}
          ${full ? `<div class="stove">
            ${det.steps.some((s) => /\{(low|mid|high)\}/.test(s)) ? `<div class="stove__row"><span>Моя плита:</span>${segHTML('Моя плита', 'stove', ['gas', 'electro', 'induction'].map((k) => [k, STOVES[k].name]), cook.stove)}</div>
            <p>${STOVES[cook.stove].note}</p>` : ''}
            ${det.oven ? `<p>Духовка: ${det.oven} °C. С обдувом (конвекцией) ставь ${det.oven - 20} °C. В газовой без градусов ставь ${det.oven < 170 ? 'слабый' : det.oven > 200 ? 'сильный' : 'средний'} огонь и чаще смотри на цвет.</p>` : ''}
          </div>` : ''}
          <ol class="steps">${steps.map((s) => `<li><span>${s}</span></li>`).join('')}</ol>
          ${full ? `<div class="tips"><b>Чтобы точно получилось</b><ul>${det.tips.map((t) => `<li>${t}</li>`).join('')}</ul>
            <p>Все плиты греют по-разному, поэтому минуты примерные. Смотри на цвет и мягкость.</p></div>` : ''}

        </div>
      </div>
      ${NUTRITION[d.id] && NUTRITION[d.id].fact ? `<div class="fact"><span class="fact__icon" aria-hidden="true">💡</span><div><b>Интересный факт</b><p>${NUTRITION[d.id].fact}</p></div></div>` : ''}
    </div>`;
    wireShare($('#modalBody'), (kind) => kind === 'list'
      ? { title: 'Купи, пожалуйста', text: listText(miss, `«${d.name}»`), url: '' }
      : { title: d.name, text: recipeText(d), url: dishURL(d) });
    // порции, плита и вид рецепта: перерисовываем, но остаёмся на том же месте
    const rerender = (attr, val) => {
      const top = $('#modal').scrollTop;
      openRecipe(id, opts);
      $('#modal').scrollTop = top;
      const b = $(`#modalBody [data-${attr}="${val}"]`);
      if (b) b.focus({ preventScroll: true });
    };
    $('#modalBody').querySelectorAll('[data-por]').forEach((b) => b.addEventListener('click', () => {
      portions[id] = n + Number(b.dataset.por) * det.step;
      rerender('por', b.dataset.por);
    }));
    ['mode', 'stove'].forEach((k) => $('#modalBody').querySelectorAll(`[data-${k}]`).forEach((b) => b.addEventListener('click', () => {
      cook[k] = b.dataset[k];
      saveCook();
      rerender(k, b.dataset[k]);
    })));
    const back = $('#backToWeek');
    if (back) back.addEventListener('click', openWeek);
    showModal();
  }

  function showModal() {
    const m = $('#modal');
    if (!m.open) { if (typeof m.showModal === 'function') m.showModal(); else m.setAttribute('open', ''); }
    m.scrollTop = 0;
  }

  // ----- Меню на неделю -----
  const DAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
  const DINNER_CATS = ['soup', 'hot', 'pasta', 'pizza', 'burger', 'bake']; // на ужин — без завтраков, десертов и закусок
  const CAT_LIMIT = { soup: 2, hot: 3, pasta: 2, pizza: 1, burger: 1, bake: 1 };
  const WEEK_KEY = 'holodilnik-menu';
  let week = [];
  try {
    const saved = JSON.parse(localStorage.getItem(WEEK_KEY) || '[]');
    if (Array.isArray(saved)) week = saved.filter((id) => DISHES.some((d) => d.id === id));
  } catch (e) { /* ничего */ }
  const saveWeek = () => { try { localStorage.setItem(WEEK_KEY, JSON.stringify(week)); } catch (e) { /* ничего */ } };

  // Кандидаты: подходят под фильтры, сначала те, что можно приготовить сразу, потом — с докупкой.
  // Внутри одинаковых — случайный порядок, чтобы меню было разным.
  // Не полноценный ужин — гарниры и перекусы в меню на неделю не берём
  const NOT_DINNER = ['fri', 'sendvich', 'naggetsy', 'kutaby'];
  const isDinner = (d) => DINNER_CATS.includes(d.cat) && !NOT_DINNER.includes(d.id);
  function weekCandidates() {
    return DISHES.filter((d) => isDinner(d) && passFilters(d))
      .map((d) => ({ d, m: missingOf(d).length, r: Math.random() }))
      .sort((a, b) => a.m - b.m || a.r - b.r)
      .map((x) => x.d);
  }
  function buildWeek() {
    const pool = weekCandidates();
    const out = [];
    const count = {};
    const fits = (d) => (count[d.cat] || 0) < (CAT_LIMIT[d.cat] || 1) && (!out.length || out[out.length - 1].cat !== d.cat);
    for (const d of pool) { if (out.length === 7) break; if (fits(d)) { out.push(d); count[d.cat] = (count[d.cat] || 0) + 1; } }
    for (const d of pool) { if (out.length === 7) break; if (!out.includes(d)) out.push(d); } // если строго не набралось
    week = out.map((d) => d.id);
    saveWeek();
  }
  function replaceDay(i) {
    const cur = DISHES.find((d) => d.id === week[i]);
    const pool = weekCandidates().filter((d) => !week.includes(d.id));
    const next = pool.find((d) => cur && d.cat === cur.cat) || pool[0];
    if (next) { week[i] = next.id; saveWeek(); }
  }
  // Общий список покупок: чего не хватает на всю неделю, без повторов, с пометкой «для каких блюд»
  function weekShopping(dishes) {
    const need = new Map();
    dishes.forEach((d) => missingOf(d).forEach((pid) => {
      if (!need.has(pid)) need.set(pid, []);
      need.get(pid).push(d.name);
    }));
    return [...need.entries()].map(([pid, for_]) => ({ pid, name: byId[pid].name, for_ }));
  }

  function openWeek() {
    if (!week.length) buildWeek();
    // в сохранённом раньше меню могли остаться гарниры (фри и т. п.) — меняем их на нормальный ужин
    if (week.some((id) => { const d = DISHES.find((x) => x.id === id); return !d || !isDinner(d); })) buildWeek();
    const dishes = week.map((id) => DISHES.find((d) => d.id === id)).filter(Boolean);
    const shop = weekShopping(dishes);
    const fNote = filters.size ? ' Учтены включённые фильтры.' : '';
    const hint = selected.size
      ? `Собрано из твоих продуктов: сначала то, что можно приготовить сразу.${fNote}`
      : `Продукты не выбраны — поэтому меню просто разнообразное, а список покупок полный. Отметь продукты, и меню подстроится.${fNote}`;
    $('#modalBody').innerHTML = `<div class="week">
      <p class="eyebrow"><i></i>7 ужинов</p>
      <h2 id="mTitle">Меню на <em>неделю</em></h2>
      <p class="week__hint">${hint}</p>
      <ol class="week__days">${dishes.map((d, i) => {
        const m = missingOf(d).length;
        return `<li class="week__day">
          <span class="week__dname">${DAYS[i]}</span>
          <button type="button" class="week__dish" data-open="${d.id}">
            <img src="img/${d.id}.jpg?v=9" alt="">
            <span><b>${d.name}</b><small>${catName(d.cat)} · ${minutes(d.time)}${NUTRITION[d.id] ? ' · ≈ ' + kcalOf(NUTRITION[d.id]) + ' ккал' : ''}</small></span>
          </button>
          <span class="week__st ${m ? 'miss' : 'ok'}">${m ? 'докупить: ' + m : '✓ всё есть'}</span>
          <button type="button" class="link week__swap" data-swap="${i}" title="Подобрать другое блюдо">↻ Заменить</button>
        </li>`;
      }).join('')}</ol>
      <div class="week__shop">
        <h3>Список покупок на неделю</h3>
        ${shop.length
          ? `<ul class="week__list">${shop.map((s) => `<li><span><b>${s.name}</b><small>для: ${s.for_.join(', ')}</small></span>${shopsHTML(s.name)}</li>`).join('')}</ul>
             <div class="share-row">${shareBlockHTML('week', '🛒 Попросить купить')}</div>`
          : '<p class="week__hint">Всё есть — докупать ничего не нужно 🎉</p>'}
      </div>
      <div class="share-row">
        ${shareBlockHTML('weekmenu', 'Поделиться меню')}
        <button type="button" class="btn" id="weekRebuild">↻ Собрать заново</button>
      </div>
    </div>`;
    const body = $('#modalBody');
    body.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openRecipe(b.dataset.open, { back: true })));
    body.querySelectorAll('[data-swap]').forEach((b) => b.addEventListener('click', () => { replaceDay(+b.dataset.swap); openWeek(); }));
    $('#weekRebuild').addEventListener('click', () => { buildWeek(); openWeek(); });
    wireShare(body, (kind) => kind === 'week'
      ? { title: 'Купи, пожалуйста', text: listText(shop.map((s) => s.name), 'меню на неделю'), url: '' }
      : { title: 'Меню на неделю', text: '📅 Меню на неделю\n\n' + dishes.map((d, i) => `${DAYS[i]} — ${d.name}`).join('\n'), url: siteURL() });
    showModal();
  }

  // ----- события -----
  // поменялись продукты — старый поиск блюда сбрасываем, чтобы он не прятал подбор
  function update() { dishQuery = ''; $('#dishSearch').value = ''; syncChips(); renderResults(); save(); }

  $('#groups').addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    const id = c.dataset.id;
    selected.has(id) ? selected.delete(id) : selected.add(id);
    update();
  });
  $('#search').addEventListener('input', (e) => filterChips(e.target.value));
  $('#dishSearch').addEventListener('input', (e) => setDishQuery(e.target.value));
  $('#dishSearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); }); // спрятать клавиатуру телефона
  // лупа в шапке: сразу к строке поиска, с какого бы места страницы ни нажали
  $('#topFind').addEventListener('click', () => {
    $('#dishSearch').focus({ preventScroll: true });
    $('#dishSearchBox').scrollIntoView({ behavior: 'instant', block: 'start' });
  });
  $('#clearBtn').addEventListener('click', () => { selected.clear(); update(); });
  $('#demoBtn').addEventListener('click', () => {
    selected = new Set(['potato', 'carrot', 'onion', 'beet', 'cabbage', 'beef', 'eggs', 'flour', 'milk', 'tomato', 'pasta', 'cheese', 'garlic', 'sourcream', 'butter', 'chicken', 'mince', 'rice', 'greens', 'cucumber']);
    update();
    document.getElementById('блюда').scrollIntoView({ behavior: 'smooth' });
  });
  $('#tabs').addEventListener('click', (e) => {
    const t = e.target.closest('.tab');
    if (!t) return;
    activeCat = t.dataset.cat;
    renderResults();
  });
  $('#filters').addEventListener('click', (e) => {
    if (e.target.id === 'filtersReset') { filters.clear(); renderResults(); save(); return; }
    const b = e.target.closest('.filter');
    if (!b) return;
    const f = FILTERS.find((x) => x.id === b.dataset.f);
    if (filters.has(f.id)) filters.delete(f.id);
    else {
      if (f.group) FILTERS.filter((x) => x.group === f.group).forEach((x) => filters.delete(x.id));
      filters.add(f.id);
    }
    renderResults();
    save();
  });
  $('#results').addEventListener('click', (e) => {
    if (e.target.closest('.shop') || e.target.closest('.bestbuy')) return; // ссылки на магазин — не открываем рецепт
    if (e.target.closest('[data-reset-search]')) { setDishQuery(''); $('#dishSearchBox').scrollIntoView({ behavior: 'instant', block: 'start' }); return; }
    const card = e.target.closest('.card');
    if (card) openRecipe(card.dataset.dish);
  });
  $('#results').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('card')) {
      e.preventDefault();
      openRecipe(e.target.dataset.dish);
    }
  });
  const modal = $('#modal');
  $('#modalClose').addEventListener('click', () => modal.close());
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });
  // закрыли рецепт, открытый по ссылке, — убираем #r=… из адреса, чтобы ссылка снова срабатывала
  modal.addEventListener('close', () => {
    if (location.hash.startsWith('#r=')) history.replaceState(null, '', location.pathname + location.search);
  });

  $('#weekBtn').addEventListener('click', () => openWeek());

  // Ссылка вида …#r=borsch открывает сразу этот рецепт
  function openFromHash() {
    const m = /^#r=([a-z0-9]+)$/.exec(location.hash);
    if (m && DISHES.some((d) => d.id === m[1])) openRecipe(m[1]);
  }
  addEventListener('hashchange', openFromHash);

  // ----- старт -----
  renderGroups();
  update();
  openFromHash();
})();
