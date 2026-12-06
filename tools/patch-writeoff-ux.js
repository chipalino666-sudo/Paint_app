'use strict';

/*
 * Большая программа: правки в списании.
 *   1. «Очищать поиск при добавлении» реально работает (поиск не сбрасывается перерисовкой)
 *   2. «Избранное» всегда показывает весь список, поиск только фильтрует
 *   3. Правка количества не прыгает наверх; колесо и стрелки количество не меняют
 *
 *   node tools/patch-writeoff-ux.js
 */

const fs = require('node:fs');
const path = require('node:path');

const appFile = path.join(__dirname, '..', 'server', 'public', 'app.js');
const cssFile = path.join(__dirname, '..', 'server', 'public', 'extra.css');

let app = fs.readFileSync(appFile, 'utf8').replace(/\r\n/g, '\n');
let changed = 0;

function replaceOnce(from, to, label) {
  if (!app.includes(from)) {
    console.log('  ПРОПУСК: не найдено — ' + label);
    return false;
  }

  app = app.replace(from, () => to);
  changed++;
  console.log('  ' + label);
  return true;
}

/* ---------- 1. Переменные состояния списания ---------- */

if (!app.includes('let writeOffMode = ')) {
  replaceOnce(
    "  let materialCategory = 'all';\n  let clearAfterAdd = readBool('paintShopClearAfterAdd', true);",
    [
      "  let materialCategory = 'all';",
      "  let clearAfterAdd = readBool('paintShopClearAfterAdd', true);",
      '',
      '  // Что было открыто в списании: вкладка и строка поиска',
      "  let writeOffMode = 'materials';",
      "  let lastMaterialQuery = '';",
      '  let favoriteItems = null;'
    ].join('\n'),
    'переменные состояния списания'
  );
}

/* ---------- 2. Восстановление вкладки и поиска ---------- */

replaceOnce(
  "    let mode = 'materials';\n\n    renderMaterialChips();",
  [
    '    let mode = writeOffMode;',
    '',
    '    renderMaterialChips();',
    '',
    '    // Карточка перерисовывается после каждого добавления — возвращаем, что было открыто',
    "    box.querySelectorAll('.mode-tabs button').forEach((b) => {",
    '      b.classList.toggle(\'active\', b.dataset.mode === mode);',
    '    });',
    '',
    "    if ($('#addSearchWrap')) $('#addSearchWrap').classList.toggle('hidden', mode === 'recipes');",
    "    if ($('#addRecipeWrap')) $('#addRecipeWrap').classList.toggle('hidden', mode !== 'recipes');",
    "    if ($('#matSearch')) $('#matSearch').value = lastMaterialQuery;",
    '',
    "    if (mode === 'favorites') renderFavorites(lastMaterialQuery);",
    "    else if (mode === 'materials' && lastMaterialQuery) searchMaterials(lastMaterialQuery);"
  ].join('\n'),
  'восстановление вкладки и поиска'
);

/* ---------- 3. Переключение вкладок ---------- */

replaceOnce(
  [
    '        mode = button.dataset.mode;',
    "        box.querySelectorAll('.mode-tabs button').forEach((b) => b.classList.toggle('active', b === button));"
  ].join('\n'),
  [
    '        mode = button.dataset.mode;',
    '        writeOffMode = mode;',
    "        lastMaterialQuery = '';",
    "        if ($('#matSearch')) $('#matSearch').value = '';",
    "        box.querySelectorAll('.mode-tabs button').forEach((b) => b.classList.toggle('active', b === button));"
  ].join('\n'),
  'вкладка запоминается'
);

replaceOnce(
  "        else if (mode === 'favorites') showFavorites($('#matResults'));",
  "        else if (mode === 'favorites') renderFavorites('');",
  'переключение на избранное'
);

/* ---------- 4. Поиск: избранное всегда видно, строка запоминается ---------- */

replaceOnce(
  [
    '    search.addEventListener(\'input\', () => {',
    '      clearTimeout(timer);',
    '      const value = search.value.trim();',
    '      if (!value) {',
    "        $('#matResults').classList.add('hidden');",
    '        return;',
    '      }',
    '      timer = setTimeout(() => searchMaterials(value), 180);',
    '    });'
  ].join('\n'),
  [
    "    search.addEventListener('input', () => {",
    '      clearTimeout(timer);',
    '      const value = search.value.trim();',
    '      lastMaterialQuery = search.value;',
    '',
    "      if (mode === 'favorites') {",
    '        renderFavorites(value);',
    '        return;',
    '      }',
    '',
    '      if (!value) {',
    "        $('#matResults').classList.add('hidden');",
    '        return;',
    '      }',
    '',
    '      timer = setTimeout(() => searchMaterials(value), 180);',
    '    });'
  ].join('\n'),
  'поиск в избранном фильтрует'
);

