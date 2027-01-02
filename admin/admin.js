const $ = (selector) => document.querySelector(selector);
const SITE_ROOT = new URL('../', location.href);
const STATUS_LABELS = { live: 'Іде зараз', soon: 'Скоро', done: 'Завершено' };
const LINKS = { twitch: 'Twitch', telegram: 'Telegram', discord: 'Discord', youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', x: 'X' };
const PROFILE_DEFAULTS = {
  lead: 'Стример і вчитель із Черкас.',
  about: 'Мене звати Владислав, мені 30, закінчив фізмат. На стрімах буває Hearthstone, Fortnite, Dota 2, CS і сингл-ігри, а ще багато IRL. Граю у своє задоволення, і кожен глядач може знайти щось для себе.',
  links: {
    twitch: 'https://www.twitch.tv/dunchoff',
    telegram: 'https://t.me/dunchoff_live',
    discord: 'https://discord.com/invite/kcfPedFGNf',
    youtube: 'https://www.youtube.com/@dunchoff',
    tiktok: 'https://www.tiktok.com/@dunchoff',
    instagram: 'https://www.instagram.com/dunchoff/',
    x: 'https://x.com/dunchoff',
  },
};

const COLORS = { violet: 'Фіолетовий', blue: 'Синій', green: 'Зелений', gold: 'Золотий', orange: 'Помаранчевий', red: 'Червоний', pink: 'Рожевий', gray: 'Сірий' };

let events = [];
// Приховані розділи лежать окремим вимкненим записом, який база віддає лише адміну.
const DRAFT = 'draft:';
let drafts = new Map();
let editing = null;
let previewUrl = '';

function showMessage(text, isError = false) {
  const box = $('#message');
  box.textContent = text;
  box.classList.toggle('error', isError);
  box.hidden = !text;
}

function showScreen(isAdmin) {
  $('#login').hidden = isAdmin;
  $('#workspace').hidden = !isAdmin;
  $('#sign-out').hidden = !isAdmin;
}

function fail(error) {
  console.error(error);
  if (error.status === 401) {
    if ($('#editor').open) $('#editor').close();
    showScreen(false);
  }
  showMessage(DB.describeError(error), true);
}

// Блокує кнопки на час запиту, щоб дія не виконалась двічі.
async function busy(scope, action) {
  const controls = [...scope.querySelectorAll('button')].filter((button) => !button.disabled);
  controls.forEach((button) => { button.disabled = true; });
  try {
    return await action();
  } finally {
    controls.forEach((button) => { button.disabled = false; });
  }
}

// Якщо база не змінила жодного рядка, прав немає або запис уже видалено.
function requireRows(rows) {
  if (!Array.isArray(rows) || !rows.length) throw Object.assign(new Error('Нічого не змінено'), { status: 403 });
  return rows;
}

function linkProblem(value) {
  if (!value || value === '#' || /^https?:\/\/\S+$/i.test(value)) return '';
  if (!/^[a-z][a-z\d+.-]*:|^\/\/|\s/i.test(value) && value.includes('/')) return '';
  return 'Посилання має починатися з https:// або вести на сторінку сайту, наприклад pages/dunchland/index.html.';
}

function resolveImage(value) {
  try {
    const url = new URL(value || 'assets/images/logo-mark.png', SITE_ROOT);
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

async function openWorkspace() {
  if (!(await DB.isAdmin())) {
    await DB.signOut();
    showScreen(false);
    showMessage('Акаунт існує, але не має прав адміна. Запусти supabase/add_admin.sql зі своєю поштою.', true);
    return;
  }
  await Promise.all([loadEvents(), loadProfile()]);
  showScreen(true);
  AdminGiveaway.load();
}

async function loadEvents() {
  const rows = await DB.readAsAdmin('site_events?select=*&order=sort_order.asc,id.asc');
  const isDraft = (row) => row.link_url.startsWith(DRAFT);
  drafts = new Map(rows.filter(isDraft).map((row) => [Number(row.link_url.slice(DRAFT.length)), row]));
  events = rows.filter((row) => !isDraft(row));
  renderRows();
}

function renderRows() {
  $('#rows').replaceChildren(...events.map((event, index) => {
    const row = document.createElement('article');
    row.className = `row${event.is_active ? '' : ' is-hidden'}`;
    const image = document.createElement('img');
    image.src = resolveImage(event.image_url);
    image.alt = '';
    const text = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = event.title;
    const state = document.createElement('p');
    const hidden = drafts.get(event.id)?.sections.length;
    state.textContent = [STATUS_LABELS[event.status], event.is_active ? '' : 'Приховано', hidden ? `прихованих розділів: ${hidden}` : ''].filter(Boolean).join(', ') || 'Без статусу';
    text.append(title, state);

    const actions = document.createElement('div');
    actions.className = 'row-actions';
    const add = (label, action, { name = label, disabled = false, danger = false } = {}) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `button${danger ? ' danger' : ''}`;
      button.textContent = label;
      button.setAttribute('aria-label', `${name}: ${event.title}`);
      button.disabled = disabled;
      button.addEventListener('click', action);
      actions.append(button);
    };
    add('↑', () => move(index, -1), { name: 'Вище', disabled: index === 0 });
    add('↓', () => move(index, 1), { name: 'Нижче', disabled: index === events.length - 1 });
    add('Змінити', () => openEditor(event));
    add('Видалити', () => remove(event), { danger: true });
    row.append(image, text, actions);
    return row;
  }));
  if (!events.length) $('#rows').textContent = 'Івентів ще немає. Додай перший.';
}

// Розділи івенту разом із прихованими, кожен на своєму місці.
function allSections(event) {
  const sections = (event.sections || []).filter((section) => !MARATHON.isSaved(section));
  for (const { place, ...section } of drafts.get(event.id)?.sections || []) sections.splice(place, 0, { ...section, is_hidden: true });
  return sections;
}

async function saveDraft(event, sections) {
  const draft = drafts.get(event.id);
  if (!draft && !sections.length) return;
  if (draft) return updateEvent(draft.id, { sections });
  const [row] = requireRows(await DB.write('POST', 'site_events', {
    title: `Приховане: ${event.title}`, link_url: DRAFT + event.id, is_active: false, sort_order: 9999, sections,
  }));
  drafts.set(event.id, row);
}

function updateEvent(id, changes) {
  return DB.write('PATCH', `site_events?id=eq.${id}`, { ...changes, updated_at: new Date().toISOString() }).then(requireRows);
}

async function move(index, step) {
  const order = [...events];
  [order[index], order[index + step]] = [order[index + step], order[index]];
  await busy($('#workspace'), async () => {
    try {
      const changed = order.map((event, position) => ({ event, sort: (position + 1) * 10 })).filter(({ event, sort }) => event.sort_order !== sort);
      await Promise.all(changed.map(({ event, sort }) => updateEvent(event.id, { sort_order: sort })));
      showMessage('Порядок збережено.');
    } catch (error) {
      fail(error);
    }
    await loadEvents().catch(fail);
  });
}

async function remove(event) {
  if (!confirm(`Видалити «${event.title}» назавжди? Щоб лише прибрати із сайту, вимкни показ у редагуванні.`)) return;
  await busy($('#workspace'), async () => {
    try {
      requireRows(await DB.write('DELETE', `site_events?id=eq.${event.id}`));
      const draft = drafts.get(event.id);
      if (draft) requireRows(await DB.write('DELETE', `site_events?id=eq.${draft.id}`));
      showMessage('Івент видалено.');
      await loadEvents();
    } catch (error) {
      fail(error);
    }
  });
}

function setPreview(url, isTemporary = false) {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = isTemporary ? url : '';
  $('#cover-preview').hidden = !url;
  if (url) $('#cover-preview').src = url;
}

// Поле sections з'являється в базі після supabase/event_sections.sql.
function hasSections() {
  return !events.length || 'sections' in events[0];
}

// Пошуки в Steam, на які треба дочекатися перед збереженням.
const searches = new Set();

function createGameRow(game) {
  const row = document.createElement('div');
  row.className = 'game-row';
  const image = document.createElement('img');
  image.alt = '';
  const title = document.createElement('input');
  title.setAttribute('aria-label', 'Назва гри');
  title.maxLength = 160;
  const button = (label, name, action) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'button';
    element.textContent = label;
    element.setAttribute('aria-label', name);
    element.addEventListener('click', action);
    return element;
  };
  row.setGame = (data) => {
    row.steam = { image: data.image || '', url: data.url || '' };
    title.value = data.title;
    image.hidden = !row.steam.image;
    if (row.steam.image) image.src = row.steam.image;
  };
  row.getGame = () => ({ title: title.value.trim(), ...row.steam });
  row.setGame(game);
  row.append(
    image, title,
    button('↑', 'Гру вище', () => row.previousElementSibling?.before(row)),
    button('↓', 'Гру нижче', () => row.nextElementSibling?.after(row)),
    button('✕', 'Прибрати гру', () => row.remove()),
  );
  return row;
}

// Підставляє назву, картинку й посилання зі Steam. Повертає текст проблеми або порожній рядок.
async function fillFromSteam(row, query) {
  row.classList.add('is-loading');
  try {
    const { game } = await DB.callFunctionAsAdmin('steam-game', { query });
    if (!game) return `У Steam не знайдено «${query}». Встав посилання на сторінку гри.`;
    row.setGame(game);
    return '';
  } catch (error) {
    console.error(error);
    if (error.status === 401) return DB.describeError(error);
    return error.status === 502 ? 'Steam зараз не відповідає. Спробуй трохи пізніше.' : 'Пошук у Steam недоступний. Перевір, чи додано функцію steam-game у Supabase.';
  } finally {
    row.classList.remove('is-loading');
  }
}

function createGameEditor(games) {
  const box = document.createElement('div');
  box.className = 'game-editor';
  const list = document.createElement('div');
  list.className = 'game-rows';
  list.append(...games.map(createGameRow));
  const input = document.createElement('input');
  input.placeholder = 'Назва гри або посилання Steam';
  input.setAttribute('aria-label', 'Додати гру: назва або посилання Steam');
  input.dataset.newGame = '';
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'button';
  add.textContent = 'Додати гру';
  const findAll = document.createElement('button');
  findAll.type = 'button';
  findAll.className = 'button';
  findAll.textContent = 'Знайти картинки для решти';
  const note = document.createElement('p');
  note.className = 'hint';
  note.setAttribute('role', 'status');
  const update = () => { findAll.hidden = ![...list.children].some((row) => !row.steam.image); };

  // По черзі, щоб Steam не обмежив запити.
  const search = (jobs) => {
    note.textContent = 'Шукаю в Steam…';
    const work = (async () => {
      const problems = [];
      for (const [row, query] of jobs) problems.push(await fillFromSteam(row, query));
      note.textContent = [...new Set(problems.filter(Boolean))].join(' ');
      update();
    })();
    searches.add(work);
    work.finally(() => searches.delete(work));
  };
  const addGames = (text) => {
    const jobs = text.split('\n').map((line) => line.trim()).filter(Boolean).map((query) => {
      const slug = query.match(/\/app\/\d+\/([^/?#]+)/)?.[1];
      const row = createGameRow({ title: slug ? slug.replace(/_+/g, ' ').trim() : query });
      list.append(row);
      return [row, query];
    });
    input.value = '';
    if (jobs.length) search(jobs);
  };
  add.addEventListener('click', () => addGames(input.value));
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    addGames(input.value);
  });
  // Можна вставити одразу весь список, кожна гра з нового рядка.
  input.addEventListener('paste', (event) => {
    const text = event.clipboardData.getData('text');
    if (!text.trim().includes('\n')) return;
    event.preventDefault();
    addGames(text);
  });
  findAll.addEventListener('click', () => search([...list.children].filter((row) => !row.steam.image).map((row) => [row, row.getGame().title]).filter(([, title]) => title)));
  new MutationObserver(update).observe(list, { childList: true });
  update();

  const controls = document.createElement('div');
  controls.className = 'game-add';
  controls.append(input, add, findAll);
  const heading = document.createElement('p');
  heading.className = 'game-heading';
  heading.textContent = 'Ігри';
  box.append(heading, list, controls, note);
  box.getGames = () => [...list.children].map((row) => row.getGame()).filter((game) => game.title);
  return box;
}

function addSection(section) {
  const box = document.createElement('div');
  box.className = 'section-item';
  const field = (label, element) => {
    const wrapper = document.createElement('label');
    wrapper.append(label, element);
    return wrapper;
  };
  const title = document.createElement('input');
  title.maxLength = 40;
  title.value = section.title || '';
  title.dataset.field = 'title';
  const color = document.createElement('select');
  color.dataset.field = 'color';
  color.append(...Object.entries(COLORS).map(([value, name]) => new Option(name, value)));
  color.value = COLORS[section.color] ? section.color : 'violet';
  const text = document.createElement('textarea');
  text.rows = /^історія/i.test(section.title || '') || section.text?.length > 200 ? 14 : 2;
  text.value = section.text || '';
  text.dataset.field = 'text';
  const link = document.createElement('input');
  link.type = 'url';
  link.placeholder = 'https://t.me/…';
  link.value = section.link_url || '';
  link.dataset.field = 'link_url';
  const games = createGameEditor(section.games || []);

  // Так кнопка виглядатиме на сайті.
  const sample = document.createElement('span');
  sample.className = 'season';
  const showSample = () => {
    sample.textContent = title.value.trim() || 'Без назви';
    sample.dataset.color = color.value;
  };
  title.addEventListener('input', showSample);
  color.addEventListener('change', showSample);
  showSample();

  const actions = document.createElement('div');
  actions.className = 'section-actions';
  const add = (label, name, action, danger = false) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `button${danger ? ' danger' : ''}`;
    button.textContent = label;
    button.setAttribute('aria-label', name);
    button.addEventListener('click', action);
    actions.append(button);
  };
  actions.append(sample);
  add('↑', 'Вище', () => box.previousElementSibling?.before(box));
  add('↓', 'Нижче', () => box.nextElementSibling?.after(box));
  add('Прибрати', 'Прибрати сезон', () => box.remove(), true);

  const hidden = document.createElement('input');
  hidden.type = 'checkbox';
  hidden.checked = Boolean(section.is_hidden);
  hidden.dataset.field = 'is_hidden';
  const check = field('Приховано, бачу лише я. Щоб опублікувати, зніми позначку і збережи', hidden);
  check.className = 'check section-hidden';
  check.prepend(hidden);
  const showHidden = () => box.classList.toggle('is-hidden', hidden.checked);
  hidden.addEventListener('change', showHidden);
  showHidden();

  const grid = document.createElement('div');
  grid.className = 'grid';
  grid.append(field('Назва кнопки', title), field('Колір', color));
  box.append(actions, check, grid, field('Опис', text), field('Посилання на анонс', link), games);
  box.getGames = games.getGames;
  $('#section-list').append(box);
  return title;
}

function readSections() {
  return [...$('#section-list').children].map((box) => {
    const value = (name) => box.querySelector(`[data-field="${name}"]`).value.trim();
    return {
      title: value('title'),
      color: value('color'),
      text: value('text'),
      link_url: value('link_url'),
      games: box.getGames(),
      is_hidden: box.querySelector('[data-field="is_hidden"]').checked,
    };
  });
}

// Марафон: роки й відгук до кожної гри, фільму та серіалу.
function showMarathon(event) {
  const box = $('#marathon');
  box.hidden = event?.id !== MARATHON.EVENT_ID;
  $('#sections').hidden = !box.hidden;
  $('#marathon-list').replaceChildren(...(box.hidden ? [] : MARATHON.getItems(event.sections).map(createMarathonGroup)));
}

function createMarathonGroup(group) {
  const box = document.createElement('div');
  box.className = 'marathon-group';
  const heading = document.createElement('h3');
  heading.textContent = group.title;
  box.append(heading, ...group.items.map(createMarathonItem));
  return box;
}

function createMarathonItem(item) {
  const box = document.createElement('details');
  box.className = 'marathon-item';
  const summary = document.createElement('summary');
  const image = document.createElement('img');
  image.src = resolveImage(`assets/images/resident-evil/${item.id}.jpg`);
  image.alt = '';
  image.loading = 'lazy';
  const title = document.createElement('b');
  title.textContent = `${item.title} (${item.date.match(/\d{4}/)[0]})`;
  const state = document.createElement('small');
  summary.append(image, title, state);

  const checks = document.createElement('div');
  checks.className = 'marathon-years';
  checks.setAttribute('role', 'group');
  checks.setAttribute('aria-label', `Роки: ${item.title}`);
  checks.append(...MARATHON.getYears().map((year) => {
    const label = document.createElement('label');
    label.className = 'check';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = year;
    input.checked = item.years.includes(year);
    label.append(input, String(year));
    return label;
  }));
  const label = document.createElement('label');
  const review = document.createElement('textarea');
  review.rows = 5;
  review.value = item.review;
  review.placeholder = 'Якщо лишити порожнім, значка на сайті не буде.';
  label.append('Відгук', review);

  box.getData = () => ({
    years: [...checks.querySelectorAll('input:checked')].map((input) => Number(input.value)),
    review: review.value.trim(),
  });
  const showState = () => {
    const data = box.getData();
    state.textContent = [data.years.join(', '), data.review && 'є відгук'].filter(Boolean).join(' · ') || 'не позначено';
  };
  box.addEventListener('input', showState);
  showState();
  box.dataset.id = item.id;
  box.append(summary, checks, label);
  return box;
}

function readMarathon() {
  return { kind: MARATHON.KIND, items: Object.fromEntries([...document.querySelectorAll('.marathon-item')].map((box) => [box.dataset.id, box.getData()])) };
}

// Шукає історію останнього тому: у кожного тому вона своя.
function findStory() {
  const titleOf = (box) => box.querySelector('[data-field="title"]').value.trim();
  const boxes = [...$('#section-list').children];
  const start = boxes.findLastIndex((box) => /^(том|сезон)\s*\d/i.test(titleOf(box)));
  return boxes.slice(Math.max(0, start)).find((box) => /^історія/i.test(titleOf(box)));
}

document.querySelectorAll('[data-add-section]').forEach((button) => {
  button.addEventListener('click', () => {
    const kind = button.dataset.addSection;
    const story = findStory();
    if (kind === 'story' && story) return story.querySelector('[data-field="text"]').focus();
    const count = readSections().filter((section) => /^(том|сезон)/i.test(section.title)).length;
    const palette = Object.keys(COLORS).slice(0, 7);
    const title = addSection({
      season: { title: `Том ${count + 1}`, color: palette[count % palette.length] },
      special: { title: 'Спецівент', color: 'gold' },
      story: { title: 'Історія', color: 'gold' },
    }[kind]);
    if (kind === 'story') return title.closest('.section-item').querySelector('[data-field="text"]').focus();
    // Спецівент належить до останнього тому, тож стає перед його історією.
    if (kind === 'special') story?.before(title.closest('.section-item'));
    title.focus();
    title.select();
  });
});

function openEditor(event = null) {
  editing = event;
  const form = $('#event-form');
  form.reset();
  $('#editor-title').textContent = event ? 'Змінити івент' : 'Новий івент';
  $('#editor-error').hidden = true;
  form.elements.title.value = event?.title || '';
  form.elements.summary.value = event?.summary || '';
  form.elements.description.value = event ? event.description || window.EVENT_DESCRIPTIONS?.[event.title] || '' : '';
  form.elements.status.value = event?.status || '';
  form.elements.link_url.value = event && event.link_url !== '#' ? event.link_url : '';
  form.elements.is_active.checked = event ? event.is_active : true;
  const canEditSections = hasSections();
  $('#section-list').replaceChildren();
  $('.section-add').hidden = !canEditSections;
  $('#sections-hint').textContent = canEditSections
    ? 'Кожен том починає новий ряд кнопок, а все після нього належить до цього тому. Впиши назву гри або встав посилання Steam, і картинка додасться сама.'
    : 'Щоб редагувати сезони, запусти supabase/event_sections.sql у Supabase.';
  if (canEditSections) (event ? allSections(event) : []).forEach(addSection);
  showMarathon(event);
  setPreview(event?.image_url ? resolveImage(event.image_url) : '');
  $('#editor').showModal();
}

// Зменшує обкладинку до 960 пікселів, щоб головна лишалася швидкою.
async function shrinkImage(file) {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Object.assign(new Error('Не вдалося прочитати картинку. Спробуй JPG або PNG.'), { isLocal: true });
  });
  const scale = Math.min(1, 960 / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  context.fillStyle = '#171212';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
}

