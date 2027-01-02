// Сторінка #МДК. Вміст беремо з івенту в базі: усе, що збережено в адмінці, одразу з'являється тут.
const EVENT_ID = 8;
const $ = (selector) => document.querySelector(selector);
const nav = $('#nav');
const volumes = $('#volumes');

function createGame(game) {
  const url = safeUrl(game.url);
  const image = safeUrl(game.image);
  const card = node('li', 'card mdk-game');
  if (image) {
    const cover = node('img');
    cover.src = image;
    cover.alt = '';
    cover.width = 460;
    cover.height = 215;
    cover.loading = 'lazy';
    cover.addEventListener('error', () => cover.remove());
    card.append(cover);
  }
  const title = node('h3', '', url ? '' : game.title);
  if (url) {
    const link = node('a', 'entry-link', game.title);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noreferrer';
    title.append(link);
  }
  card.append(title);
  return card;
}

function createGames(games) {
  const list = node('ul', 'mdk-games');
  list.append(...games.map(createGame));
  return list;
}

function createAnnouncement(section) {
  const link = node('a', 'event-link', 'Читати анонс');
  link.href = section.link;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.setAttribute('aria-label', `Читати анонс: ${section.title}`);
  return link;
}

// Історія та спеціальний розділ згорнуті, щоб довгий текст не ховав наступний том.
function createBook(section, allGames) {
  const book = node('details', 'book');
  book.dataset.tone = section.color;
  const summary = node('summary');
  const image = safeUrl(section.games[0]?.image);
  if (image) {
    const cover = node('img');
    cover.src = image;
    cover.alt = '';
    cover.width = 120;
    cover.height = 56;
    cover.addEventListener('error', () => cover.remove());
    summary.append(cover);
  }
  const caption = node('span', 'book-caption');
  const about = section.games.map((game) => game.title).join(', ') || section.text.trim().split('\n')[0];
  caption.append(node('b', '', section.title), node('small', '', about));
  summary.append(caption);
  const story = node('div', 'story');
  story.append(createStory(section.text, allGames));
  book.append(summary, story);
  // Гра, про яку в тексті немає картки, має лишитися видимою.
  const unmentioned = section.games.filter((game) => !section.text.toLowerCase().includes(game.title.toLowerCase()));
  if (unmentioned.length) book.append(createGames(unmentioned));
  if (section.link) book.append(createAnnouncement(section));
  return book;
}

function createSection(section) {
  const block = node('section', 'mdk-section');
  const head = node('header');
  head.append(node('h2', '', section.title));
  if (section.link) head.append(createAnnouncement(section));
  block.append(head);
  if (section.text) block.append(node('p', 'mdk-text', section.text));
  if (section.games.length) block.append(createGames(section.games));
  return block;
}

function goTo(element) {
  if (element.matches('details')) element.open = true;
  element.scrollIntoView({ block: 'start', behavior: 'instant' });
}

function render(event) {
  const sections = prepareSections(event.sections);
  const games = sections.flatMap((section) => section.games);
  const blocks = new Map(sections.map((section) => [section, section.isBook ? createBook(section, games) : createSection(section)]));
  volumes.replaceChildren(...blocks.values());
  nav.hidden = sections.length < 2;
  nav.replaceChildren(...createVolumeRows(sections, (section) => goTo(blocks.get(section))));

  if (event.summary) $('#summary').textContent = event.summary;
  const [intro, ...legend] = (event.description || '').split(/\n\s*\n/);
  $('#intro').textContent = intro;
  $('#legend').hidden = !legend.length;
  $('#legend p').textContent = legend.join('\n\n');
  const link = safeUrl(event.link_url);
  $('#announcement').hidden = !link;
  if (link) $('#announcement').href = link;
  if (/^https:\/\//i.test(event.image_url)) $('#cover').src = event.image_url;
}

// Панель із томами лишається вгорі, тож переходи мають зупинятися під нею.
new ResizeObserver(() => document.documentElement.style.setProperty('--nav', `${nav.offsetHeight}px`)).observe(nav);

async function load() {
  const saved = window.EVENTS.find((event) => event.id === EVENT_ID);
  let event = { ...saved, description: window.EVENT_DESCRIPTIONS[saved.title], sections: window.EVENT_SECTIONS[saved.title] };
  try {
    const [fresh] = await DB.read(`site_events?id=eq.${EVENT_ID}&is_active=eq.true&select=summary,description,image_url,link_url,sections`);
    if (fresh) event = fresh;
  } catch (error) {
    console.warn('#МДК із бази недоступний, показано збережений на сайті', error);
  }
  render(event);
}

// Світло на картці йде за курсором.
document.addEventListener('pointermove', (event) => {
  const card = event.pointerType === 'mouse' && event.target.closest?.('.card');
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty('--x', `${event.clientX - box.left}px`);
  card.style.setProperty('--y', `${event.clientY - box.top}px`);
}, { passive: true });

load();