/* ---------- 5. Пустой поиск: снова показываем избранное ---------- */

replaceOnce(
  [
    "    if (!value) {",
    "        $('#matResults').classList.add('hidden');",
    '        return;',
    '      }'
  ].join('\n'),
  [
    "      if (!value) {",
    "        $('#matResults').classList.add('hidden');",
    '        return;',
    '      }'
  ].join('\n'),
  'выравнивание отступов поиска'
);

/* ---------- 6. Галочка «Очищать поиск» ---------- */

replaceOnce(
  [
    '      // «Очищать поиск при добавлении» — как в отдельной программе',
    '      if (clearAfterAdd) {'
  ].join('\n'),
  [
    '      // «Очищать поиск при добавлении» — как в отдельной программе',
    '      if (clearAfterAdd) {',
    "        lastMaterialQuery = '';"
  ].join('\n'),
  'галочка очистки учитывается'
);

/* ---------- 7. Избранное: свой кеш и фильтр ---------- */

const oldFavorites = [
  '  async function showFavorites(wrap) {',
  '    await loadFavorites();',
  '',
  "    wrap.innerHTML = '<div class=\"row\" style=\"cursor:default\">Загрузка…</div>';",
  "    wrap.classList.remove('hidden');",
  '',
  '    try {',
  "      const data = await api('/api/favorites');",
  "      wrap.innerHTML = '';",
  '',
  '      if (!data.favorites.length) {',
  "        wrap.innerHTML = '<div class=\"row\" style=\"cursor:default\">Пока пусто — отметьте материалы звёздочкой</div>';",
  '        return;',
  '      }',
  '',
  '      data.favorites.forEach((item) => wrap.appendChild(materialRow(item)));',
  '    } catch (error) {',
  "      wrap.innerHTML = `<div class=\"row\" style=\"cursor:default\">${esc(error.message)}</div>`;",
  '    }',
  '  }'
].join('\n');

const newFavorites = [
  '  async function showFavorites(wrap) {',
  '    await loadFavorites();',
  '    await renderFavorites(listenFilter());',
  '  }',
  '',
  '  function listenFilter() {',
  "    const input = $('#matSearch');",
  "    return input ? input.value.trim() : '';",
  '  }',
  '',
  '  /** Избранное: показываем весь список всегда, строка поиска только фильтрует. */',
  "  async function renderFavorites(filter = '') {",
  "    const wrap = $('#matResults');",
  '    if (!wrap) return;',
  '',
  "    wrap.dataset.fav = '1';",
  "    wrap.classList.remove('hidden');",
  '',
  '    await loadFavorites();',
  '',
  '    if (favoriteItems === null) {',
  "      wrap.innerHTML = '<div class=\"row\" style=\"cursor:default\">Загрузка…</div>';",
  '',
  '      try {',
  "        const data = await api('/api/favorites');",
  '        favoriteItems = data.favorites || [];',
  '      } catch (error) {',
  '        favoriteItems = [];',
  "        wrap.innerHTML = `<div class=\"row\" style=\"cursor:default\">${esc(error.message)}</div>`;",
  '        return;',
  '      }',
  '    }',
  '',
  '    const text = String(filter || \'\').trim().toLowerCase();',
  '',
  '    const rows = text',
  "      ? favoriteItems.filter((item) => [item.name, item.code, item.aliases].join(' ').toLowerCase().includes(text))",
  '      : favoriteItems;',
  '',
  '    if (!rows.length) {',
  "      wrap.innerHTML = `<div class=\"row\" style=\"cursor:default\">${",
  "        text ? 'Ничего не найдено' : 'Пока пусто — отметьте материалы звёздочкой'",
  '      }</div>`;',
  '      return;',
  '    }',
  '',
  "    wrap.innerHTML = '';",
  '    rows.forEach((item) => wrap.appendChild(materialRow(item)));',
  '  }'
].join('\n');

if (app.includes(oldFavorites)) {
  replaceOnce(oldFavorites, newFavorites, 'избранное с фильтром');
} else {
  console.log('  ПРОПУСК: не найдена старая функция showFavorites');
}

/* ---------- 8. Звёздочка в списке: сбрасываем кеш ---------- */

replaceOnce(
  '      const nowFav = await toggleFavorite(item.code);',
  [
    '      const nowFav = await toggleFavorite(item.code);',
    '      favoriteItems = null;',
    '',
    "      const list = $('#matResults');",
    "      if (list && list.dataset.fav === '1') {",
    "        renderFavorites($('#matSearch') ? $('#matSearch').value.trim() : '');",
    '        return;',
    '      }'
  ].join('\n'),
  'звёздочка обновляет избранное'
);

