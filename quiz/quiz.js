// Топ вікторини за місяць і за весь час. Дані дає функція quiz_board, див. supabase/quiz.sql.
const NICK_KEY = 'dunchoff-quiz-nick';
const input = document.querySelector('#nick');
let nick = readStored(NICK_KEY);
const requests = { month: 0, all: 0 };

// Рік і місяць за Києвом. Вкладки показують поточний рік.
const today = (() => {
  const parts = new Intl.DateTimeFormat('en', { year: 'numeric', month: 'numeric', timeZone: TIME_ZONE }).formatToParts(new Date());
  const get = (type) => Number(parts.find((part) => part.type === type).value);
  return { year: get('year'), month: get('month') };
})();
let month = today.month;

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

const monthFormat = new Intl.DateTimeFormat('uk', { month: 'long', timeZone: 'UTC' });
const monthName = (number) => monthFormat.format(new Date(Date.UTC(2000, number - 1, 1)));

function getPath(period) {
  const login = `p_login=${encodeURIComponent(nick)}`;
  return period === 'all' ? `rpc/quiz_board?p_month=false&${login}` : `rpc/quiz_month_board?p_year=${today.year}&p_month=${month}&${login}`;
}

async function loadBoard(period) {
  const current = ++requests[period];
  const panel = document.querySelector(`[data-board="${period}"]`);
  const mine = panel.querySelector('.quiz-me');
  const list = panel.querySelector('.quiz-list');
  const note = panel.querySelector('.quiz-note');
  const isPast = period === 'month' && month < today.month;
  try {
    const board = await DB.read(getPath(period));
    if (current !== requests[period]) return;
    mine.textContent = describeMe(board);
    mine.classList.toggle('missing', !board.me);
    list.replaceChildren(...board.top.map((player) => createRow(player, board.me)));
    if (board.top.length) note.textContent = '';
    else note.textContent = isPast ? 'Цього місяця балів не було.' : 'Тут ще порожньо. Приходь на стрім і стань першим!';
  } catch (error) {
    if (current !== requests[period]) return;
    console.warn('Топ вікторини недоступний', error);
    mine.textContent = '';
    list.replaceChildren();
    note.textContent = 'Топ зараз недоступний. Зазирни трохи пізніше.';
  }
}

function showMonth(number) {
  month = number;
  document.querySelector('#month-title').textContent = `За ${monthName(month)} ${today.year}`;
  document.querySelectorAll('.month').forEach((button, index) => button.setAttribute('aria-pressed', index + 1 === month));
  loadBoard('month');
}

document.querySelector('.quiz-search').addEventListener('submit', (event) => {
  event.preventDefault();
  nick = input.value.trim().replace(/^@/, '');
  store(NICK_KEY, nick);
  loadBoard('month');
  loadBoard('all');
});

document.querySelector('#months').append(...Array.from({ length: 12 }, (_, index) => {
  const button = node('button', 'month', monthName(index + 1));
  button.type = 'button';
  button.disabled = index + 1 > today.month;
  button.addEventListener('click', () => showMonth(index + 1));
  return button;
}));
input.value = nick;
showMonth(today.month);
loadBoard('all');
