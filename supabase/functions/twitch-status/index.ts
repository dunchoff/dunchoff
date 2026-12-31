// Каже сайту, чи йде зараз стрім на Twitch, у що граємо, скільки глядачів і фоловерів.
// Секрети в Supabase: TWITCH_CLIENT_ID і TWITCH_CLIENT_SECRET (із застосунку на dev.twitch.tv).
// На сайт потрапляє лише те, що й так видно на сторінці каналу.

const CHANNEL = 'dunchoff';
const FRESH_MS = 60 * 1000;
// Якщо Twitch не відповідає, недовго показуємо останній відомий стан, а потім нічого.
const USABLE_MS = 5 * 60 * 1000;
const RETRY_MS = 20 * 1000;

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type',
  'Content-Type': 'application/json; charset=utf-8',
};

let memory = null;
let refreshing = null;
let failedAt = 0;
let token = null;
let userId = null;

function reply(body, status = 200, maxAge = 0) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...HEADERS, 'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store' },
  });
}

async function getToken() {
  if (token && token.expiresAt > Date.now()) return token.value;
  const response = await fetch('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: Deno.env.get('TWITCH_CLIENT_ID').trim(),
      client_secret: Deno.env.get('TWITCH_CLIENT_SECRET').trim(),
      grant_type: 'client_credentials',
    }),
    signal: AbortSignal.timeout(8000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`Twitch не прийняв ключі: ${response.status} ${data.message}`);
  token = { value: data.access_token, expiresAt: Date.now() + (data.expires_in - 300) * 1000 };
  return token.value;
}

async function twitch(path, retry = true) {
  const response = await fetch(`https://api.twitch.tv/helix/${path}`, {
    headers: { 'Client-Id': Deno.env.get('TWITCH_CLIENT_ID').trim(), Authorization: `Bearer ${await getToken()}` },
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 401 && retry) {
    token = null;
    return twitch(path, false);
  }
  const data = await response.json();
  if (!response.ok) throw new Error(`Twitch ${response.status}: ${data.message}`);
  return data;
}

async function loadFollowers() {
  try {
    userId ??= (await twitch(`users?login=${CHANNEL}`)).data[0].id;
    return (await twitch(`channels/followers?broadcaster_id=${userId}&first=1`)).total ?? null;
  } catch (error) {
    console.warn('Кількість фоловерів недоступна:', error.message);
    return memory?.status.followers ?? null;
  }
}

async function loadStatus() {
  // Спершу ключ, щоб два запити нижче не просили його одночасно.
  await getToken();
  const [streams, followers] = await Promise.all([twitch(`streams?user_login=${CHANNEL}`), loadFollowers()]);
  const stream = streams.data.find((item) => item.type === 'live');
  return {
    live: Boolean(stream),
    game: stream?.game_name || '',
    title: stream?.title || '',
    viewers: stream?.viewer_count ?? null,
    followers,
  };
}

function refresh() {
  refreshing ??= loadStatus()
    .then((status) => { memory = { status, at: Date.now() }; })
    .catch((error) => {
      failedAt = Date.now();
      console.error('Не вдалося дізнатися статус:', error.message);
    })
    .finally(() => { refreshing = null; });
  return refreshing;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (request.method !== 'GET') return reply({ error: 'method_not_allowed' }, 405);
  if (!Deno.env.get('TWITCH_CLIENT_ID') || !Deno.env.get('TWITCH_CLIENT_SECRET')) return reply({ error: 'secrets_missing' }, 503);

  const age = () => (memory ? Date.now() - memory.at : Infinity);
  if (age() > FRESH_MS && Date.now() - failedAt > RETRY_MS) await refresh();
  return age() < USABLE_MS ? reply(memory.status, 200, 30) : reply({ error: 'status_unavailable' }, 503);
});