$('#event-form').addEventListener('submit', async (submit) => {
  submit.preventDefault();
  const form = submit.currentTarget;
  const field = form.elements;
  const showError = (text) => {
    $('#editor-error').textContent = text;
    $('#editor-error').hidden = false;
  };
  const link = field.link_url.value.trim();
  const problem = !field.title.value.trim() ? 'Додай назву.' : linkProblem(link);
  if (problem) return showError(problem);
  if ([...form.querySelectorAll('[data-new-game]')].some((input) => input.value.trim())) return showError('Гру вписано, але не додано. Натисни «Додати гру» або очисти поле.');
  if (hasSections() && readSections().some((section) => !section.title)) return showError('Додай назву кожному розділу або прибери зайвий.');


  await busy(form, async () => {
    try {
      const data = {
        title: field.title.value.trim(),
        summary: field.summary.value.trim(),
        description: field.description.value.trim(),
        status: field.status.value,
        link_url: link || '#',
        is_active: field.is_active.checked,
      };
      await Promise.all(searches);
      const hidden = [];
      if (hasSections()) {
        data.sections = [];
        readSections().forEach(({ is_hidden: isHidden, ...section }, place) => {
          if (isHidden) hidden.push({ ...section, place });
          else data.sections.push(section);
        });
        // Без назви, тож серед кнопок івенту цей запис не з'являється.
        if (!$('#marathon').hidden) data.sections.push(readMarathon());
      }
      if (field.cover.files[0]) data.image_url = await DB.uploadCover(await shrinkImage(field.cover.files[0]));
      if (editing) {
        // Спершу пишемо туди, куди розділ переходить, щоб за збою він ніде не загубився.
        const isHiding = hidden.length > (drafts.get(editing.id)?.sections.length || 0);
        if (isHiding) await saveDraft(editing, hidden);
        await updateEvent(editing.id, data);
        if (!isHiding) await saveDraft(editing, hidden);
      } else {
        data.sort_order = Math.max(0, ...events.map((event) => event.sort_order)) + 10;
        const [created] = requireRows(await DB.write('POST', 'site_events', data));
        editing = created;
        await saveDraft(created, hidden);
      }
      $('#editor').close();
      showMessage('Івент збережено.');
      await loadEvents().catch(fail);
    } catch (error) {
      if (error.status === 401) fail(error);
      else showError(error.isLocal ? error.message : DB.describeError(error));
    }
  });
});

