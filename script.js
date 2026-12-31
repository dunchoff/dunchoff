const LIST_PAGE = 7;
const STATUS_LABELS = { live: 'Іде зараз', soon: 'Скоро', done: 'Завершено' };

const view = {
  events: { items: (window.EVENTS || []).map(prepareEvent), filter: '', query: '' },
  list: { items: [], filter: '', query: '', limit: LIST_PAGE, notice: 'Завантажую список…' },
};

const $ = (selector) => document.querySelector(selector);
const details = $('#details');

function prepareEvent(event) {
  const title = event.title || 'Івент';
  const link = safeUrl(event.link_url);
  return {
    title,
    link,
    kind: getEventKind(link),
    status: STATUS_LABELS[event.status] ? event.status : '',
    summary: event.summary || '',
    description: event.description || window.EVENT_DESCRIPTIONS?.[title] || event.summary || '',
    image: getCover(event.image_url),
  };
}

// Для старих важких обкладинок із папки сайту є зменшені копії.
function getCover(value) {
  const url = safeUrl(value) || 'assets/images/events/thumbs/dunchland.jpg';
  return url.replace(/^(?:\.?\/)?assets\/images\/events\/([\w-]+)\.png$/, 'assets/images/events/thumbs/$1.jpg');
}

// Якщо статуси задано, фільтруємо за ними, інакше за типом посилання.
function getEventGroup(item) {
  if (view.events.items.some((event) => event.status)) return STATUS_LABELS[item.status] || '';
  return item.kind.label;
}

function getEventKind(link) {
  if (!link) return { label: 'Скоро', action: '' };
  if (new URL(link, location.href).pathname.includes('/pages/')) return { label: 'Грати на сайті', action: 'Відкрити гру' };
  return { label: 'Анонси', action: 'Читати анонс' };
}

// Пропускає лише звичайні адреси, щоб у посилання не потрапив javascript: тощо.
function safeUrl(value) {
  const url = String(value || '').trim();
  if (!url || url === '#') return '';
  if (/^https?:\/\//i.test(url)) return url;
  return /^[a-z][a-z\d+.-]*:|^\/\//i.test(url) ? '' : url;
}

function matches(text, query) {
  return text.toLowerCase().includes(query.trim().toLowerCase());
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function renderChips(name, getValue, extra = []) {
  const box = $(`[data-chips="${name}"]`);
  const state = view[name];
  const values = [...new Set(state.items.map(getValue).filter(Boolean)), ...extra];
  if (!values.includes(state.filter)) state.filter = '';

  box.replaceChildren(...['', ...values].map((value) => {
    const chip = node('button', 'chip', value || 'Усі');
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(state.filter === value));
    chip.addEventListener('click', () => {
      state.filter = value;
      if (name === 'list') state.limit = LIST_PAGE;
      box.querySelectorAll('.chip').forEach((item) => item.setAttribute('aria-pressed', String(item === chip)));
      render[name]();
    });
    return chip;
  }));
}

const render = {
  events() {
    const { items, filter, query } = view.events;
    const visible = items.filter((item) => (!filter || getEventGroup(item) === filter) && matches(`${item.title} ${item.summary}`, query));
    $('#event-list').replaceChildren(...(visible.length ? visible.map(createEventCard) : [node('p', 'empty', 'Такого івенту немає. Спробуй інший запит.')]));
  },
  list() {
    const { items, filter, query, limit, notice } = view.list;
    const visible = items.filter((item) => (!filter || (filter === FAVORITES ? item.favorite : item.statusLabel === filter))
      && matches(`${item.title} ${item.genres.join(' ')}`, query));
    $('#entry-list').replaceChildren(...(visible.length ? visible.slice(0, limit).map(createEntry) : [node('p', 'empty', items.length ? 'Нічого не знайдено. Спробуй інший запит.' : notice)]));
    $('#list-more').hidden = visible.length <= limit;
  },
};

function createEventCard(item) {
  const card = node('article', 'event');
  const cover = node('img', 'event-cover');
  cover.src = item.image;
  cover.alt = '';
  cover.loading = 'lazy';

  const body = node('div', 'event-body');
  const heading = node('h3');
  const open = node('button', 'event-open', item.title);
  open.type = 'button';
  open.addEventListener('click', () => openDetails(item));
  heading.append(open);
  if (item.status) body.append(node('span', `event-status ${item.status}`, STATUS_LABELS[item.status]));
  body.append(heading, node('p', '', item.summary));

  if (item.link) {
    const link = node('a', 'event-link', item.kind.action);
    link.href = item.link;
    link.target = '_blank';
    link.rel = 'noreferrer';
    body.append(link);
  } else {
    body.append(node('span', 'event-soon', 'Посилання з’явиться згодом'));
  }
  card.append(cover, body);
  return card;
}

const FAVORITES = 'Улюблене';
const LIST_STATUSES = {
  watched: { label: 'Переглянуто', tone: 'done' },
  watching: { label: 'Дивлюся', tone: 'active' },
  'on hold': { label: 'На паузі', tone: '' },
  drop: { label: 'Кинуто', tone: 'dropped' },
  dropped: { label: 'Кинуто', tone: 'dropped' },
  'not started': { label: 'У планах', tone: '', isPlanned: true },
};

function prepareEntry(item) {
  const status = LIST_STATUSES[item.status?.trim().toLowerCase()];
  return {
    ...item,
    genres: item.genres || [],
    poster: safeUrl(item.poster),
    statusLabel: status?.label || item.status || '',
    tone: status?.tone || '',
    isPlanned: Boolean(status?.isPlanned),
  };
}

function formatDate(value) {
  const [year, month, day] = value.split('-');
  return `${day}.${month}.${year}`;
}

function createEntry(item) {
  const entry = node('article', 'entry');
  const poster = node('div', 'entry-poster');
  if (item.poster) {
    const image = node('img');
    image.alt = '';
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => image.remove());
    image.src = item.poster;
    poster.append(image);
  }
  const main = node('div', 'entry-main');
  main.append(node('h3', '', item.title));
  if (item.genres.length) main.append(node('p', 'entry-genres', item.genres.join(', ')));
  const meta = node('p', 'entry-meta');
  if (item.statusLabel) meta.append(node('span', `status ${item.tone}`, item.statusLabel));
  if (item.date) meta.append(node('span', '', formatDate(item.date)));
  if (item.favorite) meta.append(node('span', 'favorite', `♥ ${FAVORITES}`));
  main.append(meta);
  entry.append(poster, main);
  if (item.rating != null && item.rating !== '') {
    entry.append(node('span', 'rating', typeof item.rating === 'number' ? `★ ${String(item.rating).replace('.', ',')}` : item.rating));
  }
  return entry;
}

