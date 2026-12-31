// Топ вікторини за місяць і за весь час. Дані дає функція quiz_board, див. supabase/quiz.sql.
const NICK_KEY = 'dunchoff-quiz-nick';
const input = document.querySelector('#nick');
const pluralForm = new Intl.PluralRules('uk');
let nick = readStored(NICK_KEY);
let request = 0;

function readStored(key) {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function store(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Без сховища вибір діятиме до закриття сторінки.
  }
}

function pointsText(points) {
  const word = { one: 'бал', few: 'бали' }[pluralForm.select(points)] || 'балів';
  return `${points.toLocaleString('uk-UA')} ${word}`;
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function createRow(player, me) {
  const row = node('li', '', '');
  row.classList.toggle('first', player.place === 1);
  row.classList.toggle('mine', player.login === me?.login);
  row.append(node('span', 'quiz-place', player.place), node('b', '', player.name), node('span', 'quiz-points', pointsText(player.points)));
  return row;
}

function describeMe({ me, players }) {
  if (!nick) return '';
  if (me) return `${me.name}: ${me.place} місце з ${players}, ${pointsText(me.points)}`;
  return `Ніка ${nick} тут ще немає.`;
}

async function loadBoard(period, current) {
  const panel = document.querySelector(`[data-board="${period}"]`);
  const mine = panel.querySelector('.quiz-me');
  const list = panel.querySelector('.quiz-list');
  const note = panel.querySelector('.quiz-note');
  try {
    const board = await DB.read(`rpc/quiz_board?p_month=${period === 'month'}&p_login=${encodeURIComponent(nick)}`);
    if (current !== request) return;
    mine.textContent = describeMe(board);
    mine.classList.toggle('missing', !board.me);
    list.replaceChildren(...board.top.map((player) => createRow(player, board.me)));
    note.textContent = board.top.length ? '' : 'Тут ще порожньо. Приходь на стрім і стань першим!';
  } catch (error) {
    if (current !== request) return;
    console.warn('Топ вікторини недоступний', error);
    mine.textContent = '';
    list.replaceChildren();
    note.textContent = 'Топ зараз недоступний. Зазирни трохи пізніше.';
  }
}

function load() {
  request += 1;
  loadBoard('month', request);
  loadBoard('all', request);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('#theme').setAttribute('aria-label', theme === 'light' ? 'Увімкнути темну тему' : 'Увімкнути світлу тему');
  document.querySelector('meta[name="theme-color"]').content = theme === 'light' ? '#faf9fc' : '#09090b';
}

document.querySelector('#theme').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  applyTheme(theme);
  store('dunchoff-theme', theme);
});

document.querySelector('.quiz-search').addEventListener('submit', (event) => {
  event.preventDefault();
  nick = input.value.trim().replace(/^@/, '');
  store(NICK_KEY, nick);
  load();
});

const monthName = new Intl.DateTimeFormat('uk', { month: 'long', timeZone: 'Europe/Kiev' }).format(new Date());
document.querySelector('#month-title').textContent = `За ${monthName}`;
input.value = nick;
applyTheme(document.documentElement.dataset.theme);
load();
