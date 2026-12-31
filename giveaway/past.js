// Попередні розіграші, найновіші зверху. people - нік і скільки було квитків.
// Якщо списку немає, вкажи лише кількість учасників у count.
const PAST_DRAWS = [
  {
    year: 2026,
    winner: 'karvalin',
    people: {
      bobr1tobandito: 3, rozebalovo67: 3, mironlewis: 3, nazar4ukboop: 3,
      lana1739: 2, Nikitas2020: 2, metall_another: 2, karvalin: 2,
      bu1iaa: 1, espada_hs: 1, ToXTeR_: 1, lisiy_cherepochek: 1, pawel3492: 1, Thalkhyr: 1, iandthen: 1, Jartignon: 1,
      unusual_way: 1, volway123: 1, Detterri: 1, Myroslav__: 1, goltar191: 1, s1nex18: 1, artem69pdf: 1, xaarxys213: 1,
      kononfn: 1, sunmanlive: 1, mindy_offc: 1, crezypunk: 1, voronetskiy_: 1, bvbt3920: 1, den4uk_0909: 1,
    },
  },
  { year: 2024, winner: 'metall_another', count: 13, note: 'Стара система через бота.' },
];

function createPastDraw(draw) {
  const card = node('section', 'draw', '');
  const people = Object.entries(draw.people || {});
  card.append(node('h2', '', draw.year), node('p', 'draw-extra', `🏆 Переможець: ${draw.winner}`));
  const box = node('div', 'draw-people', '');
  box.append(node('h3', '', `Учасники: ${people.length || draw.count}`));
  if (people.length) {
    const list = node('ul', 'people', '');
    list.tabIndex = 0;
    list.setAttribute('aria-label', `Учасники розіграшу ${draw.year}`);
    list.append(...people.map(([name, tickets]) => {
      const item = node('li', name === draw.winner ? 'winner' : '', '');
      const count = node('span', '', tickets);
      count.title = 'Скільки квитків';
      item.append(node('b', '', name), count);
      return item;
    }));
    box.append(list, node('p', 'draw-people-hint', 'Число біля ніка: скільки квитків.'));
  }
  if (draw.note) box.append(node('p', 'draw-people-hint', draw.note));
  card.append(box);
  return card;
}

document.querySelector('#past').append(...PAST_DRAWS.map(createPastDraw));
document.querySelectorAll('.draw-tabs button').forEach((button, index, buttons) => {
  button.addEventListener('click', () => {
    buttons.forEach((item) => item.setAttribute('aria-pressed', item === button));
    document.querySelector('#current-draws').hidden = index !== 0;
    document.querySelector('#past').hidden = index !== 1;
  });
});