$('#event-form').elements.cover.addEventListener('change', (event) => {
  const file = event.target.files[0];
  if (file) setPreview(URL.createObjectURL(file), true);
  else setPreview(editing?.image_url ? resolveImage(editing.image_url) : '');
});
$('#editor').addEventListener('close', () => setPreview(''));
$('#cancel').addEventListener('click', () => $('#editor').close());
$('#add-event').addEventListener('click', () => openEditor());

for (const [key, label] of Object.entries(LINKS)) {
  const wrapper = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'url';
  input.name = `link_${key}`;
  input.placeholder = 'https://…';
  wrapper.append(label, input);
  $('#links').append(wrapper);
}

async function loadProfile() {
  const [saved] = await DB.readAsAdmin('site_profile?id=eq.main&select=*');
  const profile = saved || PROFILE_DEFAULTS;
  const field = $('#profile').elements;
  field.lead.value = profile.lead;
  field.about.value = profile.about;
  for (const key of Object.keys(LINKS)) field[`link_${key}`].value = profile.links?.[key] || '';
}

$('#profile').addEventListener('submit', async (submit) => {
  submit.preventDefault();
  const form = submit.currentTarget;
  const field = form.elements;
  const links = Object.fromEntries(Object.keys(LINKS).map((key) => [key, field[`link_${key}`].value.trim()]));
  const wrong = Object.keys(links).find((key) => links[key] && !/^https?:\/\//i.test(links[key]));
  if (wrong) return showMessage(`Посилання ${LINKS[wrong]} має починатися з https://`, true);
  await busy(form, async () => {
    try {
      requireRows(await DB.write('POST', 'site_profile', {
        id: 'main', lead: field.lead.value.trim(), about: field.about.value.trim(), links, updated_at: new Date().toISOString(),
      }, 'resolution=merge-duplicates,return=representation'));
      showMessage('Профіль збережено.');
    } catch (error) {
      fail(error);
    }
    $('#message').scrollIntoView({ block: 'center' });
  });
});

$('#login').addEventListener('submit', async (submit) => {
  submit.preventDefault();
  const form = submit.currentTarget;
  showMessage('');
  await busy(form, async () => {
    try {
      await DB.signIn(form.elements.email.value.trim(), form.elements.password.value);
      form.elements.password.value = '';
      await openWorkspace();
    } catch (error) {
      fail(error);
    }
  });
});

$('#sign-out').addEventListener('click', async () => {
  await DB.signOut();
  showScreen(false);
  showMessage('');
});

(async () => {
  if (!DB.hasSession()) return showScreen(false);
  try {
    await openWorkspace();
  } catch (error) {
    showScreen(false);
    fail(error);
  }
})();
