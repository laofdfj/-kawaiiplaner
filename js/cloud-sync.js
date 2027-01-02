import { createClient } from '@supabase/supabase-js';

(() => {
  'use strict';
  const PROJECT_URL = 'https://rlsttxqgczzzmddmionb.supabase.co';
  const DEFAULT_PUBLISHABLE_KEY = 'sb_publishable_xNpAsrWzu0klku6gQJhxVQ_D3VyAiWc';
  const DATA_KEY = 'bookavy-planner-v2';
  const KEY_STORAGE = 'kawaii-planner-supabase-publishable-key';
  const DEVICE_STORAGE = 'kawaii-planner-device-id';
  const USER_STORAGE = 'kawaii-planner-last-user';
  const PENDING_STORAGE = 'kawaii-planner-cloud-pending';
  const nativeSetItem = Storage.prototype.setItem;
  const deviceId = localStorage.getItem(DEVICE_STORAGE) || (globalThis.crypto?.randomUUID?.() || ('device-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)));
  nativeSetItem.call(localStorage, DEVICE_STORAGE, deviceId);

  let client = null, user = null, revision = 0, channel = null, authSubscription = null;
  let saveTimer = null, saving = false, saveAgain = false, applyingRemote = false, conflictOpen = false, lastUpdatedAt = null;

  const widget = document.createElement('div');
  widget.className = 'cloud-widget';
  widget.innerHTML = '<button class="cloud-widget-toggle" type="button" aria-expanded="false" aria-label="Облачная синхронизация">☁</button>' +
    '<section class="cloud-widget-panel" aria-label="Облачное сохранение" hidden>' +
    '<header class="cloud-widget-header"><div><b>Облачное сохранение</b><small>Синхронизация телефона и компьютера</small></div><button type="button" class="cloud-widget-close" aria-label="Закрыть">×</button></header>' +
    '<div class="cloud-widget-status" data-state="local">Только на устройстве</div><p class="cloud-widget-detail">Локальная копия работает и без интернета.</p>' +
    '<label for="cloud-publishable-key">Публичный ключ Supabase</label><input id="cloud-publishable-key" type="password" autocomplete="off" placeholder="sb_publishable_…">' +
    '<button class="cloud-widget-button secondary" type="button" data-cloud-save-key>Сохранить ключ</button>' +
    '<small class="cloud-widget-help">Project Settings → API Keys → Publishable key. Не используй пароль базы, secret или service_role.</small>' +
    '<div class="cloud-widget-auth" hidden><label for="cloud-email">Электронная почта</label><input id="cloud-email" type="email" autocomplete="email" placeholder="name@example.com">' +
    '<label for="cloud-password">Пароль</label><input id="cloud-password" type="password" minlength="6" autocomplete="current-password" placeholder="Минимум 6 символов">' +
    '<div class="cloud-widget-actions"><button class="cloud-widget-button" data-cloud-auth="signin" type="button">Войти</button><button class="cloud-widget-button secondary" data-cloud-auth="signup" type="button">Создать аккаунт</button></div>' +
    '<small class="cloud-widget-help">После регистрации может потребоваться подтверждение почты.</small></div>' +
    '<div class="cloud-widget-account" hidden><span>Аккаунт: <b data-cloud-email></b></span><button class="cloud-widget-button secondary" type="button" data-cloud-signout>Выйти</button></div>' +
    '<button class="cloud-widget-sync" type="button" data-cloud-sync-now hidden>Синхронизировать сейчас</button></section>';
  document.body.append(widget);
  const $ = selector => widget.querySelector(selector);

  function status(label, kind, detail) {
    $('.cloud-widget-status').textContent = label;
    $('.cloud-widget-status').dataset.state = kind || 'local';
    if (detail) $('.cloud-widget-detail').textContent = detail;
  }
  function updateWidget() {
    const field = $('#cloud-publishable-key');
    if (document.activeElement !== field) field.value = localStorage.getItem(KEY_STORAGE) || '';
    $('.cloud-widget-auth').hidden = !client || Boolean(user);
    $('.cloud-widget-account').hidden = !user;
    $('[data-cloud-sync-now]').hidden = !user;
    $('[data-cloud-email]').textContent = (user && user.email) || 'Аккаунт Supabase';
    if (!client) status('Только на устройстве', 'local', 'Локальная копия работает. Введи Publishable key, чтобы включить облако.');
    else if (!user) status('Ключ сохранён', 'local', 'Войди или создай аккаунт. Затем планер начнёт синхронизировать данные.');
    else status(navigator.onLine ? 'Подключено' : 'Офлайн', navigator.onLine ? 'ok' : 'offline',
      'Аккаунт: ' + (user.email || user.id) + '. Последняя синхронизация: ' + (lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleString('ru-RU') : 'пока не выполнена') + '.');
  }
  function readLocal() {
    try { return JSON.parse(localStorage.getItem(DATA_KEY) || '{}') || {}; } catch { return {}; }
  }
  function hasContent(data) {
    return Object.values(data.days || {}).some(items => Array.isArray(items) && items.length) ||
      (data.bank || []).length || (data.events || []).length || (data.goals || []).length ||
      (data.stickyNotes || []).length || Object.values(data.diaryEntries || {}).some(entry => entry && entry.blocks && entry.blocks.length) ||
      (data.rewards || []).length || (data.rewardHistory || []).length || Number(data.coins || 0) > 0 || Number(data.xp || 0) > 0;
  }
  function equalSnapshots(left, right) { return JSON.stringify(left) === JSON.stringify(right); }

  // The planner persists its complete state to localStorage. Hook this existing write path.
  const nativeRemoveItem = Storage.prototype.removeItem;
  Storage.prototype.setItem = function (key, value) {
    nativeSetItem.call(this, key, value);
    if (this === localStorage && key === DATA_KEY && user && !applyingRemote) scheduleSave();
  };
  Storage.prototype.removeItem = function (key) {
    nativeRemoveItem.call(this, key);
    if (this === localStorage && key === DATA_KEY && user && !applyingRemote) scheduleSave();
  };

  function scheduleSave(delay) {
    if (!client || !user || applyingRemote) return;
    nativeSetItem.call(localStorage, PENDING_STORAGE, '1');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveTimer = null; void saveCloud(); }, delay == null ? 1200 : delay);
  }
  async function fetchRow() {
    const result = await client.from('planner_state').select('data, revision, updated_at, device_id').eq('user_id', user.id).maybeSingle();
    if (result.error) throw result.error;
    return result.data || null;
  }
  function applyRemote(row) {
    if (!row || !row.data || typeof row.data !== 'object') return;
    const changed = !equalSnapshots(readLocal(), row.data);
    applyingRemote = true;
    nativeSetItem.call(localStorage, DATA_KEY, JSON.stringify(row.data));
    localStorage.removeItem(PENDING_STORAGE);
    nativeSetItem.call(localStorage, USER_STORAGE, user.id);
    revision = Number(row.revision) || 0;
    lastUpdatedAt = row.updated_at || null;
    applyingRemote = false;
    updateWidget();
    if (changed) location.reload();
  }
  async function resolveConflict(row) {
    if (!row || conflictOpen) return;
    conflictOpen = true;
    const chooseCloud = confirm('На другом устройстве есть более новая версия планера. Нажми «ОК», чтобы загрузить облачную версию. Нажми «Отмена», чтобы заменить её данными этого устройства.');
    if (chooseCloud) applyRemote(row);
    else { revision = Number(row.revision) || 0; await saveCloud(); }
    conflictOpen = false;
  }
  async function saveCloud() {
    if (!client || !user || applyingRemote) return;
    if (!navigator.onLine) { status('Нет интернета', 'offline', 'Изменения сохранены локально и отправятся в облако после подключения.'); return; }
    if (saving) { saveAgain = true; return; }
    saving = true;
    status('Синхронизация…', 'syncing', 'Отправляю изменения в облако.');
    try {
      const snapshot = readLocal();
      let result;
      if (!revision) {
        result = await client.from('planner_state').insert({ user_id: user.id, data: snapshot, device_id: deviceId, revision: 1 }).select('revision, updated_at').single();
        if (result.error && result.error.code === '23505') {
          const existing = await fetchRow();
          if (existing) { await resolveConflict(existing); return; }
        }
      } else {
        result = await client.from('planner_state').update({ data: snapshot, device_id: deviceId, revision: revision + 1 })
          .eq('user_id', user.id).eq('revision', revision).select('revision, updated_at').maybeSingle();
      }
      if (result && result.error) throw result.error;
      if (!result || !result.data) {
        const latest = await fetchRow();
        if (latest) { await resolveConflict(latest); return; }
        throw new Error('Не удалось подтвердить сохранение в облаке.');
      }
      revision = Number(result.data.revision) || revision + 1;
      lastUpdatedAt = result.data.updated_at || new Date().toISOString();
      localStorage.removeItem(PENDING_STORAGE);
      status('Сохранено в облако', 'ok', 'Последняя синхронизация: ' + new Date(lastUpdatedAt).toLocaleString('ru-RU') + '.');
    } catch (error) {
      nativeSetItem.call(localStorage, PENDING_STORAGE, '1');
      status('Ожидает синхронизации', 'offline', error.message || 'Локальная копия сохранена. Проверь права таблицы planner_state.');
    } finally {
      saving = false;
      if (saveAgain) { saveAgain = false; scheduleSave(300); }
      updateWidget();
    }
  }
  async function subscribe(userId) {
    if (channel) await client.removeChannel(channel);
    channel = client.channel('kawaii-planner-' + userId).on('postgres_changes', {
      event: '*', schema: 'public', table: 'planner_state', filter: 'user_id=eq.' + userId
    }, payload => {
      const row = payload.new;
      if (!row || !row.data || row.device_id === deviceId || Number(row.revision) <= revision) return;
      if (localStorage.getItem(PENDING_STORAGE) === '1') void resolveConflict(row);
      else applyRemote(row);
    }).subscribe(state => {
      if (state === 'SUBSCRIBED') status('На связи', 'ok', 'Изменения с других устройств будут появляться автоматически.');
      if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') status('Нет связи', 'offline', 'Локальное сохранение работает; повторная проверка будет позже.');
    });
  }
  async function handleSession(session) {
    if (!session || !session.user) {
      user = null; revision = 0;
      if (channel && client) { await client.removeChannel(channel); channel = null; }
      updateWidget(); return;
    }
    if (user && user.id === session.user.id && channel) { updateWidget(); return; }
    user = session.user;
    status('Загрузка облака…', 'syncing', 'Проверяю сохранение аккаунта.');
    try {
      const remote = await fetchRow();
      const lastUser = localStorage.getItem(USER_STORAGE);
      const pending = localStorage.getItem(PENDING_STORAGE) === '1';
      if (!remote) {
        revision = 0;
        if (lastUser && lastUser !== user.id && hasContent(readLocal())) {
          const keepPreviousAccountData = confirm('На этом устройстве остались данные другого аккаунта. Нажми «ОК», чтобы скопировать их в новый аккаунт. Нажми «Отмена», чтобы начать с пустого планера.');
          if (!keepPreviousAccountData) {
            applyingRemote = true;
            nativeSetItem.call(localStorage, DATA_KEY, '{}');
            localStorage.removeItem(PENDING_STORAGE);
            applyingRemote = false;
            location.reload();
          } else {
            nativeSetItem.call(localStorage, USER_STORAGE, user.id);
            await saveCloud();
          }
        } else {
          nativeSetItem.call(localStorage, USER_STORAGE, user.id);
          await saveCloud();
        }
      } else if ((pending && lastUser === user.id) || (lastUser !== user.id && hasContent(readLocal()))) {
        await resolveConflict(remote);
      } else applyRemote(remote);
      nativeSetItem.call(localStorage, USER_STORAGE, user.id);
      await subscribe(user.id);
      updateWidget();
    } catch (error) {
      status('Ошибка синхронизации', 'offline', error.message || 'Проверь SQL-настройку облачной базы.');
    }
  }
  async function configure(key) {
    if (channel && client) { await client.removeChannel(channel); channel = null; }
    if (authSubscription) authSubscription.unsubscribe();
    client = createClient(PROJECT_URL, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'kawaii-planner-auth-v1' }
    });
    const auth = client.auth.onAuthStateChange((_event, session) => queueMicrotask(() => { void handleSession(session); }));
    authSubscription = auth.data.subscription;
    const current = await client.auth.getSession();
    if (current.error) throw current.error;
    await handleSession(current.data.session);
    updateWidget();
  }
  async function checkCloud() {
    if (!client || !user || !navigator.onLine) return;
    try {
      const row = await fetchRow();
      if (row && Number(row.revision) > revision) {
        if (localStorage.getItem(PENDING_STORAGE) === '1') await resolveConflict(row);
        else applyRemote(row);
      }
    } catch { /* Retry after the next focus or network event. */ }
  }
  function isPublicKey(key) {
    if (!key || key.indexOf('sb_secret_') === 0 || key.toLowerCase().includes('service_role')) return false;
    try {
      const token = key.split('.')[1];
      if (token) {
        const payload = JSON.parse(atob(token.replace(/-/g, '+').replace(/_/g, '/')));
        if (payload.role === 'service_role') return false;
      }
    } catch { /* New Publishable keys are opaque strings. */ }
    return true;
  }

  $('.cloud-widget-toggle').addEventListener('click', () => {
    const panel = $('.cloud-widget-panel');
    panel.hidden = !panel.hidden;
    $('.cloud-widget-toggle').setAttribute('aria-expanded', String(!panel.hidden));
  });
  $('.cloud-widget-close').addEventListener('click', () => {
    $('.cloud-widget-panel').hidden = true;
    $('.cloud-widget-toggle').setAttribute('aria-expanded', 'false');
  });
  $('[data-cloud-save-key]').addEventListener('click', async () => {
    const key = $('#cloud-publishable-key').value.trim();
    if (!isPublicKey(key)) { status('Неверный ключ', 'offline', 'Нужен публичный Publishable key, не secret/service_role.'); return; }
    localStorage.setItem(KEY_STORAGE, key);
    try { await configure(key); }
    catch (error) { status('Ошибка подключения', 'offline', error.message || 'Проверь ключ проекта.'); }
    updateWidget();
  });
  widget.addEventListener('click', async event => {
    const authButton = event.target.closest('[data-cloud-auth]');
    if (authButton) {
      if (!client) return;
      const email = $('#cloud-email').value.trim();
      const password = $('#cloud-password').value;
      if (!email || password.length < 6) { status('Заполни поля', 'offline', 'Укажи email и пароль минимум из 6 символов.'); return; }
      authButton.disabled = true;
      try {
        if (authButton.dataset.cloudAuth === 'signup') {
          const result = await client.auth.signUp({ email, password });
          if (result.error) throw result.error;
          if (result.data.session) await handleSession(result.data.session);
          else status('Проверь почту', 'local', 'Аккаунт создан. Подтверди адрес по письму и затем войди.');
        } else {
          const result = await client.auth.signInWithPassword({ email, password });
          if (result.error) throw result.error;
          await handleSession(result.data.session);
        }
      } catch (error) { status('Не удалось войти', 'offline', error.message || 'Проверь email и пароль.'); }
      finally { authButton.disabled = false; updateWidget(); }
    }
    if (event.target.closest('[data-cloud-signout]') && client) {
      const result = await client.auth.signOut();
      if (result.error) status('Ошибка выхода', 'offline', result.error.message);
      else status('Выход выполнен', 'local', 'Локальная копия осталась на этом устройстве.');
      updateWidget();
    }
    if (event.target.closest('[data-cloud-sync-now]')) await saveCloud();
  });
  window.addEventListener('online', () => {
    if (user && localStorage.getItem(PENDING_STORAGE) === '1') scheduleSave(250);
    else void checkCloud();
  });
  window.addEventListener('offline', () => { if (user) status('Нет интернета', 'offline', 'Изменения продолжают сохраняться локально.'); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkCloud(); });

  const savedKey = localStorage.getItem(KEY_STORAGE) || DEFAULT_PUBLISHABLE_KEY;
  if (savedKey && isPublicKey(savedKey)) {
    if (!localStorage.getItem(KEY_STORAGE)) nativeSetItem.call(localStorage, KEY_STORAGE, savedKey);
    configure(savedKey).catch(error => status('Ошибка подключения', 'offline', error.message || 'Не удалось открыть сессию Supabase.'));
  } else updateWidget();
})();