/* ====== Трекинг-дневник — клиентская логика ====== */

/* Встроенные (неудаляемые) пункты. Кастомные приходят из конфига. */
const BUILTIN = {
  sleep:        { id: 'sleep',        name: 'Сон',                    type: 'int',  min: 1, max: 5 },
  supplements:  { id: 'supplements',  name: 'Добавки',                type: 'group',
                  items: [
                    { id: 'caffeine',   name: 'Кофеин' },
                    { id: 'creatine',   name: 'Креатин' },
                    { id: 'lcarnitine', name: 'Л-карнитин' },
                    { id: 'd3',         name: 'Д-3' },
                    { id: 'magnesium',  name: 'Магний' },
                    { id: 'q10',        name: 'Q10' },
                  ] },
  abstinence:   { id: 'abstinence',   name: 'День воздержания',        type: 'int',  min: 0, max: 100000 },
  productivity: { id: 'productivity', name: 'Продуктивность',          type: 'int',  min: 1, max: 10, required: true, colored: true },
  mood:         { id: 'mood',         name: 'Эмоциональная оценка',    type: 'int',  min: 1, max: 5, colored: true, palette: 'mood' },
  sugar:        { id: 'sugar',        name: 'Ограничение сладкого',     type: 'int',  min: 1, max: 5, colored: true, palette: 'sugar' },
  comment:      { id: 'comment',      name: 'Комментарий',             type: 'text' },
  thoughts:     { id: 'thoughts',     name: 'Мысли за день',            type: 'thoughts' },
  steps:        { id: 'steps',        name: 'Шаги',                    type: 'int',  min: 0, max: 1000000, optionalStats: true },
  achievements: { id: 'achievements', name: 'Достижения',              type: 'list' },
};
const DEFAULT_ORDER = ['sleep', 'supplements', 'abstinence', 'productivity', 'mood', 'sugar', 'comment', 'thoughts', 'steps', 'achievements'];

/* подсказки при наведении на баллы сна (1..5 и S) */
const SLEEP_HINTS = {
  1: 'ужасный, не было или почти не было сна',
  2: 'плохой, частые просыпания, небольшая доля сна, нехватка восстановления',
  3: 'удовлетворительный, хорошая доля сна, легкая разбитость утром, снов не наблюдалось',
  4: 'хороший, легкость утром, намеки или очертания сноведений',
  5: 'отличный, легкое и энергичное состояние, есть сны, которые можно вспомнить хоть в небольших деталях',
  S: '1-ранговый, легкое и энергичное состояние, много снов с деталями, которые можно расписать объемным текстом, возможно есть легкие катарсисные состояния',
};

/* подсказки при наведении на баллы эмоциональной оценки (1..5) */
const MOOD_HINTS = { 1: 'красный', 2: 'оранжевый', 3: 'жёлтый', 4: 'зелёный', 5: 'розовый' };

/* подсказки к «Ограничению сладкого» (1..5; больше балл — меньше сладкого) */
const SUGAR_HINTS = {
  1: 'бесконтрольное потребление сладкого',
  2: 'много сладкого, но не критично',
  3: 'одна порция (например, чай с печеньем)',
  4: 'идеально — сладкого не было',
  5: 'без сладкого и без тяги',
};

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MONTHS_FULL = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];

/* состояние */
let state = { config: { fields: [], order: DEFAULT_ORDER.slice() }, records: [] };
let current = {};         // значения текущей (создаваемой/редактируемой) записи: fieldId -> value
let currentView = 'days';
let editing = false;      // режим правки сохранённого дня

/* ---------- утилиты ---------- */
const $ = (sel) => document.querySelector(sel);
const uid = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function todayLocal() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}
function fmtDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = ['вс','пн','вт','ср','чт','пт','сб'][new Date(y, m - 1, d).getDay()];
  return `${d} ${MONTHS[m - 1]} ${y}, ${wd}`;
}
function fmtNum(n) { return Number(n).toLocaleString('ru-RU'); }

/* 5 кнопок быстрой подстановки шагов: топ по популярности из прошлых записей.
 * 8000/10000/15000/20000 — лишь стартовые значения, добивают список, пока истории мало. */
function stepSuggestions() {
  const defaults = [8000, 10000, 15000, 20000];
  const freq = new Map();
  for (const r of state.records) {
    const v = r.values.steps;
    if (v != null) freq.set(v, (freq.get(v) || 0) + 1);
  }
  const popular = [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || b[0] - a[0])    // по частоте, затем по величине
    .map(([v]) => v);
  const list = [];
  for (const v of popular) { if (list.length >= 5) break; if (!list.includes(v)) list.push(v); }
  for (const v of defaults) { if (list.length >= 5) break; if (!list.includes(v)) list.push(v); }
  return list.sort((a, b) => a - b).slice(0, 5);    // на экране — по возрастанию
}

/* все определения пунктов (встроенные + кастомные).
 * Группа добавок = встроенные + пользовательские (config.suppItems), минус скрытые (config.suppHidden). */
function allFields() {
  const map = Object.assign({}, BUILTIN);
  const extra = state.config.suppItems || [];
  const hidden = new Set(state.config.suppHidden || []);
  const items = BUILTIN.supplements.items.concat(extra).filter((it) => !hidden.has(it.id));
  map.supplements = Object.assign({}, BUILTIN.supplements, { items });
  for (const f of state.config.fields) map[f.id] = f;
  return map;
}
/* название добавки по id (для списка возврата) */
function suppItemName(id) {
  const b = BUILTIN.supplements.items.find((i) => i.id === id);
  if (b) return b.name;
  const c = (state.config.suppItems || []).find((i) => i.id === id);
  return c ? c.name : id;
}
function orderedFieldIds() {
  const map = allFields();
  const ord = state.config.order.filter((id) => map[id]);
  // на случай если что-то не попало в order — добавим в конец
  for (const id of Object.keys(map)) if (!ord.includes(id)) ord.push(id);
  return ord;
}

/* ---------- цвет продуктивности ---------- */
/* 1..7 — равномерный градиент красный->зелёный; 8 синий; 9 фиолетовый; 10 розовый */
function prodColor(v) {
  if (v == null) return '#555';
  if (v <= 7) {
    const hue = ((v - 1) / 6) * 120;   // 0=красный ... 120=зелёный
    return `hsl(${hue}, 85%, 50%)`;
  }
  if (v === 8) return '#2979ff';        // синий
  if (v === 9) return '#9b30ff';        // фиолетовый
  return '#ff4fa3';                     // 10 — розовый
}
/* непрерывная версия для средних (дробных) баллов */
function prodColorAvg(v) {
  if (v == null) return '#555';
  if (v <= 7) {
    const hue = ((Math.max(1, v) - 1) / 6) * 120;
    return `hsl(${hue}, 80%, 48%)`;
  }
  // выше 10 (доля рангов S, считающихся за 12) — розовый(10) -> алое пламя(12)
  if (v >= 10) {
    const t = Math.min(1, (v - 10) / 2);
    const a = [255, 79, 163], b = [255, 120, 90];
    const mix = a.map((x, i) => Math.round(x + (b[i] - x) * t));
    return `rgb(${mix[0]},${mix[1]},${mix[2]})`;
  }
  // интерполяция зелёный(7)->синий(8)->фиолет(9)->розовый(10)
  const stops = { 7: [46,160,67], 8: [41,121,255], 9: [155,48,255], 10: [255,79,163] };
  const lo = Math.floor(v), hi = Math.min(10, lo + 1), t = v - lo;
  const a = stops[lo] || stops[7], b = stops[hi] || stops[10];
  const mix = a.map((x, i) => Math.round(x + (b[i] - x) * t));
  return `rgb(${mix[0]},${mix[1]},${mix[2]})`;
}

/* ---------- цвет эмоциональной оценки ---------- */
/* 1 красный, 2 оранжевый, 3 жёлтый, 4 зелёный, 5 розовый */
/* зелёный (4) — тот же, что у продуктивности 7: hsl(120, 85%, 50%) = rgb(19,236,19) */
const MOOD_COLORS = { 1: [239, 68, 68], 2: [249, 115, 22], 3: [250, 204, 21], 4: [19, 236, 19], 5: [255, 79, 163] };
function moodColor(v) {
  const c = MOOD_COLORS[v];
  return c ? `rgb(${c[0]},${c[1]},${c[2]})` : '#555';
}
/* непрерывная версия для средних (дробных) баллов */
function moodColorAvg(v) {
  if (v == null) return '#555';
  const lo = Math.max(1, Math.min(5, Math.floor(v)));
  const hi = Math.min(5, lo + 1);
  const t = Math.max(0, Math.min(1, v - lo));
  const a = MOOD_COLORS[lo], b = MOOD_COLORS[hi];
  const mix = a.map((x, i) => Math.round(x + (b[i] - x) * t));
  return `rgb(${mix[0]},${mix[1]},${mix[2]})`;
}
/* палитра пункта: у продуктивности своя, у эмоциональной оценки — своя */
function fieldColor(f, v) {
  if (f.palette === 'mood') return moodColor(v);
  if (f.palette === 'sugar') return sugarColor(v);
  return prodColor(v);
}

/* ограничение сладкого: 1 — серый, 2 — серо-голубой, 3 — светло-голубой,
 * 4 — яркий голубой, 5 — белоснежный с голубым сиянием (вид задаёт CSS .sugar-snow) */
const SUGAR_COLORS = {
  1: [138, 143, 155],
  2: [116, 142, 178],
  3: [124, 198, 255],
  4: [41, 163, 255],
  5: [244, 250, 255],
};
function sugarColor(v) {
  const c = SUGAR_COLORS[v];
  return c ? `rgb(${c[0]},${c[1]},${c[2]})` : '#555';
}
/* непрерывная версия для средних (дробных) баллов сладкого */
function sugarColorAvg(v) {
  if (v == null) return '#555';
  const lo = Math.max(1, Math.min(5, Math.floor(v)));
  const hi = Math.min(5, lo + 1);
  const t = Math.max(0, Math.min(1, v - lo));
  const a = SUGAR_COLORS[lo], b = SUGAR_COLORS[hi];
  const mix = a.map((x, i) => Math.round(x + (b[i] - x) * t));
  return `rgb(${mix[0]},${mix[1]},${mix[2]})`;
}

/* ---------- загрузка / API ----------
 * Два режима автоматически:
 *  - 'server' — есть PHP-бэкенд (api.php отдаёт JSON), данные в data.json;
 *  - 'local'  — бэкенда нет (открыт как файл или не-PHP сервер), данные в localStorage.
 */
let backend = 'server';
const LS_KEY = 'tracking_diary_v1';

/* встроенные пункты, появившиеся позже сохранённого конфига, встают на своё место:
 * эмоциональная оценка — сразу под продуктивностью, достижения — в конец списка. */
function ensureBuiltinOrder() {
  const ord = state.config.order;
  let changed = false;
  if (!ord.includes('mood')) {
    const i = ord.indexOf('productivity');
    if (i >= 0) ord.splice(i + 1, 0, 'mood'); else ord.push('mood');
    changed = true;
  }
  if (!ord.includes('achievements')) { ord.push('achievements'); changed = true; }
  // ограничение сладкого — рядом с эмоциональной оценкой
  if (!ord.includes('sugar')) {
    const i = ord.indexOf('mood');
    if (i >= 0) ord.splice(i + 1, 0, 'sugar'); else ord.push('sugar');
    changed = true;
  }
  // мысли за день — сразу под комментарием
  if (!ord.includes('thoughts')) {
    const i = ord.indexOf('comment');
    if (i >= 0) ord.splice(i + 1, 0, 'thoughts'); else ord.push('thoughts');
    changed = true;
  }
  return changed;
}

function normalizeState() {
  if (!state || typeof state !== 'object') state = {};
  if (!state.config) state.config = { fields: [], order: DEFAULT_ORDER.slice() };
  if (!state.config.fields) state.config.fields = [];
  if (!state.config.suppItems) state.config.suppItems = [];
  if (!state.config.suppHidden) state.config.suppHidden = [];
  if (!state.config.analysisDays) state.config.analysisDays = DEFAULT_ANALYSIS_DAYS;
  /* пустой объект после round-trip через PHP приходит как [] — приводим к {} (иначе сдвиги/тумблеры не сохранятся) */
  for (const k of ['suppShifts', 'factorShifts', 'suppEmptyAsNo']) {
    const v = state.config[k];
    if (!v || typeof v !== 'object' || Array.isArray(v)) state.config[k] = {};
  }
  if (!state.config.order || !state.config.order.length) state.config.order = DEFAULT_ORDER.slice();
  if (!state.records) state.records = [];
  return ensureBuiltinOrder();
}

async function loadData() {
  if (backend === 'local') {
    const raw = localStorage.getItem(LS_KEY);
    state = raw ? JSON.parse(raw) : { config: { fields: [], order: DEFAULT_ORDER.slice() }, records: [] };
    return normalizeState();
  }
  try {
    const r = await fetch('api.php', { cache: 'no-store' });
    const d = JSON.parse(await r.text());          // не .json(), чтобы поймать «псевдо-JSON» (исходник php)
    if (!d || !d.config || !Array.isArray(d.records)) throw new Error('not server json');
    state = d;
    backend = 'server';
  } catch (e) {
    backend = 'local';
    console.info('api.php недоступен — работаю на localStorage.');
    const raw = localStorage.getItem(LS_KEY);
    state = raw ? JSON.parse(raw) : { config: { fields: [], order: DEFAULT_ORDER.slice() }, records: [] };
  }
  return normalizeState();
}

/* применить действие локально (зеркало логики api.php) */
function applyLocal(payload) {
  if (payload.action === 'save_record') {
    const rec = payload.record;
    const i = state.records.findIndex((r) => r.date === rec.date);
    if (i >= 0) state.records[i] = rec; else state.records.push(rec);
  } else if (payload.action === 'delete_record') {
    state.records = state.records.filter((r) => r.id !== payload.id);
  } else if (payload.action === 'save_config') {
    state.config = payload.config;
  }
  localStorage.setItem(LS_KEY, JSON.stringify(state));
}