/* ---------- 9. Количество: без перерисовки и без прыжка ---------- */

replaceOnce(
  "      const list = materialCategory === 'all'",
  "      wrap.dataset.fav = '0';\n\n      const list = materialCategory === 'all'",
  'метка обычного поиска'
);

replaceOnce(
  [
    '    $$(\'[data-qty]\').forEach((input) => {',
    "      input.addEventListener('change', async () => {",
    '        try {',
    '          const data = await api(`/api/orders/${order.id}/materials/${input.dataset.qty}`, {',
    "            method: 'PATCH',",
    "            body: { qty: Number(input.value) }",
    '          });',
    '          state.order = data.order;',
    '          renderOrder();',
    '        } catch (error) {',
    '          toast(error.message);',
    '        }',
    '      });',
    '    });'
  ].join('\n'),
  [
    "    $$('[data-qty]').forEach((input) => {",
    "      input.addEventListener('change', async () => {",
    '        try {',
    '          const data = await api(`/api/orders/${order.id}/materials/${input.dataset.qty}`, {',
    "            method: 'PATCH',",
    "            body: { qty: Number(input.value) }",
    '          });',
    '',
    '          state.order = data.order;',
    '',
    '          // Обновляем строку и итоги на месте — без перерисовки и прыжка наверх',
    '          const row = (data.order.materials || []).find((m) => Number(m.id) === Number(input.dataset.qty));',
    '',
    '          if (row) {',
    '            input.value = qty(row.qty);',
    '',
    "            const tr = input.closest('tr');",
    "            const sum = tr ? tr.querySelector('.mono') : null;",
    '            if (sum) sum.textContent = money(row.sum);',
    '          }',
    '',
    '          updateOrderTotals(data.order);',
    '          loadDesk();',
    '        } catch (error) {',
    '          toast(error.message);',
    '        }',
    '      });',
    '    });'
  ].join('\n'),
  'количество без прыжка страницы'
);

/* ---------- 10. Итоги на месте ---------- */

replaceOnce(
  '  function bindOrderEvents(order, canEdit, canEditPrices) {',
  [
    '  /** Пересчитываем итоги без перерисовки всей карточки. */',
    '  function updateOrderTotals(order) {',
    "    const totals = document.querySelector('[data-panel=\"materials\"] .totals');",
    '    if (!totals) return;',
    '',
    "    const values = totals.querySelectorAll('.t-v');",
    '    if (values.length < 3) return;',
    '',
    '    values[0].textContent = money(order.works_sum);',
    '    values[1].textContent = money(order.materials_sum);',
    '    values[2].textContent = money(order.total);',
    '  }',
    '',
    '  function bindOrderEvents(order, canEdit, canEditPrices) {'
  ].join('\n'),
  'пересчёт итогов на месте'
);

/* ---------- 11. Колесо и стрелки не меняют количество ---------- */

if (!app.includes('guardWriteOffQty')) {
  replaceOnce(
    '  const STATUS_HINT = {',
    [
      '  /** В списке списания колесо и стрелки не должны менять количество. */',
      '  function guardWriteOffQty() {',
      "    if (window.__qtyGuard) return;",
      '    window.__qtyGuard = true;',
      '',
      "    document.addEventListener('wheel', (event) => {",
      "      const input = event.target instanceof Element ? event.target.closest('input[data-qty]') : null;",
      '      if (!input || document.activeElement !== input) return;',
      '',
      '      event.preventDefault();',
      '      window.scrollBy(0, event.deltaY);',
      '    }, { passive: false });',
      '',
      "    document.addEventListener('keydown', (event) => {",
      "      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;",
      '',
      '      const input = event.target;',
      "      if (input && input.matches && input.matches('input[data-qty]')) {",
      '        event.preventDefault();',
      '      }',
      '    });',
      '  }',
      '',
      '  guardWriteOffQty();',
      '',
      '  const STATUS_HINT = {'
    ].join('\n'),
    'колесо и стрелки отключены'
  );
}

fs.writeFileSync(appFile, app);

/* ---------- 12. Стили: убрать стрелочки у количества ---------- */

let css = fs.readFileSync(cssFile, 'utf8').replace(/\r\n/g, '\n');

if (!css.includes('input[data-qty]::-webkit-inner-spin-button')) {
  css += `

/* ---------- Количество в списании: без стрелок и колеса ------------------- */

input[data-qty]::-webkit-outer-spin-button,
input[data-qty]::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

input[data-qty] {
  -moz-appearance: textfield;
  appearance: textfield;
}
`;

  fs.writeFileSync(cssFile, css);
  changed++;
  console.log('extra.css: стрелки у количества убраны');
}

console.log('изменений:', changed);
