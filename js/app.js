import './goals.js';
(() => {
  'use strict';

  const STORAGE_KEY = 'bookavy-planner-v2';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const todayKey = () => dateKey(new Date());
  const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const parseDate = key => { const [year, month, day] = key.split('-').map(Number); return new Date(year, month - 1, day); };
  const fmtDate = (key, options = { weekday: 'long', day: 'numeric', month: 'long' }) => new Intl.DateTimeFormat('ru-RU', options).format(parseDate(key));
  const uid = prefix => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const stickerSrc = number => `./images/stickers/${Number(number)}.png`;
  const categories = ['Забота о себе', 'Дом', 'Работа и учёба', 'Здоровье', 'Отдых', 'Другое'];

  function loadState() {
    let old = {};
    try { old = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}; } catch { /* start with a clean planner */ }
    const date = old.selectedDate || todayKey();
    const days = old.days && typeof old.days === 'object' ? old.days : {};
    if (!Array.isArray(days[date])) days[date] = [];
    const rewards = [...(Array.isArray(old.rewards) ? old.rewards : []), ...(Array.isArray(old.wishlist) ? old.wishlist.filter(item => !(old.rewards || []).some(reward => reward.name === item.title)).map(item => ({ id: item.id || uid('reward'), name: item.title || 'Награда', price: Math.max(1, Number(item.price) || 100), icon: '🎁', description: [item.description, item.url].filter(Boolean).join(' · ') })) : [])];
    return {
      coins: Math.max(0, Number(old.coins) || 0), xp: Math.max(0, Number(old.xp) || 0), level: Math.max(1, Number(old.level) || 1),
      selectedDate: date, days, bank: Array.isArray(old.bank) ? old.bank.map(item => ({ ...item, title: item.title || item.text || 'Без названия', category: item.category || 'Другое', xp: Number(item.xp) || 10 })) : [],
      categories: [...new Set([...categories, ...(Array.isArray(old.bankCategories) ? old.bankCategories : [])])],
      diaryEntries: old.diaryEntries && typeof old.diaryEntries === 'object' ? old.diaryEntries : Object.fromEntries(Object.entries(old.diary || {}).map(([key, text]) => [key, { mood: old.diaryMood?.[key] || '', blocks: String(text || '').trim() ? [{ id: uid('block'), type: 'text', text: String(text) }] : [] }])),
      rewards, selectedRewardId: old.selectedRewardId || rewards[0]?.id || null,
      rewardHistory: Array.isArray(old.rewardHistory) ? old.rewardHistory : []
    };
  }
  let state = loadState();
  state.bankTargetDate ||= state.selectedDate;
  state.events ||= [];
  state.goals ||= [];
  if (window.KawaiiGoals) window.KawaiiGoals.migrate(state);
  state.rewardLedger ||= [];
  Object.values(state.days || {}).forEach(tasks => { if (Array.isArray(tasks)) tasks.forEach(task => { if (task.done && typeof task.rewardClaimed === 'undefined') task.rewardClaimed = true; }); });
  state.stickyNotes ||= [];
  state.achievementUnlocks ||= {};
  state.stats ||= { notesCreated: state.stickyNotes.length };
  state.stats.notesCreated = Math.max(Number(state.stats.notesCreated) || 0, state.stickyNotes.length);
  state.userName ||= 'Мой уютный мир';
  state.theme ||= 'rose';
  state.weekStart ||= '1';
  state.soundEnabled = state.soundEnabled !== false;
  state.musicEnabled = state.musicEnabled !== false;
  state.audioVolume = Math.max(0, Math.min(100, Number.isFinite(Number(state.audioVolume)) ? Number(state.audioVolume) : 32));
  state.effectsVolume = Math.max(0, Math.min(100, Number.isFinite(Number(state.effectsVolume)) ? Number(state.effectsVolume) : state.audioVolume));
  state.musicVolume = Math.max(0, Math.min(100, Number.isFinite(Number(state.musicVolume)) ? Number(state.musicVolume) : state.audioVolume));
  state.timer ||= { focusMinutes: 25, breakMinutes: 5, mode: 'focus', remaining: 1500, runningUntil: null, sessions: 0 };
  let currentView = 'today';
  let calendarMonth = new Date(new Date(state.selectedDate).getFullYear(), new Date(state.selectedDate).getMonth(), 1);
  let bankPickerMonth = parseDate(state.bankTargetDate);
  let goalPickerMonth = parseDate(state.selectedDate);
  let calendarMode = 'month';
  let timerInterval = null;
  let lastHudLevel = null;
  const musicTrack = new Audio('./sounds/background.mp3');
  musicTrack.loop = true;
  musicTrack.preload = 'none';
  let audioUnlocked = false;
  function applyAudioSettings() {
    musicTrack.volume = state.musicVolume / 100;
    if (!state.musicEnabled || state.musicVolume <= 0) { musicTrack.pause(); return; }
    if (audioUnlocked && musicTrack.paused) musicTrack.play().catch(() => {});
  }
  function playSound(kind) {
    if (!state.soundEnabled || state.effectsVolume <= 0) return;
    const sound = new Audio(kind === 'achievement' ? './sounds/achievement.mp3' : './sounds/button-tap.mp3');
    sound.volume = Math.min(1, state.effectsVolume / 100 * (kind === 'achievement' ? .85 : .42));
    sound.play().catch(() => {});
  }
  function unlockAudio() {
    if (audioUnlocked) return;
    audioUnlocked = true;
    applyAudioSettings();
  }
  const root = $('#view-root');

  const ACHIEVEMENTS = [
    { id: 'first_quest', icon: '🌱', title: 'Первый маленький шаг', text: 'Выполни первый квест', metric: 'quests', goal: 1, xp: 25, coins: 15 },
    { id: 'quests_10', icon: '⭐', title: 'Коллекция побед', text: 'Выполни 10 квестов', metric: 'quests', goal: 10, xp: 70, coins: 35 },
    { id: 'quests_50', icon: '👑', title: 'Герой своего пути', text: 'Выполни 50 квестов', metric: 'quests', goal: 50, xp: 180, coins: 80 },
    { id: 'quests_100', icon: '⚔️', title: 'Легенда квестов', text: 'Выполни 100 квестов', metric: 'quests', goal: 100, xp: 350, coins: 150 },
    { id: 'notes_5', icon: '📝', title: 'Мысли на полях', text: 'Создай 5 заметок', metric: 'notes', goal: 5, xp: 45, coins: 20 },
    { id: 'notes_10', icon: '💭', title: 'Повелительница заметок', text: 'Создай 10 заметок', metric: 'notes', goal: 10, xp: 90, coins: 40 },
    { id: 'diary_first', icon: '📔', title: 'Открытая страница', text: 'Добавь запись в дневник', metric: 'diaryDays', goal: 1, xp: 35, coins: 15 },
    { id: 'diary_streak_3', icon: '🌸', title: 'Три дня для себя', text: 'Веди дневник 3 дня подряд', metric: 'diaryStreak', goal: 3, xp: 100, coins: 45 },
    { id: 'diary_10', icon: '💌', title: 'Хранитель воспоминаний', text: 'Заполни дневник в 10 разных дней', metric: 'diaryDays', goal: 10, xp: 120, coins: 60 },
    { id: 'diary_30', icon: '🌙', title: 'Месяц тёплых страниц', text: 'Заполни дневник в 30 разных дней', metric: 'diaryDays', goal: 30, xp: 300, coins: 120 },
    { id: 'goal_steps_5', icon: '🎯', title: 'Пять шагов к мечте', text: 'Отметь 5 шагов в целях', metric: 'goalSteps', goal: 5, xp: 60, coins: 30 },
    { id: 'goal_complete', icon: '🏁', title: 'Цель достигнута', text: 'Заверши одну цель и все её шаги', metric: 'completedGoals', goal: 1, xp: 150, coins: 70 },
    { id: 'bank_5', icon: '📚', title: 'Запас маленьких дел', text: 'Сохрани 5 дел в банк', metric: 'bank', goal: 5, xp: 45, coins: 20 },
    { id: 'bank_repeat_3', icon: '🔁', title: 'Ритм без лишних усилий', text: 'Сохрани 3 повторяющихся дела', metric: 'recurringBank', goal: 3, xp: 65, coins: 30 },
    { id: 'calendar_3', icon: '🗓️', title: 'Планы обретают форму', text: 'Добавь 3 события в календарь', metric: 'events', goal: 3, xp: 55, coins: 25 },
    { id: 'focus_first', icon: '🍅', title: 'Один спокойный фокус', text: 'Заверши первую сессию фокуса', metric: 'focusSessions', goal: 1, xp: 35, coins: 15 },
    { id: 'focus_10', icon: '⏳', title: 'Мастер мягкого фокуса', text: 'Заверши 10 сессий фокуса', metric: 'focusSessions', goal: 10, xp: 120, coins: 55 },
    { id: 'rewards_3', icon: '🎁', title: 'Коллекция радостей', text: 'Добавь 3 награды для себя', metric: 'rewards', goal: 3, xp: 50, coins: 25 },
    { id: 'reward_claimed', icon: '💝', title: 'Я это заслужила', text: 'Обменяй монеты на одну награду', metric: 'rewardBuys', goal: 1, xp: 80, coins: 0 },
    { id: 'level_5', icon: '🛡️', title: 'Опытная путешественница', text: 'Достигни 5 уровня', metric: 'level', goal: 5, xp: 200, coins: 100 }
  ];
  function levelInfo(totalXp = state.xp) {
    let level = 1, remaining = Math.max(0, Number(totalXp) || 0), needed = 100;
    while (remaining >= needed) { remaining -= needed; level += 1; needed = 100 + (level - 1) * 50; }
    return { level, current: remaining, needed };
  }
  function awardReward(sourceType, sourceId, amount, description) {
    const value = Math.max(0, Math.round(Number(amount) || 0));
    if (!value) return false;
    state.rewardLedger ||= [];
    const idempotencyKey = sourceType + ':' + sourceId;
    if (state.rewardLedger.some(entry => entry.idempotencyKey === idempotencyKey)) return false;
    state.rewardLedger.push({ id: uid('reward-event'), idempotencyKey, sourceType, sourceId, xpDelta: value, coinDelta: value, description: String(description || ''), createdAt: new Date().toISOString(), delivery: 'local-pending-server-ledger' });
    state.xp += value;
    state.coins += value;
    return true;
  }
  function achievementStats() {
    const quests = Object.values(state.days || {}).reduce((sum, tasks) => sum + (Array.isArray(tasks) ? tasks.filter(task => task.done).length : 0), 0);
    const diaryDays = Object.entries(state.diaryEntries || {}).filter(([, entry]) => entry?.blocks?.length).map(([key]) => key).sort();
    let diaryStreak = 0, bestStreak = 0, previous = null;
    for (const key of diaryDays) { const date = parseDate(key); const dayNumber = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000; const run = previous !== null && dayNumber === previous + 1 ? diaryStreak + 1 : 1; diaryStreak = run; bestStreak = Math.max(bestStreak, run); previous = dayNumber; }
    const goalStats = window.KawaiiGoals ? window.KawaiiGoals.stats(state) : { completedNodes: 0, completedGoals: 0 };
    const goalSteps = goalStats.completedNodes;
    const completedGoals = goalStats.completedGoals;
    return { quests, notes: Number(state.stats?.notesCreated) || 0, diaryDays: diaryDays.length, diaryStreak: bestStreak, goalSteps, completedGoals, bank: state.bank.length, recurringBank: state.bank.filter(item => item.recurring).length, events: state.events.length, focusSessions: Number(state.timer.sessions) || 0, rewards: state.rewards.length, rewardBuys: state.rewardHistory.length, level: levelInfo().level };
  }
  function checkAchievements() {
    const stats = achievementStats();
    for (const achievement of ACHIEVEMENTS) {
      if (!state.achievementUnlocks[achievement.id] && stats[achievement.metric] >= achievement.goal) {
        state.achievementUnlocks[achievement.id] = new Date().toISOString();
        const awarded = awardReward('achievement_unlock', achievement.id, achievement.xp, 'Достижение: ' + achievement.title);
        if (awarded) {
          playSound('achievement');
          toast(`${achievement.icon} Достижение «${achievement.title}» · +${achievement.xp} XP · +${achievement.xp} монет`);
        }
      }
    }
  }

  function persist() {
    checkAchievements();
    const level = levelInfo();
    const levelChanged = lastHudLevel !== null && level.level > lastHudLevel;
    state.level = level.level;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch { toast('Хранилище заполнено: попробуй уменьшить размер картинки в дневнике.'); }
    $('#coin-count').textContent = state.coins.toLocaleString('ru-RU');
    const levelLabel = $('#level-label');
    levelLabel.textContent = `УР. ${level.level}`;
    if (levelChanged) {
      const rankMedallion = levelLabel.closest('.rank-medallion') || levelLabel;
      rankMedallion.classList.remove('level-up-pop');
      void rankMedallion.offsetWidth;
      rankMedallion.classList.add('level-up-pop');
      setTimeout(() => rankMedallion.classList.remove('level-up-pop'), 1100);
      toast(`Новый уровень: ${level.level} ✨`);
    }
    lastHudLevel = level.level;
    const xpCaption = $('#xp-caption'), xpFill = $('#xp-fill');
    if (xpCaption) xpCaption.textContent = `${level.current} / ${level.needed} XP`;
    if (xpFill) xpFill.style.width = `${Math.round(level.current / level.needed * 100)}%`;
    const headerReward = $('#header-reward'), reward = state.rewards.find(item => item.id === state.selectedRewardId);
    if (headerReward) {
      const progress = reward ? Math.min(100, Math.round(state.coins / Math.max(1, reward.price) * 100)) : 0;
      headerReward.innerHTML = reward ? `<span class="header-reward-icon">${escapeHtml(reward.icon || '🎁')}</span><span class="header-reward-copy"><b>Коплю на ${escapeHtml(reward.name)}</b><small>${state.coins.toLocaleString('ru-RU')} / ${Number(reward.price).toLocaleString('ru-RU')} монет</small><i><em style="width:${progress}%"></em></i></span><button class="hud-choose-reward" data-view="rewards" aria-label="Изменить награду">›</button>${state.coins >= reward.price ? '<button class="hud-claim" data-buy-reward>Забрать</button>' : ''}` : '<span class="header-reward-icon">🎁</span><span class="header-reward-copy"><b>Моя награда</b><small>Выбери цель для копилки</small></span><button class="hud-choose-reward" data-view="rewards" aria-label="Выбрать награду">›</button>';
    }
  }
  function toast(message) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = message;
    $('#toast-region').append(el); setTimeout(() => el.remove(), 2600);
  }
  function pageHeading(eyebrow, title, copy, icon) {
    const sectionStickers = { 'Сегодня': 15, 'Банк дел': 41, 'Дневник': 5, 'Заметки': 35, 'Календарь': 45, 'Привычки': 18, 'Цели': 33, 'Список покупок': 54, 'Список желаний': 21, 'Фокус': 67, 'Настройки': 20, 'Призы': 13 };
    const sticker = sectionStickers[title];
    return `<header class="page-heading"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p>${copy}</p></div><div class="heading-decoration" aria-hidden="true">${sticker ? `<img src="${stickerSrc(sticker)}" alt="">` : icon}</div></header>`;
  }
  function setView(view) {
    closeGameMenu();
    currentView = view;
    $$('.game-nav button').forEach(button => button.classList.toggle('active', button.dataset.view === view));
    render(); window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function closeGameMenu() {
    const menu = $('#game-menu'), toggle = $('#hud-menu-toggle');
    if (menu) menu.hidden = true;
    if (toggle) { toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-label', 'Открыть меню'); }
  }
  function dayTasks() { if (!Array.isArray(state.days[state.selectedDate])) state.days[state.selectedDate] = []; return state.days[state.selectedDate]; }
  function applyRecurringTasks() {
    const tasks = dayTasks();
    state.bank.filter(item => item.recurring).forEach(item => {
      if (!tasks.some(task => task.bankId === item.id)) tasks.push({ id: uid('task'), bankId: item.id, title: item.title, category: item.category, xp: item.xp, done: false });
    });
  }
  function weekStrip() {
    const today = parseDate(todayKey()); const start = new Date(today); start.setDate(today.getDate() - 3);
    return `<div class="week-days">${Array.from({ length: 7 }, (_, index) => { const d = new Date(start); d.setDate(start.getDate() + index); const key = dateKey(d); const checked = (state.days[key] || []).some(task => task.done); return `<div class="week-day ${key === todayKey() ? 'today' : ''} ${checked ? 'checked' : ''}">${new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(d).replace('.', '')}<span>${d.getDate()}</span></div>`; }).join('')}</div>`;
  }
  function selectedReward() { return state.rewards.find(reward => reward.id === state.selectedRewardId); }
  function homeNotesMarkup() {
    state.stickyNotes ||= [];
    const notes = state.stickyNotes;
    return `<section class="home-notes"><div class="home-notes-heading"><b>Заметки на полях</b><button class="button soft tiny" data-note-create>＋ Новая</button></div><div class="home-note-stage">${notes.map(note => `<article class="sticky-note home-sticky-note" data-sticky="${escapeHtml(note.id)}" style="--note:${escapeHtml(note.color)};left:${Math.max(0,Math.min(window.innerWidth <= 680 ? 45 : 70,Number(note.x)||0))}%;top:${Math.max(0,Math.min(38,Number(note.y)||0))}%"><header><b>Заметка</b><button data-note-sticker="${escapeHtml(note.id)}" aria-label="Добавить стикер">✿</button><button data-note-color="${escapeHtml(note.id)}" aria-label="Сменить цвет">🎨</button><button data-note-delete="${escapeHtml(note.id)}" aria-label="Удалить заметку">×</button></header>${note.sticker ? `<img class="sticky-decal" src="${stickerSrc(note.sticker)}" alt="Стикер заметки">` : ''}<textarea data-note-text="${escapeHtml(note.id)}" placeholder="О чём хочется помнить?">${escapeHtml(note.text)}</textarea></article>`).join('') || '<p class="home-note-empty">Запиши мысль, чтобы она не потерялась ♡</p>'}</div></section>`;
  }
  function bankDatePickerMarkup() {
    const year = bankPickerMonth.getFullYear(), month = bankPickerMonth.getMonth();
    const first = new Date(year, month, 1), count = new Date(year, month + 1, 0).getDate();
    const offset = state.weekStart === '0' ? first.getDay() : (first.getDay() + 6) % 7;
    const weekdays = state.weekStart === '0' ? ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'] : ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
    const cells = Array.from({ length: 42 }, (_, i) => {
      const day = i - offset + 1;
      if (day < 1 || day > count) return '<span class="home-bank-calendar-blank"></span>';
      const key = dateKey(new Date(year, month, day));
      const classes = 'home-bank-calendar-day' + (key === state.bankTargetDate ? ' selected' : '') + (key === todayKey() ? ' today' : '');
      return '<button type="button" class="' + classes + '" data-bank-date="' + key + '">' + day + '</button>';
    }).join('');
    const monthTitle = escapeHtml(new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(bankPickerMonth));
    return '<div class="home-bank-calendar-head"><button type="button" data-bank-date-shift="-1" aria-label="Предыдущий месяц">‹</button><b>' + monthTitle + '</b><button type="button" data-bank-date-shift="1" aria-label="Следующий месяц">›</button></div><div class="home-bank-calendar-weekdays">' + weekdays.map(day => '<span>' + day + '</span>').join('') + '</div><div class="home-bank-calendar-grid">' + cells + '</div>';
  }
  function todayView() {
    applyRecurringTasks();
    const tasks = dayTasks().filter(task => !task.archived), done = tasks.filter(task => task.done).length;
    const reward = selectedReward(); const progress = reward ? Math.min(100, Math.round(state.coins / Math.max(1, reward.price) * 100)) : 0;
    root.innerHTML = `${pageHeading('ТВОЁ ПРОСТРАНСТВО', 'Сегодня', 'Пусть день состоит из посильных шагов. Любое количество — уже хорошо.', '☼')}
      <div class="today-layout"><div class="today-left"><section class="panel quest-panel" style="--game-cover:${escapeHtml(state.coverColor || '#a875ad')}"><div class="panel-heading"><div><h2>Доска квестов</h2><div class="subtle">Можно начать с одного дела</div></div><div class="date-picker"><button data-day="-1" aria-label="Предыдущий день">‹</button><span class="date-label">${escapeHtml(fmtDate(state.selectedDate))}</span><button data-day="1" aria-label="Следующий день">›</button></div></div>
      <div class="progress-card"><span class="progress-icon">🌷</span><div class="progress-copy"><strong>${done} из ${tasks.length} маленьких побед</strong><small>План на день можно менять в любой момент</small><div class="progress-track"><i style="width:${tasks.length ? done / tasks.length * 100 : 0}%"></i></div></div><span class="progress-number">${tasks.length ? Math.round(done / tasks.length * 100) : 0}%</span></div>
      <div class="task-list">${tasks.length ? tasks.map(task => `<article class="task-row ${task.done ? 'done' : ''}"><button class="task-check" data-task-toggle="${escapeHtml(task.id)}" aria-label="${task.done ? 'Вернуть дело' : 'Отметить выполненным'}">✓</button><div class="task-content"><div class="task-name">${escapeHtml(task.title)}</div><div class="task-meta">${escapeHtml(task.category || 'Маленький шаг')}</div></div><span class="task-reward">+${Number(task.xp) || 0} XP</span><button class="task-menu" data-task-edit="${escapeHtml(task.id)}" aria-label="Изменить дело">···</button></article>`).join('') : `<div class="task-empty"><span>☁</span><b>Здесь можно начать с одного дела</b><p>Добавь дело вручную или выбери его из банка.</p></div>`}</div>
      <button class="add-row" data-open-task>＋ Добавить квест</button><details class="home-bank"><summary>📚 Открыть банк дел</summary><p class="subtle">Выбери несколько сохранённых дел или перейди к настройке повторяющихся квестов и категорий.</p><button class="button soft tiny" data-view="bank">Настроить банк дел</button><div class="home-bank-date-picker"><span>Добавить на дату</span><input type="hidden" data-home-bank-date value="${escapeHtml(state.bankTargetDate || state.selectedDate)}"><button type="button" class="button soft tiny" data-home-bank-date-toggle>${escapeHtml(fmtDate(state.bankTargetDate || state.selectedDate, { day: "numeric", month: "long", year: "numeric" }))} ▾</button><div class="home-bank-calendar" data-home-bank-calendar hidden></div></div><div class="home-bank-options">${state.bank.map(item=>`<label><input type="checkbox" value="${escapeHtml(item.id)}"> ${escapeHtml(item.title)} <small>${escapeHtml(item.category)} · +${Number(item.xp)||10} XP</small></label>`).join('')||'<small>Банк дел пока пуст</small>'}</div><button class="button" data-bank-add-selected>Добавить выбранные</button></details></section>${homeNotesMarkup()}</div>
      <div class="right-stack">
      <section class="character-stage"><div class="character-art"><div class="character-glow"></div><span class="character-star star-one">✦</span><span class="character-star star-two">♡</span><img src="./images/character.png" alt="Твой кавайный персонаж и его котик" class="main-character"></div><div class="character-caption"><b>Твой персонаж</b><small>Новые образы и одежда появятся в наградах</small></div></section><section class="panel streak-panel"><h2>Неделя в своём ритме</h2>${weekStrip()}</section></div></div>`;
  }
  function bankView() {
    const cats = [...new Set(state.categories)];
    root.innerHTML = `${pageHeading('БЕРЕЖНЫЙ ПЛАН', 'Банк дел', 'Сохраняй повторяемые дела и добавляй их в день, когда будет подходящий ресурс.', '▤')}
      <section class="panel section-card"><div class="panel-heading"><div><h2 class="section-title">Добавить дело в банк</h2><div class="subtle">Потом его можно будет включить в план одним нажатием.</div></div></div>
      <form class="form-grid" id="bank-form"><input class="input" name="title" maxlength="90" placeholder="Например: полить растения" required><select class="select" name="category">${cats.map(cat => `<option>${escapeHtml(cat)}</option>`).join('')}</select><input class="input" name="xp" type="number" min="1" max="500" value="10" aria-label="Опыт за дело"><button class="button">Сохранить дело</button><label style="grid-column:1/-1;display:flex;align-items:center;gap:8px;font-size:10px;color:#817687"><input type="checkbox" name="recurring"> Добавлять в план каждый день</label></form>
      <section class="bank-category-manager"><div><h3>Категории дел</h3><p class="subtle">Создавай свои разделы и переименовывай их, когда захочется.</p></div><form id="category-form"><input class="input" name="category" maxlength="36" placeholder="Новая категория" required><button class="button soft">＋ Создать</button></form><div class="bank-category-list">${cats.map(cat => `<button class="bank-category-chip" data-category-edit="${escapeHtml(cat)}"><span>${escapeHtml(cat)}</span><small>✎ Изменить</small></button>`).join('')}</div></section>
      <div class="bank-tools"><input class="input" id="bank-search" placeholder="Найти дело в банке"><select class="select" id="bank-filter"><option value="">Все категории</option>${cats.map(cat => `<option>${escapeHtml(cat)}</option>`).join('')}</select></div><div class="bank-list" id="bank-list"></div></section>`;
    paintBankList();
  }
  function paintBankList() {
    const host = $('#bank-list'); if (!host) return;
    const query = ($('#bank-search')?.value || '').trim().toLocaleLowerCase('ru'); const category = $('#bank-filter')?.value || '';
    const entries = state.bank.filter(item => item.title.toLocaleLowerCase('ru').includes(query) && (!category || item.category === category));
    host.innerHTML = entries.length ? entries.map(item => `<article class="bank-row"><span class="category-dot"></span><div class="bank-row-main"><b>${escapeHtml(item.title)}</b><small>${escapeHtml(item.category)} · ${item.recurring ? 'в плане каждый день' : 'можно добавить в сегодняшний план'}</small></div><span class="bank-xp">${Number(item.xp) || 0} XP</span><button class="button soft tiny" data-bank-add="${escapeHtml(item.id)}">＋ В день</button><button class="icon-button" data-bank-delete="${escapeHtml(item.id)}" aria-label="Удалить из банка">×</button></article>`).join('') : `<div class="bank-empty"><span>✧</span><b>${state.bank.length ? 'Ничего не нашлось' : 'Банк пока пуст'}</b><p>${state.bank.length ? 'Попробуй изменить поиск или категорию.' : 'Сохрани здесь дела, которые часто повторяются.'}</p></div>`;
  }
  function diaryEntry(key = state.selectedDate) { return state.diaryEntries[key] || (state.diaryEntries[key] = { mood: '', blocks: [] }); }
  function pageBlocks(entry, side) { return entry.blocks.filter(block => (block.page || 'right') === side); }
  function diaryView() {
    root.classList.add('diary-wide-view');
    const entry = diaryEntry();
    const d = parseDate(state.selectedDate);
    const dateItems = Array.from({ length: 7 }, (_, i) => { const day = new Date(d); day.setDate(d.getDate() - 3 + i); const key = dateKey(day); const hasContent = Boolean(state.diaryEntries[key]?.blocks?.length); return `<button class="diary-date ${key === state.selectedDate ? 'active' : ''}" data-diary-date="${key}">${escapeHtml(fmtDate(key, { weekday: 'short', day: 'numeric', month: 'short' }))}<i>${hasContent ? '✦' : ''}</i></button>`; }).join('');
    const sideHtml = side => { const blocks = pageBlocks(entry, side); return `<div class="diary-blocks page-blocks" data-page="${side}">${blocks.length ? blocks.map((block, index) => diaryBlockHtml(block, index)).join('') : '<div class="page-placeholder">Перетащи сюда блок<br>или добавь новый</div>'}</div>`; };
    root.innerHTML = `${pageHeading('МЕСТО ДЛЯ ТЕБЯ', 'Дневник', 'Собери разворот дня из слов, списков, картинок и маленьких украшений.', '✎')}
      <div class="diary-layout"><aside class="panel diary-date-panel"><h2>Страницы рядом</h2><div class="diary-date-list">${dateItems}</div></aside><section class="book-area"><div class="book-flipbar"><button class="button soft tiny" data-diary-shift="-1">‹ Назад</button><span>${escapeHtml(fmtDate(state.selectedDate,{weekday:'long',day:'numeric',month:'long'}))}</span><button class="button soft tiny" data-diary-shift="1">Вперёд ›</button></div><div class="book-spread" style="--page-color:${escapeHtml(entry.pageColor || '#fffefb')}"><article class="book-page left-page"><div class="page-running-head">${escapeHtml(fmtDate(state.selectedDate, { day: 'numeric', month: 'long' }).toLocaleUpperCase('ru'))}</div>${sideHtml('left')}<span class="page-number">${d.getDate() * 2 - 1}</span></article><div class="book-gutter"></div><article class="book-page right-page"><div class="page-running-head"><span>${escapeHtml(fmtDate(state.selectedDate, { day: 'numeric', month: 'long', year: 'numeric' }).toLocaleUpperCase('ru'))}</span></div>${sideHtml('right')}<span class="page-number">${d.getDate() * 2}</span></article></div>
      <div class="book-toolbar"><div class="tool-tabs" role="tablist" aria-label="Инструменты дневника"><button class="tool-tab active" role="tab" aria-selected="true" data-tool-tab="blocks">✎ Блоки</button><button class="tool-tab" role="tab" aria-selected="false" data-tool-tab="images">▧ Изображения</button><button class="tool-tab" role="tab" aria-selected="false" data-tool-tab="decor">✿ Декор</button><button class="tool-tab" role="tab" aria-selected="false" data-tool-tab="notes">☷ Заметки</button></div><div class="tool-panel block-panel" data-tool-panel="blocks"><button class="sample-block" data-add-block="heading"><span class="sample-heading">Aa</span>Заголовок</button><button class="sample-block" data-add-block="subheading"><span class="sample-subheading">Aa</span>Подзаголовок</button><button class="sample-block" data-add-block="text"><span class="sample-text">Текст<br>строкой</span>Текст</button><button class="sample-block" data-add-block="list"><span class="sample-list">☑ пункт<br>☐ пункт</span>Список</button><button class="sample-block" data-add-block="quote"><span class="sample-quote">“мысль”</span>Цитата</button></div><div class="tool-panel image-panel" data-tool-panel="images" hidden><button class="image-frame-option" data-add-block="frame:polaroid"><span class="frame-preview preview-polaroid">♡</span><b>Классика</b><small>Квадратное фото и подпись</small></button><button class="image-frame-option" data-add-block="frame:polaroid-round"><span class="frame-preview preview-polaroid-round">✿</span><b>Скруглённая</b><small>Мягкие углы снимка</small></button><button class="image-frame-option" data-add-block="frame:polaroid-square"><span class="frame-preview preview-polaroid-square">▧</span><b>Мини-полароид</b><small>Компактный квадрат</small></button><p class="panel-hint">Нажми на рамку, затем выбери фото на устройстве.</p></div><div class="tool-panel decor-panel" data-tool-panel="decor" hidden><span>Стикеры — нажми, чтобы добавить, затем перемещай по развороту</span><div class="diary-sticker-shelf">${Array.from({length:67},(_,i)=>i+1).map(number => `<button class="sticker-choice" data-sticker-choice="${number}" aria-label="Стикер ${number}"><img src="${stickerSrc(number)}" alt="" loading="lazy"></button>`).join('')}</div></div><div class="tool-panel notes-library-panel" data-tool-panel="notes" hidden></div></div><p class="diary-save-hint">Выбирай блоки и фото по примеру, а заметки доставай из своей библиотеки. Их можно свободно двигать и менять размер.</p></section></div>`;
  }
  function diaryBlockHtml(block, index) {
    const contents = block.type === 'heading' ? `<h2>${escapeHtml(block.text)}</h2>` : block.type === 'subheading' ? `<h3>${escapeHtml(block.text)}</h3>` : block.type === 'quote' ? `<blockquote>${escapeHtml(block.text)}</blockquote>` : block.type === 'image' ? `<img src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt || 'Изображение в дневнике')}">` : block.type === 'sticker' ? (block.src ? `<img class="diary-sticker-image" src="${escapeHtml(block.src)}" alt="Декоративный стикер" draggable="false">` : `<div class="sticker">${escapeHtml(block.text)}</div>`) : block.type === 'list' ? `<ul>${String(block.text || '').split('\n').filter(Boolean).map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : `<p>${escapeHtml(block.text)}</p>`;
    const movable = block.type === 'image' || block.type === 'sticker';
    const frame = ['flower', 'film'].includes(block.frame) ? 'polaroid' : block.frame;
    const noteCard = block.type === 'sticker' && !block.src;
    const noteMarkup = noteCard ? `<div class="diary-note-card" style="--note-color:${escapeHtml(block.noteColor || '#fff2bd')}"><header><span>✿</span><b>Заметка</b></header><p>${escapeHtml(block.text || 'Пустая заметка')}</p></div>` : contents;
    return `<article class="diary-block ${noteCard ? 'diary-note-item' : ''} ${block.highlight ? `highlight-${block.highlight}` : ''} ${frame ? `${movable?'photo-frame':'text-frame'} frame-${escapeHtml(frame)}` : ''} ${movable ? 'free-item' : ''}" ${movable ? `style="left:${Number(block.x ?? 12)}%;top:${Number(block.y ?? 18)}%;--item-size:${Number(block.size)||150}px;--item-rotation:${Number(block.rotation)||0}deg"` : ''} draggable="false" data-block-id="${escapeHtml(block.id)}" data-block-index="${index}" tabindex="0"><button type="button" class="block-drag-handle" data-block-drag="${escapeHtml(block.id)}" aria-label="Перетащить блок" ${movable ? 'hidden' : ''}>⠿</button><div class="block-content" ${movable ? '' : `data-block-content="${escapeHtml(block.id)}" contenteditable="true" spellcheck="true"`}>${noteMarkup}</div>${movable ? `<button class="rotate-handle" data-rotate-handle="${escapeHtml(block.id)}" aria-label="Зажми и потяни, чтобы повернуть">●</button><button class="size-handle" data-size-handle="${escapeHtml(block.id)}" aria-label="Зажми и потяни, чтобы изменить размер">↘</button>` : ''}<div class="block-tools"><button data-block-up="${escapeHtml(block.id)}" aria-label="Переместить выше">↑</button><button data-block-down="${escapeHtml(block.id)}" aria-label="Переместить ниже">↓</button><button data-block-page="${escapeHtml(block.id)}" aria-label="Перенести на другую страницу">⇄</button>${movable?'':`<button data-block-frame="${escapeHtml(block.id)}" aria-label="Изменить рамку текста">▢</button><button data-block-frame-none="${escapeHtml(block.id)}" aria-label="Сделать рамку невидимой" title="Без рамки">◌</button>`}${movable?'':`<button data-block-edit="${escapeHtml(block.id)}" aria-label="Изменить">✎</button>`}<button data-block-delete="${escapeHtml(block.id)}" aria-label="Удалить">×</button></div></article>`;
  }
  function rewardsView() {
    const cards = state.rewards.map(reward => `<article class="reward-card ${reward.id === state.selectedRewardId ? 'selected' : ''}"><span class="reward-emoji">${escapeHtml(reward.icon || '🎁')}</span><div class="reward-card-copy"><h3>${escapeHtml(reward.name)}</h3><p>${escapeHtml(reward.description || 'Твоя личная награда')}</p><b>✧ ${Number(reward.price).toLocaleString('ru-RU')} монет</b><br><button class="button soft tiny" data-reward-select="${escapeHtml(reward.id)}">${reward.id === state.selectedRewardId ? 'Выбрана для накопления' : 'Копить на эту награду'}</button></div><button class="icon-button reward-delete" data-reward-delete="${escapeHtml(reward.id)}" aria-label="Удалить награду">×</button></article>`).join('');
    root.innerHTML = `${pageHeading('МОТИВАЦИЯ ПО-ТВОЕМУ', 'Награды', 'Добавляй то, что правда порадует тебя. Награда не должна быть большой, чтобы быть ценной.', '♡')}
      <section class="panel section-card"><div class="panel-heading"><div><h2 class="section-title">Мои лунные монеты</h2><div class="subtle">Монеты начисляются за выполненные квесты.</div></div><b style="color:#93769b">✧ ${state.coins.toLocaleString('ru-RU')}</b></div><form id="reward-form" class="reward-form"><input class="input" name="name" maxlength="70" placeholder="Например: любимая книга" required><input class="input" name="price" type="number" min="1" max="1000000" placeholder="Цена" required><input class="input" name="icon" maxlength="4" placeholder="🎁" aria-label="Значок награды"><input class="input" name="description" maxlength="120" placeholder="Почему хочется этой награды?"><button class="button">Добавить награду</button></form></section>
      <section class="panel section-card"><div class="panel-heading"><h2 class="section-title">К чему я иду</h2><span class="subtle">${state.rewards.length} ${state.rewards.length === 1 ? 'награда' : 'награды'}</span></div><div class="rewards-grid">${cards || `<div class="reward-empty" style="grid-column:1/-1">Пока наград нет. Создай первую — маленькую или большую, на своё усмотрение.</div>`}</div></section>${state.rewardHistory.length ? `<section class="panel section-card"><h2 class="section-title">Уже порадовала себя</h2><div class="bank-list" style="margin-top:13px">${state.rewardHistory.slice(0, 10).map(item => `<div class="bank-row"><span>${escapeHtml(item.icon || '🎁')}</span><div class="bank-row-main"><b>${escapeHtml(item.name)}</b><small>${escapeHtml(item.date)}</small></div><span class="bank-xp">−${Number(item.price).toLocaleString('ru-RU')} монет</span></div>`).join('')}</div></section>` : ''}`;
  }
  function notesView() {
    state.stickyNotes ||= [];
    root.innerHTML = `${pageHeading('ТВОИ МЫСЛИ НА ПОЛЯХ', 'Заметки', 'Добавляй маленькие заметки и раскладывай их по своему экрану.', '✎')}<div class="notes-board">${state.stickyNotes.map(note => `<article class="sticky-note" data-sticky="${escapeHtml(note.id)}" style="--note:${escapeHtml(note.color)};left:${note.x}%;top:${note.y}%"><header><b>Заметка</b><button data-note-sticker="${escapeHtml(note.id)}" aria-label="Добавить стикер">✿</button><button data-note-color="${escapeHtml(note.id)}" aria-label="Сменить цвет">🎨</button><button data-note-delete="${escapeHtml(note.id)}" aria-label="Удалить заметку">×</button></header>${note.sticker ? `<img class="sticky-decal" src="${stickerSrc(note.sticker)}" alt="Стикер заметки">` : ''}<textarea data-note-text="${escapeHtml(note.id)}" placeholder="О чём хочется помнить?">${escapeHtml(note.text)}</textarea></article>`).join('')}<button class="note-create" data-note-create>＋<small>Новая заметка</small></button></div>`;
  }
  function calendarView() {
    const year = calendarMonth.getFullYear(), month = calendarMonth.getMonth(), first = new Date(year, month, 1), offset = state.weekStart==='0'?first.getDay():(first.getDay()+6)%7, count = new Date(year, month + 1, 0).getDate();
    const cells = Array.from({ length: 42 }, (_, i) => { const day = i - offset + 1, valid = day > 0 && day <= count, date = valid ? dateKey(new Date(year, month, day)) : '', events = valid ? state.events.filter(item => eventOnDate(item,date)) : [], active = valid && calendarHasActivity(date); return `<button class="calendar-day ${date === todayKey() ? 'is-today' : ''} ${date === state.selectedDate ? 'selected' : ''} ${active ? 'has-activity' : ''}" ${valid ? `data-calendar-date="${date}"` : 'disabled'}>${valid ? `<b>${day}</b>${active ? '<i class="calendar-activity" title="Активность в квестах или дневнике"></i>' : ''}${events.slice(0,2).map(item => `<small style="--event:${escapeHtml(item.color || '#dc91b6')}">${escapeHtml(item.title)}</small>`).join('')}` : ''}</button>`; }).join('');
    const events = state.events.filter(item => eventOnDate(item,state.selectedDate)).sort((a,b) => (a.time||'').localeCompare(b.time||''));
    const weekdays=state.weekStart==='0'?['Вс','Пн','Вт','Ср','Чт','Пт','Сб']:['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
    const navigator=calendarMode==='year'?`<button class="button soft" data-calendar-year-shift="-1">‹</button><h2>${year}</h2><button class="button soft" data-calendar-year-shift="1">›</button><button class="button soft tiny" data-calendar-mode="month">Месяц</button>`:`<button class="button soft" data-calendar-shift="-1">‹</button><h2>${escapeHtml(new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(calendarMonth))}</h2><button class="button soft" data-calendar-shift="1">›</button><button class="button soft tiny" data-calendar-mode="year">Весь год</button>`;
    const calendarContent=calendarMode==='year'?yearActivityHtml(year,weekdays):`<div class="calendar-grid calendar-weekdays">${weekdays.map(x=>`<b>${x}</b>`).join('')}</div><div class="calendar-grid">${cells}</div>`;
    root.innerHTML = `${pageHeading('МЯГКО ПЛАНИРУЕМ', 'Календарь', 'Выбери день или посмотри, как распределялась активность за год.', '🗓️')}<section class="panel section-card"><div class="calendar-head">${navigator}<button class="button soft tiny" data-calendar-today>Сегодня</button></div>${calendarContent}</section><section class="panel section-card"><div class="panel-heading"><div><h2 class="section-title">${escapeHtml(fmtDate(state.selectedDate))}</h2><div class="subtle">События этого дня</div></div></div><form class="form-grid event-form" id="event-form"><input class="input" name="title" placeholder="Добавить событие" maxlength="90" required><input class="input" name="time" type="time" aria-label="Время"><input class="input" name="duration" type="number" min="5" max="1440" value="30" aria-label="Длительность в минутах"><select class="select" name="color"><option value="#dc91b6">Розовый</option><option value="#9e83bd">Лавандовый</option><option value="#7daeb0">Мятный</option><option value="#d5a35f">Персиковый</option></select><select class="select" name="repeat"><option value="none">Один раз</option><option value="weekly">Каждую неделю</option></select><input class="input" name="note" placeholder="Заметка к событию (необязательно)"><button class="button">＋ Событие</button></form><div class="event-list">${events.map(item=>`<article class="bank-row"><span class="category-dot" style="background:${escapeHtml(item.color)}"></span><div class="bank-row-main"><b>${escapeHtml(item.time||'Без времени')} · ${escapeHtml(item.title)}</b><small>${Number(item.duration)||30} мин${item.note?` · ${escapeHtml(item.note)}`:''}${item.repeat==='weekly'?' · каждую неделю':''}</small></div><button class="icon-button" data-event-edit="${escapeHtml(item.id)}" aria-label="Изменить">✎</button><button class="icon-button" data-event-delete="${escapeHtml(item.id)}" aria-label="Удалить">×</button></article>`).join('')||'<div class="bank-empty"><span>☁</span><b>Пока планов нет</b><p>Добавь сюда событие, встречу или время для себя.</p></div>'}</div></section>`;
  }
  function goalsView() {
    root.innerHTML = window.KawaiiGoals ? window.KawaiiGoals.render(state, pageHeading) : pageHeading('ИДЁМ СВОИМ ТЕМПОМ', 'Мои цели', 'Не удалось подключить систему целей. Обнови приложение или открой страницу заново.', '🎯');
  }
  function timerView() {
    const t=state.timer, remaining=t.runningUntil?Math.max(0,Math.ceil((t.runningUntil-Date.now())/1000)):t.remaining, minutes=String(Math.floor(remaining/60)).padStart(2,'0'),seconds=String(remaining%60).padStart(2,'0');
    root.innerHTML=`${pageHeading('ВРЕМЯ ДЛЯ ОДНОГО ДЕЛА', 'Фокус', 'Короткая сессия, затем заслуженный отдых.', '🍅')}<section class="panel timer-card"><div class="timer-mode"><button class="tool-tab ${t.mode==='focus'?'active':''}" data-timer-mode="focus">Фокус</button><button class="tool-tab ${t.mode==='break'?'active':''}" data-timer-mode="break">Перерыв</button></div><div class="timer-ring"><strong id="timer-readout">${minutes}:${seconds}</strong><small>${t.mode==='focus'?'время для себя':'можно отдохнуть'}</small></div><div class="timer-controls"><button class="button" data-timer-toggle>${t.runningUntil?'Пауза':'Начать'}</button><button class="button soft" data-timer-reset>Сначала</button></div><form id="timer-settings" class="timer-settings"><label>Фокус, мин<input class="input" name="focus" type="number" min="1" max="180" value="${t.focusMinutes}"></label><label>Перерыв, мин<input class="input" name="break" type="number" min="1" max="60" value="${t.breakMinutes}"></label><button class="button soft tiny">Сохранить</button></form><p class="subtle">Завершено фокус-сессий: ${t.sessions}</p></section>`;
  }
  function settingsView() {
    root.innerHTML=`${pageHeading('ПОД СЕБЯ', 'Настройки и резервная копия', 'Имя, оформление, звук и сохранение твоих данных.', '⚙️')}<section class="panel section-card"><form class="form-grid" id="settings-form"><input class="input" name="userName" maxlength="40" value="${escapeHtml(state.userName)}" aria-label="Имя"><select class="select" name="theme"><option value="rose" ${state.theme==='rose'?'selected':''}>Розовая пастель</option><option value="lavender" ${state.theme==='lavender'?'selected':''}>Лавандовая</option><option value="mint" ${state.theme==='mint'?'selected':''}>Мятная</option></select><select class="select" name="weekStart"><option value="1" ${state.weekStart==='1'?'selected':''}>Неделя с понедельника</option><option value="0" ${state.weekStart==='0'?'selected':''}>Неделя с воскресенья</option></select><button class="button">Сохранить настройки</button><fieldset class="audio-settings"><legend>Звуки игры</legend><label class="audio-toggle"><input type="checkbox" name="soundEnabled" ${state.soundEnabled?'checked':''}> Звуки интерфейса</label><label class="audio-toggle"><input type="checkbox" name="musicEnabled" ${state.musicEnabled?'checked':''}> Фоновая музыка</label><label class="audio-volume">Громкость щелчков и достижений <strong id="effects-volume-value">${state.effectsVolume}%</strong><input type="range" name="effectsVolume" min="0" max="100" value="${state.effectsVolume}"></label><label class="audio-volume">Громкость музыки <strong id="music-volume-value">${state.musicVolume}%</strong><input type="range" name="musicVolume" min="0" max="100" value="${state.musicVolume}"></label><small>Музыка начнёт играть после первого нажатия в приложении. Громкость настроена отдельно для музыки и звуков интерфейса.</small></fieldset></form><section class="cloud-settings-section"><h2 class="section-title">Аккаунт и облачная синхронизация</h2><p class="subtle">Войди в аккаунт Supabase, чтобы синхронизировать планер между устройствами. Локальная копия продолжит работать без интернета.</p><div id="cloud-sync-mount"></div></section><div class="backup-actions"><button class="button soft" data-export>Экспортировать резервную копию</button><label class="button soft file-pick">Импортировать JSON<input id="import-json" type="file" accept="application/json,.json"></label><button class="button danger" data-reset-data>Очистить все данные</button></div><p class="subtle">Данные сохраняются на устройстве. При подключённом аккаунте они также синхронизируются через облако. Экспорт сохраняет задачи, записи, настройки и игровые предметы в JSON.</p></section>`;
  }
  function eventOnDate(event, date) { if (event.date===date) return true; if(event.repeat!=='weekly') return false; const current=parseDate(date), start=parseDate(event.date); return current>=start && current.getDay()===start.getDay(); }
  function calendarHasActivity(date) { return (state.days[date] || []).some(task => task.done) || Boolean(state.diaryEntries[date]?.blocks?.length); }
  function yearActivityHtml(year, weekdays) {
    const months=Array.from({length:12},(_,month)=>{const first=new Date(year,month,1),count=new Date(year,month+1,0).getDate(),offset=state.weekStart==='0'?first.getDay():(first.getDay()+6)%7,activeCount=Array.from({length:count},(_,i)=>calendarHasActivity(dateKey(new Date(year,month,i+1)))).filter(Boolean).length;const cells=Array.from({length:42},(_,i)=>{const day=i-offset+1,valid=day>0&&day<=count,date=valid?dateKey(new Date(year,month,day)):'',active=valid&&calendarHasActivity(date);return valid?`<button class="year-day ${active?'has-activity':''} ${date===state.selectedDate?'selected':''} ${date===todayKey()?'is-today':''}" data-calendar-date="${date}" title="${escapeHtml(fmtDate(date,{weekday:'long',day:'numeric',month:'long'}))}${active?' · Активность':''}" aria-label="${escapeHtml(fmtDate(date,{weekday:'long',day:'numeric',month:'long'}))}${active?' — была активность':''}">${day}</button>`:'<span class="year-day empty"></span>';}).join('');return `<article class="calendar-month-card"><header><b>${escapeHtml(new Intl.DateTimeFormat('ru-RU',{month:'long'}).format(first))}</b><small>${activeCount} ${activeCount===1?'день':activeCount>1&&activeCount<5?'дня':'дней'}</small></header><div class="calendar-mini-weekdays">${weekdays.map(day=>`<span>${day.slice(0,2)}</span>`).join('')}</div><div class="calendar-mini-grid">${cells}</div></article>`;}).join('');
    const activeDays=Array.from({length:365+(new Date(year,1,29).getMonth()===1?1:0)},(_,i)=>{const date=new Date(year,0,1);date.setDate(i+1);return calendarHasActivity(dateKey(date));}).filter(Boolean).length;
    return `<div class="year-activity-summary"><span class="year-summary-icon">✦</span><div><strong>${activeDays}</strong><span>активных ${activeDays===1?'день':activeDays>1&&activeDays<5?'дня':'дней'} в ${year} году</span></div><small>Отмечены квесты и страницы дневника</small></div><div class="year-activity-grid">${months}</div>`;
  }
  function achievementsView() {
    const stats = achievementStats(), level = levelInfo();
    root.innerHTML = `${pageHeading('ТВОИ RPG-ДОСТИЖЕНИЯ', 'Достижения', 'Каждый маленький шаг даёт опыт. Набирай XP, открывай уровни и постепенно собирай путь своего персонажа.', '🏆')}<section class="panel player-level-card"><div class="player-level-orb">${level.level}</div><div class="player-level-copy"><small>ТВОЙ УРОВЕНЬ</small><h2>Путешественница маленьких побед</h2><p>${level.current} из ${level.needed} XP до следующего уровня</p><div class="level-track"><i style="width:${Math.round(level.current / level.needed * 100)}%"></i></div></div><div class="level-reward-hint"><span>👗</span><small>Новые образы чиби<br>появятся среди наград</small></div></section><div class="achievement-grid">${ACHIEVEMENTS.map(item => { const unlocked = Boolean(state.achievementUnlocks[item.id]); const value = Math.min(item.goal, stats[item.metric] || 0); const percent = Math.round(value / item.goal * 100); return `<article class="achievement-card ${unlocked ? 'unlocked' : 'locked'}"><div class="achievement-icon">${item.icon}</div><div class="achievement-copy"><div class="achievement-title-row"><h2>${item.title}</h2><span>${unlocked ? 'Открыто ✨' : `+${item.xp} XP`}</span></div><p>${item.text}</p><div class="achievement-track"><i style="width:${percent}%"></i></div><small>${unlocked ? `Получено ${fmtDate(dateKey(new Date(state.achievementUnlocks[item.id])), { day: 'numeric', month: 'long' })}` : `${value} / ${item.goal}`}</small></div></article>`; }).join('')}</div>`;
  }
  function exportData() { const blob=new Blob([JSON.stringify({format:'kawaii-planner-backup',version:1,exportedAt:new Date().toISOString(),data:state},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`kawaii-planner-${todayKey()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Резервная копия скачана.'); }
  function timerTick() { const t=state.timer;if(!t.runningUntil){clearInterval(timerInterval);timerInterval=null;return;}const left=Math.max(0,Math.ceil((t.runningUntil-Date.now())/1000));const readout=$('#timer-readout');if(readout)readout.textContent=`${String(Math.floor(left/60)).padStart(2,'0')}:${String(left%60).padStart(2,'0')}`;if(left===0){const wasFocus=t.mode==='focus';t.runningUntil=null;t.mode=wasFocus?'break':'focus';t.remaining=(wasFocus?t.breakMinutes:t.focusMinutes)*60;if(wasFocus)t.sessions++;persist();toast(wasFocus?'Сессия завершена — время передохнуть!':'Перерыв окончен, можно возвращаться.');if(currentView==='timer')render();clearInterval(timerInterval);timerInterval=null;}}
  function render() {
    if (currentView !== 'diary') root.classList.remove('diary-wide-view');
    if (currentView === 'today') { todayView(); setupHomeBank(); } else if (currentView === 'bank') bankView(); else if (currentView === 'diary') { diaryView(); addDiaryNotesPanel(); } else if (currentView === 'notes') { currentView='diary'; diaryView(); addDiaryNotesPanel(); } else if (currentView === 'calendar') calendarView(); else if (currentView === 'goals') goalsView(); else if (currentView === 'achievements') rewardsView(); else if (currentView === 'timer') timerView(); else if (currentView === 'settings') settingsView(); else rewardsView();
    if(currentView==='rewards'||currentView==='achievements')appendAchievementShelf();
    persist();
  }
  function appendAchievementShelf(){const stats=achievementStats(),section=document.createElement('section');section.className='panel section-card combined-achievements';section.innerHTML=`<div class="panel-heading"><div><h2 class="section-title">Достижения и рост уровня</h2><div class="subtle">Квесты, дневник и маленькие шаги наполняют шкалу опыта.</div></div><b>Уровень ${levelInfo().level}</b></div><div class="achievement-grid">${ACHIEVEMENTS.map(item=>{const value=Math.min(item.goal,stats[item.metric]||0),open=Boolean(state.achievementUnlocks[item.id]);return `<article class="achievement-card ${open?'unlocked':'locked'}"><div class="achievement-icon">${item.icon}</div><div class="achievement-copy"><div class="achievement-title-row"><h2>${item.title}</h2><span>${open?'Открыто':'+'+item.xp+' XP'}</span></div><p>${item.text}</p><div class="achievement-track"><i style="width:${Math.round(value/item.goal*100)}%"></i></div><small>${value} / ${item.goal}</small></div></article>`}).join('')}</div>`;root.append(section);}
  function setupHomeBank(){const panel=$('.home-bank');if(!panel||panel.querySelector('#bank-form'))return;panel.insertAdjacentHTML('afterbegin',`<form id="bank-form" class="home-bank-form"><input class="input" name="title" placeholder="Новое дело в банк" maxlength="90" required><select class="select" name="category">${state.categories.map(c=>`<option>${escapeHtml(c)}</option>`).join('')}</select><input class="input" name="xp" type="number" min="1" max="500" value="10" aria-label="XP"><label><input type="checkbox" name="recurring"> Повторять ежедневно</label><button class="button soft tiny">Сохранить дело</button></form>`);}
  function addDiaryNotesPanel(){const images=$('[data-tool-panel="images"]'),panel=$('[data-tool-panel="notes"]');if(images)images.innerHTML='<button class="image-frame-option" data-add-block="frame:polaroid"><span class="frame-preview preview-polaroid">♡</span><b>Классический</b><small>Белая рамка и подпись</small></button><button class="image-frame-option" data-add-block="frame:polaroid-round"><span class="frame-preview preview-round">♡</span><b>Скруглённый</b><small>Мягкие углы</small></button><button class="image-frame-option" data-add-block="frame:polaroid-cloud"><span class="frame-preview preview-cloud">✿</span><b>Фигурный</b><small>Декоративная форма</small></button><button class="image-frame-option" data-add-block="frame:polaroid-square"><span class="frame-preview preview-square">✧</span><b>Мини-полароид</b><small>Компактный кадр</small></button><p class="panel-hint">Выбери форму рамки, затем фото с устройства.</p>';if(panel)panel.innerHTML=state.stickyNotes.length?state.stickyNotes.map(note=>`<button class="saved-note-chip" data-note-to-diary="${escapeHtml(note.id)}"><span class="saved-note-preview" style="--note-color:${escapeHtml(note.color||'#fff2bd')}">▤</span><b>${escapeHtml(note.text||'Пустая заметка')}</b><small>Добавить на страницу</small></button>`).join(''):'<p class="panel-hint">Заметок пока нет. Создай их на главной, затем возвращайся сюда.</p>';}
  function moveDay(amount) { const date = parseDate(state.selectedDate); date.setDate(date.getDate() + amount); state.selectedDate = dateKey(date); render(); }
  function openTaskModal(prefill = null) {
    const backdrop = document.createElement('div'); backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<form class="modal" id="task-form"><h2>${prefill ? 'Добавить квест из банка' : 'Новый квест'}</h2><p>Оценивай дело по своим ощущениям. Даже маленькая награда считается.</p><input class="input" name="title" maxlength="90" placeholder="Что хочется сделать?" value="${escapeHtml(prefill?.title || '')}" required><select class="select" name="category" style="margin-top:8px">${state.categories.map(cat => `<option ${prefill?.category === cat ? 'selected' : ''}>${escapeHtml(cat)}</option>`).join('')}</select><input class="input" name="xp" type="number" min="1" max="500" value="${Number(prefill?.xp) || 10}" style="margin-top:8px"><label style="display:flex;align-items:center;gap:8px;margin-top:12px;font-size:11px;color:#786e7b"><input type="checkbox" name="toBank"> Сохранить также в банк дел</label><div class="modal-footer"><button type="button" class="button soft" data-modal-close>Отмена</button><button class="button">Добавить квест</button></div></form>`;
    document.body.append(backdrop); $('[name="title"]', backdrop).focus(); backdrop.addEventListener('click', event => { if (event.target === backdrop || event.target.closest('[data-modal-close]')) backdrop.remove(); });
    $('#task-form', backdrop).addEventListener('submit', event => { event.preventDefault(); const data = new FormData(event.currentTarget); const item = { id: uid('task'), title: String(data.get('title')).trim(), category: String(data.get('category')), xp: Math.max(1, Math.min(500, Number(data.get('xp')) || 10)), done: false }; if (!item.title) return; dayTasks().push(item); if (data.has('toBank')) state.bank.push({ id: uid('bank'), title: item.title, category: item.category, xp: item.xp }); backdrop.remove(); render(); toast('Квест добавлен. Спасибо, что выбрала свой шаг.'); });
  }
  function openCategoryEditor(category) {
    const backdrop=document.createElement('div');backdrop.className='modal-backdrop';
    backdrop.innerHTML=`<form class="modal category-edit-modal" id="category-edit-form"><span class="category-modal-icon">✿</span><h2>Изменить категорию</h2><p>Название обновится в банке дел и уже сохранённых квестах.</p><input type="hidden" name="previous" value="${escapeHtml(category)}"><label class="category-name-field">Название<input class="input" name="category" maxlength="36" value="${escapeHtml(category)}" required></label><div class="modal-footer"><button type="button" class="button soft" data-modal-close>Отмена</button><button class="button">Сохранить</button></div></form>`;
    document.body.append(backdrop);backdrop.querySelector('[name="category"]').focus();backdrop.addEventListener('click',event=>{if(event.target===backdrop||event.target.closest('[data-modal-close]'))backdrop.remove();});
  }
  function saveEntry() { persist(); }
  let stickerPickerTarget = null;
  function openStickerPicker(target) {
    stickerPickerTarget = target;
    const backdrop = document.createElement('div'); backdrop.className = 'modal-backdrop sticker-backdrop';
    backdrop.innerHTML = `<section class="sticker-picker" role="dialog" aria-modal="true" aria-label="Библиотека стикеров"><header><div><h2>Библиотека стикеров</h2><p>Выбери украшение для своей страницы или заметки ♡</p></div><button class="icon-button" type="button" data-modal-close aria-label="Закрыть">×</button></header><div class="sticker-picker-grid">${Array.from({ length: 67 }, (_, i) => i + 1).map(number => `<button type="button" class="sticker-choice" data-sticker-choice="${number}" aria-label="Стикер ${number}"><img src="${stickerSrc(number)}" alt="" loading="lazy"></button>`).join('')}</div></section>`;
    document.body.append(backdrop);
    backdrop.addEventListener('click', event => { if (event.target === backdrop || event.target.closest('[data-modal-close]')) { stickerPickerTarget = null; backdrop.remove(); } });
  }
  function addDiaryBlock(type) {
    if (['heading','subheading','text','quote','list'].includes(type)) { const defaults = { heading:'Новый заголовок', subheading:'Подзаголовок', text:'', quote:'Твоя цитата', list:'Первый пункт\nВторой пункт' }; const entry = diaryEntry(); const block = { id: uid('block'), type, text: defaults[type], page: 'right' }; entry.blocks.push(block); saveEntry(); render(); root.querySelector(`[data-block-id="${block.id}"] [data-block-content]`)?.focus(); return; }
    if (type.startsWith('frame:')) { const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*'; input.onchange = () => { const file = input.files?.[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => { const n=diaryEntry().blocks.filter(x=>x.type==='sticker'||x.type==='image').length;diaryEntry().blocks.push({ id: uid('block'), type: 'image', src: reader.result, alt: file.name, frame: type.slice(6), page: 'right', x:8+(n*13)%45, y:8+(n*11)%42, rotation:(n%5-2)*3 }); saveEntry(); render(); }; reader.readAsDataURL(file); }; input.click(); return; }
    if (type === 'image') { const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*'; input.addEventListener('change', () => { const file = input.files?.[0]; if (!file) return; if (file.size > 2 * 1024 * 1024) { toast('Выбери картинку до 2 МБ.'); return; } const reader = new FileReader(); reader.onload = () => { diaryEntry().blocks.push({ id: uid('block'), type: 'image', src: reader.result, alt: file.name }); saveEntry(); render(); }; reader.readAsDataURL(file); }); input.click(); return; }
    if (type === 'sticker') { openStickerPicker({ kind: 'diary' }); return; }
  }
  function promptBlock(title, value, callback) {
    const backdrop = document.createElement('div'); backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<form class="modal"><h2>${title}</h2><p>Можно оставить поле пустым и вернуться позже.</p><textarea class="textarea" name="content" rows="4" placeholder="Твоя запись…">${escapeHtml(value)}</textarea><div class="modal-footer"><button type="button" class="button soft" data-modal-close>Отмена</button><button class="button">Сохранить блок</button></div></form>`;
    document.body.append(backdrop); $('[name="content"]', backdrop).focus(); backdrop.addEventListener('click', event => { if (event.target === backdrop || event.target.closest('[data-modal-close]')) { backdrop.remove(); callback(null); } });
    $('form', backdrop).addEventListener('submit', event => { event.preventDefault(); const value = new FormData(event.currentTarget).get('content'); backdrop.remove(); callback(String(value || '').trim()); });
  }
  function editDiaryBlock(id) { const block = diaryEntry().blocks.find(item => item.id === id); if (!block || block.type === 'image') return; const title = { heading: 'Заголовок', text: 'Текст', quote: 'Цитата', subheading: 'Подзаголовок' }[block.type] || 'Текст'; promptBlock(title, block.text, value => { if (value === null) return; block.text = value; saveEntry(); render(); }); }
  function reorderBlock(id, offset) { const blocks = diaryEntry().blocks, index = blocks.findIndex(block => block.id === id), target = index + offset; if (index < 0 || target < 0 || target >= blocks.length) return; [blocks[index], blocks[target]] = [blocks[target], blocks[index]]; saveEntry(); render(); }
  function moveDiaryBlock(id, page, targetId, after) {
    const blocks = diaryEntry().blocks, from = blocks.findIndex(block => block.id === id);
    if (from < 0) return;
    const moved = blocks.splice(from, 1)[0];
    moved.page = page;
    let insertAt = targetId ? blocks.findIndex(item => item.id === targetId) : -1;
    if (insertAt >= 0) insertAt += after ? 1 : 0;
    else {
      const pageIndexes = blocks.reduce((indexes, item, index) => { if ((item.page || 'right') === page) indexes.push(index); return indexes; }, []);
      insertAt = pageIndexes.length ? pageIndexes[pageIndexes.length - 1] + 1 : blocks.length;
    }
    blocks.splice(insertAt, 0, moved);
    saveEntry();
    render();
  }
  function highlightSelection(color) { const selection = window.getSelection(); if (!selection || selection.isCollapsed) { toast('Сначала выдели слова на странице.'); return; } const range = selection.getRangeAt(0); const mark = document.createElement('mark'); mark.className = color === 'clear' ? '' : `mark-${color}`; try { range.surroundContents(mark); const block = range.commonAncestorContainer.parentElement?.closest('.diary-block'); if (block) { const item = diaryEntry().blocks.find(x => x.id === block.dataset.blockId); if (item) item.html = block.innerHTML.replace(/<div class="block-tools">[\s\S]*?<\/div>/, ''); } saveEntry(); } catch { toast('Выдели фрагмент внутри одного текстового блока.'); } }

  document.addEventListener('click', event => {
    if (window.KawaiiGoals && window.KawaiiGoals.handleClick(event, { state, render, persist, toast, awardReward, setView })) return;
    const menuToggle = event.target.closest('[data-hud-menu-toggle]');
    if (menuToggle) {
      const menu = $('#game-menu'), open = Boolean(menu?.hidden);
      if (menu) menu.hidden = !open;
      menuToggle.setAttribute('aria-expanded', String(open));
      menuToggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
      return;
    }
    if (!event.target.closest('.hud-menu-wrap')) closeGameMenu();
    const categoryEdit = event.target.closest('[data-category-edit]'); if (categoryEdit) { openCategoryEditor(categoryEdit.dataset.categoryEdit); return; }
    const view = event.target.closest('[data-view]'); if (view) { setView(view.dataset.view); return; }
    const calShift = event.target.closest('[data-calendar-shift]'); if (calShift) { calendarMonth.setMonth(calendarMonth.getMonth()+Number(calShift.dataset.calendarShift)); render(); return; }
    const calYearShift=event.target.closest('[data-calendar-year-shift]');if(calYearShift){calendarMonth=new Date(calendarMonth.getFullYear()+Number(calYearShift.dataset.calendarYearShift),calendarMonth.getMonth(),1);render();return;}
    const calMode=event.target.closest('[data-calendar-mode]');if(calMode){calendarMode=calMode.dataset.calendarMode;render();return;}
    if (event.target.closest('[data-calendar-today]')) { state.selectedDate=todayKey(); calendarMonth=new Date(parseDate(state.selectedDate).getFullYear(),parseDate(state.selectedDate).getMonth(),1); calendarMode='month'; render(); return; }
    const calDate=event.target.closest('[data-calendar-date]'); if(calDate){state.selectedDate=calDate.dataset.calendarDate;state.bankTargetDate=state.selectedDate;bankPickerMonth=parseDate(state.bankTargetDate);const selected=parseDate(state.selectedDate);calendarMonth=new Date(selected.getFullYear(),selected.getMonth(),1);if(calendarMode==='year')calendarMode='month';render();return;}
    const eventDelete=event.target.closest('[data-event-delete]');if(eventDelete){if(confirm('Удалить это событие?')){state.events=state.events.filter(x=>x.id!==eventDelete.dataset.eventDelete);render()}return;}
    const eventEdit=event.target.closest('[data-event-edit]');if(eventEdit){const item=state.events.find(x=>x.id===eventEdit.dataset.eventEdit);if(item){const title=prompt('Название события',item.title);if(title?.trim()){item.title=title.trim();render()}}return;}
    const goalDelete=event.target.closest('[data-goal-delete]');if(goalDelete){if(confirm('Удалить цель и её шаги?')){state.goals=state.goals.filter(x=>x.id!==goalDelete.dataset.goalDelete);render()}return;}
    const timerMode=event.target.closest('[data-timer-mode]');if(timerMode){state.timer.mode=timerMode.dataset.timerMode;state.timer.runningUntil=null;state.timer.remaining=(state.timer.mode==='focus'?state.timer.focusMinutes:state.timer.breakMinutes)*60;persist();render();return;}
    if(event.target.closest('[data-timer-toggle]')){const t=state.timer;if(t.runningUntil){t.remaining=Math.max(0,Math.ceil((t.runningUntil-Date.now())/1000));t.runningUntil=null;}else{t.runningUntil=Date.now()+t.remaining*1000;}persist();render();if(!timerInterval)timerInterval=setInterval(timerTick,500);return;}
    if(event.target.closest('[data-timer-reset]')){state.timer.runningUntil=null;state.timer.remaining=(state.timer.mode==='focus'?state.timer.focusMinutes:state.timer.breakMinutes)*60;persist();render();return;}
    if(event.target.closest('[data-export]')){exportData();return;}
    if(event.target.closest('[data-reset-data]')){if(confirm('Очистить все данные планера в этом браузере? Сначала скачай резервную копию, если она нужна.')){localStorage.removeItem(STORAGE_KEY);location.reload()}return;}
    const noteCreate = event.target.closest('[data-note-create]'); if (noteCreate) { const existing = $('.note-color-picker'); if (existing) { existing.remove(); return; } const picker = document.createElement('div'); picker.className = 'note-color-picker'; picker.innerHTML = '<span>Цвет заметки</span>' + ['#fff2bd','#dff2e7','#e4efff','#f8e1f1','#f5e5d6'].map(color => `<button data-note-new-color="${color}" style="--swatch:${color}" aria-label="Выбрать цвет"></button>`).join(''); noteCreate.parentElement.append(picker); return; }
    const noteSticker = event.target.closest('[data-note-sticker]'); if (noteSticker) { openStickerPicker({ kind: 'note', id: noteSticker.dataset.noteSticker }); return; }
    const stickerChoice = event.target.closest('[data-sticker-choice]'); if (stickerChoice) { const number = Number(stickerChoice.dataset.stickerChoice); if (stickerPickerTarget?.kind === 'diary' || (!stickerPickerTarget && currentView === 'diary')) { const n=diaryEntry().blocks.filter(x=>x.type==='sticker'||x.type==='image').length; diaryEntry().blocks.push({ id: uid('block'), type: 'sticker', src: stickerSrc(number), page: 'right', x: 8+(n*13)%58, y: 8+(n*11)%52, rotation: (n%5-2)*4 }); } else if (stickerPickerTarget?.kind === 'note') { const note = state.stickyNotes.find(item => item.id === stickerPickerTarget.id); if (note) note.sticker = number; } stickerPickerTarget = null; $('.sticker-backdrop')?.remove(); saveEntry(); render(); return; }
    const noteNewColor = event.target.closest('[data-note-new-color]'); if (noteNewColor) { state.stickyNotes ||= []; state.stats.notesCreated = (Number(state.stats.notesCreated) || 0) + 1; const i = state.stickyNotes.length; state.stickyNotes.push({ id: uid('note'), text: '', color: noteNewColor.dataset.noteNewColor, x: Math.min(65, 5 + i * 12), y: Math.min(50, 5 + i * 12) }); render(); return; }
    const noteDelete = event.target.closest('[data-note-delete]'); if (noteDelete) { state.stickyNotes = (state.stickyNotes || []).filter(note => note.id !== noteDelete.dataset.noteDelete); render(); return; }
    const noteColor = event.target.closest('[data-note-color]'); if (noteColor) { const note = state.stickyNotes.find(item => item.id === noteColor.dataset.noteColor); const colors = ['#fff2bd','#dff2e7','#e4efff','#f8e1f1','#f5e5d6']; if (note) note.color = colors[(colors.indexOf(note.color) + 1) % colors.length]; render(); return; }
    const bankPickerToggle = event.target.closest('[data-home-bank-date-toggle]');
    if (bankPickerToggle) { const box = bankPickerToggle.closest('.home-bank'), picker = box?.querySelector('[data-home-bank-calendar]'); if (picker) { picker.hidden = !picker.hidden; bankPickerMonth = parseDate(box.querySelector('[data-home-bank-date]').value || state.selectedDate); picker.innerHTML = bankDatePickerMarkup(); } return; }
    const bankMonthShift = event.target.closest('[data-bank-date-shift]');
    if (bankMonthShift) { bankPickerMonth.setMonth(bankPickerMonth.getMonth() + Number(bankMonthShift.dataset.bankDateShift)); const picker = bankMonthShift.closest('[data-home-bank-calendar]'); if (picker) picker.innerHTML = bankDatePickerMarkup(); return; }
    const bankDateChoice = event.target.closest('[data-bank-date]');
    if (bankDateChoice) { const box = bankDateChoice.closest('.home-bank'), key = bankDateChoice.dataset.bankDate; state.bankTargetDate = key; const field = box?.querySelector('[data-home-bank-date]'), trigger = box?.querySelector('[data-home-bank-date-toggle]'), picker = box?.querySelector('[data-home-bank-calendar]'); if (field) field.value = key; if (trigger) trigger.textContent = fmtDate(key, { day: 'numeric', month: 'long', year: 'numeric' }) + ' ▾'; if (picker) picker.hidden = true; return; }
    const dayButton = event.target.closest('[data-day]'); if (dayButton) { moveDay(Number(dayButton.dataset.day)); state.bankTargetDate = state.selectedDate; bankPickerMonth = parseDate(state.bankTargetDate); return; }
    if (event.target.closest('[data-open-task]')) { openTaskModal(); return; }
    const toggle = event.target.closest('[data-task-toggle]'); if (toggle) { const task = dayTasks().find(item => item.id === toggle.dataset.taskToggle); if (!task) return; if (!task.done) { task.done = true; task.status = 'completed'; task.completedAt = new Date().toISOString(); if (!task.rewardClaimed) { const paid = awardReward('quest_completion', task.id, task.xp, 'Выполнен квест: ' + task.title); task.rewardClaimed = true; toast(paid ? `+${task.xp} XP · +${task.xp} монет` : 'Квест отмечен выполненным.'); } else toast('Квест снова отмечен выполненным. Награда за него уже была получена.'); } else { task.done = false; task.status = 'planned'; toast('Квест снова открыт. Уже заработанные XP и монеты сохранены.'); } persist(); render(); return; }
    const edit = event.target.closest('[data-task-edit]'); if (edit) { const task = dayTasks().find(item => item.id === edit.dataset.taskEdit); if (!task) return; const action = prompt(`Действие для «${task.title}»\nВведите: изменить / удалить / в банк`, 'изменить'); if (action === 'изменить') { promptBlock('Изменить квест', task.title, value => { if (value === null || !value) return; task.title = value; render(); }); } else if (action === 'удалить' && confirm('Удалить этот квест из дня?')) { state.days[state.selectedDate] = dayTasks().filter(item => item.id !== task.id); render(); } else if (action === 'в банк') { state.bank.push({ id: uid('bank'), title: task.title, category: task.category || 'Другое', xp: task.xp }); render(); toast('Квест сохранён в банк дел.'); } return; }
    const bankAdd = event.target.closest('[data-bank-add]'); if (bankAdd) { const item = state.bank.find(entry => entry.id === bankAdd.dataset.bankAdd); if (item) { openTaskModal(item); } return; }
    if(event.target.closest('[data-bank-add-selected]')){const box=event.target.closest('.home-bank'),key=box?.querySelector('[data-home-bank-date]')?.value||state.selectedDate,ids=[...box.querySelectorAll('input[type=checkbox]:checked')].map(input=>input.value);if(!ids.length){toast('Выбери одно или несколько дел.');return;}state.selectedDate=key;state.days[key] ||= [];ids.forEach(id=>{const item=state.bank.find(x=>x.id===id);if(item&&!state.days[key].some(t=>t.bankId===id))state.days[key].push({id:uid('task'),bankId:id,title:item.title,category:item.category,xp:item.xp,done:false});});render();toast('Дела добавлены в выбранный день.');return;}
    const bankDelete = event.target.closest('[data-bank-delete]'); if (bankDelete) { state.bank = state.bank.filter(item => item.id !== bankDelete.dataset.bankDelete); render(); return; }
    const diaryDate = event.target.closest('[data-diary-date]'); if (diaryDate) { state.selectedDate = diaryDate.dataset.diaryDate; render(); return; }
    const diaryShift=event.target.closest('[data-diary-shift]'); if(diaryShift){const d=parseDate(state.selectedDate);d.setDate(d.getDate()+Number(diaryShift.dataset.diaryShift));state.selectedDate=dateKey(d);calendarMonth=new Date(d.getFullYear(),d.getMonth(),1);render();return;}
    const noTextFrame=event.target.closest('[data-block-frame-none]');if(noTextFrame){const block=diaryEntry().blocks.find(x=>x.id===noTextFrame.dataset.blockFrameNone);if(block){block.frame='none';saveEntry();render();}return;}
    const textFrame=event.target.closest('[data-block-frame]');if(textFrame){const block=diaryEntry().blocks.find(x=>x.id===textFrame.dataset.blockFrame),frames=['soft','lined','dashed','none'];if(block){block.frame=frames[(frames.indexOf(block.frame)+1)%frames.length];saveEntry();render();}return;}
    const savedNote=event.target.closest('[data-note-to-diary]');if(savedNote){const note=state.stickyNotes.find(x=>x.id===savedNote.dataset.noteToDiary);if(note){const n=diaryEntry().blocks.filter(x=>x.type==='sticker'||x.type==='image').length;diaryEntry().blocks.push({id:uid('block'),type:'sticker',text:note.text||'',noteColor:note.color,page:'right',x:10+n*12%55,y:12+n*10%50});saveEntry();render();}return;}
    const toolTab = event.target.closest('[data-tool-tab]'); if (toolTab) { $$('.tool-tab').forEach(button => { const selected=button===toolTab;button.classList.toggle('active',selected);button.setAttribute('aria-selected',String(selected)); }); $$('[data-tool-panel]').forEach(panel => panel.hidden=panel.dataset.toolPanel!==toolTab.dataset.toolTab); return; }
    const pageColor = event.target.closest('[data-page-color]'); if (pageColor) { diaryEntry().pageColor = pageColor.dataset.pageColor; saveEntry(); render(); return; }
    const coverColor = event.target.closest('[data-cover-color]'); if (coverColor) { state.coverColor = coverColor.dataset.coverColor; saveEntry(); render(); return; }
    const charm = event.target.closest('[data-charm]'); if (charm) { state.charm = charm.dataset.charm; saveEntry(); render(); return; }
    const highlight = event.target.closest('[data-highlight]'); if (highlight) { const block = window.getSelection()?.anchorNode?.parentElement?.closest('.diary-block'); if (block) { const item = diaryEntry().blocks.find(x => x.id === block.dataset.blockId); if (item) item.highlight = highlight.dataset.highlight === 'clear' ? '' : highlight.dataset.highlight; saveEntry(); render(); } else toast('Выдели блок текста, чтобы добавить подсветку.'); return; }
    const movePage = event.target.closest('[data-block-page]'); if (movePage) { const block = diaryEntry().blocks.find(x => x.id === movePage.dataset.blockPage); if (block) { block.page = block.page === 'left' ? 'right' : 'left'; saveEntry(); render(); } return; }
    const addBlock = event.target.closest('[data-add-block]'); if (addBlock) { addDiaryBlock(addBlock.dataset.addBlock); return; }
    const blockUp = event.target.closest('[data-block-up]'); if (blockUp) { reorderBlock(blockUp.dataset.blockUp, -1); return; }
    const blockDown = event.target.closest('[data-block-down]'); if (blockDown) { reorderBlock(blockDown.dataset.blockDown, 1); return; }
    const blockEdit = event.target.closest('[data-block-edit]'); if (blockEdit) { editDiaryBlock(blockEdit.dataset.blockEdit); return; }
    const blockDelete = event.target.closest('[data-block-delete]'); if (blockDelete) { diaryEntry().blocks = diaryEntry().blocks.filter(block => block.id !== blockDelete.dataset.blockDelete); render(); return; }
    const selectReward = event.target.closest('[data-reward-select]'); if (selectReward) { state.selectedRewardId = selectReward.dataset.rewardSelect; render(); toast('Теперь копишь на эту награду.'); return; }
    const deleteReward = event.target.closest('[data-reward-delete]'); if (deleteReward) { state.rewards = state.rewards.filter(item => item.id !== deleteReward.dataset.rewardDelete); if (state.selectedRewardId === deleteReward.dataset.rewardDelete) state.selectedRewardId = null; render(); return; }
    if (event.target.closest('[data-buy-reward]')) { const reward = selectedReward(); if (!reward || state.coins < reward.price) return; state.coins -= Number(reward.price); state.rewardHistory.unshift({ ...reward, date: fmtDate(todayKey(), { day: 'numeric', month: 'long', year: 'numeric' }) }); state.selectedRewardId = null; render(); toast(`Порадуй себя: ${reward.name}`); }
  });
  document.addEventListener('pointerdown', event => {
    const button = event.target.closest('button');
    if (!button) return;
    unlockAudio();
    playSound('tap');
  });
  document.addEventListener('submit', event => {
    if (window.KawaiiGoals && window.KawaiiGoals.handleSubmit(event, { state, render, persist, toast, awardReward, setView })) return;
    if(event.target.id==='event-form'){event.preventDefault();const d=new FormData(event.target);state.events.push({id:uid('event'),title:String(d.get('title')).trim(),date:state.selectedDate,time:String(d.get('time')||''),duration:Math.max(5,Number(d.get('duration'))||30),color:String(d.get('color')),repeat:String(d.get('repeat')),note:String(d.get('note')||'').trim()});render();toast('Событие добавлено в календарь.');}
    
    if(event.target.id==='goal-form'){event.preventDefault();const d=new FormData(event.target),title=String(d.get('title')).trim();if(title){state.goals.unshift({id:uid('goal'),title,description:String(d.get('description')||'').trim(),deadline:String(d.get('deadline')||''),steps:[]});render();toast('Цель добавлена.');}}
    if(event.target.matches('[data-goal-form]')){event.preventDefault();const d=new FormData(event.target),goal=state.goals.find(x=>x.id===event.target.dataset.goalForm),title=String(d.get('step')).trim();if(goal&&title){goal.steps.push({id:uid('step'),title,done:false});render();}}
    
    
    if(event.target.id==='settings-form'){event.preventDefault();const d=new FormData(event.target);state.userName=String(d.get('userName')).trim()||'Мой уютный мир';state.theme=String(d.get('theme'));state.weekStart=String(d.get('weekStart'));state.soundEnabled=d.has('soundEnabled');state.musicEnabled=d.has('musicEnabled');state.effectsVolume=Math.max(0,Math.min(100,Number(d.get('effectsVolume'))||0));state.musicVolume=Math.max(0,Math.min(100,Number(d.get('musicVolume'))||0));document.documentElement.dataset.theme=state.theme;applyAudioSettings();persist();render();toast('Настройки сохранены.');}
    if(event.target.id==='timer-settings'){event.preventDefault();const d=new FormData(event.target);state.timer.focusMinutes=Math.max(1,Math.min(180,Number(d.get('focus'))||25));state.timer.breakMinutes=Math.max(1,Math.min(60,Number(d.get('break'))||5));state.timer.runningUntil=null;state.timer.remaining=(state.timer.mode==='focus'?state.timer.focusMinutes:state.timer.breakMinutes)*60;persist();render();}
    if (event.target.id === 'bank-form') { event.preventDefault(); const data = new FormData(event.target); const title = String(data.get('title')).trim(); if (!title) return; const category = String(data.get('category')); const xp = Math.max(1, Math.min(500, Number(data.get('xp')) || 10)); state.bank.unshift({ id: uid('bank'), title, category, xp, recurring: data.has('recurring') }); persist(); render(); toast(data.has('recurring') ? 'Дело будет появляться в плане каждый день.' : 'Дело сохранено в банк.'); }
    if (event.target.id === 'category-form') { event.preventDefault(); const field = event.target.elements.category, name = String(field.value).trim(); if (!name) return; if (state.categories.some(category => category.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru'))) { toast('Такая категория уже есть.'); field.focus(); return; } state.categories.push(name); persist(); render(); toast('Категория добавлена.'); }
    if (event.target.id === 'category-edit-form') { event.preventDefault(); const data=new FormData(event.target),previous=String(data.get('previous')),next=String(data.get('category')).trim(),form=event.target; if(!next)return; if(state.categories.some(name=>name!==previous&&name.toLocaleLowerCase('ru')===next.toLocaleLowerCase('ru'))){toast('Такая категория уже есть.');form.elements.category.focus();return;} state.categories=state.categories.map(name=>name===previous?next:name);state.bank.forEach(item=>{if(item.category===previous)item.category=next;});Object.values(state.days).forEach(tasks=>tasks.forEach(task=>{if(task.category===previous)task.category=next;}));form.closest('.modal-backdrop').remove();persist();render();toast('Категория переименована.');}
    if (event.target.id === 'reward-form') { event.preventDefault(); const data = new FormData(event.target); const name = String(data.get('name')).trim(), price = Math.round(Number(data.get('price'))); if (!name || !Number.isFinite(price) || price < 1) return; const reward = { id: uid('reward'), name, price, icon: String(data.get('icon')).trim() || '🎁', description: String(data.get('description')).trim() }; state.rewards.unshift(reward); if (!state.selectedRewardId) state.selectedRewardId = reward.id; render(); toast('Награда добавлена.'); }
  });
  document.addEventListener('input', event => { if (event.target.id === 'bank-search' || event.target.id === 'bank-filter') paintBankList(); });
  document.addEventListener('input', event => { const name=event.target.name;if(name==='effectsVolume'||name==='musicVolume'){const volume=Math.max(0,Math.min(100,Number(event.target.value)||0)),music=name==='musicVolume';state[music?'musicVolume':'effectsVolume']=volume;const value=$(`#${music?'music':'effects'}-volume-value`);if(value)value.textContent=`${volume}%`;applyAudioSettings();} });
  document.addEventListener('change', event => { if (event.target.id === 'diary-mood') { diaryEntry().mood = event.target.value; persist(); } });
  document.addEventListener('change', event => { if (event.target.matches('#settings-form [name="soundEnabled"]')) { state.soundEnabled = event.target.checked; persist(); } if (event.target.matches('#settings-form [name="musicEnabled"]')) { state.musicEnabled = event.target.checked; applyAudioSettings(); persist(); } if (event.target.matches('#settings-form [name="effectsVolume"],[name="musicVolume"]')) persist(); });
  document.addEventListener('change',event=>{if(event.target.matches('[data-goal-step]')){const goal=state.goals.find(x=>x.id===event.target.dataset.goalStep),step=goal?.steps.find(x=>x.id===event.target.dataset.stepId);if(step){step.done=event.target.checked;persist();render();}}if(event.target.id==='import-json'&&event.target.files?.[0]){const file=event.target.files[0],reader=new FileReader();reader.onload=()=>{try{const backup=JSON.parse(String(reader.result)),incoming=backup.data;if(backup.format!=='kawaii-planner-backup'||!incoming||typeof incoming!=='object')throw new Error('Файл не похож на резервную копию планера');if(confirm('Заменить текущие данные содержимым резервной копии?')){localStorage.setItem(STORAGE_KEY,JSON.stringify(incoming));location.reload()}}catch(error){toast(error.message||'Не удалось прочитать файл.')}event.target.value=''};reader.readAsText(file);}});
  document.addEventListener('input', event => { const content = event.target.closest('[data-block-content]'), blockId = content?.dataset.blockContent; if (blockId) { const block = diaryEntry().blocks.find(item => item.id === blockId); if (block) { block.text = content.innerText; persist(); } } const id = event.target.dataset.noteText; if (id) { const note = state.stickyNotes.find(item => item.id === id); if (note) { note.text = event.target.value; persist(); } } });
  let movingNote = null;
  let movingDiaryItem = null;
  let rotatingDiaryItem = null;
  let resizingDiaryItem = null;
  document.addEventListener('pointerdown',event=>{const handle=event.target.closest('[data-size-handle]');if(!handle)return;const card=handle.closest('.free-item'),block=diaryEntry().blocks.find(x=>x.id===handle.dataset.sizeHandle);if(!card||!block)return;resizingDiaryItem={card,block,startX:event.clientX,startSize:Number(block.size)||150};handle.setPointerCapture(event.pointerId);event.preventDefault();event.stopPropagation();});
  document.addEventListener('pointermove',event=>{if(!resizingDiaryItem)return;const {card,block,startX,startSize}=resizingDiaryItem;block.size=Math.max(60,Math.min(420,startSize+event.clientX-startX));card.style.setProperty('--item-size',`${block.size}px`);});
  document.addEventListener('pointerup',()=>{if(resizingDiaryItem){persist();resizingDiaryItem=null;}});
  document.addEventListener('pointerdown',event=>{const handle=event.target.closest('[data-rotate-handle]');if(!handle)return;const card=handle.closest('.free-item'),block=diaryEntry().blocks.find(x=>x.id===handle.dataset.rotateHandle);if(!card||!block)return;const r=card.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;rotatingDiaryItem={card,block,cx,cy,start:Math.atan2(event.clientY-cy,event.clientX-cx),rotation:Number(block.rotation)||0};handle.setPointerCapture(event.pointerId);event.preventDefault();event.stopPropagation();});
  document.addEventListener('pointermove',event=>{if(!rotatingDiaryItem)return;const {card,block,cx,cy,start,rotation}=rotatingDiaryItem;const angle=Math.atan2(event.clientY-cy,event.clientX-cx);block.rotation=rotation+(angle-start)*180/Math.PI;card.style.setProperty('--item-rotation',`${block.rotation}deg`);});
  document.addEventListener('pointerup',()=>{if(rotatingDiaryItem){persist();rotatingDiaryItem=null;}});
  document.addEventListener('pointerdown',event=>{const card=event.target.closest('.free-item');if(!card||event.target.closest('button'))return;const page=card.closest('.page-blocks'),block=diaryEntry().blocks.find(x=>x.id===card.dataset.blockId);if(!page||!block)return;const rect=page.getBoundingClientRect();movingDiaryItem={card,page,block,rect,offsetX:event.clientX-card.getBoundingClientRect().left,offsetY:event.clientY-card.getBoundingClientRect().top};card.setPointerCapture(event.pointerId);event.preventDefault();});
  document.addEventListener('pointermove',event=>{if(!movingDiaryItem)return;const over=$$('.page-blocks').find(page=>{const r=page.getBoundingClientRect();return event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom;});if(over&&over!==movingDiaryItem.page){over.append(movingDiaryItem.card);movingDiaryItem.page=over;movingDiaryItem.rect=over.getBoundingClientRect();movingDiaryItem.block.page=over.dataset.page;movingDiaryItem.offsetX=movingDiaryItem.card.offsetWidth/2;movingDiaryItem.offsetY=18;}const {card,rect,block}=movingDiaryItem;const x=event.clientX-rect.left-movingDiaryItem.offsetX;const y=event.clientY-rect.top-movingDiaryItem.offsetY;block.x=rect.width?x/rect.width*100:0;block.y=rect.height?y/rect.height*100:0;card.style.left=`${block.x}%`;card.style.top=`${block.y}%`;});
  document.addEventListener('pointerup',()=>{if(movingDiaryItem){persist();movingDiaryItem=null;}});
  document.addEventListener('pointerdown', event => { const card = event.target.closest('.home-sticky-note'); if (!card || !event.target.closest('header') || event.target.closest('button')) return; const stage = card.parentElement, rect = stage.getBoundingClientRect(); movingNote = { card, stage, rect, note: state.stickyNotes.find(item => item.id === card.dataset.sticky) }; card.setPointerCapture?.(event.pointerId); event.preventDefault(); });
  document.addEventListener('pointermove', event => { if (!movingNote) return; const { card, rect } = movingNote; const maxX = Math.min(Math.max(0, rect.width - card.offsetWidth), rect.width * (window.innerWidth <= 680 ? 0.45 : 0.70)); const maxY = Math.min(Math.max(0, rect.height - card.offsetHeight), rect.height * 0.38); const x = Math.max(0, Math.min(maxX, event.clientX - rect.left - card.offsetWidth / 2)); const y = Math.max(0, Math.min(maxY, event.clientY - rect.top - 14)); card.style.left = `${rect.width ? x / rect.width * 100 : 0}%`; card.style.top = `${rect.height ? y / rect.height * 100 : 0}%`; if (movingNote.note) { movingNote.note.x = rect.width ? x / rect.width * 100 : 0; movingNote.note.y = rect.height ? y / rect.height * 100 : 0; } });
  document.addEventListener('pointerup', () => { if (movingNote) { persist(); movingNote = null; } });
  let diaryTextDrag = null;
  function clearDiaryTextDrag() {
    if (!diaryTextDrag) return;
    diaryTextDrag.card.classList.remove('dragging');
    $$('.diary-block.drag-target').forEach(block => block.classList.remove('drag-target'));
    $$('.page-blocks.drag-over').forEach(page => page.classList.remove('drag-over'));
    diaryTextDrag = null;
  }
  document.addEventListener('pointerdown', event => {
    const handle = event.target.closest('[data-block-drag]');
    if (!handle) return;
    const card = handle.closest('.diary-block'), block = diaryEntry().blocks.find(item => item.id === handle.dataset.blockDrag);
    if (!card || !block) return;
    diaryTextDrag = { id: block.id, card, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
    card.classList.add('dragging');
    handle.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  });
  document.addEventListener('pointermove', event => {
    const drag = diaryTextDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
    drag.moved = true;
    const underneath = document.elementFromPoint(event.clientX, event.clientY);
    const targetCard = underneath?.closest('.diary-block');
    const targetPage = targetCard?.closest('.page-blocks') || underneath?.closest('.page-blocks');
    $$('.diary-block.drag-target').forEach(block => block.classList.remove('drag-target'));
    $$('.page-blocks.drag-over').forEach(page => page.classList.remove('drag-over'));
    if (targetCard && targetCard !== drag.card) targetCard.classList.add('drag-target');
    else if (targetPage) targetPage.classList.add('drag-over');
  });
  document.addEventListener('pointerup', event => {
    const drag = diaryTextDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const underneath = document.elementFromPoint(event.clientX, event.clientY);
    const targetCard = underneath?.closest('.diary-block');
    const targetPage = targetCard?.closest('.page-blocks') || underneath?.closest('.page-blocks');
    const shouldMove = drag.moved && targetPage && targetCard !== drag.card;
    const targetId = targetCard?.dataset.blockId || null;
    const after = Boolean(targetCard && event.clientY > targetCard.getBoundingClientRect().top + targetCard.offsetHeight / 2);
    const page = targetPage?.dataset.page;
    clearDiaryTextDrag();
    if (shouldMove) moveDiaryBlock(drag.id, page, targetId, after);
  });
  document.addEventListener('pointercancel', event => { if (diaryTextDrag && event.pointerId === diaryTextDrag.pointerId) clearDiaryTextDrag(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { $('.modal-backdrop')?.remove(); closeGameMenu(); } });
  render();
  document.documentElement.dataset.theme=state.theme;
  if(state.timer.runningUntil){timerInterval=setInterval(timerTick,500);}
  $$('.game-nav button').forEach(button => button.classList.toggle('active', button.dataset.view === currentView));
})();