async function apiPost(payload) {
  if (backend === 'local') { applyLocal(payload); return { ok: true }; }
  try {
    const r = await fetch('api.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await r.json();
  } catch (e) {
    backend = 'local';
    applyLocal(payload);
    return { ok: true };
  }
}
const saveConfig = () => apiPost({ action: 'save_config', config: state.config });

/* ---------- инициализация текущей записи (всё пустое) ---------- */
function resetCurrent() {
  current = {};
  const map = allFields();
  for (const id of Object.keys(map)) {
    const f = map[id];
    if (f.type === 'group') {
      current[id] = {};
      for (const it of f.items) current[id][it.id] = null;
    } else if (f.type === 'list' || f.type === 'thoughts') {
      current[id] = [];
    } else {
      current[id] = null;
    }
  }
}

/* ================= РЕНДЕР ФОРМЫ ================= */
function renderForm() {
  const wrap = $('#fields');
  wrap.innerHTML = '';
  const map = allFields();
  for (const id of orderedFieldIds()) {
    wrap.appendChild(renderFieldCard(map[id]));
  }
  initSortable(wrap);
  updateSaveBtn();
}

function renderFieldCard(f) {
  const card = document.createElement('div');
  card.className = 'field-card';
  card.dataset.fieldId = f.id;

  const head = document.createElement('div');
  head.className = 'field-head';
  const isCustom = !BUILTIN[f.id];
  head.innerHTML = `<span class="handle" draggable="true" data-tip="Перетащить">⠿</span>
                    <span class="field-name">${esc(f.name)}</span>`;
  if (isCustom) {
    const rm = document.createElement('button');
    rm.className = 'field-remove';
    rm.dataset.tip = 'Удалить пункт';
    rm.textContent = '×';
    rm.addEventListener('click', () => removeField(f.id));
    head.appendChild(rm);
  }
  card.appendChild(head);

  const ctrl = document.createElement('div');
  ctrl.className = 'field-control';
  if (f.type === 'group') buildGroup(ctrl, f);
  else if (f.type === 'bool') buildTri(ctrl, () => current[f.id], (v) => { current[f.id] = v; updateSaveBtn(); });
  else if (f.type === 'text') buildText(ctrl, f);
  else if (f.type === 'list') buildList(ctrl, f);
  else if (f.type === 'thoughts') buildThoughts(ctrl, f);
  else buildInt(ctrl, f);
  card.appendChild(ctrl);
  return card;
}

/* целое: маленький диапазон -> кнопки; большой -> поле ввода */
function buildInt(ctrl, f) {
  const span = (f.max - f.min);
  if (span <= 15) {
    for (let v = f.min; v <= f.max; v++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'val-btn';
      b.textContent = v;
      if (f.id === 'sleep' && SLEEP_HINTS[v]) b.dataset.tip = SLEEP_HINTS[v];
      if (f.id === 'mood' && MOOD_HINTS[v]) b.dataset.tip = MOOD_HINTS[v];
      if (f.id === 'sugar' && SUGAR_HINTS[v]) b.dataset.tip = SUGAR_HINTS[v];
      const paint = () => {
        const on = current[f.id] === v;
        b.classList.toggle('active', on);
        if (f.colored) {
          const c = fieldColor(f, v);
          // у эмоциональной оценки и сладкого цвет виден и на невыбранных кнопках — это сама шкала
          const tint = f.palette === 'mood' || f.palette === 'sugar';
          const snow = f.palette === 'sugar' && v === 5;   // белоснежная кнопка: вид задаёт CSS
          b.classList.toggle('sugar-snow', snow);
          if (snow) {
            b.style.background = '';
            b.style.borderColor = '';
            b.style.color = '';
            b.style.boxShadow = '';
          } else {
            b.style.background = on ? c : '';
            b.style.borderColor = (on || tint) ? c : '';
            b.style.color = on ? '#0b0b12' : (tint ? c : '');
            b.style.boxShadow = on ? `0 0 16px ${c}` : '';
          }
        }
      };
      b.addEventListener('click', () => {
        current[f.id] = (current[f.id] === v) ? null : v;  // повторный клик очищает
        ctrl.querySelectorAll('.val-btn').forEach((el) => el._paint && el._paint());
        updateSaveBtn();
      });
      b._paint = paint;
      paint();
      ctrl.appendChild(b);
    }
    // особая кнопка «S» для сна (после 5)
    if (f.id === 'sleep') {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'val-btn sleep-s';
      b.textContent = 'S';
      b.dataset.tip = SLEEP_HINTS.S;
      const paint = () => b.classList.toggle('active', current[f.id] === 'S');
      b.addEventListener('click', () => {
        current[f.id] = (current[f.id] === 'S') ? null : 'S';
        ctrl.querySelectorAll('.val-btn').forEach((el) => el._paint && el._paint());
        updateSaveBtn();
      });
      b._paint = paint;
      paint();
      ctrl.appendChild(b);
    }
    // особая кнопка «S» для продуктивности (после 10) — ранг, учитывается как 12 баллов
    if (f.id === 'productivity') {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'val-btn prod-s';
      b.textContent = 'S';
      const paint = () => b.classList.toggle('active', current[f.id] === 'S');
      b.addEventListener('click', () => {
        current[f.id] = (current[f.id] === 'S') ? null : 'S';
        ctrl.querySelectorAll('.val-btn').forEach((el) => el._paint && el._paint());
        updateSaveBtn();
      });
      b._paint = paint;
      paint();
      ctrl.appendChild(b);
    }
  } else {
    const inp = document.createElement('input');
    inp.type = 'number';
    inp.min = f.min; inp.max = f.max;
    inp.placeholder = 'пусто';
    inp.style.width = '140px';
    inp.value = current[f.id] == null ? '' : current[f.id];
    inp.addEventListener('input', () => {
      current[f.id] = inp.value === '' ? null : Number(inp.value);
      updateSaveBtn();
      if (ctrl._paintChips) ctrl._paintChips();
    });
    ctrl.appendChild(inp);
    const clr = document.createElement('button');
    clr.type = 'button'; clr.className = 'num-clear'; clr.textContent = 'очистить';
    clr.addEventListener('click', () => {
      inp.value = ''; current[f.id] = null; updateSaveBtn();
      if (ctrl._paintChips) ctrl._paintChips();
    });
    ctrl.appendChild(clr);

    // быстрая подстановка шагов
    if (f.id === 'steps') {
      const quick = document.createElement('div');
      quick.className = 'step-quick';
      const chips = [];
      for (const v of stepSuggestions()) {
        const chip = document.createElement('button');
        chip.type = 'button'; chip.className = 'step-chip';
        chip.dataset.val = v;
        chip.textContent = fmtNum(v);
        chip.addEventListener('click', () => {
          inp.value = v; current[f.id] = v; updateSaveBtn(); ctrl._paintChips();
        });
        chips.push(chip);
        quick.appendChild(chip);
      }
      ctrl._paintChips = () => chips.forEach((c) => c.classList.toggle('active', Number(c.dataset.val) === current[f.id]));
      ctrl._paintChips();
      ctrl.appendChild(quick);
    }
  }
}

function buildText(ctrl, f) {
  const ta = document.createElement('textarea');
  ta.placeholder = 'пусто';
  ta.value = current[f.id] || '';
  // Enter внутри поля — перенос строки, а не отправка формы; высота растёт под текст
  const autoGrow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 420) + 'px'; };
  ta.addEventListener('input', () => {
    current[f.id] = ta.value || null;
    autoGrow();
    updateSaveBtn();
  });
  ctrl.appendChild(ta);
  requestAnimationFrame(autoGrow);          // после вставки в DOM — иначе scrollHeight = 0
}

/* список достижений: чипы с удалением + инлайн-добавление по кнопке «+ Достижение» */
function buildList(ctrl, f) {
  if (!Array.isArray(current[f.id])) current[f.id] = [];

  const box = document.createElement('div');
  box.className = 'ach-items';

  const bar = document.createElement('div');
  bar.className = 'ach-bar';
  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'ach-add';
  addBtn.textContent = '+ Достижение';

  const form = document.createElement('div');
  form.className = 'ach-form hidden';
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.placeholder = 'что удалось';
  inp.maxLength = 200;
  const okBtn = document.createElement('button');
  okBtn.type = 'button'; okBtn.className = 'primary small'; okBtn.textContent = 'Добавить';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button'; cancelBtn.className = 'ghost small'; cancelBtn.textContent = 'Отмена';
  form.appendChild(inp); form.appendChild(okBtn); form.appendChild(cancelBtn);

  const paint = () => {
    box.innerHTML = '';
    const list = current[f.id];
    if (!list.length) {
      const em = document.createElement('span');
      em.className = 'ach-empty';
      em.textContent = 'пусто';
      box.appendChild(em);
      return;
    }
    list.forEach((text, i) => {
      const chip = document.createElement('span');
      chip.className = 'ach-chip';
      chip.innerHTML = `<span class="ach-star">★</span><span class="ach-text"></span><span class="ach-edit" data-tip="Изменить">✎</span><span class="ach-remove" data-tip="Удалить достижение">×</span>`;
      chip.querySelector('.ach-text').textContent = text;
      chip.querySelector('.ach-remove').addEventListener('click', () => {
        current[f.id].splice(i, 1);
        paint();
        updateSaveBtn();
      });
      chip.querySelector('.ach-edit').addEventListener('click', () => {
        const textEl = chip.querySelector('.ach-text');
        const inp2 = document.createElement('input');
        inp2.type = 'text';
        inp2.className = 'inline-edit ach-inline-edit';
        inp2.maxLength = 200;
        inp2.value = text;
        textEl.replaceWith(inp2);
        inp2.focus();
        inp2.select();
        let done = false;
        const finish = (save) => {
          if (done) return;
          done = true;
          if (save) {
            const nt = inp2.value.trim();
            if (nt) current[f.id][i] = nt;
          }
          paint();
          updateSaveBtn();
        };
        inp2.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); finish(true); }
          else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
        });
        inp2.addEventListener('blur', () => finish(true));
      });
      box.appendChild(chip);
    });
  };

  const closeForm = () => { form.classList.add('hidden'); inp.value = ''; };
  const commit = () => {
    const text = inp.value.trim();
    if (!text) { closeForm(); return; }
    current[f.id].push(text);
    inp.value = '';
    paint();
    updateSaveBtn();
    inp.focus();                            // сразу можно вводить следующее
  };

  addBtn.addEventListener('click', () => {
    form.classList.toggle('hidden');
    if (!form.classList.contains('hidden')) inp.focus();
  });
  okBtn.addEventListener('click', commit);
  cancelBtn.addEventListener('click', closeForm);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); commit(); }
    if (e.key === 'Escape') closeForm();
  });

  bar.appendChild(addBtn);
  paint();
  ctrl.appendChild(box);
  ctrl.appendChild(bar);
  ctrl.appendChild(form);
}

/* ---------- мысли за день ----------
 * Три вида записей, каждая со своим цветом обводки:
 *   И (синий)      — история или событие из жизни;
 *   М (фиолетовый) — мысль или вывод;
 *   К (зелёный)    — факт или событие из книги/фильма.
 * Кнопка вида создаёт поле ввода; «закрепить» превращает текст в закреплённую
 * строку, которая встаёт в список, а поле ввода закрывается.
 * Хранится в values.thoughts: [{ id, kind: 'i'|'m'|'k', text }]  */
const THOUGHT_KINDS = {
  i: { letter: 'И', label: 'история', hint: 'история или событие из жизни',     placeholder: 'что произошло' },
  m: { letter: 'М', label: 'мысль',   hint: 'мысль или вывод',                  placeholder: 'о чём подумалось' },
  k: { letter: 'К', label: 'факт',    hint: 'факт или событие из книги/фильма',  placeholder: 'что зацепило' },
};

function buildThoughts(ctrl, f) {
  if (!Array.isArray(current[f.id])) current[f.id] = [];

  const wrap = document.createElement('div');
  wrap.className = 'thought-wrap';

  const list = document.createElement('div');
  list.className = 'thought-list';

  const drafts = document.createElement('div');
  drafts.className = 'thought-drafts';

  const bar = document.createElement('div');
  bar.className = 'thought-bar';

  /* список закреплённых мыслей */
  const paint = () => {
    list.innerHTML = '';
    const items = current[f.id];
    if (!items.length) {
      const em = document.createElement('span');
      em.className = 'ach-empty';
      em.textContent = 'пусто';
      list.appendChild(em);
    }
    items.forEach((t, i) => {
      const kind = THOUGHT_KINDS[t.kind] ? t.kind : 'm';
      const k = THOUGHT_KINDS[kind];
      const row = document.createElement('div');
      row.className = 'thought-item kind-' + kind;
      row.innerHTML = `<span class="thought-kind" data-tip="${esc(k.hint)}">${k.letter}</span>
                       <span class="thought-text"></span>
                       <span class="thought-edit" data-tip="Изменить">✎</span>
                       <span class="thought-remove" data-tip="Убрать">×</span>`;
      row.querySelector('.thought-text').textContent = t.text;
      row.querySelector('.thought-remove').addEventListener('click', () => {
        current[f.id].splice(i, 1);
        paint();
        updateSaveBtn();
      });
      row.querySelector('.thought-edit').addEventListener('click', () => {
        const textEl = row.querySelector('.thought-text');
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'inline-edit thought-inline-edit';
        inp.maxLength = 500;
        inp.value = t.text;
        textEl.replaceWith(inp);
        inp.focus();
        inp.select();
        let done = false;
        const finish = (save) => {
          if (done) return;
          done = true;
          if (save) {
            const nt = inp.value.trim();
            if (nt) { current[f.id][i].text = nt; }
          }
          paint();
          updateSaveBtn();
        };
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); finish(true); }
          else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
        });
        inp.addEventListener('blur', () => finish(true));
      });
      list.appendChild(row);
    });
  };

  /* поле ввода под кнопкой вида: ввод -> «закрепить» -> строка в списке */
  const addDraft = (kind) => {
    const k = THOUGHT_KINDS[kind];
    const draft = document.createElement('div');
    draft.className = 'thought-draft kind-' + kind;

    const inp = document.createElement('input');
    inp.type = 'text';
    inp.placeholder = k.placeholder;
    inp.maxLength = 500;

    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'thought-ok';
    ok.textContent = 'закрепить';
    ok.dataset.tip = 'Закрепить мысль (Enter)';

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'thought-cancel';
    cancel.textContent = '×';
    cancel.dataset.tip = 'Отмена (Esc)';

    const close = () => draft.remove();
    const commit = () => {
      const text = inp.value.trim();
      if (!text) { inp.focus(); return; }
      current[f.id].push({ id: 't' + uid(), kind, text });
      close();
      paint();
      updateSaveBtn();
    };

    ok.addEventListener('click', commit);
    cancel.addEventListener('click', close);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commit(); }
      else if (e.key === 'Escape') close();
    });

    draft.appendChild(inp);
    draft.appendChild(ok);
    draft.appendChild(cancel);
    drafts.appendChild(draft);
    inp.focus();
    draft.scrollIntoView({ block: 'nearest' });
  };

  /* три кнопки видов мыслей */
  for (const kind of ['i', 'm', 'k']) {
    const k = THOUGHT_KINDS[kind];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'thought-btn kind-' + kind;
    b.dataset.tip = k.hint;
    b.innerHTML = `<span class="thought-btn-letter">${k.letter}</span>
                   <span class="thought-btn-label">${k.label}</span>`;
    b.addEventListener('click', () => addDraft(kind));
    bar.appendChild(b);
  }

  paint();
  wrap.appendChild(list);
  wrap.appendChild(drafts);
  wrap.appendChild(bar);
  ctrl.appendChild(wrap);
}

