// Розділ «Розіграш» в адмінці: ручні квитки за бали каналу та сабки. Таблицю створює supabase/giveaway.sql.
// fail і busy беруться з admin.js.
window.AdminGiveaway = (() => {
  const get = (id) => document.querySelector(`#giveaway${id}`);
  const box = get('');
  const drawSelect = get('-draw');
  const form = get('-form');
  const stateForm = get('-state');
  let shownState = '';
  let people = [];
  let request = 0;

  const now = Giveaway.getNow();
  stateForm.elements.status.append(...Object.entries(Giveaway.STATUSES).map(([value, text]) => new Option(text, value)));
  drawSelect.append(...Giveaway.DRAWS.map((draw) => new Option(`${draw.title} ${now.year}`, draw.month)));
  drawSelect.value = Giveaway.getNextDraw(now).month;

  const getDraw = () => Giveaway.DRAWS.find((draw) => draw.month === Number(drawSelect.value));

  function createCheck(way, checked, nick) {
    const label = document.createElement('label');
    label.className = 'check';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    if (nick) input.setAttribute('aria-label', `${Giveaway.WAYS[way]}: ${nick}`);
    else input.name = way;
    label.append(input, Giveaway.WAYS[way]);
    return label;
  }
  get('-ways').append(...Object.keys(Giveaway.WAYS).map((way) => createCheck(way, false)));

  const save = (person, changes) => Giveaway.savePerson(getDraw(), now, person, changes);

  // Виконує зміну й перечитує список, щоб на екрані завжди було те, що в базі.
  async function change(action, done) {
    await busy(box, async () => {
      drawSelect.disabled = true;
      box.querySelectorAll('.give-row input').forEach((input) => { input.disabled = true; });
      try {
        await action();
        await load();
        get('-note').textContent = done;
      } catch (error) {
        fail(error);
        await load();
        get('-note').textContent = DB.describeError(error);
      } finally {
        drawSelect.disabled = false;
      }
    });
    render();
  }

  function createRow(person) {
    const row = document.createElement('article');
    row.className = 'give-row';
    const name = document.createElement('h3');
    name.textContent = person.name;
    const total = document.createElement('span');
    total.className = 'give-count';
    total.textContent = person.total;
    total.title = 'Усього квитків';
    const ways = document.createElement('div');
    ways.className = 'give-ways';
    for (const way of Object.keys(Giveaway.WAYS)) {
      const check = createCheck(way, Boolean(person.entry?.[way]), person.name);
      check.firstChild.addEventListener('change', (event) => {
        const { checked } = event.target;
        change(() => save(person, { [way]: checked }), `Збережено: ${person.name}.`);
      });
      ways.append(check);
    }
    if (person.quizMonths.length) {
      const quiz = document.createElement('span');
      quiz.className = 'give-quiz';
      quiz.textContent = `🏆 Вікторина: ${person.quizMonths.map(Giveaway.monthName).join(', ')}`;
      ways.append(quiz);
    }
    row.append(total, name, ways);
    if (person.entry) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'button danger';
      remove.textContent = 'Прибрати';
      remove.setAttribute('aria-label', `Прибрати: ${person.name}`);
      remove.addEventListener('click', () => {
        const rest = person.quizMonths.length ? ' Квитки за вікторину залишаться.' : '';
        if (!confirm(`Прибрати ${person.name} з розіграшу?${rest}`)) return;
        change(() => Giveaway.removePerson(getDraw(), now, person), `Прибрано: ${person.name}.`);
      });
      row.append(remove);
    }
    return row;
  }

  function render() {
    const tickets = people.reduce((sum, person) => sum + person.total, 0);
    get('-people').replaceChildren(...people.filter((person) => person.total).map((person) => new Option('', person.name)));
    get('-rows').replaceChildren(...people.map(createRow));
    get('-total').textContent = people.length ? `Учасників: ${people.filter((person) => person.total).length}, квитків: ${tickets}` : 'Учасників ще немає.';
    get('-copy').hidden = !tickets;
  }

  // Оновлює статус лише тоді, коли він змінився в базі, щоб не стерти ще не збережене.
  function showState(draw, { status, winner }) {
    const key = JSON.stringify([draw.month, status, winner]);
    if (key === shownState) return;
    shownState = key;
    stateForm.elements.status.value = status;
    stateForm.elements.winner.value = winner;
  }

  async function load() {
    const current = ++request;
    const draw = getDraw();
    get('-note').textContent = '';
    try {
      const [entries, leaders, states] = await Promise.all([Giveaway.readEntries(draw, now), Giveaway.readLeaders(now), Giveaway.readStates(now)]);
      if (current !== request) return;
      people = Giveaway.countTickets(draw, now, entries, leaders);
      showState(draw, Giveaway.getState(states, draw));
      form.hidden = false;
      stateForm.hidden = false;
      render();
    } catch (error) {
      if (current !== request) return;
      console.error(error);
      people = [];
      form.hidden = true;
      stateForm.hidden = true;
      render();
      get('-total').textContent = '';
      get('-note').textContent = error.status === 404 ? 'Щоб керувати розіграшем, запусти supabase/giveaway.sql у Supabase.' : DB.describeError(error);
    }
  }

  form.addEventListener('submit', async (submit) => {
    submit.preventDefault();
    const nick = Giveaway.cleanNick(form.elements.nick.value);
    const ways = Object.keys(Giveaway.WAYS).filter((way) => form.elements[way].checked);
    if (!nick) return;
    if (!ways.length) {
      get('-note').textContent = 'Познач хоча б один спосіб, за який дається квиток.';
      return;
    }
    // Якщо глядач уже є у списку, нові позначки додаються до наявних.
    const person = Giveaway.findPerson(people, nick) || Giveaway.newPerson(nick);
    await change(async () => {
      await save(person, Object.fromEntries(ways.map((way) => [way, true])));
      form.reset();
    }, `Збережено: ${person.name}.`);
    form.elements.nick.focus();
  });

  // Є переможець - розіграш завершено. За потреби статус можна змінити перед збереженням.
  stateForm.elements.winner.addEventListener('input', (event) => {
    if (event.target.value.trim()) stateForm.elements.status.value = 'done';
  });
  stateForm.addEventListener('submit', (submit) => {
    submit.preventDefault();
    const { status, winner } = stateForm.elements;
    const draw = getDraw();
    change(() => Giveaway.saveState(draw, now, status.value, Giveaway.cleanNick(winner.value)), `Збережено: ${draw.title}, ${Giveaway.STATUSES[status.value].toLowerCase()}.`);
  });

  drawSelect.addEventListener('change', load);

  get('-copy').addEventListener('click', async () => {
    const lines = people.flatMap((person) => Array(person.total).fill(person.name));
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      get('-note').textContent = 'Скопійовано. Кожен нік стоїть стільки разів, скільки в нього квитків. Встав список у колесо.';
    } catch {
      get('-note').textContent = 'Браузер не дав скопіювати. Спробуй ще раз.';
    }
  });

  return { load };
})();
