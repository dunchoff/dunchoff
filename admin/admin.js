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

let events = [];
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
}

async function loadEvents() {
  events = await DB.readAsAdmin('site_events?select=*&order=sort_order.asc,id.asc');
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
    state.textContent = [STATUS_LABELS[event.status], event.is_active ? '' : 'Приховано'].filter(Boolean).join(', ') || 'Без статусу';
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
      if (field.cover.files[0]) data.image_url = await DB.uploadCover(await shrinkImage(field.cover.files[0]));
      if (editing) {
        await updateEvent(editing.id, data);
      } else {
        data.sort_order = Math.max(0, ...events.map((event) => event.sort_order)) + 10;
        requireRows(await DB.write('POST', 'site_events', data));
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
