const STATUS_LABELS = { live: 'Іде зараз', soon: 'Скоро', done: 'Завершено' };

// Деякі івенти мають власну сторінку замість вікна. Ключ — id івенту в базі.
const EVENT_PAGES = { 5: 'marathon/index.html' };

const view = {
  events: { items: (window.EVENTS || []).map(prepareEvent), query: '', reversed: false },
  games: { items: [], filter: '', query: '', reversed: false, notice: 'Завантажую ігри…' },
  list: { items: [], filter: '', query: '', reversed: false, notice: 'Завантажую список…' },
};

const $ = (selector) => document.querySelector(selector);
const details = $('#details');

function prepareEvent(event) {
  const title = event.title || 'Івент';
  const link = safeUrl(event.link_url);
  return {
    title,
    link,
    page: EVENT_PAGES[event.id] || '',
    kind: getEventKind(link),
    status: STATUS_LABELS[event.status] ? event.status : '',
    summary: event.summary || '',
    description: event.description || window.EVENT_DESCRIPTIONS?.[title] || event.summary || '',
    image: getCover(event.image_url),
    sections: prepareSections(event.sections || window.EVENT_SECTIONS?.[title]),
  };
}

function prepareSections(sections) {
  if (!Array.isArray(sections)) return [];
  const isStory = (section) => /^історія/i.test(section.title.trim());
  // З такої назви починається новий ряд кнопок: «Том 1», «Том 2» або «Сезон 3».
  const isVolume = (section) => /^(том|сезон)\s*\d/i.test(section.title.trim());
  // Історія стоїть наприкінці свого тому і з'являється, лише коли в ній є текст.
  const filled = sections.filter((section) => section?.title && (!isStory(section) || section.text || section.games?.length));
  let volume = 0;
  const placed = filled.map((section) => {
    if (isVolume(section)) volume += 1;
    return { section, volume };
  });
  placed.sort((a, b) => a.volume - b.volume || isStory(a.section) - isStory(b.section));
  return placed.map(({ section, volume: number }) => ({
    volume: number,
    title: section.title,
    color: section.color || 'violet',
    text: section.text || '',
    // Як книгу показуємо історію і все, де є картка випробування.
    isBook: isStory(section) || /^#мдк\s.+:/im.test(section.text || ''),
    link: safeUrl(section.link_url),
    games: Array.isArray(section.games) ? section.games.filter((game) => game?.title) : [],
  }));
}

// Для старих важких обкладинок із папки сайту є зменшені копії.
function getCover(value) {
  const url = safeUrl(value) || 'assets/images/events/thumbs/dunchland.jpg';
  return url.replace(/^(?:\.?\/)?assets\/images\/events\/([\w-]+)\.png$/, 'assets/images/events/thumbs/$1.jpg');
}

function getEventKind(link) {
  if (!link) return { action: '' };
  if (new URL(link, location.href).pathname.includes('/pages/')) return { action: 'Відкрити гру' };
  return { action: 'Читати анонс' };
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

  // Повторне натискання на фільтр скидає його.
  box.replaceChildren(...values.map((value) => {
    const chip = node('button', 'chip', value);
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(state.filter === value));
    chip.addEventListener('click', () => {
      state.filter = state.filter === value ? '' : value;
      box.querySelectorAll('.chip').forEach((item) => item.setAttribute('aria-pressed', String(item.textContent === state.filter)));
      showList(name);
    });
    return chip;
  }));
}

const LISTS = { events: '#event-list', games: '#game-list', list: '#entry-list' };

function fillList(name, cards, emptyText) {
  const box = $(LISTS[name]);
  box.replaceChildren(...(cards.length ? cards : [node('p', 'empty', emptyText)]));
  updateFade(box);
}

// Плавне затемнення знизу потрібне лише там, де справді є що прокручувати.
function updateFade(box) {
  box.classList.remove('is-long');
  box.classList.toggle('is-long', box.scrollHeight > box.clientHeight + 1);
}

const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Елементи з'являються один за одним. Далі дванадцятого їх однаково не видно.
function reveal(elements) {
  if (calmMotion.matches) return;
  [...elements].slice(0, 12).forEach((element, index) => {
    element.animate(
      [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }],
      { duration: 380, delay: index * 40, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards' },
    );
  });
}

function showList(name) {
  $(LISTS[name]).scrollTop = 0;
  render[name]();
  reveal($(LISTS[name]).children);
}

