// Оформлює історію івенту як книгу. Сам текст звичайний, його можна правити в адмінці:
// перший рядок це назва тому, «Розділ I. Назва» та «Епілог. Назва» починають розділи,
// «#МДК ГРА: Назва картки» стає карткою випробування, а рядок після «…напис:» виділяється.
const STORY_HEADING = /^(Розділ\s+[IVXLC\d]+|Пролог|Епілог)\.\s*(.*)$/i;
const STORY_CARD = /^#мдк\s+(.+):\s*([^:]+)$/i;
const STORY_FLAME = '<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M12 1c1 6 8 9 8 18a8 8 0 0 1-16 0c0-4 2-6 3-9 1 2 2 3 3 3 1-4 0-8 2-12Z"/><path class="flame-core" d="M12 14c1 3 4 4 4 8a4 4 0 0 1-8 0c0-3 3-4 4-8Z"/></svg>';

function createStory(text, games) {
  const story = document.createDocumentFragment();
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const chapters = [];
  let target = story;
  let previous = '';

  if (lines.length && !STORY_HEADING.test(lines[0]) && lines[0].length < 80) {
    const [name, volume] = lines.shift().split(/\.\s+/);
    const title = node('header', 'story-title');
    title.append(node('h3', '', name));
    if (volume) title.append(node('p', '', volume));
    story.append(title);
  }
  const contents = node('nav', 'story-contents');
  contents.setAttribute('aria-label', 'Зміст');
  story.append(contents);

  // Короткий розділ може бути без заголовків усередині.
  if (lines.length && !STORY_HEADING.test(lines[0])) {
    target = node('section', 'story-chapter');
    story.append(target);
  }
  for (const line of lines) {
    const heading = line.match(STORY_HEADING);
    const card = line.match(STORY_CARD);
    if (heading) {
      target = node('section', 'story-chapter');
      const top = node('header');
      top.innerHTML = STORY_FLAME;
      top.append(node('small', '', heading[1]), node('h4', '', heading[2]));
      target.append(top);
      story.append(target);
      chapters.push({ section: target, label: heading[1].replace(/^Розділ\s+/i, ''), name: heading[2] });
    } else if (card) {
      target.append(createStoryCard(card[1], card[2], games));
    } else {
      target.append(node('p', previous.endsWith(':') ? 'story-inscription' : '', line));
    }
    previous = line;
  }

  const goTo = (element) => element.scrollIntoView({ block: 'start', behavior: calmMotion.matches ? 'instant' : 'smooth' });
  contents.hidden = chapters.length < 2;
  contents.append(...chapters.map(({ section, label, name }) => {
    const button = node('button', '', label);
    button.type = 'button';
    button.title = name;
    button.setAttribute('aria-label', `${label}. ${name}`);
    button.addEventListener('click', () => goTo(section));
    return button;
  }));
  if (chapters.length > 1) {
    const back = node('button', 'story-back', 'До змісту ↑');
    back.type = 'button';
    back.addEventListener('click', () => goTo(contents));
    story.append(back);
  }
  return story;
}

// Картинку й посилання беремо з ігор сезонів, якщо назва збігається.
function createStoryCard(game, name, games) {
  const simplify = (value) => value.toLowerCase().replace(/[^\p{L}\d]/gu, '');
  const found = games.find((item) => simplify(item.title) === simplify(game));
  const image = safeUrl(found?.image);
  const url = safeUrl(found?.url);
  const card = node(url ? 'a' : 'div', 'story-card');
  if (url) {
    card.href = url;
    card.target = '_blank';
    card.rel = 'noreferrer';
  }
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
  const caption = node('p');
  caption.append(node('small', '', `#МДК ${game}`), node('b', '', name));
  card.append(caption);
  return card;
}
