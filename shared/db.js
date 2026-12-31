// Спільний доступ до Supabase для головної, адмінки та DunchLand.
// Ключ публічний: права на зміну даних перевіряє база (див. supabase/setup.sql).
window.DB = (() => {
  const URL_BASE = 'https://ghrcqivsjcoggoqugkqd.supabase.co';
  const KEY = 'sb_publishable_AiKDSajkULgsPSod0etN5w_1kMcyeDE';
  const SESSION_KEY = 'dunchoff-session';
  let refreshing = null;

  function readSession() {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY));
    } catch {
      return null;
    }
  }

  function storeSession(data) {
    const session = {
      access: data.access_token,
      refresh: data.refresh_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return session;
  }

  async function send(path, options = {}) {
    const response = await fetch(URL_BASE + path, {
      ...options,
      headers: { apikey: KEY, ...options.headers },
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!response.ok) {
      const error = new Error(data?.message || data?.msg || data?.error_description || `HTTP ${response.status}`);
      error.status = response.status;
      error.code = data?.error_code || data?.code || '';
      throw error;
    }
    return data;
  }

  function requestToken(grant, body) {
    return send(`/auth/v1/token?grant_type=${grant}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  async function getToken() {
    const session = readSession();
    if (!session) return null;
    if (session.expiresAt - Date.now() > 60000) return session.access;
    refreshing ??= requestToken('refresh_token', { refresh_token: session.refresh })
      .then((data) => storeSession(data).access)
      .catch((error) => {
        if (error.status >= 400 && error.status < 500 && error.status !== 429) {
          localStorage.removeItem(SESSION_KEY);
          return null;
        }
        throw error;
      })
      .finally(() => { refreshing = null; });
    return refreshing;
  }

  // Запит від імені адміна. Без активного входу навіть не надсилається.
  async function authed(path, options = {}) {
    const token = await getToken();
    if (!token) {
      const error = new Error('Потрібно увійти');
      error.status = 401;
      throw error;
    }
    return send(path, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } });
  }

  function write(method, path, body, prefer) {
    return authed(`/rest/v1/${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Prefer: prefer || 'return=representation' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  return {
    read: (path) => send(`/rest/v1/${path}`),
    callFunction: (name) => send(`/functions/v1/${name}`),
    callFunctionAsAdmin: (name, body) => authed(`/functions/v1/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    readAsAdmin: (path) => authed(`/rest/v1/${path}`),
    write,
    hasSession: () => Boolean(readSession()),
    isAdmin: async () => (await write('POST', 'rpc/is_admin', {})) === true,
    async signIn(email, password) {
      storeSession(await requestToken('password', { email, password }));
    },
    async signOut() {
      try {
        await authed('/auth/v1/logout?scope=local', { method: 'POST' });
      } catch (error) {
        console.warn('Сесію закрито лише в цьому браузері', error);
      }
      localStorage.removeItem(SESSION_KEY);
    },
    async uploadCover(blob) {
      const name = `${crypto.randomUUID()}.jpg`;
      await authed(`/storage/v1/object/event-covers/${name}`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=31536000' },
        body: blob,
      });
      return `${URL_BASE}/storage/v1/object/public/event-covers/${name}`;
    },
    describeError(error) {
      if (error.code === 'invalid_credentials') return 'Неправильна пошта або пароль.';
      if (error.code === 'email_not_confirmed') return 'Пошту не підтверджено. Підтвердь користувача в Supabase.';
      if (error.status === 429) return 'Забагато спроб. Зачекай хвилину й спробуй ще раз.';
      if (error.status === 401) return 'Вхід завершився. Увійди ще раз.';
      if (error.status === 403) return 'У цього акаунта немає прав на зміни.';
      if (error.status === 404) return 'У базі бракує таблиць. Запусти supabase/setup.sql.';
      if (!error.status) return 'База не відповідає. Перевір інтернет і чи запущений проєкт Supabase.';
      return `Помилка бази: ${error.message}`;
    },
  };
})();