const render = {
  events() {
    const { items, query, reversed } = view.events;
    const visible = items.filter((item) => matches(`${item.title} ${item.summary}`, query));
    if (reversed) visible.reverse();
    fillList('events', visible.map(createEventCard), 'Такого івенту немає. Спробуй інший запит.');
  },
  games: () => renderEntries('games'),
  list: () => renderEntries('list'),
};

function renderEntries(name) {
  const { items, filter, query, reversed, notice } = view[name];
  const visible = items.filter((item) => (!filter || (filter === FAVORITES ? item.favorite : item.statusLabel === filter))
    && matches(`${item.title} ${item.genres.join(' ')}`, query));
  // Заплановане завжди після того, що вже дивився.
  if (reversed) visible.reverse().sort((a, b) => a.isPlanned - b.isPlanned);
  fillList(name, visible.map(createEntry), items.length ? 'Нічого не знайдено. Спробуй інший запит.' : notice);
}

function createEventCard(item) {
  const card = node('article', 'card event');
  const cover = node('img', 'event-cover');
  cover.src = item.image;
  cover.alt = '';
  cover.loading = 'lazy';

  const body = node('div', 'card-main');
  const heading = node('h3');
  const open = createOpener(item, 'event-open', item.title);
  heading.append(open);
  body.append(heading, node('p', 'event-summary', item.summary));
  const actions = node('div', 'event-actions');
  const more = createOpener(item, 'event-more', 'Детальніше');
  more.setAttribute('aria-label', `Детальніше: ${item.title}`);
  actions.append(more);
  if (item.link) {
    const link = node('a', 'event-link', item.kind.action);
    link.href = item.link;
    link.target = '_blank';
    link.rel = 'noreferrer';
    actions.append(link);
  } else {
    actions.append(node('span', 'event-soon', 'Посилання з’явиться згодом'));
  }
  body.append(actions);
  if (item.sections.length) {
    body.append(...createVolumeRows(item.sections, (section) => openDetails(item, section)));
  }
  card.append(cover, body);
  if (item.status) card.append(node('span', `badge ${item.status}`, STATUS_LABELS[item.status]));
  return card;
}

// Веде на сторінку івенту, якщо вона є, інакше відкриває вікно.
function createOpener(item, className, text) {
  const opener = node(item.page ? 'a' : 'button', className, text);
  if (item.page) opener.href = item.page;
  else {
    opener.type = 'button';
    opener.addEventListener('click', () => openDetails(item));
  }
  return opener;
}

// Кожен том в окремому ряду, один під одним.
function createVolumeRows(sections, onClick) {
  const rows = new Map();
  for (const section of sections) {
    if (!rows.has(section.volume)) rows.set(section.volume, node('div', 'seasons'));
    const button = createSeasonButton(section, () => onClick(section));
    const volume = sections.find((entry) => entry.volume === section.volume);
    if (volume !== section) button.setAttribute('aria-label', `${section.title}: ${volume.title}`);
    rows.get(section.volume).append(button);
  }
  return [...rows.values()];
}

function createSeasonButton(section, onClick) {
  const button = node('button', 'season', section.title);
  button.type = 'button';
  button.dataset.color = section.color;
  button.addEventListener('click', onClick);
  return button;
}

// Біля аватара показуємо івент, який іде зараз або буде наступним.
function renderNow() {
  const { items } = view.events;
  const event = items.find((item) => item.status === 'live') || items.find((item) => item.status === 'soon');
  const now = $('#now');
  now.hidden = !event;
  if (!event) return;
  now.className = `now ${event.status}`;
  now.querySelector('small').textContent = STATUS_LABELS[event.status];
  now.querySelector('span').textContent = event.title;
  now.onclick = () => (event.page ? location.assign(event.page) : openDetails(event));
}

const pluralForm = new Intl.PluralRules('uk');

function countOf(number, one, few, many) {
  const word = { one, few }[pluralForm.select(number)] || many;
  return `${number.toLocaleString('uk-UA')} ${word}`;
}

// Статус Twitch. Поки він невідомий, нічого не показуємо, щоб не писати «офлайн» навмання.
// Під час стріму гра й глядачі видно в кнопці «Дивитись стрім».
function renderStream(status) {
  const live = status?.live === true;
  const banner = $('.banner');
  const viewers = live && status.viewers != null ? countOf(status.viewers, 'глядач', 'глядачі', 'глядачів') : '';
  banner.classList.toggle('on-air', live);
  banner.title = live ? status.title : '';
  $('.banner small').textContent = live ? [viewers, status.game || 'зараз в ефірі'].filter(Boolean).join(' · ') : 'twitch.tv/dunchoff';
}

let streamCheckedAt = 0;

