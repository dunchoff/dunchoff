// Сторінка розіграшів. Самі розіграші, призи й переможці записані в shared/draws.js.
function createMonth(month, now, leaders) {
  const leader = leaders?.find((item) => item.month === month);
  const row = node('li', '', '');
  const isNow = month === now.month;
  let text = 'попереду';
  if (isNow) text = leader ? `${leader.name}, ${pointsText(leader.points)}` : 'лідера ще немає';
  else if (month < now.month) text = leader ? `🎟️ ${leader.name}, ${pointsText(leader.points)}` : 'без переможця';
  if (!leaders && month <= now.month) text = '…';
  row.classList.toggle('leading', isNow);
  row.classList.toggle('won', month < now.month && Boolean(leader));
  row.append(node('small', '', Giveaway.monthName(month) + (isNow ? ' · зараз веде' : '')), node('span', '', text));
  return row;
}

function getState(draw, now) {
  if (draw.winner || now.month > draw.month) return { text: 'Завершено', tone: 'done' };
  if (now.month === draw.month) return { text: 'Цього місяця', tone: 'live' };
  if (draw.months.includes(now.month)) return { text: 'Збираємо квитки', tone: '' };
  return { text: 'Попереду', tone: 'done' };
}

function createDraw(draw, now, leaders) {
  const card = node('section', 'draw', '');
  const state = getState(draw, now);
  card.classList.toggle('active', !draw.winner && (draw.months.includes(now.month) || now.month === draw.month));
  card.append(node('span', `badge draw-state ${state.tone}`, state.text), node('h2', '', `${draw.title} ${now.year}`));
  if (draw.prize) card.append(node('p', 'draw-extra', `Приз: ${draw.prize}`));
  if (draw.winner) card.append(node('p', 'draw-extra', `Переможець: ${draw.winner}`));
  const list = node('ol', '', '');
  list.append(...draw.months.map((month) => createMonth(month, now, leaders)));
  const tickets = draw.months.filter((month) => month < now.month && leaders?.some((leader) => leader.month === month)).length;
  card.append(list, node('p', 'draw-tickets', `Квитків за рейтинг: ${tickets} з ${draw.months.length}`));
  return card;
}

function renderDraws(now, leaders) {
  document.querySelector('#draws').replaceChildren(...Giveaway.DRAWS.map((draw) => createDraw(draw, now, leaders)));
}

function renderPeople(draw, now, entries, leaders) {
  const people = Giveaway.countTickets(draw, now, entries, leaders).filter((person) => person.total);
  document.querySelector('#people-draw').textContent = `Найближчий розіграш: ${draw.title.toLowerCase()} ${now.year}. Число біля ніка показує, скільки в нього квитків.`;
  document.querySelector('#people').replaceChildren(...people.map((person) => {
    const item = node('li', '', '');
    item.append(node('b', '', person.name), node('span', '', person.total));
    return item;
  }));
  document.querySelector('#people-empty').hidden = people.length > 0;
  document.querySelector('#people-section').hidden = false;
}

async function load() {
  const now = Giveaway.getNow();
  const draw = Giveaway.getNextDraw(now);
  const note = document.querySelector('#note');
  renderDraws(now, null);
  if (!now.month) note.textContent = `Рейтинг на квитки стартує 1 січня ${now.year} року.`;

  const [leaders, entries] = await Promise.allSettled([now.month ? Giveaway.readLeaders(now) : [], Giveaway.readEntries(draw, now)]);
  if (leaders.status === 'fulfilled') {
    renderDraws(now, leaders.value);
  } else {
    console.warn('Переможці місяців недоступні', leaders.reason);
    note.textContent = 'Лідери зараз недоступні. Зазирни трохи пізніше.';
  }
  // Неповний список показав би комусь менше квитків, ніж є, тому без обох відповідей його ховаємо.
  if (leaders.status === 'fulfilled' && entries.status === 'fulfilled') renderPeople(draw, now, entries.value, leaders.value);
  else console.warn('Список учасників недоступний', entries.reason);
}

load();
