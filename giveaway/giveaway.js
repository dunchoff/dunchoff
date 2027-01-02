// Сторінка розіграшів. Самі розіграші та призи записані в shared/draws.js, статус і переможця адмін ставить в адмінці.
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

let isAdmin = false;

function createPeople(draw, now, entries, leaders) {
  const box = node('div', 'draw-people', '');
  const own = entries.filter((entry) => entry.month === draw.month);
  const everyone = Giveaway.countTickets(draw, now, own, leaders);
  const people = everyone.filter((person) => person.total);
  const editor = isAdmin ? createEditor(draw, now, everyone) : null;
  box.append(node('h3', '', people.length ? `Учасники: ${people.length}` : 'Учасників ще немає'));
  if (people.length) {
    const list = node('ul', 'people', '');
    list.tabIndex = 0;
    list.setAttribute('aria-label', `Учасники, ${draw.title.toLowerCase()}`);
    list.append(...people.map((person) => {
      const item = node('li', '', '');
      const name = node(editor ? 'button' : 'b', '', person.name);
      if (editor) {
        name.type = 'button';
        name.title = 'Змінити';
        name.addEventListener('click', () => editor.edit(person));
      }
      const count = node('span', '', person.total);
      count.title = 'Скільки квитків';
      item.append(name, count);
      return item;
    }));
    box.append(list, node('p', 'draw-people-hint', `Число біля ніка: скільки квитків.${editor ? ' Натисни нік, щоб змінити.' : ''}`));
  }
  if (editor) box.append(editor);
  return box;
}

// Форма в картці. Її бачить лише адмін, а права на запис перевіряє база.
function createEditor(draw, now, people) {
  const form = node('form', 'draw-editor', '');
  let editing = null;
  const nick = node('input', 'search', '');
  nick.placeholder = 'Нік на Twitch';
  nick.setAttribute('aria-label', `Нік учасника, ${draw.title.toLowerCase()}`);
  nick.maxLength = 50;
  nick.autocomplete = 'off';
  nick.autocapitalize = 'off';
  nick.spellcheck = false;
  const heading = node('h3', '', '');
  const checks = {};
  const ways = node('div', 'draw-ways', '');
  for (const [way, title] of Object.entries(Giveaway.WAYS)) {
    checks[way] = node('input', '', '');
    checks[way].type = 'checkbox';
    const label = node('label', '', '');
    label.append(checks[way], title);
    ways.append(label);
  }
  const button = (className, text, action) => {
    const element = node('button', className, text);
    element.type = action ? 'button' : 'submit';
    if (action) element.addEventListener('click', action);
    return element;
  };
  const submit = button('button-main', 'Додати');
  const remove = button('draw-plain', 'Прибрати', () => {
    const rest = editing.quizMonths.length ? ' Квитки за вікторину залишаться.' : '';
    if (confirm(`Прибрати ${editing.name} з розіграшу?${rest}`)) run(() => Giveaway.removePerson(draw, now, editing), `Прибрано: ${editing.name}.`);
  });
  const cancel = button('draw-plain', 'Скасувати', () => form.edit(null));
  const actions = node('div', 'draw-actions', '');
  actions.append(submit, remove, cancel);
  const message = node('p', 'draw-people-hint', '');
  message.setAttribute('role', 'status');

  form.edit = (person) => {
    editing = person;
    nick.value = person?.name || '';
    nick.readOnly = Boolean(person);
    for (const way of Object.keys(checks)) checks[way].checked = Boolean(person?.entry?.[way]);
    heading.textContent = person ? 'Змінити учасника' : 'Додати учасника';
    submit.textContent = person ? 'Зберегти' : 'Додати';
    remove.hidden = !person?.entry;
    cancel.hidden = !person;
    message.textContent = '';
  };

  async function run(action, done) {
    const controls = [...document.querySelectorAll('.draw-editor button, .draw-editor input, .people button')];
    controls.forEach((control) => { control.disabled = true; });
    try {
      await action();
      await load();
      const fresh = document.querySelector(`[data-draw="${draw.month}"] .draw-editor`);
      fresh?.say(done);
    } catch (error) {
      console.error(error);
      controls.forEach((control) => { control.disabled = false; });
      message.textContent = error.status === 401 ? 'Вхід завершився. Увійди ще раз в адмінці.' : DB.describeError(error);
    }
  }
  form.say = (text) => {
    message.textContent = text;
    nick.focus({ preventScroll: true });
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = Giveaway.cleanNick(nick.value);
    const chosen = Object.keys(checks).filter((way) => checks[way].checked);
    if (!name) return form.say('Впиши нік.');
    if (!chosen.length) {
      message.textContent = editing?.entry ? 'Познач хоча б один спосіб або натисни «Прибрати».' : 'Познач хоча б один спосіб, за який дається квиток.';
      return;
    }
    // Під час зміни зберігаємо галочки як є, а для вписаного ніка лише додаємо нові до наявних.
    const person = editing || Giveaway.findPerson(people, name) || Giveaway.newPerson(name);
    const changes = Object.fromEntries((editing ? Object.keys(checks) : chosen).map((way) => [way, checks[way].checked]));
    run(() => Giveaway.savePerson(draw, now, person, changes), `Збережено: ${person.name}.`);
  });

  form.append(heading, nick, ways, actions, message);
  form.edit(null);
  return form;
}

