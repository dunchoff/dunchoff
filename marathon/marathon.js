// Сторінка марафону Resident Evil. Каталог лежить у data.js, роки й відгуки адмін міняє в адмінці.
const $ = (selector) => document.querySelector(selector);
const catalog = $('#catalog');
const popup = $('#review');
const years = MARATHON.getYears();
let groups = MARATHON.getItems();
let selectedYear = null;

const dateFormat = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function dateText(value) {
  return /^\d{4}-\d\d-\d\d$/.test(value) ? dateFormat.format(new Date(value)).replace(/\s*р\.$/, '') : value;
}

function createCard(item) {
  const card = node('li', 'card re-card', '');
  card.dataset.id = item.id;
  const cover = node('img', 're-cover', '');
  cover.src = `../assets/images/resident-evil/${item.id}.jpg`;
  cover.alt = '';
  cover.width = 240;
  cover.height = 360;
  cover.loading = 'lazy';
  const main = node('div', 'card-main', '');
  main.append(node('h3', '', item.title), node('p', 're-date', dateText(item.date)), node('p', 're-text', item.text));
  card.append(cover, main);
  if (item.review) card.append(createReviewButton(item));
  return card;
}

function createReviewButton(item) {
  const button = node('button', 'tool re-review', '');
  button.type = 'button';
  button.title = 'Відгук';
  button.setAttribute('aria-label', `Відгук: ${item.title}`);
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H4l2.2-3.3A8 8 0 1 1 21 12Z"/><path d="M9 10.5h8M9 14h5"/></svg>';
  button.popoverTargetElement = popup;
  button.addEventListener('click', () => {
    $('#review-title').textContent = item.title;
    $('#review-text').textContent = item.review;
    $('#review-text').scrollTop = 0;
    popup.opener = button;
  });
  return button;
}

// Вікно випадає під значком, а якщо знизу тісно, то над ним.
function placePopup() {
  const icon = popup.opener.getBoundingClientRect();
  const gap = 8;
  const edge = 12;
  const below = innerHeight - icon.bottom - gap - edge;
  const above = icon.top - gap - edge;
  const isBelow = below >= Math.min(popup.offsetHeight, 320) || below >= above;
  popup.style.maxHeight = `${Math.min(440, isBelow ? below : above)}px`;
  const left = Math.min(Math.max(edge, icon.right - popup.offsetWidth), document.documentElement.clientWidth - popup.offsetWidth - edge);
  const top = isBelow ? icon.bottom + gap : icon.top - gap - popup.offsetHeight;
  popup.style.left = `${left + scrollX}px`;
  popup.style.top = `${top + scrollY}px`;
}

popup.addEventListener('toggle', (event) => {
  const isOpen = event.newState === 'open';
  document.querySelectorAll('.re-review').forEach((button) => button.setAttribute('aria-expanded', String(isOpen && button === popup.opener)));
  if (isOpen) placePopup();
});
addEventListener('resize', () => { if (popup.matches(':popover-open')) popup.hidePopover(); });

// Вибраний рік підсвічує своє, а решту притлумлює. Повторне натискання скидає вибір.
function showYear() {
  const all = groups.flatMap((group) => group.items);
  const played = new Set(all.filter((item) => item.years.includes(selectedYear)).map((item) => item.id));
  document.querySelectorAll('#years button').forEach((button) => button.setAttribute('aria-pressed', String(Number(button.textContent) === selectedYear)));
  catalog.querySelectorAll('.re-card').forEach((card) => {
    card.classList.toggle('is-played', played.has(card.dataset.id));
    card.classList.toggle('is-dim', played.size > 0 && !played.has(card.dataset.id));
  });
  let text = 'Натисни на рік, щоб виділити пройдене.';
  if (selectedYear && played.size) text = `${selectedYear}: виділено ${played.size} із ${all.length}.`;
  else if (selectedYear) text = selectedYear === years.at(-1) ? `Марафон ${selectedYear} ще попереду.` : `За ${selectedYear} рік поки нічого не позначено.`;
  $('#year-note').textContent = text;
}

function render() {
  if (popup.matches(':popover-open')) popup.hidePopover();
  catalog.replaceChildren(...groups.map((group, index) => {
    const section = node('section', 're-group', '');
    const title = node('h2', '', group.title);
    title.id = `group-${index}`;
    section.setAttribute('aria-labelledby', title.id);
    const list = node('ul', 're-list', '');
    list.append(...group.items.map(createCard));
    section.append(title, list);
    return section;
  }));
  showYear();
}

// Кнопки над роками переносять до розділу. Відступ рахуємо від панелі, що лишається вгорі.
$('#jump').append(...groups.map((group, index) => {
  const button = node('button', 'chip', group.title);
  button.type = 'button';
  button.addEventListener('click', () => {
    const section = catalog.children[index];
    section.style.scrollMarginTop = `${document.querySelector('.re-years').offsetHeight + 14}px`;
    section.scrollIntoView({ block: 'start', behavior: 'instant' });
  });
  return button;
}));

$('#years').append(...years.map((year) => {
  const button = node('button', 'month', year);
  button.type = 'button';
  button.addEventListener('click', () => {
    selectedYear = selectedYear === year ? null : year;
    showYear();
  });
  return button;
}));

async function load() {
  try {
    const [event] = await DB.read(`site_events?id=eq.${MARATHON.EVENT_ID}&select=description,link_url,sections`);
    if (!event) return;
    if (event.description) $('#about').textContent = event.description;
    if (/^https?:\/\//i.test(event.link_url)) $('#announcement').href = event.link_url;
    if (!event.sections?.some(MARATHON.isSaved)) return;
    groups = MARATHON.getItems(event.sections);
    render();
  } catch (error) {
    console.warn('Марафон із бази недоступний, показано збережений на сайті', error);
  }
}

// Світло на картці йде за курсором.
document.addEventListener('pointermove', (event) => {
  const card = event.pointerType === 'mouse' && event.target.closest?.('.card');
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty('--x', `${event.clientX - box.left}px`);
  card.style.setProperty('--y', `${event.clientY - box.top}px`);
}, { passive: true });

render();
load();
