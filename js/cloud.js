(() => {
  'use strict';

  const CONFIG_KEY = 'kawaii-planner-cloud-config-v1';
  const TABLE = 'kawaii_planner_state';
  const PENDING_KEY = 'kawaii-planner-cloud-pending-v1';
  let client = null;
  let currentUser = null;
  let channel = null;
  let saveTimer = null;
  let applyingRemote = false;
  let installPrompt = null;

  const $ = (selector) => document.querySelector(selector);
  const readConfig = () => {
    try { return JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}'); }
    catch { return {}; }
  };
  const setStatus = (message, kind = 'idle') => {
    const label = $('#cloud-status-text');
    const dot = $('#cloud-status-dot');
    if (label) label.textContent = message;
    if (dot) dot.dataset.status = kind;
  };
  const getState = () => window.KawaiiPlannerGetState?.() || {};
  const meaningful = (value) => {
    if (!value || typeof value !== 'object') return false;
    return Boolean(
      Number(value.coins) || Number(value.xp) ||
      Object.values(value.days || {}).some(items => Array.isArray(items) && items.length) ||
      Object.values(value.diaryEntries || {}).some(entry => entry?.blocks?.length) ||
      (value.goals || []).length || (value.events || []).length ||
      (value.bank || []).length || (value.stickyNotes || []).length ||
      (value.rewards || []).length || (value.rewardHistory || []).length
    );
  };
  const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.keys(value).sort().reduce((result, key) => { result[key] = canonical(value[key]); return result; }, {}) : value;
  const snapshot = (value) => JSON.stringify(canonical(value || {}));
  function updatePanel() {
    const config = readConfig();
    const url = $('#cloud-url');
    const key = $('#cloud-key');
    if (url && !url.value) url.value = config.url || '';
    if (key && !key.value) key.value = config.anonKey || '';
    const auth = $('#cloud-auth-controls');
    const account = $('#cloud-account-controls');
    if (auth) auth.hidden = Boolean(currentUser);
    if (account) account.hidden = !currentUser;
    const email = $('#cloud-account-email');
    if (email) email.textContent = currentUser?.email || '';
    const installButton = $('#install-app');
    if (installButton) installButton.textContent = installPrompt ? 'Установить приложение' : 'Как установить приложение';
  }
  function mount() {
    updatePanel();
    if (client && !currentUser) setStatus('Облако подключено. Войди в аккаунт для синхронизации.');
    else if (!client) setStatus('Пока только на этом устройстве', 'idle');
  }
  function createClient() {
    const config = readConfig();
    if (!config.url || !config.anonKey) {
      client = null;
      currentUser = null;
      return false;
    }
    if (!window.supabase?.createClient) {
      setStatus('Не удалось загрузить клиент облака. Проверь подключение к интернету.', 'error');
      return false;
    }
    try {
      client = window.supabase.createClient(config.url, config.anonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      client.auth.onAuthStateChange((event, session) => {
        currentUser = session?.user || null;
        updatePanel();
        if (event === 'SIGNED_OUT') {
          if (channel) client.removeChannel(channel);
          channel = null;
          setStatus('Вы вышли. Данные остались на этом устройстве.', 'idle');
        } else if (session && event === 'SIGNED_IN') {
          queueMicrotask(() => loadCloudState());
        }
      });
      return true;
    } catch (error) {
      setStatus(error.message || 'Не удалось подключиться к облаку.', 'error');
      return false;
    }
  }
  async function connectConfiguredClient() {
    if (!createClient()) return;
    const { data, error } = await client.auth.getSession();
    if (error) {
      setStatus('Ошибка авторизации: ' + error.message, 'error');
      return;
    }
    currentUser = data.session?.user || null;
    updatePanel();
    if (currentUser) await loadCloudState();
    else setStatus('Облако подключено. Войди в аккаунт для синхронизации.');
  }
  async function saveConfiguration() {
    const url = ($('#cloud-url')?.value || '').trim().replace(/\/$/, '');
    const anonKey = ($('#cloud-key')?.value || '').trim();
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.supabase.co')) {
        throw new Error('Введи HTTPS-адрес проекта вида https://xxxxx.supabase.co');
      }
    } catch (error) {
      setStatus(error.message || 'Проверь адрес Supabase.', 'error');
      return;
    }
    if (!anonKey) {
      setStatus('Добавь публичный ключ publishable (или anon).', 'error');
      return;
    }
    localStorage.setItem(CONFIG_KEY, JSON.stringify({ url, anonKey }));
    if (channel && client) await client.removeChannel(channel);
    channel = null;
    client = null;
    currentUser = null;
    await connectConfiguredClient();
    updatePanel();
  }
  async function loadCloudState() {
    if (!client || !currentUser) return;
    setStatus('Проверяю облачную копию…', 'busy');
    const { data, error } = await client
      .from(TABLE)
      .select('data, updated_at')
      .eq('user_id', currentUser.id)
      .maybeSingle();
    if (error) {
      setStatus('Не удалось прочитать облако: ' + error.message, 'error');
      return;
    }
    if (!data) {
      await saveCloudState();
      subscribeToCloud();
      return;
    }
    const localState = getState();
    const cloudState = data.data || {};
    if (localStorage.getItem(PENDING_KEY) === currentUser.id) {
      await saveCloudState();
    } else if (meaningful(localState) && snapshot(localState) !== snapshot(cloudState)) {
      const useCloud = window.confirm(
        'В облаке уже есть планер с данными. Нажми OK, чтобы загрузить облачную копию на это устройство. Нажми «Отмена», чтобы сохранить текущие данные этого устройства в облако.'
      );
      if (useCloud) applyRemoteState(cloudState);
      else await saveCloudState();
    } else {
      applyRemoteState(cloudState);
    }
    subscribeToCloud();
  }
  function applyRemoteState(remote) {
    if (!remote || typeof remote !== 'object') return;
    applyingRemote = true;
    try {
      window.KawaiiPlannerSetState?.(remote);
      setStatus('Все данные синхронизированы', 'online');
    } catch (error) {
      setStatus('Не удалось применить облачные данные: ' + error.message, 'error');
    } finally {
      applyingRemote = false;
    }
  }
  async function saveCloudState() {
    if (!client || !currentUser || applyingRemote) return;
    const payload = {
      user_id: currentUser.id,
      data: getState(),
      updated_at: new Date().toISOString()
    };
    setStatus('Сохраняю изменения…', 'busy');
    const { error } = await client.from(TABLE).upsert(payload, { onConflict: 'user_id' });
    if (error) {
      localStorage.setItem(PENDING_KEY, currentUser.id);
      setStatus('Не удалось сохранить в облако: ' + error.message, 'error');
      return;
    }
    localStorage.removeItem(PENDING_KEY);
    setStatus('Сохранено в облаке', 'online');
  }
  function scheduleSave() {
    if (!client || !currentUser || applyingRemote) return;
    localStorage.setItem(PENDING_KEY, currentUser.id);
    clearTimeout(saveTimer);
    setStatus('Есть изменения, синхронизирую…', 'busy');
    saveTimer = setTimeout(() => saveCloudState(), 900);
  }
  function subscribeToCloud() {
    if (!client || !currentUser) return;
    if (channel) client.removeChannel(channel);
    channel = client.channel('kawaii-planner-' + currentUser.id)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: TABLE,
        filter: 'user_id=eq.' + currentUser.id
      }, payload => {
        const remote = payload.new?.data;
        if (!remote || applyingRemote) return;
        if (localStorage.getItem(PENDING_KEY) === currentUser.id) { scheduleSave(); return; }
        if (snapshot(remote) !== snapshot(getState())) {
          clearTimeout(saveTimer);
          applyRemoteState(remote);
        }
      })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') setStatus('Онлайн · изменения синхронизируются', 'online');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setStatus('Нет связи с синхронизацией. Локальные данные сохранены.', 'error');
      });
  }
  async function signIn() {
    if (!client && !createClient()) {
      setStatus('Сначала сохрани настройки подключения к Supabase.', 'error');
      return;
    }
    const email = ($('#cloud-email')?.value || '').trim();
    const password = $('#cloud-password')?.value || '';
    if (!email || !password) {
      setStatus('Введи почту и пароль.', 'error');
      return;
    }
    setStatus('Выполняю вход…', 'busy');
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) setStatus('Не удалось войти: ' + error.message, 'error');
    else {
      currentUser = (await client.auth.getSession()).data.session?.user || null;
      updatePanel();
    }
  }
  async function signUp() {
    if (!client && !createClient()) {
      setStatus('Сначала сохрани настройки подключения к Supabase.', 'error');
      return;
    }
    const email = ($('#cloud-email')?.value || '').trim();
    const password = $('#cloud-password')?.value || '';
    if (!email || password.length < 8) {
      setStatus('Введи почту и пароль не короче 8 символов.', 'error');
      return;
    }
    setStatus('Создаю аккаунт…', 'busy');
    const { data, error } = await client.auth.signUp({ email, password });
    if (error) setStatus('Не удалось создать аккаунт: ' + error.message, 'error');
    else if (!data.session) setStatus('Аккаунт создан. Подтверди почту по письму, затем войди.', 'online');
    else {
      currentUser = data.user;
      updatePanel();
    }
  }
  async function signOut() {
    if (!client) return;
    const { error } = await client.auth.signOut();
    if (error) setStatus('Не удалось выйти: ' + error.message, 'error');
  }
  async function syncNow() {
    if (!currentUser) {
      setStatus('Сначала войди в аккаунт.', 'error');
      return;
    }
    clearTimeout(saveTimer);
    await saveCloudState();
  }
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'cloud-save-config') { event.preventDefault(); saveConfiguration(); }
    else if (button.id === 'cloud-sign-in') { signIn(); }
    else if (button.id === 'cloud-sign-up') { signUp(); }
    else if (button.id === 'cloud-sign-out') { signOut(); }
    else if (button.id === 'cloud-sync-now') { syncNow(); }
    else if (button.id === 'install-app') {
      if (installPrompt) {
        installPrompt.prompt();
        installPrompt.userChoice.finally(() => { installPrompt = null; updatePanel(); });
      } else {
        setStatus('На телефоне: меню браузера → «Установить приложение» или «Добавить на главный экран». На ПК: значок установки в адресной строке браузера.', 'idle');
      }
    }
  });
  document.addEventListener('submit', event => {
    if (event.target.id === 'cloud-config-form' || event.target.id === 'cloud-auth-form') event.preventDefault();
  });
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    updatePanel();
  });
  window.addEventListener('online', () => {
    if (currentUser && localStorage.getItem(PENDING_KEY) === currentUser.id) syncNow();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    updatePanel();
    setStatus('Приложение установлено', 'online');
  });

  window.KawaiiCloud = { mount, scheduleSave, connect: connectConfiguredClient };
  if (readConfig().url && readConfig().anonKey) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', connectConfiguredClient, { once: true });
    else connectConfiguredClient();
  }
})();