/* tri-state: null(—) -> true(✓) -> false(✗) -> null */
function buildTri(ctrl, get, set) {
  const el = document.createElement('span');
  el.className = 'tri';
  el.innerHTML = `<span class="mark"></span><span class="lbl"></span>`;
  const paint = () => {
    const v = get();
    el.classList.remove('state-empty', 'state-yes', 'state-no');
    if (v === true)  { el.classList.add('state-yes'); el.querySelector('.mark').textContent = '✓'; el.querySelector('.lbl').textContent = 'да'; }
    else if (v === false) { el.classList.add('state-no'); el.querySelector('.mark').textContent = '✗'; el.querySelector('.lbl').textContent = 'нет'; }
    else { el.classList.add('state-empty'); el.querySelector('.mark').textContent = '—'; el.querySelector('.lbl').textContent = 'пусто'; }
  };
  el.addEventListener('click', () => {
    const v = get();
    set(v === null || v === undefined ? true : v === true ? false : null);
    paint();
  });
  paint();
  ctrl.appendChild(el);
}

/* группа добавок: tri-state на каждый элемент + очистка + добавление своих + удаление/возврат */
function buildGroup(ctrl, f) {
  const box = document.createElement('div');
  box.className = 'group-items';
  for (const it of f.items) {
    if (current[f.id][it.id] === undefined) current[f.id][it.id] = null;  // новый элемент — пустой
    const item = document.createElement('span');
    item.className = 'tri';
    const rm = `<span class="supp-remove" data-tip="Удалить добавку">×</span>`;
    item.innerHTML = `<span class="mark"></span><span class="lbl">${esc(it.name)}</span>${rm}`;
    const paint = () => {
      const v = current[f.id][it.id];
      item.classList.remove('state-empty', 'state-yes', 'state-no');
      if (v === true) { item.classList.add('state-yes'); item.querySelector('.mark').textContent = '✓'; }
      else if (v === false) { item.classList.add('state-no'); item.querySelector('.mark').textContent = '✗'; }
      else { item.classList.add('state-empty'); item.querySelector('.mark').textContent = '—'; }
    };
    item.addEventListener('click', (e) => {
      if (e.target.classList.contains('supp-remove')) { e.stopPropagation(); hideSuppItem(it.id); return; }
      const v = current[f.id][it.id];
      current[f.id][it.id] = v === null || v === undefined ? true : v === true ? false : null;
      paint(); updateSaveBtn();
    });
    item._paint = paint;
    paint();
    box.appendChild(item);
  }
  ctrl.appendChild(box);

  const bar = document.createElement('div');
  bar.className = 'group-bar';
  const clr = document.createElement('button');
  clr.type = 'button'; clr.className = 'group-clear'; clr.textContent = 'очистить группу';
  clr.addEventListener('click', () => {
    for (const it of f.items) current[f.id][it.id] = null;
    box.querySelectorAll('.tri').forEach((el) => el._paint && el._paint());
    updateSaveBtn();
  });
  bar.appendChild(clr);

  // инлайн-добавление своей добавки
  const addBtn = document.createElement('button');
  addBtn.type = 'button'; addBtn.className = 'group-clear'; addBtn.textContent = '+ добавка';
  const inp = document.createElement('input');
  inp.type = 'text'; inp.placeholder = 'название'; inp.maxLength = 40;
  inp.className = 'supp-add-input hidden';
  const commit = () => {
    const name = inp.value.trim();
    if (name) addSuppItem(name); else { inp.classList.add('hidden'); }
  };
  addBtn.addEventListener('click', () => {
    inp.classList.toggle('hidden');
    if (!inp.classList.contains('hidden')) inp.focus();
  });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') inp.classList.add('hidden'); });
  inp.addEventListener('blur', commit);
  bar.appendChild(addBtn);
  bar.appendChild(inp);

  // возврат удалённых добавок
  const hidden = state.config.suppHidden || [];
  if (hidden.length) {
    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button'; restoreBtn.className = 'group-clear';
    restoreBtn.textContent = `вернуть удалённые (${hidden.length})`;
    const panel = document.createElement('div');
    panel.className = 'supp-restore hidden';
    for (const id of hidden) {
      const chip = document.createElement('button');
      chip.type = 'button'; chip.className = 'restore-chip';
      chip.innerHTML = `↩ ${esc(suppItemName(id))}`;
      chip.addEventListener('click', () => restoreSuppItem(id));
      panel.appendChild(chip);
    }
    restoreBtn.addEventListener('click', () => panel.classList.toggle('hidden'));
    bar.appendChild(restoreBtn);
    ctrl.appendChild(bar);
    ctrl.appendChild(panel);
    return;
  }
  ctrl.appendChild(bar);
}

async function addSuppItem(name) {
  const it = { id: 's' + uid(), name };
  state.config.suppItems.push(it);
  if (!current.supplements) current.supplements = {};
  current.supplements[it.id] = null;
  await saveConfig();
  renderForm();
}
/* «удаление» добавки = скрытие (обратимо через возврат) */
async function hideSuppItem(id) {
  if (!state.config.suppHidden) state.config.suppHidden = [];
  if (!state.config.suppHidden.includes(id)) state.config.suppHidden.push(id);
  await saveConfig();
  renderForm();
}
async function restoreSuppItem(id) {
  state.config.suppHidden = (state.config.suppHidden || []).filter((x) => x !== id);
  if (!current.supplements) current.supplements = {};
  if (current.supplements[id] === undefined) current.supplements[id] = null;
  await saveConfig();
  renderForm();
}

/* ---------- активность кнопки Сохранить + кнопка «Эхо» ---------- */
/* последняя сохранённая запись строго раньше указанной даты */
function priorRecordFor(iso) {
  let best = null;
  for (const r of state.records) {
    if (r.date < iso && (!best || r.date > best.date)) best = r;
  }
  return best;
}
function echoFill() {
  const date = $('#recDate').value;
  if (!date) return;
  /* все записи раньше выбранной даты, новые сверху */
  const prevRecs = state.records.filter((r) => r.date < date).sort((a, b) => b.date.localeCompare(a.date));
  if (!prevRecs.length) return;
  const map = allFields();
  /* последнее отмеченное значение поля до выбранной даты (пропуская пустые дни) */
  const latest = (check) => {
    for (const r of prevRecs) {
      const v = check(r);
      if (v !== undefined) return v;
    }
    return undefined;
  };
  for (const id of Object.keys(current)) {
    if (id === 'comment' || id === 'thoughts' || id === 'achievements') continue;
    const f = map[id];
    if (!f) continue;
    if (f.type === 'group') {
      const found = latest((r) => {
        const sv = r.values[id];
        if (!sv || typeof sv !== 'object') return undefined;
        return f.items.some((it) => sv[it.id] === true || sv[it.id] === false) ? sv : undefined;
      });
      const out = {};
      for (const it of f.items) out[it.id] = found && (found[it.id] === true || found[it.id] === false) ? found[it.id] : null;
      current[id] = out;
    } else if (f.type === 'list' || f.type === 'thoughts' || f.type === 'text') {
      continue;                                  // комментарий, мысли, достижения — не копируем
    } else if (id === 'abstinence') {
      /* день воздержания — на 1 больше прошлого отмеченного значения */
      const prev = latest((r) => (typeof r.values.abstinence === 'number' ? r.values.abstinence : undefined));
      current[id] = typeof prev === 'number' ? Math.min(100000, prev + 1) : null;
    } else {
      const prev = latest((r) => (r.values[id] === undefined || r.values[id] === null ? undefined : r.values[id]));
      current[id] = prev === undefined ? null : prev;
    }
  }
  renderForm();
  updateSaveBtn();
}
function updateSaveBtn() {
  const ok = current.productivity != null && $('#recDate').value !== '';
  $('#saveBtn').disabled = !ok;
  const echo = $('#echoBtn');
  if (echo) {
    const hasPrev = Boolean(priorRecordFor($('#recDate').value));
    echo.disabled = !hasPrev;
    echo.dataset.tip = hasPrev
      ? 'Заполнить поля последними отмеченными значениями до выбранной даты: добавки, сон, эмоции, сладкое, шаги и др. (комментарий, мысли и достижения не копируются; воздержание — на 1 больше прошлого)'
      : 'До выбранной даты ещё нет сохранённых записей';
  }
}

/* ---------- drag & drop сортировка ---------- */
function initSortable(container) {
  let dragEl = null;
  container.querySelectorAll('.handle').forEach((h) => {
    h.addEventListener('dragstart', (e) => {
      dragEl = h.closest('.field-card');
      dragEl.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragEl.dataset.fieldId);
    });
    h.addEventListener('dragend', () => {
      if (dragEl) dragEl.classList.remove('dragging');
      dragEl = null;
      // сохранить новый порядок из DOM
      state.config.order = [...container.querySelectorAll('.field-card')].map((c) => c.dataset.fieldId);
      saveConfig();
    });
  });
  container.addEventListener('dragover', (e) => {
    if (!dragEl) return;
    e.preventDefault();
    const after = getDragAfter(container, e.clientY);
    if (after == null) container.appendChild(dragEl);
    else container.insertBefore(dragEl, after);
  });
}
function getDragAfter(container, y) {
  const els = [...container.querySelectorAll('.field-card:not(.dragging)')];
  let closest = { offset: -Infinity, el: null };
  for (const el of els) {
    const box = el.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) closest = { offset, el };
  }
  return closest.el;
}

/* ---------- добавление / удаление пунктов ---------- */
function setupAddField() {
  const form = $('#addFieldForm');
  $('#addFieldBtn').addEventListener('click', () => form.classList.toggle('hidden'));
  $('#cancelFieldBtn').addEventListener('click', () => { form.classList.add('hidden'); $('#newFieldName').value = ''; });
  $('#newFieldType').addEventListener('change', (e) => {
    $('#newFieldRange').style.display = e.target.value === 'int' ? 'flex' : 'none';
  });
  $('#createFieldBtn').addEventListener('click', async () => {
    const name = $('#newFieldName').value.trim();
    if (!name) { $('#newFieldName').focus(); return; }
    const type = $('#newFieldType').value;
    const f = { id: 'c' + uid(), name, type };
    if (type === 'int') {
      f.min = Number($('#newFieldMin').value || 0);
      f.max = Number($('#newFieldMax').value || 10);
      if (f.max < f.min) [f.min, f.max] = [f.max, f.min];
    }
    state.config.fields.push(f);
    state.config.order.push(f.id);
    // в текущей записи новый пункт — пустой
    current[f.id] = type === 'group' ? {} : null;
    await saveConfig();
    $('#newFieldName').value = '';
    form.classList.add('hidden');
    renderForm();
  });
}
async function removeField(id) {
  const ok = await confirmDialog('Удалить этот пункт? Он исчезнет из формы (сохранённые записи не меняются).');
  if (!ok) return;
  state.config.fields = state.config.fields.filter((f) => f.id !== id);
  state.config.order = state.config.order.filter((x) => x !== id);
  delete current[id];
  await saveConfig();
  renderForm();
}

/* ---------- сохранение записи ---------- */
async function saveRecord() {
  if ($('#saveBtn').disabled) return;
  const date = $('#recDate').value;
  const existing = state.records.find((r) => r.date === date);
  // при обычном создании предупреждаем о перезаписи; в режиме правки — это и есть цель
  if (existing && !editing) {
    const ok = await confirmDialog(`Запись за ${fmtDate(date)} уже есть. Перезаписать её?`);
    if (!ok) return;
  }
  const record = { id: existing ? existing.id : uid(), date, values: JSON.parse(JSON.stringify(current)) };
  await apiPost({ action: 'save_record', record });
  await loadData();
  resetForm();
  renderHistory();
}

/* загрузить сохранённый день в форму для правки */
function editRecord(r) {
  editing = true;
  resetCurrent();                              // полный набор полей с пустыми значениями
  for (const k in r.values) {                  // наложить сохранённые значения
    const v = r.values[k];
    if (Array.isArray(v)) {
      current[k] = v.slice();                            // списки (достижения) — копией, не ссылкой
    } else if (v !== null && typeof v === 'object') {
      current[k] = Object.assign(current[k] || {}, v);   // группы (добавки)
    } else {
      current[k] = v;
    }
  }
  $('#recDate').value = r.date;
  collapseTemplate(false);
  setTemplateMode();
  renderForm();
  updateSaveBtn();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* сброс формы в режим «новая запись» */
function resetForm() {
  editing = false;
  resetCurrent();
  $('#recDate').value = todayLocal();
  setTemplateMode();
  renderForm();
}

/* подписи/кнопки в зависимости от режима */
function setTemplateMode() {
  $('#templateTitle').textContent = editing ? 'Редактирование записи' : 'Новая запись';
  $('#saveBtn').textContent = editing ? 'Сохранить изменения' : 'Сохранить';
  $('#cancelEdit').classList.toggle('hidden', !editing);
}

/* ================= ИСТОРИЯ ================= */
function setupViewSwitch() {
  $('#viewSwitch').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-view]');
    if (!btn) return;
    currentView = btn.dataset.view;
    $('#viewSwitch').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    renderHistory();
  });
}

function renderHistory() {
  const body = $('#historyBody');
  body.innerHTML = '';
  if (!state.records.length) {
    body.innerHTML = '<div class="empty-note">Пока нет сохранённых дней.</div>';
    return;
  }
  const recs = state.records.slice().sort((a, b) => b.date.localeCompare(a.date));
  if (currentView === 'days') recs.forEach((r) => body.appendChild(renderDayRow(r)));
  else if (currentView === 'weeks') renderWeeks(body, recs);
  else renderMonths(body, recs);
  const echo = document.getElementById('echoBtn');
  if (echo) updateSaveBtn();          // после удаления/сохранения дней кнопка «Эхо» может изменить доступность
}

