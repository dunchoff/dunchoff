// Віддає сайту список фільмів і серіалів із Notion.
// Секрети в Supabase: NOTION_TOKEN (ключ інтеграції) і NOTION_DATABASE_URL (посилання на таблицю).
// На сайт потрапляють лише поля з toItem(). Cast & Creators і Quotes не передаються.

const NOTION = 'https://api.notion.com/v1';
const FRESH_MS = 10 * 60 * 1000;
// Notion дає тимчасові адреси постерів на годину, тож старішу копію спершу оновлюємо.
const USABLE_MS = 45 * 60 * 1000;
const RETRY_MS = 60 * 1000;

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type',
  'Content-Type': 'application/json; charset=utf-8',
};

let memory = null;
let refreshing = null;
let failedAt = 0;

function reply(body, status = 200, maxAge = 0) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...HEADERS, 'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store' },
  });
}

async function notion(path, body = undefined, attempt = 0) {
  const response = await fetch(NOTION + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${Deno.env.get('NOTION_TOKEN')}`,
      'Notion-Version': '2025-09-03',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 429 && attempt < 3) {
    const seconds = Math.min(5, Number(response.headers.get('Retry-After')) || 1);
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    return notion(path, body, attempt + 1);
  }
  const data = await response.json();
  if (!response.ok) throw new Error(`Notion ${response.status} ${data.code}: ${data.message}`);
  return data;
}

async function queryAll(sourceId) {
  const pages = [];
  let cursor;
  do {
    const data = await notion(`/data_sources/${sourceId}/query`, { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
    pages.push(...data.results);
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor);
  return pages.filter((page) => page.object === 'page' && !page.in_trash);
}

const plain = (parts) => (parts || []).map((part) => part.plain_text).join('').trim();

function pageTitle(page) {
  const property = Object.values(page.properties).find((item) => item.type === 'title');
  return plain(property?.title);
}

function readRating(property) {
  if (!property) return null;
  const value = property.type === 'formula' ? property.formula[property.formula.type] : property[property.type];
  if (value == null) return null;
  if (Array.isArray(value)) return plain(value) || null;
  if (typeof value === 'object') return value.name || null;
  return value;
}

function readPoster(property) {
  if (property?.type === 'url') return property.url || '';
  const file = property?.files?.[0];
  return file?.external?.url || file?.file?.url || '';
}

function toItem(page, genres) {
  const field = page.properties;
  const genre = field.Genre;
  const names = genre?.type === 'relation'
    ? genre.relation.map((link) => genres.get(link.id))
    : (genre?.multi_select || (genre?.select ? [genre.select] : [])).map((option) => option.name);
  return {
    title: pageTitle(page),
    date: field.Date?.date?.start?.slice(0, 10) || '',
    genres: names.filter(Boolean),
    poster: readPoster(field.Poster),
    status: field.Status?.status?.name || field.Status?.select?.name || '',
    favorite: field.Favorite?.checkbox === true,
    rating: readRating(field.Rating),
  };
}

async function loadFromNotion() {
  const link = Deno.env.get('NOTION_DATABASE_URL') || '';
  const id = link.split('?')[0].replace(/-/g, '').match(/[0-9a-f]{32}(?![0-9a-f])/i)?.[0];
  if (!Deno.env.get('NOTION_TOKEN') || !id) throw new Error('Не задано NOTION_TOKEN або NOTION_DATABASE_URL');

  const database = await notion(`/databases/${id}`);
  const sourceId = database.data_sources?.[0]?.id;
  if (!sourceId) throw new Error('Інтеграція не бачить даних цієї таблиці');
  const source = await notion(`/data_sources/${sourceId}`);

  // Жанри лежать в окремій таблиці Notion. Без доступу до неї список працює, але без жанрів.
  const genres = new Map();
  const genreSource = source.properties.Genre?.relation?.data_source_id;
  if (genreSource) {
    try {
      for (const page of await queryAll(genreSource)) genres.set(page.id, pageTitle(page));
    } catch (error) {
      console.warn('Жанри недоступні:', error.message);
    }
  }
  return (await queryAll(sourceId))
    .map((page) => toItem(page, genres))
    .filter((item) => item.title)
    .sort((a, b) => b.date.localeCompare(a.date));
}

function cacheRequest(query, options = {}) {
  const secrets = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
  const secret = secrets.default;
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  return fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/site_list_cache${query}`, {
    ...options,
    headers: {
      ...(secret ? { apikey: secret } : { apikey: legacy, Authorization: `Bearer ${legacy}` }),
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
}

async function readCache() {
  if (memory && Date.now() - memory.at < FRESH_MS) return memory;
  try {
    const response = await cacheRequest('?id=eq.main&select=items,updated_at');
    if (!response.ok) throw new Error(await response.text());
    const [row] = await response.json();
    if (row) memory = { items: row.items, at: Date.parse(row.updated_at) };
  } catch (error) {
    console.warn('Копія списку недоступна:', error.message);
  }
  return memory;
}

function refresh() {
  refreshing ??= (async () => {
    try {
      const items = await loadFromNotion();
      memory = { items, at: Date.now() };
      const response = await cacheRequest('', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ id: 'main', items, updated_at: new Date(memory.at).toISOString() }),
      });
      if (!response.ok) console.warn('Копію списку не збережено:', await response.text());
      return memory;
    } catch (error) {
      failedAt = Date.now();
      console.error('Не вдалося оновити список:', error.message);
      throw error;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (request.method !== 'GET') return reply({ error: 'method_not_allowed' }, 405);

  const cached = await readCache();
  const age = cached ? Date.now() - cached.at : Infinity;
  if (age < FRESH_MS) return reply({ items: cached.items }, 200, 60);

  if (Date.now() - failedAt > RETRY_MS) {
    const update = refresh();
    if (age < USABLE_MS) {
      // Відвідувач одразу бачить копію, а нова готується у фоні.
      const background = update.catch(() => {});
      globalThis.EdgeRuntime?.waitUntil(background);
      return reply({ items: cached.items });
    }
    try {
      return reply({ items: (await update).items }, 200, 60);
    } catch {
      // Нижче віддаємо стару копію, якщо вона є.
    }
  }
  return cached ? reply({ items: cached.items }) : reply({ error: 'list_unavailable' }, 503);
});
