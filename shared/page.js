// Спільне для сторінок вікторини та розіграшів: тема, сховище, дрібні помічники.
const TIME_ZONE = 'Europe/Kiev';
const pluralForm = new Intl.PluralRules('uk');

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

function node(tag, className = '', text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function pointsText(points) {
  const word = { one: 'бал', few: 'бали' }[pluralForm.select(points)] || 'балів';
  return `${points.toLocaleString('uk-UA')} ${word}`;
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
applyTheme(document.documentElement.dataset.theme);