// leaders, entries та states порожні (null), поки не завантажились або недоступні.
function createDraw(draw, now, leaders, entries, states) {
  const card = node('section', 'draw', '');
  card.dataset.draw = draw.month;
  const state = states && Giveaway.getState(states, draw);
  if (state) {
    card.classList.toggle('active', state.status === 'active');
    card.append(node('span', `badge draw-state ${state.status === 'active' ? 'live' : 'done'}`, Giveaway.STATUSES[state.status]));
  }
  card.append(node('h2', '', `${draw.title} ${now.year}`));
  const support = draw.support?.[now.year];
  if (support) card.append(node('p', 'draw-support', `💜 За підтримки ${support}`));
  if (draw.prize) card.append(node('p', 'draw-extra', `Приз: ${draw.prize}`));
  if (state?.winner) card.append(node('p', 'draw-extra', `🏆 Переможець: ${state.winner}`));
  const list = node('ol', '', '');
  list.append(...draw.months.map((month) => createMonth(month, now, leaders)));
  const tickets = draw.months.filter((month) => month < now.month && leaders?.some((leader) => leader.month === month)).length;
  card.append(list, node('p', 'draw-tickets', `Квитків за рейтинг: ${tickets} з ${draw.months.length}`));
  // Без обох відповідей хтось мав би менше квитків, ніж є, тому тоді список не показуємо.
  if (leaders && entries) card.append(createPeople(draw, now, entries, leaders));
  return card;
}

function render(now, leaders, entries, states) {
  document.querySelector('#draws').replaceChildren(...Giveaway.DRAWS.map((draw) => createDraw(draw, now, leaders, entries, states)));
}

async function load() {
  const now = Giveaway.getNow();
  const note = document.querySelector('#note');
  if (!document.querySelector('.draw')) render(now, null, null, null);
  if (!now.month) note.textContent = `Рейтинг на квитки стартує 1 січня ${now.year} року.`;

  const [leaders, entries, states, admin] = await Promise.allSettled([now.month ? Giveaway.readLeaders(now) : [], Giveaway.readYearEntries(now), Giveaway.readStates(now), DB.hasSession() && DB.isAdmin()]);
  isAdmin = admin.value === true;
  if (leaders.status === 'rejected') {
    console.warn('Переможці місяців недоступні', leaders.reason);
    note.textContent = 'Лідери зараз недоступні. Зазирни трохи пізніше.';
  }
  if (entries.status === 'rejected') console.warn('Список учасників недоступний', entries.reason);
  if (states.status === 'rejected') console.warn('Статуси розіграшів недоступні', states.reason);
  render(now, leaders.value ?? null, entries.value ?? null, states.value ?? null);
}

load();