function openDetails(item) {
  details.querySelector('.details-cover').src = item.image;
  $('#details-title').textContent = item.title;
  details.querySelector('.details-text').textContent = item.description;
  const link = details.querySelector('.details-link');
  link.hidden = !item.link;
  link.textContent = item.kind.action;
  if (item.link) link.href = item.link;
  else link.removeAttribute('href');
  details.showModal();
  details.scrollTop = 0;
}

details.querySelector('.details-close').addEventListener('click', () => details.close());
details.addEventListener('click', (event) => {
  if (event.target === details) details.close();
});

document.querySelectorAll('[data-search]').forEach((input) => {
  input.addEventListener('input', () => {
    const name = input.dataset.search;
    view[name].query = input.value;
    if (name === 'list') view.list.limit = LIST_PAGE;
    render[name]();
  });
});

async function loadList() {
  try {
    const { items } = await DB.callFunction('site-list');
    // Заплановане йде після того, що вже дивився.
    view.list.items = items.map(prepareEntry).sort((a, b) => a.isPlanned - b.isPlanned);
    view.list.notice = 'Тут ще порожньо.';
    renderChips('list', (item) => item.statusLabel, view.list.items.some((item) => item.favorite) ? [FAVORITES] : []);
  } catch (error) {
    console.warn('Список із Notion недоступний', error);
    view.list.notice = 'Список зараз недоступний. Зазирни трохи пізніше.';
  }
  render.list();
}

$('#list-more').addEventListener('click', () => {
  view.list.limit += LIST_PAGE;
  render.list();
});

async function loadEvents() {
  try {
    const events = await DB.read('site_events?is_active=eq.true&select=*&order=sort_order.asc,id.asc');
    if (!Array.isArray(events) || !events.length) return;
    view.events.items = events.map(prepareEvent);
    renderChips('events', getEventGroup);
    render.events();
  } catch (error) {
    console.warn('Івенти з бази недоступні, показано збережені на сайті', error);
  }
}

async function loadProfile() {
  try {
    const [profile] = await DB.read('site_profile?id=eq.main&select=lead,about,links');
    if (!profile) return;
    $('.hero-lead').textContent = profile.lead;
    $('.hero-copy').textContent = profile.about;
    document.querySelectorAll('[data-link]').forEach((link) => {
      const url = safeUrl(profile.links?.[link.dataset.link]);
      link.hidden = !url;
      if (url) link.href = url;
    });
  } catch (error) {
    console.warn('Профіль із бази недоступний, показано збережений на сайті', error);
  }
}

renderChips('events', getEventGroup);
render.events();
render.list();
loadEvents();
loadProfile();
loadList();