/* среднее по продуктивности */
function avgProd(recs) {
  const vals = recs.map((r) => r.values.productivity)
    .map((v) => (v === 'S' ? 12 : v))          // ранг S = 12 баллов
    .filter((v) => typeof v === 'number');
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}
/* средние шаги (пустые исключаются) */
function avgSteps(recs) {
  const vals = recs.map((r) => r.values.steps).filter((v) => v != null);
  if (!vals.length) return null;
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
}
/* средний балл сна (1..5; «S» считается как 6; пустые не в счёт) */
function avgSleep(recs) {
  const vals = recs.map((r) => r.values.sleep)
    .map((v) => (v === 'S' ? 6 : v))
    .filter((v) => typeof v === 'number');
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/* средняя эмоциональная оценка (1..5; пустые не в счёт) */
function avgMood(recs) {
  const vals = recs.map((r) => r.values.mood).filter((v) => typeof v === 'number');
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/* все достижения периода по возрастанию даты: [{date, text}] */
function achievementStats(recs) {
  const out = [];
  const asc = recs.slice().sort((a, b) => a.date.localeCompare(b.date));
  for (const r of asc) {
    const list = r.values.achievements;
    if (!Array.isArray(list)) continue;
    for (const t of list) if (String(t).trim() !== '') out.push({ date: r.date, text: t });
  }
  return out;
}
/* короткая дата для строк достижений: «21 июн» */
function fmtShortDate(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/* все мысли периода по возрастанию даты: [{date, kind, text}] */
function thoughtStats(recs) {
  const out = [];
  const asc = recs.slice().sort((a, b) => a.date.localeCompare(b.date));
  for (const r of asc) {
    const list = r.values.thoughts;
    if (!Array.isArray(list)) continue;
    for (const t of list) if (t && String(t.text).trim() !== '') out.push({ date: r.date, kind: t.kind, text: t.text });
  }
  return out;
}

/* сколько раз каждая добавка принята за период (value === true), по убыванию */
function supplementStats(recs) {
  const counts = new Map();
  for (const r of recs) {
    const supp = r.values.supplements;
    if (!supp || typeof supp !== 'object') continue;
    for (const id in supp) {
      if (supp[id] === true) counts.set(id, (counts.get(id) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([id, count]) => ({ id, name: suppItemName(id), count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
/* цвет по частоте: зелёный (макс) -> красный (мин) */
function countColor(count, min, max) {
  if (max <= min) return 'hsl(120,70%,45%)';
  const t = (count - min) / (max - min);
  return `hsl(${Math.round(t * 120)},75%,45%)`;
}

/* воздержание за период: сумма максимумов каждой серии (всего дней воздержания).
 * Серия заканчивается, когда число не выросло (стало <= предыдущего) — берём пик предыдущей.
 * avg — средняя длина серии (для справки); в карточках и графиках используется средний
 * счётчик по дням, чтобы числа рядом были про одно и то же. */
function abstinenceStats(recs) {
  const seq = recs.slice()
    .sort((a, b) => a.date.localeCompare(b.date))   // по возрастанию даты
    .map((r) => r.values.abstinence)
    .filter((v) => v != null);
  if (!seq.length) return null;
  let total = 0, series = 0, prev = null;
  for (const v of seq) {
    if (prev !== null && v <= prev) { total += prev; series++; }  // серия оборвалась — добавить её пик
    prev = v;
  }
  total += prev; series++;                          // последняя серия
  return { total, series, avg: total / series };
}

/* блок сводки периода: достижения + добавки + средние */
function renderPeriodSummary(container, recs) {
  container.innerHTML = '';

  // достижения периода — списком целиком, без разворачивания строки
  const achs = achievementStats(recs);
  if (achs.length) {
    const b0 = document.createElement('div');
    b0.className = 'summary-block summary-ach';
    const lines = achs.map((a) =>
      `<div class="ach-row"><span class="ach-star">★</span><span class="ach-date">${esc(fmtShortDate(a.date))}</span><span class="ach-text">${esc(a.text)}</span></div>`
    ).join('');
    b0.innerHTML = `<span class="summary-label">Достижения за период (${achs.length}):</span><div class="ach-rows">${lines}</div>`;
    container.appendChild(b0);
  }

  // мысли периода — все, по возрастанию даты, с цветом вида (И/М/К)
  const thinks = thoughtStats(recs);
  if (thinks.length) {
    const t0 = document.createElement('div');
    t0.className = 'summary-block summary-thoughts';
    const lines = thinks.map((t) => {
      const kind = THOUGHT_KINDS[t.kind] ? t.kind : 'm';
      const k = THOUGHT_KINDS[kind];
      return `<span class="thought-item view kind-${kind}">
                <span class="thought-date">${esc(fmtShortDate(t.date))}</span>
                <span class="thought-kind" data-tip="${esc(k.hint)}">${k.letter}</span>
                <span class="thought-text">${esc(t.text)}</span>
              </span>`;
    }).join('');
    t0.innerHTML = `<span class="summary-label">Мысли за период (${thinks.length}):</span><div class="thought-rows">${lines}</div>`;
    container.appendChild(t0);
  }

  const supps = supplementStats(recs);
  const b1 = document.createElement('div');
  b1.className = 'summary-block';
  if (supps.length) {
    const max = supps[0].count, min = supps[supps.length - 1].count;
    const chips = supps.map((s) => {
      const c = countColor(s.count, min, max);
      return `<span class="supp-stat" style="border-color:${c};color:${c}">${esc(s.name)} <b>${s.count}</b></span>`;
    }).join(' ');
    b1.innerHTML = `<span class="summary-label">Добавки за период:</span><div class="supp-stats">${chips}</div>`;
  } else {
    b1.innerHTML = `<span class="summary-label">Добавки за период:</span> <span class="em">—</span>`;
  }
  container.appendChild(b1);

  const sleep = avgSleep(recs);
  const absAvg = avgN(recs.map(absVal));      // средний счётчик по дням — как в графике и недельных полосках
  const steps = avgSteps(recs);
  const mood = avgMood(recs);
  const stat = (label, val) => `<span class="summary-label">${label}</span> <b>${val}</b>`;
  const moodStat = mood == null
    ? stat('Эмоции в среднем:', '—')
    : `<span class="summary-label">Эмоции в среднем:</span> <b style="color:${moodColorAvg(mood)}">${mood.toFixed(1)}</b>`;
  const b2 = document.createElement('div');
  b2.className = 'summary-block summary-averages';
  b2.innerHTML = [
    stat('Сон в среднем:', sleep == null ? '—' : sleep.toFixed(1)),
    moodStat,
    stat('Воздержание в среднем:', absAvg == null ? '—' : absAvg.toFixed(1)),
    stat('Шаги в среднем:', steps == null ? '—' : fmtNum(steps)),
  ].join('<span class="sep">·</span>');
  container.appendChild(b2);
}

function badgeProd(v) {
  const b = document.createElement('span');
  b.className = 'badge';
  if (v === 'S') {                              // ранг S — сияющий бейдж (стиль в CSS)
    b.classList.add('prod-s');
    b.textContent = 'S';
  } else {
    b.style.background = prodColor(v);
    b.textContent = v;
  }
  return b;
}
function badgeAvg(v) {
  const b = document.createElement('span');
  b.className = 'badge avg';
  b.style.background = prodColorAvg(v);
  b.textContent = v == null ? '—' : v.toFixed(1);
  return b;
}

/* строка одного дня (используется в «днях» и вложенно в неделях/месяцах) */
function renderDayRow(r) {
  const row = document.createElement('div');
  row.className = 'row';

  const head = document.createElement('div');
  head.className = 'row-head';
  head.innerHTML = `<span class="caret">▶</span><span class="row-title">${esc(fmtDate(r.date))}</span>`;
  const achCount = Array.isArray(r.values.achievements)
    ? r.values.achievements.filter((t) => String(t).trim() !== '').length : 0;
  if (achCount) {
    const s = document.createElement('span');
    s.className = 'row-ach';
    s.dataset.tip = `Достижений: ${achCount}`;
    s.textContent = `★ ${achCount}`;
    head.appendChild(s);
  }
  // пометка числа мыслей за день; цвет — по преобладающему виду (И/М/К)
  const thoughts = thoughtsOf(r);
  if (thoughts.length) {
    const counts = { i: 0, m: 0, k: 0 };
    for (const t of thoughts) counts[THOUGHT_KINDS[t.kind] ? t.kind : 'm']++;
    const kind = counts.i >= counts.m && counts.i >= counts.k ? 'i' : counts.m >= counts.k ? 'm' : 'k';
    const s = document.createElement('span');
    s.className = 'row-thoughts kind-' + kind;
    s.dataset.tip = `Мыслей: ${thoughts.length} (И ${counts.i} · М ${counts.m} · К ${counts.k})`;
    s.textContent = `✎ ${thoughts.length}`;
    head.appendChild(s);
  }
  if (r.values.mood != null) {
    const dot = document.createElement('span');
    dot.className = 'mood-dot';
    dot.dataset.tip = `Эмоциональная оценка: ${r.values.mood}`;
    dot.style.background = moodColor(r.values.mood);
    dot.style.boxShadow = `0 0 10px ${moodColor(r.values.mood)}`;
    head.appendChild(dot);
  }
  head.appendChild(badgeProd(r.values.productivity));
  head.addEventListener('click', () => {
    row.classList.toggle('open');
    if (row.classList.contains('open')) collapseTemplate(true); // открыли день — поджать шаблон
  });
  row.appendChild(head);

  const bodyEl = document.createElement('div');
  bodyEl.className = 'row-body';
  bodyEl.appendChild(renderDayDetail(r));
  row.appendChild(bodyEl);
  return row;
}

function renderDayDetail(r) {
  const grid = document.createElement('div');
  grid.className = 'detail-grid';
  const map = allFields();
  for (const id of orderedFieldIds()) {
    const f = map[id];
    const item = document.createElement('div');
    item.className = 'detail-item';
    // многострочный текст и списки занимают всю ширину строки — под названием пункта
    if (f.type === 'text' || f.type === 'list' || f.type === 'thoughts') item.classList.add('stacked');
    item.innerHTML = `<span class="k">${esc(f.name)}</span><span class="v">${formatValue(f, r.values[id])}</span>`;
    grid.appendChild(item);
  }
  const actions = document.createElement('div');
  actions.className = 'detail-actions';
  const edit = document.createElement('button');
  edit.className = 'edit-btn';
  edit.textContent = '✎ Редактировать';
  edit.addEventListener('click', (e) => { e.stopPropagation(); editRecord(r); });
  actions.appendChild(edit);
  const del = document.createElement('button');
  del.className = 'del-btn';
  del.textContent = '🗑 Удалить день';
  del.addEventListener('click', async (e) => {
    e.stopPropagation();
    const ok = await confirmDialog(`Удалить запись за ${fmtDate(r.date)}?`);
    if (!ok) return;
    await apiPost({ action: 'delete_record', id: r.id });
    await loadData();
    renderHistory();
  });
  actions.appendChild(del);

  const box = document.createElement('div');
  box.appendChild(grid);
  box.appendChild(actions);
  return box;
}

function formatValue(f, val) {
  if (f.type === 'group') {
    const parts = f.items.map((it) => {
      const v = val ? val[it.id] : null;
      const cls = v === true ? 'yes' : v === false ? 'no' : 'em';
      const mark = v === true ? '✓' : v === false ? '✗' : '—';
      return `<span class="${cls}">${mark} ${esc(it.name)}</span>`;
    });
    return `<span class="supp-line">${parts.join('&nbsp; ')}</span>`;
  }
  if (f.type === 'bool') {
    if (val === true) return '<span class="supp-line"><span class="yes">✓ да</span></span>';
    if (val === false) return '<span class="supp-line"><span class="no">✗ нет</span></span>';
    return '<span class="em">—</span>';
  }
  if (f.type === 'list') {
    const list = Array.isArray(val) ? val.filter((t) => String(t).trim() !== '') : [];
    if (!list.length) return '<span class="em">—</span>';
    return `<span class="ach-view">${list.map((t) => `<span class="ach-chip view"><span class="ach-star">★</span><span class="ach-text">${esc(t)}</span></span>`).join('')}</span>`;
  }
  if (f.type === 'thoughts') {
    const list = Array.isArray(val) ? val.filter((t) => t && String(t.text).trim() !== '') : [];
    if (!list.length) return '<span class="em">—</span>';
    return `<span class="thought-view">${list.map((t) => {
      const kind = THOUGHT_KINDS[t.kind] ? t.kind : 'm';
      const k = THOUGHT_KINDS[kind];
      return `<span class="thought-item view kind-${kind}">
                <span class="thought-kind" data-tip="${esc(k.hint)}">${k.letter}</span>
                <span class="thought-text">${esc(t.text)}</span>
              </span>`;
    }).join('')}</span>`;
  }
  if (val == null || val === '') return '<span class="em">—</span>';
  // текст выводим как есть — переносы строк сохраняются (white-space: pre-wrap в CSS)
  if (f.type === 'text') return `<span class="text-block">${esc(val)}</span>`;
  if (f.id === 'mood') return `<span class="mood-dot" style="background:${moodColor(val)};box-shadow:0 0 10px ${moodColor(val)}"></span><span class="mood-val">${esc(val)}</span>`;
  return esc(val);
}

/* ---------- недели / месяцы ---------- */
function isoWeek(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = (date.getUTCDay() + 6) % 7;          // пн=0
  date.setUTCDate(date.getUTCDate() - day + 3);    // четверг этой недели
  const firstTh = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const ftDay = (firstTh.getUTCDay() + 6) % 7;
  firstTh.setUTCDate(firstTh.getUTCDate() - ftDay + 3);
  const week = 1 + Math.round((date - firstTh) / (7 * 86400000));
  return { year: date.getUTCFullYear(), week };
}
function weekKey(iso) { const w = isoWeek(iso); return `${w.year}-W${String(w.week).padStart(2, '0')}`; }
function weekRange(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const day = (date.getDay() + 6) % 7;
  const mon = new Date(date); mon.setDate(date.getDate() - day);
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
  return `${mon.getDate()} ${MONTHS[mon.getMonth()]} – ${sun.getDate()} ${MONTHS[sun.getMonth()]}`;
}

function groupBy(recs, keyFn) {
  const m = new Map();
  for (const r of recs) {
    const k = keyFn(r.date);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  }
  return m;
}

function makeGroupRow(title, sub, recs, expand) {
  const row = document.createElement('div');
  row.className = 'row';
  const head = document.createElement('div');
  head.className = 'row-head';
  head.innerHTML = `<span class="caret">▶</span>
                    <span class="row-title">${esc(title)}</span>
                    <span class="row-sub">${esc(sub)}</span>`;
  const avg = avgProd(recs);
  head.appendChild(badgeAvg(avg));
  row.appendChild(head);

  // сводка периода — видна сразу, без разворачивания
  const summary = document.createElement('div');
  summary.className = 'period-summary';
  renderPeriodSummary(summary, recs);
  row.appendChild(summary);

  const bodyEl = document.createElement('div');
  bodyEl.className = 'row-body';
  const nested = document.createElement('div');
  nested.className = 'nested';
  bodyEl.appendChild(nested);
  row.appendChild(bodyEl);

  let built = false;
  head.addEventListener('click', () => {
    row.classList.toggle('open');
    if (!built && row.classList.contains('open')) { expand(nested); built = true; }
  });
  return row;
}

function renderWeeks(body, recs) {
  const weeks = groupBy(recs, weekKey);
  const keys = [...weeks.keys()].sort().reverse();
  for (const k of keys) {
    const list = weeks.get(k).slice().sort((a, b) => b.date.localeCompare(a.date));
    const w = k.split('-W');
    const title = weekRange(list[0].date);                      // диапазон дней — слева
    const sub = `Неделя ${Number(w[1])}, ${w[0]} · дней: ${list.length}`;
    body.appendChild(makeGroupRow(title, sub, list, (nested) => {
      list.forEach((r) => nested.appendChild(renderDayRow(r)));
    }));
  }
}

function renderMonths(body, recs) {
  const months = groupBy(recs, (iso) => iso.slice(0, 7));   // YYYY-MM
  const keys = [...months.keys()].sort().reverse();
  for (const k of keys) {
    const list = months.get(k).slice().sort((a, b) => b.date.localeCompare(a.date));
    const [y, m] = k.split('-').map(Number);
    const sub = `дней: ${list.length}`;
    body.appendChild(makeGroupRow(`${MONTHS_FULL[m - 1]} ${y}`, sub, list, (nested) => {
      // месяц -> недели -> дни
      const weeks = groupBy(list, weekKey);
      const wkeys = [...weeks.keys()].sort().reverse();
      for (const wk of wkeys) {
        const wlist = weeks.get(wk).slice().sort((a, b) => b.date.localeCompare(a.date));
        const w = wk.split('-W');
        const wtitle = weekRange(wlist[0].date);                 // диапазон дней — слева
        const wsub = `Неделя ${Number(w[1])} · дней: ${wlist.length}`;
        nested.appendChild(makeGroupRow(wtitle, wsub, wlist, (n2) => {
          wlist.forEach((r) => n2.appendChild(renderDayRow(r)));
        }));
      }
    }));
  }
}

/* ---------- сворачивание шаблона ---------- */
function collapseTemplate(collapse) {
  const t = $('#template');
  t.classList.toggle('collapsed', collapse);
  $('#toggleTemplate').textContent = collapse ? 'раскрыть' : 'свернуть';
}
function setupTemplateToggle() {
  $('#toggleTemplate').addEventListener('click', (e) => {
    e.stopPropagation();
    collapseTemplate(!$('#template').classList.contains('collapsed'));
  });
  $('#templateHead').addEventListener('click', () => {
    if ($('#template').classList.contains('collapsed')) collapseTemplate(false);
  });
}

/* ---------- модальное подтверждение ---------- */
let modalResolve = null;
function confirmDialog(text) {
  $('#modalText').textContent = text;
  $('#modal').classList.remove('hidden');
  return new Promise((res) => { modalResolve = res; });
}
function setupModal() {
  $('#modalOk').addEventListener('click', () => { $('#modal').classList.add('hidden'); modalResolve && modalResolve(true); });
  $('#modalCancel').addEventListener('click', () => { $('#modal').classList.add('hidden'); modalResolve && modalResolve(false); });
  $('#modal').addEventListener('click', (e) => {
    if (e.target === $('#modal')) { $('#modal').classList.add('hidden'); modalResolve && modalResolve(false); }
  });
  /* Esc закрывает подтверждение как «Отмена» */
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) {
      e.preventDefault();
      $('#modal').classList.add('hidden');
      modalResolve && modalResolve(false);
    }
  });
}

/* ================= АНАЛИЗ ЗА 3 МЕСЯЦА =================
 * Отчёт по сохранённым дням за последние 90 дней.
 * Связи считаются как корреляции Пирсона на личных данных: они показывают
 * совпадение, а не причину, и на 30–90 днях вклад случайности заметный —
 * поэтому рядом с каждой связью стоят n (дней) и p (шанс, что это случайность).
 */

const DEFAULT_ANALYSIS_DAYS = 90;

/* какой показатель раскрыт в детальном графике (null — график скрыт) */
let analysisDetailKey = null;

/* окно анализа настраивается в панели и хранится в config.analysisDays */
function analysisDays() {
  const v = Number(state.config && state.config.analysisDays);
  return v >= 7 && v <= 3650 ? Math.round(v) : DEFAULT_ANALYSIS_DAYS;
}

/* режим окна: 'days' — последние N дней; 'custom' — с выбранной даты по последнюю запись */
function analysisMode() {
  const from = String((state.config && state.config.analysisFrom) || '');
  return state.config && state.config.analysisMode === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(from)
    ? 'custom' : 'days';
}
function lastRecordISO() {
  let max = '';
  for (const r of state.records) if (r.date > max) max = r.date;
  return max || todayLocal();
}
function firstRecordISO() {
  let min = '';
  for (const r of state.records) if (!min || r.date < min) min = r.date;
  return min;
}
/* дата с годом, без дня недели: «17 дек 2016» */
function fmtDateYear(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

function isoShift(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* сдвиги дней: +1 значит смотреть результат на следующий день после условия/приёма */
function clampShift(v) {
  const n = Math.round(Number(v) || 0);
  return Math.max(-7, Math.min(7, n));
}
function factorShift(name) {
  return clampShift(state.config.factorShifts && state.config.factorShifts[name]);
}
function suppShift(id) {
  return clampShift(state.config.suppShifts && state.config.suppShifts[id]);
}
function shiftISO(iso, days) {
  if (!days) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}
/* границы окна: от (дата начала) до (сегодня или последней записи) + длина в днях */
function analysisBounds() {
  if (analysisMode() === 'custom') {
    const from = state.config.analysisFrom;
    const to = lastRecordISO();
    const a = Date.parse(from + 'T00:00:00'), b = Date.parse(to + 'T00:00:00');
    const days = Math.max(1, Math.round((b - a) / 86400000) + 1);
    return { from, to, days, custom: true };
  }
  return { from: isoShift(-(analysisDays() - 1)), to: todayLocal(), days: analysisDays(), custom: false };
}
function analysisRecords() {
  const b = analysisBounds();
  return state.records.filter((r) => r.date >= b.from && r.date <= b.to).sort((a, b2) => a.date.localeCompare(b2.date));
}

/* --- значения дня в едином виде (S = 12 у продуктивности, 6 у сна) --- */
function prodVal(r) { const v = r.values.productivity; return v === 'S' ? 12 : (typeof v === 'number' ? v : null); }
function sleepVal(r) { const v = r.values.sleep; return v === 'S' ? 6 : (typeof v === 'number' ? v : null); }
function moodVal(r) { const v = r.values.mood; return typeof v === 'number' ? v : null; }
function stepsVal(r) { const v = r.values.steps; return typeof v === 'number' ? v : null; }
function absVal(r) { const v = r.values.abstinence; return typeof v === 'number' ? v : null; }
function thoughtsOf(r) {
  const list = r.values.thoughts;
  return Array.isArray(list) ? list.filter((t) => t && String(t.text).trim() !== '') : [];
}

function avgN(list) {
  const a = list.filter((v) => v != null);
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
}

/* корреляция Пирсона: r в [-1..1], n — сколько пар значений */
function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return { r: null, n };
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
  }
  if (!sxx || !syy) return { r: null, n };
  return { r: sxy / Math.sqrt(sxx * syy), n };
}
function erf(x) {
  const sign = x < 0 ? -1 : 1;
  x = Math.abs(x);
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741,
        a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  const t = 1 / (1 + p * x);
  const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return sign * y;
}
/* p для корреляции: z-преобразование Фишера + нормальное приближение */
function corrP(r, n) {
  if (r == null || n < 4) return null;
  const rr = Math.max(-0.9999, Math.min(0.9999, r));
  const z = 0.5 * Math.log((1 + rr) / (1 - rr)) * Math.sqrt(Math.max(1, n - 3));
  const cdf = 0.5 * (1 + erf(Math.abs(z) / Math.SQRT2));
  return Math.max(0, Math.min(1, 2 * (1 - cdf)));
}

/* словесная трактовка корреляции — общая для всех таблиц */
function corrVerdict(r, n, p) {
  if (r == null || n < 6) return { text: 'мало данных', cls: 'weak' };
  const a = Math.abs(r);
  if (a < 0.15) return { text: 'связи не видно', cls: 'weak' };
  const strength = a >= 0.5 ? 'сильная' : a >= 0.3 ? 'заметная' : 'слабая';
  return { text: `${strength} ${r > 0 ? 'положительная' : 'обратная'}`, cls: a >= 0.3 && p != null && p < 0.15 ? 'strong' : 'mid' };
}
function fmtR(r) { return r == null ? '—' : (r > 0 ? '+' : '−') + Math.abs(r).toFixed(2); }
function fmtP(p) { return p == null ? '—' : p < 0.001 ? '<0.001' : p.toFixed(3); }
/* p с подсветкой надёжности: обычный < 0.05, янтарный 0.05–0.15, красный ≥ 0.15 */
function pBadge(p) {
  const cls = p == null ? 'weak' : p < 0.05 ? 'good' : p < 0.15 ? 'warn' : 'bad';
  return `<span class="an-p ${cls}">${fmtP(p)}</span>`;
}

/* разбивка по условиям: сколько дней, средняя продуктивность и эмоции.
 * shift — сдвиг дня результата относительно дня условия (0 — день в день) */
function condRows(recs, keyFn, order, shift, byDate) {
  const map = new Map();
  for (const r of recs) {
    const k = keyFn(r);
    if (k == null) continue;
    const r2 = shift ? (byDate && byDate.get(shiftISO(r.date, shift))) : r;
    if (!r2) continue;
    if (!map.has(k)) map.set(k, { label: k, n: 0, P: [], M: [] });
    const g = map.get(k);
    g.n++;
    const p = prodVal(r2), m = moodVal(r2);
    if (p != null) g.P.push(p);
    if (m != null) g.M.push(m);
  }
  const idx = (l) => { const i = order.indexOf(l); return i < 0 ? 999 : i; };
  return [...map.values()]
    .sort((a, b) => idx(a.label) - idx(b.label))
    .map((g) => ({ label: g.label, n: g.n, prod: avgN(g.P), mood: avgN(g.M) }));
}
/* самая сильная разница между группами (не меньше 0.4 балла, в каждой группе >= 3 дней) */
function contrast(rows, field) {
  const ok = rows.filter((r) => r[field] != null && r.n >= 3);
  if (ok.length < 2) return null;
  const sorted = ok.slice().sort((a, b) => a[field] - b[field]);
  const worst = sorted[0], best = sorted[sorted.length - 1];
  const delta = best[field] - worst[field];
  if (delta < 0.4) return null;
  return { best, worst, delta };
}

function sleepBucket(r) {
  const v = sleepVal(r);
  if (v == null) return null;
  if (v <= 2) return '1–2';
  if (v < 4) return '3';
  if (v < 5) return '4';
  return '5+';
}
function sugarVal(r) { const v = r.values.sugar; return typeof v === 'number' ? v : null; }
function thoughtBucket(r) {
  const n = thoughtsOf(r).length;
  if (n === 0) return '0';
  if (n <= 2) return '1–2';
  return '3+';
}
function sugarBucket(r) {
  const v = sugarVal(r);
  if (v == null) return null;
  if (v <= 2) return '1–2';
  if (v < 4) return '3';
  return '4–5';
}
function absBucket(r) {
  const v = absVal(r);
  if (v == null) return null;
  if (v <= 1) return '1 день';
  if (v <= 3) return '2–3 дня';
  if (v <= 7) return '4–7 дней';
  return '8+ дней';
}

/* шаги: три группы, равные по числу дней (а не по «красивым» порогам),
 * границы берутся из фактических значений на стыках */
function stepsBuckets(recs) {
  const rows = recs.map((r) => ({ r, v: stepsVal(r) })).filter((x) => x.v != null);
  if (rows.length < 9) return null;
  rows.sort((a, b) => a.v - b.v);
  const n = rows.length;
  const i1 = Math.round(n / 3), i2 = Math.round((2 * n) / 3);
  const loMax = rows[i1 - 1].v, midMax = rows[i2 - 1].v;
  const order = [`≤ ${fmtNum(loMax)}`, `${fmtNum(loMax)}–${fmtNum(midMax)}`, `≥ ${fmtNum(midMax)}`];
  const byRec = new Map();
  rows.forEach((x, i) => byRec.set(x.r, i < i1 ? order[0] : i < i2 ? order[1] : order[2]));
  return { order, label: (r) => byRec.get(r) || null };
}

/* недельные срезы для графиков и воздержания */
function weekSeries(recs) {
  const map = new Map();
  for (const r of recs) {
    const k = weekKey(r.date);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  }
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, list]) => {
      const absList = list.map(absVal).filter((v) => v != null);
      const achCount = (r) => (Array.isArray(r.values.achievements)
        ? r.values.achievements.filter((t) => String(t).trim() !== '').length : 0);
      return {
        key,
        start: list[0].date,
        range: weekRange(list[0].date),
        n: list.length,
        prod: avgN(list.map(prodVal)),
        mood: avgN(list.map(moodVal)),
        sugar: avgN(list.map(sugarVal)),
        sleep: avgN(list.map(sleepVal)),
        steps: avgN(list.map(stepsVal)),
        abst: avgN(absList),
        absMax: absList.length ? Math.max(...absList) : null,
        thoughts: list.reduce((s, r) => s + thoughtsOf(r).length, 0),
        ach: list.reduce((s, r) => s + achCount(r), 0),
      };
    });
}

/* «было → стало»: средняя второй половины окна минус средняя первой */
function trendDelta(recs, get) {
  const h = halfAverages(recs, get);
  if (h.first == null || h.second == null) return null;
  return h.second - h.first;
}

/* половины периода записей: делим по медианной дате, чтобы в режиме «всё»
 * и при редких записях обе половины были заполнены */
function splitHalves(recs) {
  if (!recs.length) return [[], []];
  const dates = recs.map((r) => r.date).sort();
  const mid = dates[Math.floor(dates.length / 2)];
  return [recs.filter((r) => r.date < mid), recs.filter((r) => r.date >= mid)];
}

/* средние по половинам периода записей (то же деление, что у ▲▼ в карточках) */
function halfAverages(recs, get) {
  const [half, now] = splitHalves(recs);
  const first = avgN(half.map(get)), second = avgN(now.map(get));
  if (first == null || second == null) return { first: null, second: null };
  if (half.filter((r) => get(r) != null).length < 3 || now.filter((r) => get(r) != null).length < 3) {
    return { first: null, second: null };
  }
  return { first, second };
}
/* средние счётчиков (мыслей/достижений) в день по половинам периода */
function countHalves(recs, fn) {
  const [a, b] = splitHalves(recs);
  const rate = (list) => (list.length ? list.reduce((s, r) => s + fn(r), 0) / list.length : null);
  return { first: rate(a), second: rate(b) };
}

/* добавки: дни приёма, сдвиг дня результата, разница с днями без приёма и связь с продуктивностью.
 * Сдвиг берётся из config.suppShifts[id]: +1 — смотреть результат на следующий день после приёма.
 * Тумблер config.suppEmptyAsNo[id]: если включён, дни без отметки (пустые, скрытые, без ключа)
 * считаются как «не принимал»; если выключен — в расчёт идут только явные ✓ и ✗.
 * Скрытые добавки тоже попадают в анализ, если в окне есть хотя бы один день с ✓. */
function suppStats(recs, byDate) {
  const hiddenSet = new Set(state.config.suppHidden || []);
  const items = allFields().supplements.items.map((it) => ({ id: it.id, name: it.name, hidden: false }));
  for (const id of hiddenSet) {
    if (!items.some((x) => x.id === id)) items.push({ id, name: suppItemName(id), hidden: true });
  }
  const out = [];
  for (const it of items) {
    const shift = suppShift(it.id);
    const emptyAsNo = Boolean(state.config.suppEmptyAsNo && state.config.suppEmptyAsNo[it.id]);
    const yes = [], no = [], xs = [], ys = [];
    for (const r of recs) {
      const supp = r.values.supplements;
      const v = supp && typeof supp === 'object' ? supp[it.id] : undefined;
      const isYes = v === true;
      const isNo = v === false || (emptyAsNo && v !== true);
      if (!isYes && !isNo) continue;
      const r2 = shift ? byDate.get(shiftISO(r.date, shift)) : r;
      if (!r2) continue;                       // дня-результата нет в окне
      if (isYes) {
        yes.push(r2);
        const y = prodVal(r2);
        if (y != null) { xs.push(1); ys.push(y); }
      } else {
        no.push(r2);
        const y = prodVal(r2);
        if (y != null) { xs.push(0); ys.push(y); }
      }
    }
    if (!yes.length) continue;                 // показываем только добавки с хотя бы одним днём приёма
    const rel = (get) => {
      const a = avgN(yes.map(get)), b = avgN(no.map(get));
      if (a == null || b == null) return null;
      if (yes.filter((r) => get(r) != null).length < 3 || no.filter((r) => get(r) != null).length < 3) return null;
      return a - b;
    };
    const { r, n } = pearson(xs, ys);
    out.push({
      id: it.id, name: it.name, hidden: it.hidden, shift, emptyAsNo,
      yes: yes.length, no: no.length,
      prod: rel(prodVal), mood: rel(moodVal), sleep: rel(sleepVal),
      r, n, p: corrP(r, n),
    });
  }
  out.sort((a, b) => Math.abs(b.r || 0) - Math.abs(a.r || 0));   // по силе связи с продуктивностью
  return out;
}

/* --- автоподбор сдвига: ищем 0…+7 дней с самой сильной связью;
 * ограничения по выборке, чтобы не поймать случайную корреляцию на 3 днях;
 * при близких значениях (в пределах AUTO_MARGIN) выбираем меньший сдвиг --- */
const AUTO_SHIFT_MAX = 7;
const AUTO_MIN_PAIRS = 15;
const AUTO_MIN_GROUP = 5;
const AUTO_MARGIN = 0.03;

function autoBestSuppShift(id, recs, byDate) {
  const cand = [];
  for (let sh = 0; sh <= AUTO_SHIFT_MAX; sh++) {
    const xs = [], ys = [];
    let yesN = 0, noN = 0;
    for (const r of recs) {
      const v = r.values.supplements && r.values.supplements[id];
      if (v !== true && v !== false) continue;
      const r2 = sh ? byDate.get(shiftISO(r.date, sh)) : r;
      if (!r2) continue;
      const y = prodVal(r2);
      if (y == null) continue;
      xs.push(v ? 1 : 0); ys.push(y);
      if (v) yesN++; else noN++;
    }
    if (xs.length < AUTO_MIN_PAIRS || yesN < AUTO_MIN_GROUP || noN < AUTO_MIN_GROUP) continue;
    const { r } = pearson(xs, ys);
    if (r == null) continue;
    cand.push({ shift: sh, score: Math.abs(r) });
  }
  if (!cand.length) return null;
  const top = Math.max(...cand.map((c) => c.score));
  return cand.find((c) => c.score >= top - AUTO_MARGIN - 1e-9).shift;
}

function autoBestFactorShift(name, recs, byDate) {
  const getX = name === 'sleep' ? sleepVal : name === 'steps' ? stepsVal : sugarVal;
  const cand = [];
  for (let sh = 0; sh <= AUTO_SHIFT_MAX; sh++) {
    const xsP = [], ysP = [], xsM = [], ysM = [];
    for (const r of recs) {
      const x = getX(r);
      if (x == null) continue;
      const r2 = sh ? byDate.get(shiftISO(r.date, sh)) : r;
      if (!r2) continue;
      const p = prodVal(r2), m = moodVal(r2);
      if (p != null) { xsP.push(x); ysP.push(p); }
      if (m != null) { xsM.push(x); ysM.push(m); }
    }
    if (xsP.length < AUTO_MIN_PAIRS && xsM.length < AUTO_MIN_PAIRS) continue;
    let score = 0, parts = 0;
    if (xsP.length >= AUTO_MIN_PAIRS) {
      const { r } = pearson(xsP, ysP);
      if (r != null) { score += Math.abs(r); parts++; }
    }
    if (xsM.length >= AUTO_MIN_PAIRS) {
      const { r } = pearson(xsM, ysM);
      if (r != null) { score += Math.abs(r); parts++; }
    }
    if (!parts) continue;
    cand.push({ shift: sh, score: score / parts });
  }
  if (!cand.length) return null;
  const top = Math.max(...cand.map((c) => c.score));
  return cand.find((c) => c.score >= top - AUTO_MARGIN - 1e-9).shift;
}

/* ---------- куски разметки отчёта ---------- */
function anBlock(title, inner, note) {
  return `<section class="an-block">
    ${title ? `<h3 class="an-h">${esc(title)}</h3>` : ''}
    ${inner}
    ${note ? `<p class="an-note">${note}</p>` : ''}
  </section>`;
}

function anCardHtml(label, value, opts) {
  const o = opts || {};
  let delta = '';
  const up = o.delta > 0;
  const txt = o.deltaFmt ? o.deltaFmt(Math.abs(o.delta)) : Math.abs(o.delta).toFixed(1);
  if (o.delta != null && Math.abs(o.delta) >= 0.05 && txt !== '0' && txt !== '0.0') {
    const fv = o.deltaFmt || ((x) => x.toFixed(1));
    const halvesTitle = o.halves && o.halves.first != null && o.halves.second != null
      ? ` data-tip="первая половина: ${fv(o.halves.first)} · вторая: ${fv(o.halves.second)}"` : '';
    delta = `<span class="an-delta${o.neutral ? ' neutral' : up ? ' up' : ' down'}"${halvesTitle}>${up ? '▲' : '▼'} ${txt}</span>`;
  }
  const clickable = Boolean(o.key);
  const active = clickable && analysisDetailKey === o.key;
  return `<div class="an-card${clickable ? ' clickable' : ''}${active ? ' active' : ''}"${clickable ? ` data-metric="${o.key}" data-tip="Нажмите, чтобы открыть график"` : ''}>
    <span class="an-k">${esc(label)}</span>
    <span class="an-line">
      <span class="an-v" style="color:${o.color || 'var(--text)'}">${esc(String(value))}</span>
      ${delta}
    </span>
    ${o.sub ? `<span class="an-sub">${o.sub}</span>` : ''}
  </div>`;
}

/* --- детальный график показателя по неделям (открывается кликом по карточке) ---
 * overlays — какие показатели наложить пунктиром (в их собственной шкале) */
const DETAIL_METRICS = {
  prod:     { label: 'Продуктивность',       series: (w) => w.prod,     get: prodVal,  type: 'line', min: 1, max: 12, color: '#b06bff', dec: 1, overlays: [] },
  mood:     { label: 'Эмоции',               series: (w) => w.mood,     get: moodVal,  type: 'line', min: 1, max: 5,  color: '#ff4fa3', dec: 1, overlays: [] },
  sugar:    { label: 'Ограничение сладкого', series: (w) => w.sugar,    get: sugarVal, type: 'line', min: 1, max: 5,  color: '#5ab8ff', dec: 1, overlays: ['prod', 'mood'] },
  sleep:    { label: 'Сон',                  series: (w) => w.sleep,    get: sleepVal, type: 'line', min: 1, max: 6,  color: '#7cb8ff', dec: 1, overlays: ['prod'] },
  steps:    { label: 'Шаги',                 series: (w) => w.steps,    get: stepsVal, type: 'line', min: 0, max: 0,  color: '#79e6b0', dec: 0, overlays: ['prod', 'mood'] },
  abst:     { label: 'Воздержание',          series: (w) => w.abst,     get: absVal,   type: 'line', min: 0, max: 0,  color: '#c9a7ff', dec: 1, overlays: ['prod', 'mood'] },
  thoughts: { label: 'Мысли',                series: (w) => w.thoughts, get: null,     type: 'bar',  min: 0, max: 0,  color: '#a98bff', dec: 0, overlays: [] },
  ach:      { label: 'Достижения',           series: (w) => w.ach,      get: null,     type: 'bar',  min: 0, max: 0,  color: '#facc15', dec: 0, overlays: [] },
};

/* большой график: сетка, подписи осей, заливка/столбики, подсказки на точках */
function anDetailChart(weeks, m, halves) {
  const vals = weeks.map(m.series);
  const present = vals.filter((v) => v != null);
  if (present.length < 2) return '<p class="an-note">Для графика нужно минимум две недели с данными.</p>';

  const W = 560, H = 250;
  const pad = { l: 44, r: 14, t: 14, b: 30 };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const n = weeks.length;

  const lo = m.min;
  const hi = m.max > 0 ? Math.max(m.max, ...present) : Math.ceil(Math.max(...present) * 1.08) || 1;
  const y = (v) => pad.t + ih - ((v - lo) / ((hi - lo) || 1)) * ih;
  const fmtV = (v) => (m.dec === 0 ? fmtNum(Math.round(v)) : v.toFixed(m.dec));
  const base = y(lo);

  let svg = '';
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const v = lo + ((hi - lo) * i) / ticks;
    const yy = y(v);
    svg += `<line x1="${pad.l}" y1="${yy.toFixed(1)}" x2="${W - pad.r}" y2="${yy.toFixed(1)}" stroke="rgba(139,92,246,.16)"/>`;
    svg += `<text class="an-chart-tick" x="${pad.l - 8}" y="${(yy + 3.5).toFixed(1)}" text-anchor="end">${esc(fmtV(v))}</text>`;
  }
  const stepX = Math.max(1, Math.ceil(n / 6));
  for (let i = 0; i < n; i += stepX) {
    const x = m.type === 'bar'
      ? pad.l + (iw / n) * (i + 0.5)
      : pad.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
    const anchor = x > W - 40 ? 'end' : 'middle';   // чтобы крайняя подпись не обрезалась
    svg += `<text class="an-chart-tick" x="${x.toFixed(1)}" y="${H - 9}" text-anchor="${anchor}">${esc(fmtShortDate(weeks[i].start))}</text>`;
  }

  if (m.type === 'bar') {
    const bw = Math.max(3, (iw / n) * 0.6);
    vals.forEach((v, i) => {
      if (v == null) return;
      const cx = pad.l + (iw / n) * (i + 0.5);
      const top = y(v);
      const h = Math.max(1, base - top);
      svg += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${m.color}" opacity=".82" data-tip="${esc(weeks[i].range)}: ${esc(fmtV(v))}"></rect>`;
    });
  } else {
    const xOf = (i) => pad.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
    let seg = [];
    const flush = () => {
      if (!seg.length) return;
      if (seg.length > 1) {
        const pts = seg.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
        const area = `M${seg[0].x.toFixed(1)},${base.toFixed(1)} L${seg.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L')} L${seg[seg.length - 1].x.toFixed(1)},${base.toFixed(1)} Z`;
        svg += `<path d="${area}" fill="${m.color}" opacity=".1"/>`;
        svg += `<polyline points="${pts}" fill="none" stroke="${m.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
      }
      seg.forEach((p) => {
        svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" fill="${m.color}" data-tip="${esc(p.title)}: ${esc(p.txt)}"></circle>`;
      });
      seg = [];
    };
    vals.forEach((v, i) => {
      if (v == null) { flush(); return; }
      seg.push({ x: xOf(i), y: y(v), title: weeks[i].range, txt: fmtV(v) });
    });
    flush();
  }

  /* наложенные показатели: пунктир в их собственной шкале */
  let legend = `<span class="an-lg" style="color:${m.color}">— ${esc(m.label)}</span>`;
  if (m.type === 'line' && Array.isArray(m.overlays) && m.overlays.length) {
    const xOfO = (i) => pad.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
    for (const ok of m.overlays) {
      const ov = DETAIL_METRICS[ok];
      if (!ov) continue;
      const ovals = weeks.map(ov.series);
      const op = ovals.filter((v) => v != null);
      if (op.length < 2) continue;
      const olo = ov.min;
      const ohi = ov.max > 0 ? Math.max(ov.max, ...op) : Math.ceil(Math.max(...op) * 1.08) || 1;
      const oy = (v) => pad.t + ih - ((v - olo) / ((ohi - olo) || 1)) * ih;
      const ofmt = (v) => (ov.dec === 0 ? fmtNum(Math.round(v)) : v.toFixed(ov.dec));
      let oseg = [];
      const oflush = () => {
        if (oseg.length > 1) {
          svg += `<polyline points="${oseg.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" fill="none" stroke="${ov.color}" stroke-width="1.8" stroke-dasharray="5 4" stroke-linejoin="round" stroke-linecap="round" opacity=".9"/>`;
        }
        oseg.forEach((p) => {
          svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.4" fill="${ov.color}" opacity=".9" data-tip="${esc(p.title)}: ${esc(p.txt)}"></circle>`;
        });
        oseg = [];
      };
      ovals.forEach((v, i) => {
        if (v == null) { oflush(); return; }
        oseg.push({ x: xOfO(i), y: oy(v), title: weeks[i].range, txt: `${ov.label}: ${ofmt(v)}` });
      });
      oflush();
      legend += `<span class="an-lg" style="color:${ov.color}">- - ${esc(ov.label)} <i>(своя шкала)</i></span>`;
    }
  }

  const avg = avgN(vals);
  const maxV = Math.max(...present), minV = Math.min(...present);
  const maxWeek = weeks[vals.indexOf(maxV)], minWeek = weeks[vals.indexOf(minV)];
  const halvesTxt = halves && halves.first != null && halves.second != null && m.type === 'line'
    ? ` (первая половина ${fmtV(halves.first)} → вторая ${fmtV(halves.second)})` : '';
  const statLine = m.type === 'bar'
    ? `Всего за период: <b>${fmtNum(present.reduce((a, b) => a + b, 0))}</b> · в среднем за неделю: <b>${avg.toFixed(1)}</b> · пик: <b>${fmtV(maxV)}</b> (${esc(maxWeek.range)})`
    : `Среднее по неделям: <b>${fmtV(avg)}</b>${halvesTxt} · максимум: <b>${fmtV(maxV)}</b> (${esc(maxWeek.range)}) · минимум: <b>${fmtV(minV)}</b> (${esc(minWeek.range)})`;
  const overlayNote = (m.type === 'line' && Array.isArray(m.overlays) && m.overlays.length)
    ? ' Пунктир — наложенные показатели в своей шкале, значение — в подсказке на точке.' : '';

  return `<div class="an-legend">${legend}</div>
    <div class="an-chart-wrap">
      <svg class="an-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="График: ${esc(m.label)} по неделям">
        ${svg}
      </svg>
    </div>
    <p class="an-note">${statLine}. Точка — неделя; наведите, чтобы увидеть значение.${overlayNote}</p>`;
}

/* ---------- сборка отчёта ---------- */
function buildAnalysis() {
  const recs = analysisRecords();
  const bounds = analysisBounds();
  const days = bounds.days;
  if (!recs.length) {
    const msg = bounds.custom
      ? (bounds.from > bounds.to
        ? `Дата начала (${esc(fmtDateYear(bounds.from))}) позже последней записи (${esc(fmtDateYear(bounds.to))}). Выберите дату не позже неё.`
        : `В выбранном интервале (${esc(fmtDateYear(bounds.from))} — ${esc(fmtDateYear(bounds.to))}) нет записей. Поменяйте дату начала или выберите готовое окно.`)
      : `За последние ${days} дней нет сохранённых дней (с ${esc(fmtDate(bounds.from))}). Как только наберётся 2–3 недели записей, отчёт станет осмысленным.`;
    return anBlock('', `<p class="an-note">${msg}</p>`);
  }

  /* ----- карточки показателей ----- */
  const metrics = [
    { key: 'prod',  label: 'Продуктивность', get: prodVal,  fmt: (v) => v.toFixed(1), color: (v) => prodColorAvg(v) },
    { key: 'mood',  label: 'Эмоции',         get: moodVal,  fmt: (v) => v.toFixed(1), color: (v) => moodColorAvg(v) },
    { key: 'sugar', label: 'Ограничение сладкого', get: sugarVal, fmt: (v) => v.toFixed(1), color: (v) => sugarColorAvg(v) },
    { key: 'sleep', label: 'Сон',            get: sleepVal, fmt: (v) => v.toFixed(1), color: () => '#7cb8ff' },
    { key: 'steps', label: 'Шаги',           get: stepsVal, fmt: (v) => fmtNum(Math.round(v)), color: () => '#79e6b0' },
  ];
  const cards = metrics.map((m) => {
    const vals = recs.map(m.get).filter((v) => v != null);
    const overall = avgN(vals);
    const halves = halfAverages(recs, m.get);
    const value = halves.second != null ? halves.second : overall;   // крупное число — 2-я половина
    const d = halves.first == null || halves.second == null ? null : halves.second - halves.first;
    return anCardHtml(m.label, value == null ? '—' : m.fmt(value), {
      key: m.key,
      color: value == null ? '#666' : m.color(value),
      delta: d,
      halves,
      deltaFmt: m.key === 'steps' ? (x) => fmtNum(Math.round(x)) : (x) => x.toFixed(1),
      sub: '2-я половина',
    });
  });

  /* воздержание: в карточке — тот же средний счётчик по дням, что в графике и недельных
   * полосках, иначе рядом стояли разные числа (средняя длина серии ≠ средний счётчик) */
  const absVals = recs.map(absVal).filter((v) => v != null);
  const absAvg = avgN(absVals);
  const abs = abstinenceStats(recs);
  const absHalves = halfAverages(recs, absVal);
  const absDelta = absHalves.first == null || absHalves.second == null ? null : absHalves.second - absHalves.first;
  const absValue = absHalves.second != null ? absHalves.second : absAvg;
  cards.push(anCardHtml('Воздержание', absValue == null ? '—' : absValue.toFixed(1), {
    key: 'abst',
    color: '#c9a7ff',
    delta: absDelta,
    halves: absHalves,
    deltaFmt: (x) => x.toFixed(1),
    sub: abs ? `2-я половина · серий: ${abs.series} · максимум: ${Math.max(...absVals)} дн.` : 'нет данных',
  }));

  const thTotal = recs.reduce((s, r) => s + thoughtsOf(r).length, 0);
  const thRate = (r) => thoughtsOf(r).length;
  const thHalves = countHalves(recs, thRate);
  const kinds = { i: 0, m: 0, k: 0 };
  for (const r of recs) for (const t of thoughtsOf(r)) { const k = THOUGHT_KINDS[t.kind] ? t.kind : 'm'; kinds[k]++; }
  const thValue = thHalves.second != null ? thHalves.second : thTotal / recs.length;
  cards.push(anCardHtml('Мысли', thValue.toFixed(1), {
    key: 'thoughts',
    color: '#e7e2f3',
    delta: thHalves.first == null || thHalves.second == null ? null : thHalves.second - thHalves.first,
    halves: thHalves,
    neutral: true,
    deltaFmt: (x) => x.toFixed(1),
    sub: `2-я половина · в день · всего ${thTotal} · И ${kinds.i} · М ${kinds.m} · К ${kinds.k}`,
  }));

  const achFn = (r) => (Array.isArray(r.values.achievements) ? r.values.achievements.filter((t) => String(t).trim() !== '').length : 0);
  const achTotal = recs.reduce((s, r) => s + achFn(r), 0);
  const achHalves = countHalves(recs, achFn);
  const achValue = achHalves.second != null ? achHalves.second : achTotal / recs.length;
  cards.push(anCardHtml('Достижения', achValue.toFixed(1), {
    key: 'ach',
    color: '#facc15',
    delta: achHalves.first == null || achHalves.second == null ? null : achHalves.second - achHalves.first,
    halves: achHalves,
    neutral: true,
    deltaFmt: (x) => x.toFixed(1),
    sub: `2-я половина · в день · всего ${achTotal}`,
  }));

  /* ----- недельные срезы и детальный график (открывается кликом по карточке) ----- */
  const weeks = weekSeries(recs);
  const detailM = analysisDetailKey ? DETAIL_METRICS[analysisDetailKey] : null;
  const detailHalves = detailM && detailM.get ? halfAverages(recs, detailM.get) : null;
  const detailHtml = detailM
    ? anBlock(`${detailM.label} по неделям`, anDetailChart(weeks, detailM, detailHalves), 'Нажмите на ту же карточку, чтобы скрыть график.')
    : '';

  /* ----- взаимосвязи ----- */
  const byDate = new Map(recs.map((r) => [r.date, r]));
  const corrDefs = [
    { a: 'Сон', b: 'Продуктивность', x: sleepVal, y: prodVal, shiftKey: 'sleep' },
    { a: 'Сон', b: 'Эмоции', x: sleepVal, y: moodVal, shiftKey: 'sleep' },
    { a: 'Шаги', b: 'Продуктивность', x: stepsVal, y: prodVal, shiftKey: 'steps' },
    { a: 'Шаги', b: 'Эмоции', x: stepsVal, y: moodVal, shiftKey: 'steps' },
    { a: 'Ограничение сладкого', b: 'Продуктивность', x: sugarVal, y: prodVal, shiftKey: 'sugar' },
    { a: 'Ограничение сладкого', b: 'Эмоции', x: sugarVal, y: moodVal, shiftKey: 'sugar' },
    { a: 'Мысли за день', b: 'Эмоции', x: (r) => thoughtsOf(r).length, y: moodVal },
    { a: 'Мысли за день', b: 'Продуктивность', x: (r) => thoughtsOf(r).length, y: prodVal },
  ];
  const corrRows = corrDefs.map((d) => {
    const xs = [], ys = [];
    const shift = d.shiftKey ? factorShift(d.shiftKey) : 0;
    for (const r of recs) {
      const x = d.x(r);
      if (x == null) continue;
      const r2 = shift ? byDate.get(shiftISO(r.date, shift)) : r;
      if (!r2) continue;
      const y = d.y(r2);
      if (y == null) continue;
      xs.push(x); ys.push(y);
    }
    const { r, n } = pearson(xs, ys);
    const p = corrP(r, n);
    const v = corrVerdict(r, n, p);
    return `<tr>
      <td>${esc(d.a)} → ${esc(d.b)}</td>
      <td class="an-num">${fmtR(r)}</td>
      <td class="an-num">${n}</td>
      <td class="an-num">${pBadge(p)}</td>
      <td class="an-verdict ${v.cls}">${v.text}</td>
    </tr>`;
  }).join('');
  const corrHtml = `<div class="an-scroll"><table class="an-table">
      <thead><tr><th>Связь</th><th>r</th><th>дней</th><th>p</th><th>что видно</th></tr></thead>
      <tbody>${corrRows}</tbody>
    </table></div>
    <p class="an-note">r — сила и направление связи (−1…+1). p — шанс увидеть такую связь случайно: меньше 0.05 — обычно считают надёжной (обычный цвет), 0.05–0.15 — намёк (янтарный), больше 0.15 — ненадёжно (красный). На десятках дней даже заметная связь может быть совпадением. У «Ограничения сладкого» больше балл = меньше сладкого (1 — бесконтрольно … 5 — без сладкого). Воздержание — накопительный счётчик, поэтому оно не в корреляциях, а в разбивке по диапазонам ниже.</p>`;

  /* ----- условия: где продуктивность и эмоции выше/ниже ----- */
  const sleepRows = condRows(recs, sleepBucket, ['1–2', '3', '4', '5+'], factorShift('sleep'), byDate);
  const thRows = condRows(recs, thoughtBucket, ['0', '1–2', '3+']);
  const sugarRows = condRows(recs, sugarBucket, ['1–2', '3', '4–5'], factorShift('sugar'), byDate);
  const absRows = condRows(recs, absBucket, ['1 день', '2–3 дня', '4–7 дней', '8+ дней']);

  const stParts = stepsBuckets(recs);
  const stepsRows = stParts ? condRows(recs, stParts.label, stParts.order, factorShift('steps'), byDate) : null;

  const condTable = (title, rows, shiftKey) => {
    if (!rows || !rows.length) return '';
    const body = rows.map((r) => `<tr>
      <td>${esc(r.label)}</td>
      <td class="an-num">${r.n}</td>
      <td class="an-num" style="color:${r.prod == null ? 'var(--muted)' : prodColorAvg(r.prod)}">${r.prod == null ? '—' : r.prod.toFixed(1)}</td>
      <td class="an-num" style="color:${r.mood == null ? 'var(--muted)' : moodColorAvg(r.mood)}">${r.mood == null ? '—' : r.mood.toFixed(1)}</td>
    </tr>`).join('');
    const shiftCtl = shiftKey
      ? `<span class="an-shift-box">
          <label class="an-shift-label" data-tip="Сдвиг дня результата относительно дня условия: +1 — смотреть продуктивность и эмоции на следующий день">сдвиг
            <input type="number" class="an-shift" data-factor="${shiftKey}" min="-7" max="7" step="1" value="${factorShift(shiftKey)}"> дн</label>
          <button type="button" class="an-auto" data-factor="${shiftKey}" data-tip="Подобрать сдвиг 0…+7: берётся тот, где связь с продуктивностью и эмоциями сильнее всего (нужно ≥ 15 дней на сдвиг; при близких значениях — меньший сдвиг). Это подсказка, а не гарантия: на шуме возможна случайная находка.">авто</button>
        </span>`
      : '';
    return `<div class="an-cond">
      <div class="an-cond-head"><span class="an-sub-h">${esc(title)}</span>${shiftCtl}</div>
      <table class="an-table compact">
        <thead><tr><th>условие</th><th>дней</th><th>продукт.</th><th>эмоции</th></tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>`;
  };
  const condHtml = [condTable('Сон', sleepRows, 'sleep'), condTable('Шаги', stepsRows, 'steps'), condTable('Ограничение сладкого', sugarRows, 'sugar'), condTable('Воздержание', absRows), condTable('Мысли за день', thRows)].filter(Boolean).join('')
    || '<p class="an-note">Пока мало дней с заполненными показателями.</p>';

  /* ----- добавки: дни приёма, сдвиг, разница с днями без приёма, связь с продуктивностью ----- */
  const supps = suppStats(recs, byDate);
  const suppRelCell = (v, label) => {
    if (v == null) return `<span class="an-dl"><i>${label}</i> <b class="weak">—</b></span>`;
    const shown = Number(Math.abs(v).toFixed(2));      // порог сверяем с тем, что видно на экране
    const strong = shown >= 0.2;
    const txt = shown === 0 ? '0.00' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
    return `<span class="an-dl"><i>${label}</i> <b class="${strong ? (v > 0 ? 'up' : 'down') : 'weak'}">${txt}</b></span>`;
  };
  const suppHtml = supps.length
    ? `<div class="an-scroll"><table class="an-table compact an-supp-table">
        <thead><tr><th>Добавка</th><th>дней</th><th>сдвиг</th><th>приём − без</th><th>связь с продукт.</th></tr></thead>
        <tbody>${supps.map((s) => {
          const v = corrVerdict(s.r, s.n, s.p);
          const corrCell = s.r == null || s.n < 6
            ? '<span class="an-verdict weak">мало данных</span>'
            : `r ${fmtR(s.r)} · p ${pBadge(s.p)}<br><span class="an-verdict ${v.cls}">${v.text}</span>`;
          return `<tr class="an-supp-row${s.hidden ? ' is-hidden' : ''}">
            <td class="an-supp-name">${esc(s.name)}${s.hidden ? ' <span class="an-tag" data-tip="Добавка скрыта из формы; участвует в анализе, пока в окне есть дни приёма">скрыта</span>' : ''}</td>
            <td class="an-num">${s.yes} из ${s.yes + s.no}</td>
            <td><div class="an-supp-ctl">
              <span class="an-shift-line"><input type="number" class="an-shift" data-supp="${esc(s.id)}" min="-7" max="7" step="1" value="${s.shift}" data-tip="Сдвиг дня результата: +1 — смотреть продуктивность, эмоции и сон на следующий день после приёма; 0 — день в день"> дн<button type="button" class="an-auto" data-supp="${esc(s.id)}" data-tip="Подобрать сдвиг 0…+7 по сильнейшей корреляции с продуктивностью (нужно ≥ 15 дней и хотя бы по 5 дней с приёмом и без; при близких значениях — меньший сдвиг). Это подсказка, а не гарантия: на шуме возможна случайная находка.">авто</button></span>
              <label class="an-toggle" data-tip-head="пусто = нет" data-tip="— включённый учитывает дни без отметки (пустые и скрытые) как «не принимал»; выключенный — только явные ✓ и ✗." aria-label="пусто = нет — включённый учитывает дни без отметки (пустые и скрытые) как «не принимал»; выключенный — только явные ✓ и ✗">
                <input type="checkbox" class="an-empty-no" data-supp="${esc(s.id)}"${s.emptyAsNo ? ' checked' : ''}>
              </label>
            </div></td>
            <td class="an-deltas">${suppRelCell(s.prod, 'прод.')}${suppRelCell(s.mood, 'эмоции')}${suppRelCell(s.sleep, 'сон')}</td>
            <td class="an-supp-corr">${corrCell}</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>
      <p class="an-note">«дней» — сколько дней приёма из всех дней, попавших в расчёт. «приём − без» — разница средних (дни приёма минус дни без приёма); приглушённое — меньше 0.2 балла, в пределах шума. Сдвиг: +1 — результат смотрится на следующий день после приёма, 0 — день в день. Тумблер «пусто = нет» включает в расчёт дни без отметки (пустые и скрытые) как «не принимал»; по умолчанию выключен — считаются только явные ✓ и ✗. Связь — корреляция приёма с продуктивностью; строки отсортированы по её силе. Скрытые добавки показаны, если в окне есть хотя бы один день приёма.</p>`
    : '<p class="an-note">За период нет добавок с днями приёма.</p>';

  /* ----- рекомендации ----- */
  const tips = [];
  const slP = contrast(sleepRows, 'prod');
  if (slP) tips.push(`<b>Сон и продуктивность.</b> При сне ${esc(slP.best.label)} продуктивность в среднем ${slP.best.prod.toFixed(1)} против ${slP.worst.prod.toFixed(1)} при сне ${esc(slP.worst.label)} (+${slP.delta.toFixed(1)}). ${slP.best.label === '5+' ? 'Выигрыш даёт сон 5 и выше (включая ранг S).' : `Выигрыш даёт сон ${esc(slP.best.label)}.`}`);
  const slM = contrast(sleepRows, 'mood');
  if (slM) tips.push(`<b>Сон и эмоции.</b> При сне ${esc(slM.best.label)} эмоции ${slM.best.mood.toFixed(1)} против ${slM.worst.mood.toFixed(1)} при сне ${esc(slM.worst.label)} (+${slM.delta.toFixed(1)}).`);
  if (stepsRows) {
    const stP = contrast(stepsRows, 'prod');
    if (stP) tips.push(`<b>Шаги.</b> В дни «${esc(stP.best.label)}» продуктивность ${stP.best.prod.toFixed(1)} против ${stP.worst.prod.toFixed(1)} в дни «${esc(stP.worst.label)}» (+${stP.delta.toFixed(1)}). ${stP.best.label.startsWith('≥') ? `То есть полезно не опускаться ниже ${esc(stP.best.label.slice(2))} шагов.` : `То есть полезно держаться в диапазоне ${esc(stP.best.label)} шагов.`}`);
    const stM = contrast(stepsRows, 'mood');
    if (stM) tips.push(`<b>Шаги и эмоции.</b> В дни «${esc(stM.best.label)}» эмоции выше на ${stM.delta.toFixed(1)} (${stM.best.mood.toFixed(1)} против ${stM.worst.mood.toFixed(1)}).`);
  }
  const suP = contrast(sugarRows, 'prod');
  if (suP) {
    const tail = suP.best.label === '4–5'
      ? ' То есть чем меньше сладкого, тем выше продуктивность.'
      : '';
    tips.push(`<b>Сладкое и продуктивность.</b> При оценке «${esc(suP.best.label)}» продуктивность ${suP.best.prod.toFixed(1)} против ${suP.worst.prod.toFixed(1)} при «${esc(suP.worst.label)}» (+${suP.delta.toFixed(1)}).${tail}`);
  }
  const suM = contrast(sugarRows, 'mood');
  if (suM) tips.push(`<b>Сладкое и эмоции.</b> При «${esc(suM.best.label)}» эмоции ${suM.best.mood.toFixed(1)} против ${suM.worst.mood.toFixed(1)} при «${esc(suM.worst.label)}» (+${suM.delta.toFixed(1)}).`);
  const abP = contrast(absRows, 'prod');
  if (abP) tips.push(`<b>Воздержание и продуктивность.</b> В диапазоне «${esc(abP.best.label)}» продуктивность ${abP.best.prod.toFixed(1)} против ${abP.worst.prod.toFixed(1)} при «${esc(abP.worst.label)}» (+${abP.delta.toFixed(1)}).`);
  const abM = contrast(absRows, 'mood');
  if (abM) tips.push(`<b>Воздержание и эмоции.</b> В диапазоне «${esc(abM.best.label)}» эмоции ${abM.best.mood.toFixed(1)} против ${abM.worst.mood.toFixed(1)} при «${esc(abM.worst.label)}» (+${abM.delta.toFixed(1)}).`);
  const thM = contrast(thRows, 'mood');
  if (thM) tips.push(`<b>Мысли.</b> В дни с ${esc(thM.best.label)} записанными мыслями эмоции ${thM.best.mood.toFixed(1)} против ${thM.worst.mood.toFixed(1)} в дни с ${esc(thM.worst.label)} (+${thM.delta.toFixed(1)}).`);
  const suppHits = [];
  for (const s of supps) {
    if (s.prod != null && s.prod >= 0.6) suppHits.push({ s, field: 'продуктивность', d: s.prod });
    if (s.mood != null && s.mood >= 0.6) suppHits.push({ s, field: 'эмоции', d: s.mood });
  }
  suppHits.sort((a, b) => b.d - a.d);
  if (suppHits.length) {
    const h = suppHits[0];
    const sh = h.s.shift ? `, сдвиг +${h.s.shift} дн.` : '';
    tips.push(`<b>${esc(h.s.name)}.</b> В дни приёма ${h.field} выше на +${h.d.toFixed(1)} (${h.s.yes} дн. приёма против ${h.s.no} без${sh}).`);
  }
  const badSupp = supps.filter((s) => s.sleep != null && s.sleep <= -0.6).sort((a, b) => a.sleep - b.sleep)[0];
  if (badSupp) {
    const sh = badSupp.shift ? `, сдвиг +${badSupp.shift} дн.` : '';
    tips.push(`<b>${esc(badSupp.name)} и сон.</b> В дни приёма сон ниже на −${Math.abs(badSupp.sleep).toFixed(1)}${sh} — стоит проверить, не поздно ли приём.`);
  }
  const prodTrend = trendDelta(recs, prodVal);
  if (prodTrend != null && prodTrend <= -0.4) {
    tips.push(`<b>Тренд.</b> Продуктивность во второй половине окна ниже на ${Math.abs(prodTrend).toFixed(1)}. Посмотрите, что изменилось: сон, шаги, добавки.`);
  }
  if (recs.length < 21) {
    tips.push(`<b>Мало данных.</b> За окно ${recs.length} дн. — выводы ориентировочные: для устойчивых связей нужно 4–6 недель подряд и лучше 20+ дней в каждой сравниваемой группе.`);
  }
  const tipsHtml = tips.length
    ? `<ul class="an-tips">${tips.slice(0, 7).map((t) => `<li>${t}</li>`).join('')}</ul>`
    : '<p class="an-note">Пока нет условий, которые заметно сдвигают продуктивность или эмоции. Нужно больше дней с разными значениями сна, шагов и добавок.</p>';

  /* ----- итоговая сборка ----- */
  const coverage = `${recs.length} из ${days} дней`;
  const span = `${fmtDate(recs[0].date)} — ${fmtDate(recs[recs.length - 1].date)}`;
  const winTxt = bounds.custom
    ? `с ${fmtDateYear(bounds.from)} по ${fmtDateYear(bounds.to)}`
    : days >= 3650 ? 'всё время' : `последние ${days} дн.`;
  return [
    anBlock('', `<p class="an-note">Окно: ${winTxt} · записи: ${esc(span)} · дней с записями: <b>${coverage}</b> · недель: ${weeks.length}</p>`),
    anBlock('Показатели за период', `<div class="an-cards">${cards.join('')}</div>
      <p class="an-note">Число в карточке — среднее за вторую половину периода (у мыслей и достижений — в день); ▲▼ — сравнение с первой половиной (наведите на стрелку, чтобы увидеть обе). Нажмите на показатель, чтобы открыть график по неделям; повторный клик его скроет.</p>`),
    detailHtml,
    anBlock('Взаимосвязи', corrHtml),
    anBlock('Где продуктивность и эмоции выше', condHtml),
    anBlock('Добавки', suppHtml),
    anBlock('Рекомендации', tipsHtml, 'Это наблюдения по вашим записям, а не доказанная причинность. Проверять так: менять одно условие за раз (например, сон) и смотреть, держится ли сдвиг 2–3 недели.'),
  ].join('');
}

/* ---------- всплывающие подсказки: единый стиль для всего дневника ----------
 * Триггер помечается data-tip="текст" (или data-tip-head="жирный заголовок" + data-tip).
 * Подсказка появляется при наведении с задержкой; при фокусе с клавиатуры — сразу. */
let tipEl = null, tipTimer = null;
function hideTip() {
  if (tipTimer) { clearTimeout(tipTimer); tipTimer = null; }
  if (tipEl) tipEl.classList.remove('show');
}
function showTip(target) {
  const head = target.dataset.tipHead || '';
  const text = target.dataset.tip || '';
  if (!head && !text) return;
  if (!tipEl) {
    tipEl = document.createElement('div');
    tipEl.className = 'tip-float';
    document.body.appendChild(tipEl);
  }
  tipEl.textContent = '';
  if (head) {
    const b = document.createElement('b');
    b.textContent = head;
    tipEl.appendChild(b);
    if (text) {
      const s = document.createElement('span');
      s.textContent = ' ' + text;
      tipEl.appendChild(s);
    }
  } else {
    tipEl.textContent = text;
  }
  const r = target.getBoundingClientRect();
  tipEl.classList.add('show');
  const tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
  let left = r.left + r.width / 2 - tw / 2;
  left = Math.max(8, Math.min(window.innerWidth - tw - 8, left));
  let top = r.top - th - 8;
  if (top < 8) top = r.bottom + 8;
  if (top + th > window.innerHeight - 8) top = Math.max(8, window.innerHeight - th - 8);
  tipEl.style.left = Math.round(left) + 'px';
  tipEl.style.top = Math.round(top) + 'px';
}
function setupTips() {
  const DELAY = 550;
  const SEL = '[data-tip], [data-tip-head]';
  const trigger = (e) => (e.target && e.target.closest ? e.target.closest(SEL) : null);
  document.addEventListener('mouseover', (e) => {
    const t = trigger(e);
    if (!t) return;
    if (e.relatedTarget && t.contains(e.relatedTarget)) return;
    if (tipTimer) clearTimeout(tipTimer);
    tipTimer = setTimeout(() => { tipTimer = null; showTip(t); }, DELAY);
  });
  document.addEventListener('mouseout', (e) => {
    const t = trigger(e);
    if (!t) return;
    if (e.relatedTarget && t.contains(e.relatedTarget)) return;
    hideTip();
  });
  document.addEventListener('focusin', (e) => {
    const t = trigger(e);
    if (!t) return;
    let visible = false;
    try { visible = t.matches(':focus-visible'); } catch (err) { visible = true; }
    if (visible) { hideTip(); showTip(t); }
  });
  document.addEventListener('focusout', (e) => {
    if (trigger(e)) hideTip();
  });
  document.addEventListener('scroll', hideTip, true);
  window.addEventListener('resize', hideTip);
  document.addEventListener('mousedown', hideTip, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); }, true);
}

function renderAnalysis() { hideTip(); $('#analysisBody').innerHTML = buildAnalysis(); }
function closeAnalysis() { hideTip(); $('#analysisOverlay').classList.add('hidden'); }

/* активная кнопка окна анализа + блок «своё» */
function paintWindowSwitch() {
  const wrap = $('#windowSwitch');
  if (!wrap) return;
  const custom = analysisMode() === 'custom';
  const days = analysisDays();
  wrap.querySelectorAll('button[data-days]').forEach((b) => {
    const key = b.dataset.days;
    b.classList.toggle('active', custom ? key === 'custom' : Number(key) === days);
  });
  const box = $('#windowCustom');
  if (!box) return;
  box.classList.toggle('hidden', !custom);
  if (custom) {
    const inp = $('#analysisFrom');
    if (inp.value !== state.config.analysisFrom) inp.value = state.config.analysisFrom;
    inp.max = lastRecordISO();
    $('#analysisToHint').textContent = `по ${fmtDateYear(lastRecordISO())} — последняя запись`;
  }
}

function setupAnalysis() {
  $('#analysisBtn').addEventListener('click', () => {
    paintWindowSwitch();
    renderAnalysis();
    $('#analysisOverlay').classList.remove('hidden');
  });
  /* клик по карточке показателя открывает/скрывает детальный график;
   * кнопка «авто» подбирает сдвиг 0…+7 по сильнейшей связи */
  $('#analysisBody').addEventListener('click', (e) => {
    const autoBtn = e.target.closest('.an-auto');
    if (autoBtn) {
      const recs = analysisRecords();
      const byDate = new Map(recs.map((r) => [r.date, r]));
      let sh = null;
      if (autoBtn.dataset.supp) {
        sh = autoBestSuppShift(autoBtn.dataset.supp, recs, byDate);
        if (sh != null) state.config.suppShifts[autoBtn.dataset.supp] = sh;
      } else if (autoBtn.dataset.factor) {
        sh = autoBestFactorShift(autoBtn.dataset.factor, recs, byDate);
        if (sh != null) state.config.factorShifts[autoBtn.dataset.factor] = sh;
      }
      if (sh != null) {
        renderAnalysis();
        saveConfig();
      } else {
        const old = autoBtn.textContent;
        autoBtn.textContent = 'мало';
        setTimeout(() => { if (autoBtn.isConnected) autoBtn.textContent = old; }, 900);
      }
      return;
    }
    const card = e.target.closest('.an-card[data-metric]');
    if (!card) return;
    const key = card.dataset.metric;
    analysisDetailKey = analysisDetailKey === key ? null : key;
    renderAnalysis();
  });
  /* сдвиги дней у добавок и у факторов (сон, шаги, сладкое); тумблер «пусто = нет» */
  $('#analysisBody').addEventListener('change', async (e) => {
    const emptyNo = e.target.closest('.an-empty-no');
    if (emptyNo) {
      const id = emptyNo.dataset.supp;
      state.config.suppEmptyAsNo[id] = emptyNo.checked;
      renderAnalysis();
      await saveConfig();
      return;
    }
    const inp = e.target.closest('.an-shift');
    if (!inp) return;
    const val = clampShift(inp.value);
    if (inp.dataset.supp) {
      state.config.suppShifts[inp.dataset.supp] = val;
    } else if (inp.dataset.factor) {
      state.config.factorShifts[inp.dataset.factor] = val;
    }
    inp.value = val;
    renderAnalysis();
    await saveConfig();
  });
  $('#windowSwitch').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-days]');
    if (!btn) return;
    if (btn.dataset.days === 'custom') {
      state.config.analysisMode = 'custom';
      const saved = String(state.config.analysisFrom || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(saved) || saved > lastRecordISO()) {
        /* старт по умолчанию — первая запись, иначе начало текущего окна */
        state.config.analysisFrom = firstRecordISO() || isoShift(-(analysisDays() - 1));
      }
    } else {
      state.config.analysisMode = 'days';
      state.config.analysisDays = Number(btn.dataset.days);
    }
    paintWindowSwitch();
    renderAnalysis();
    await saveConfig();
  });
  $('#analysisFrom').addEventListener('change', async (e) => {
    const v = e.target.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
    state.config.analysisMode = 'custom';
    state.config.analysisFrom = v;
    paintWindowSwitch();
    renderAnalysis();
    await saveConfig();
  });
  $('#analysisClose').addEventListener('click', closeAnalysis);
  $('#analysisOverlay').addEventListener('click', (e) => {
    if (e.target === $('#analysisOverlay')) closeAnalysis();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#analysisOverlay').classList.contains('hidden')) closeAnalysis();
  });
}

/* ================= СТАРТ ================= */
async function init() {
  const orderChanged = await loadData();
  if (orderChanged) await saveConfig();     // новые встроенные пункты закрепились в конфиге
  resetCurrent();
  $('#recDate').value = todayLocal();
  $('#recDate').addEventListener('change', updateSaveBtn);
  $('#echoBtn').addEventListener('click', echoFill);
  $('#saveBtn').addEventListener('click', saveRecord);
  $('#cancelEdit').addEventListener('click', resetForm);
  setupAddField();
  setupViewSwitch();
  setupTemplateToggle();
  setupModal();
  setupAnalysis();
  setupTips();
  renderForm();
  renderHistory();
}
init();
