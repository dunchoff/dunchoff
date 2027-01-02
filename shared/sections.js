// Розділи івенту: томи, спеціальні розділи та історії. Спільне для головної й сторінки #МДК.
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

function prepareSections(sections) {
  if (!Array.isArray(sections)) return [];
  const isStory = (section) => /^історія/i.test(section.title.trim());
  // З такої назви починається новий ряд кнопок: «Том 1», «Том 2» або «Сезон 3».
  const isVolume = (section) => /^(том|сезон)\s*\d/i.test(section.title.trim());
  // Як книгу показуємо історію і все, де є картка випробування.
  const isBook = (section) => isStory(section) || /^#мдк\s.+:/im.test(section.text || '');
  // У томі спершу ігри, тоді історія, а спеціальний розділ наприкінці.
  const getPlace = (section) => (isStory(section) ? 1 : isBook(section) ? 2 : 0);
  // Історія з'являється, лише коли в ній є текст.
  const filled = sections.filter((section) => section?.title && (!isStory(section) || section.text || section.games?.length));
  let volume = 0;
  const placed = filled.map((section) => {
    if (isVolume(section)) volume += 1;
    return { section, volume };
  });
  placed.sort((a, b) => a.volume - b.volume || getPlace(a.section) - getPlace(b.section));
  return placed.map(({ section, volume: number }) => ({
    volume: number,
    title: section.title,
    color: section.color || 'violet',
    text: section.text || '',
    isBook: isBook(section),
    link: safeUrl(section.link_url),
    games: Array.isArray(section.games) ? section.games.filter((game) => game?.title) : [],
  }));
}

// Пропускає лише звичайні адреси, щоб у посилання не потрапив javascript: тощо.
function safeUrl(value) {
  const url = String(value || '').trim();
  if (!url || url === '#') return '';
  if (/^https?:\/\//i.test(url)) return url;
  return /^[a-z][a-z\d+.-]*:|^\/\//i.test(url) ? '' : url;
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