async function loadStream() {
  if (document.hidden || Date.now() - streamCheckedAt < 60000) return;
  streamCheckedAt = Date.now();
  try {
    renderStream(await DB.callFunction('twitch-status'));
  } catch (error) {
    console.warn('Статус Twitch недоступний', error);
    renderStream(null);
  }
}

const FAVORITES = 'Улюблене';
const LIST_STATUSES = {
  completed: { label: 'Пройдено', tone: 'done' },
  playing: { label: 'Граю', tone: 'active' },
  unplayed: { label: 'У планах', tone: '', isPlanned: true },
  abandoned: { label: 'Кинуто', tone: 'dropped' },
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
    url: safeUrl(item.url),
    statusLabel: status?.label || item.status || '',
    tone: status?.tone || '',
    isPlanned: Boolean(status?.isPlanned),
  };
}

function formatDate(value) {
  const [year, month, day] = value.split('-');
  return `${day}.${month}.${year}`;
}

// Усі оцінки показуємо як «8/10». Одна зірочка в Notion — один бал.
function formatRating(value) {
  if (value == null || value === '') return '';
  const number = String(value).match(/\d+(?:[.,]\d+)?/)?.[0];
  const stars = (String(value).match(/[★⭐]/g) || []).length;
  if (number) return `${number.replace('.', ',')}/10`;
  return stars ? `${stars}/10` : String(value);
}

function scoreTone(score) {
  const value = Number(score.replace(',', '.'));
  if (!value) return '';
  if (value >= 9) return 'top';
  if (value >= 7) return 'good';
  return value >= 5 ? 'fair' : 'poor';
}

function createEntry(item) {
  const entry = node('article', 'card entry');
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
  const main = node('div', 'card-main');
  const title = node('h3', '', item.url ? undefined : item.title);
  if (item.url) {
    const link = node('a', 'entry-link', item.title);
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noreferrer';
    title.append(link);
  }
  main.append(title);
  if (item.genres.length) main.append(node('p', 'entry-genres', item.genres.join(', ')));
  const meta = node('p', 'entry-meta');
  if (item.statusLabel) meta.append(node('span', `status ${item.tone}`, item.statusLabel));
  if (item.date) meta.append(node('span', '', formatDate(item.date)));
  if (item.favorite) meta.append(node('span', 'favorite', `♥ ${FAVORITES}`));
  main.append(meta);
  entry.append(poster, main);
  const rating = formatRating(item.rating);
  if (rating) {
    const [score, scale] = rating.split('/');
    const badge = node('span', `badge rating ${scoreTone(score)}`);
    badge.append(node('b', '', score));
    if (scale) badge.append(node('small', '', `/${scale}`));
    badge.setAttribute('aria-label', `Оцінка ${rating}`);
    entry.append(badge);
  }
  return entry;
}

// Показує у вікні або опис івенту, або вибраний сезон.
function showSection(item, section) {
  details.querySelectorAll('.details-tabs .season').forEach((button, index) => {
    button.setAttribute('aria-pressed', String((item.sections[index - 1] || null) === section));
  });
  details.querySelector('.details-text').textContent = section ? section.text : item.description;
  details.querySelector('.details-text').hidden = Boolean(section && (!section.text || section.isBook));
  const story = details.querySelector('.story');
  story.hidden = !section?.isBook;
  story.replaceChildren(...(section?.isBook ? [createStory(section.text, item.sections.flatMap((entry) => entry.games))] : []));
  details.classList.toggle('is-story', Boolean(section?.isBook));
  details.dataset.tone = section?.isBook ? section.color : '';
  // У сезону може бути власний анонс. Якщо його немає, лишається анонс івенту.
  const link = details.querySelector('.details-link');
  const url = section?.link || (section?.isBook ? '' : item.link);
  link.hidden = !url;
  link.textContent = section?.link ? `Анонс: ${section.title}` : item.kind.action;
  if (url) link.href = url;
  else link.removeAttribute('href');
  const games = details.querySelector('.games');
  // У книзі згадана гра вже має свою картку, тож у списку її не повторюємо.
  const listed = (section?.games || []).filter((game) => !section.isBook || !section.text.toLowerCase().includes(game.title.toLowerCase()));
  games.hidden = !listed.length;
  games.replaceChildren(...listed.map((game) => {
    const row = node('li');
    const image = safeUrl(game.image);
    if (image) {
      const cover = node('img');
      cover.src = image;
      cover.alt = '';
      cover.width = 120;
      cover.height = 56;
      cover.addEventListener('error', () => cover.remove());
      row.append(cover);
    }
    const url = safeUrl(game.url);
    const title = node(url ? 'a' : 'b', '', game.title);
    if (url) {
      title.href = url;
      title.target = '_blank';
      title.rel = 'noreferrer';
    }
    row.append(title);
    return row;
  }));
}

