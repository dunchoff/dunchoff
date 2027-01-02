// Розіграші року. Спільне для сторінки розіграшів та адмінки.
// months - за які місяці рейтингу дають квитки.
// support - хто підтримав розіграш, окремо для кожного року.
// Коли визначишся з призом, впиши його в prize, і він з'явиться на картці. Статус і переможець змінюються в адмінці.
window.Giveaway = (() => {
  const DRAWS = [
    { month: 3, title: 'Березень', months: [1, 2], prize: '', support: { 2027: 'XL666' } },
    { month: 7, title: 'Липень', months: [3, 4, 5, 6], prize: '' },
    { month: 12, title: 'Грудень', months: [7, 8, 9, 10, 11], prize: '' },
  ];
  const FIRST_YEAR = 2027; // з цього року рейтинг дає квитки
  const STATUSES = { soon: 'Очікується', active: 'Активний', done: 'Завершено' };
  // Ручні квитки: по одному за кожен спосіб.
  const WAYS = { by_points: '1000 балів', by_sub: 'Сабка', by_gift: 'Подарована сабка' };

  const monthFormat = new Intl.DateTimeFormat('uk', { month: 'long', timeZone: 'UTC' });
  const monthName = (month) => monthFormat.format(new Date(Date.UTC(2000, month - 1, 1)));

  // Рік і місяць за Києвом. До старту першого сезону month = 0: усе ще попереду.
  function getNow() {
    const parts = new Intl.DateTimeFormat('en', { year: 'numeric', month: 'numeric', timeZone: 'Europe/Kiev' }).formatToParts(new Date());
    const get = (type) => Number(parts.find((part) => part.type === type).value);
    return get('year') < FIRST_YEAR ? { year: FIRST_YEAR, month: 0 } : { year: get('year'), month: get('month') };
  }

  // Найближчий розіграш за календарем.
  function getNextDraw(now) {
    return DRAWS.find((draw) => draw.month >= now.month) || DRAWS.at(-1);
  }

  // Зводить ручні квитки з квитками за вікторину. leaders - відповідь quiz_months.
  function countTickets(draw, now, entries, leaders) {
    const people = entries.map((entry) => ({ entry, login: entry.login, name: entry.name, quizMonths: [] }));
    for (const leader of leaders) {
      if (!draw.months.includes(leader.month) || leader.month >= now.month) continue;
      let person = findPerson(people, leader.login) || findPerson(people, leader.name);
      if (!person) {
        person = { entry: null, login: leader.login, name: leader.name, quizMonths: [] };
        people.push(person);
      }
      person.quizMonths.push(leader.month);
      person.quizName = leader.name.toLowerCase();
      person.quizLogin = leader.login;
    }
    for (const person of people) {
      person.total = person.quizMonths.length + Object.keys(WAYS).filter((way) => person.entry?.[way]).length;
    }
    return people.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'uk'));
  }

  // Глядача можна вписати і логіном, і видимим ніком.
  function findPerson(people, nick) {
    const key = nick.toLowerCase();
    return people.find((person) => [person.login, person.name.toLowerCase(), person.quizLogin, person.quizName].includes(key));
  }

  // Якщо база не змінила жодного рядка, прав немає або запис уже видалено.
  function requireRows(rows) {
    if (!Array.isArray(rows) || !rows.length) throw Object.assign(new Error('Нічого не змінено'), { status: 403 });
  }

  // changes - лише ті способи, які змінилися, решта лишається як була.
  async function savePerson(draw, now, person, changes) {
    const ways = Object.fromEntries(Object.keys(WAYS).map((way) => [way, changes[way] ?? person.entry?.[way] ?? false]));
    requireRows(await DB.write('POST', 'giveaway_entries', {
      year: now.year, month: draw.month, login: person.login, name: person.name, ...ways,
    }, 'resolution=merge-duplicates,return=representation'));
  }

  async function removePerson(draw, now, person) {
    requireRows(await DB.write('DELETE', `giveaway_entries?year=eq.${now.year}&month=eq.${draw.month}&login=eq.${encodeURIComponent(person.login)}`));
  }

  // Поки адмін нічого не зберіг, розіграш очікується.
  const getState = (states, draw) => states.find((state) => state.month === draw.month) || { status: 'soon', winner: '' };
  const readStates = (now) => DB.read(`giveaway_draws?select=month,status,winner&year=eq.${now.year}`);
  async function saveState(draw, now, status, winner) {
    requireRows(await DB.write('POST', 'giveaway_draws', { year: now.year, month: draw.month, status, winner }, 'resolution=merge-duplicates,return=representation'));
  }

  const cleanNick = (value) => value.trim().replace(/^@/, '');
  const newPerson = (nick) => ({ entry: null, login: nick.toLowerCase(), name: nick, quizMonths: [] });

  const readEntries = (draw, now) => DB.read(`giveaway_entries?select=*&year=eq.${now.year}&month=eq.${draw.month}`);
  const readYearEntries = (now) => DB.read(`giveaway_entries?select=*&year=eq.${now.year}`);
  const readLeaders = (now) => DB.read(`rpc/quiz_months?p_year=${now.year}`);

  return { DRAWS, STATUSES, WAYS, getState, readStates, saveState, monthName, getNow, getNextDraw, countTickets, findPerson, readEntries, readYearEntries, readLeaders, savePerson, removePerson, cleanNick, newPerson };
})();
