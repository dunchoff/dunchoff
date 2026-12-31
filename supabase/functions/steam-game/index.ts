// Шукає гру в Steam для адмінки: за назвою або за посиланням на сторінку гри.
// Відповідає лише адміну. Секрети не потрібні.

const STEAM = 'https://store.steampowered.com';
const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

function reply(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

async function isAdmin(request) {
  const authorization = request.headers.get('Authorization');
  if (!authorization) return false;
  const response = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/is_admin`, {
    method: 'POST',
    headers: { apikey: request.headers.get('apikey') || '', Authorization: authorization, 'Content-Type': 'application/json' },
    body: '{}',
  });
  return response.ok && (await response.json()) === true;
}

async function steam(path) {
  const response = await fetch(STEAM + path, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Steam ${response.status}`);
  return response.json();
}

const simplify = (text) => text.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');

async function findId(query) {
  const linked = query.match(/store\.steampowered\.com\/app\/(\d+)/i);
  if (linked) return linked[1];
  const { items = [] } = await steam(`/api/storesearch/?l=english&cc=UA&term=${encodeURIComponent(query)}`);
  const apps = items.filter((item) => item.type === 'app');
  // На запит «Hades» Steam першою дає Hades II, тому точна назва має перевагу.
  return (apps.find((item) => simplify(item.name) === simplify(query)) || apps[0])?.id;
}

async function findGame(query) {
  const id = await findId(query);
  if (!id) return null;
  const details = (await steam(`/api/appdetails?appids=${id}&filters=basic&l=english`))?.[id];
  if (!details?.success) return null;
  return { title: details.data.name, image: details.data.header_image, url: `${STEAM}/app/${id}/` };
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (request.method !== 'POST') return reply({ message: 'method_not_allowed' }, 405);
  try {
    if (!(await isAdmin(request))) return reply({ message: 'forbidden' }, 403);
    const { query } = await request.json().catch(() => ({}));
    if (typeof query !== 'string' || !query.trim() || query.length > 300) return reply({ message: 'bad_query' }, 400);
    return reply({ game: await findGame(query.trim()) });
  } catch (error) {
    console.error('Пошук у Steam не вдався:', error.message);
    return reply({ message: 'steam_unavailable' }, 502);
  }
});