function switchSection(item, section) {
  showSection(item, section);
  reveal(details.querySelectorAll('.details-text:not([hidden]), .games li, .story > *'));
}

function openDetails(item, section = null) {
  details.querySelector('.details-cover').src = item.image;
  $('#details-title').textContent = item.title;
  const tabs = details.querySelector('.details-tabs');
  tabs.hidden = !item.sections.length;
  const about = node('div', 'seasons');
  about.append(createSeasonButton({ title: 'Про івент', color: 'gray' }, () => switchSection(item, null)));
  tabs.replaceChildren(about, ...createVolumeRows(item.sections, (entry) => switchSection(item, entry)));
  showSection(item, section);
  details.showModal();
  // Сезон відкриваємо одразу на його вмісті, а не на обкладинці.
  details.scrollTop = 0;
  if (section) $('#details-title').scrollIntoView({ block: 'start', behavior: 'instant' });
}

details.querySelector('.details-close').addEventListener('click', () => details.close());
details.addEventListener('click', (event) => {
  if (event.target === details) details.close();
});

document.querySelectorAll('[data-search]').forEach((input) => {
  input.addEventListener('input', () => {
    const name = input.dataset.search;
    view[name].query = input.value;
    // Під час набору тексту список оновлюється без анімації, щоб не миготів.
    $(LISTS[name]).scrollTop = 0;
    render[name]();
  });
});

async function loadEntries(name, source) {
  const state = view[name];
  try {
    const { items } = await DB.callFunction(source);
    // Спершу те, що триває зараз, а заплановане в самому кінці.
    const place = (item) => (item.isPlanned ? 2 : Number(item.tone !== 'active' || name === 'list'));
    state.items = items.map(prepareEntry).sort((a, b) => place(a) - place(b));
    state.notice = 'Тут ще порожньо.';
    renderChips(name, (item) => (item.isPlanned ? '' : item.statusLabel), state.items.some((item) => item.favorite) ? [FAVORITES] : []);
  } catch (error) {
    console.warn(`Список із Notion недоступний: ${source}`, error);
    state.notice = 'Список зараз недоступний. Зазирни трохи пізніше.';
  }
  render[name]();
  reveal($(LISTS[name]).children);
}

document.querySelectorAll('[data-search-toggle]').forEach((button) => {
  button.addEventListener('click', () => {
    const input = $(`[data-search="${button.dataset.searchToggle}"]`);
    input.hidden = !input.hidden;
    button.setAttribute('aria-expanded', String(!input.hidden));
    if (!input.hidden) return input.focus();
    input.value = '';
    input.dispatchEvent(new Event('input'));
  });
});

document.querySelectorAll('[data-sort]').forEach((button) => {
  button.addEventListener('click', () => {
    const state = view[button.dataset.sort];
    state.reversed = !state.reversed;
    button.setAttribute('aria-pressed', String(state.reversed));
    showList(button.dataset.sort);
  });
});

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('#theme').setAttribute('aria-label', theme === 'light' ? 'Увімкнути темну тему' : 'Увімкнути світлу тему');
  $('meta[name="theme-color"]').content = theme === 'light' ? '#faf9fc' : '#09090b';
}

// Світло на картці йде за курсором.
document.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse') return;
  const card = event.target.closest?.('.card, .games li');
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty('--x', `${event.clientX - box.left}px`);
  card.style.setProperty('--y', `${event.clientY - box.top}px`);
}, { passive: true });

$('#theme').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  applyTheme(theme);
  try {
    localStorage.setItem('dunchoff-theme', theme);
  } catch {
    // Без сховища тема діятиме до закриття сторінки.
  }
});

window.addEventListener('resize', () => Object.values(LISTS).forEach((selector) => updateFade($(selector))));

async function loadEvents() {
  try {
    const events = await DB.read('site_events?is_active=eq.true&select=*&order=sort_order.asc,id.asc');
    if (!Array.isArray(events) || !events.length) return;
    view.events.items = events.map(prepareEvent);
    render.events();
    renderNow();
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

applyTheme(document.documentElement.dataset.theme);
render.events();
render.games();
render.list();
loadEvents();
loadProfile();
loadEntries('games', 'site-games');
loadEntries('list', 'site-list');
loadStream();
setInterval(loadStream, 120000);
document.addEventListener('visibilitychange', loadStream);
