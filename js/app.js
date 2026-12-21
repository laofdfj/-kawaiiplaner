(() => {
  'use strict';

  const STORAGE_KEY = 'bookavy-planner-v1';
  const board = document.querySelector('.v1_644');
  const addButton = document.querySelector('.v1_671');
  if (!board || !addButton) return;

  const initialState = {
    xp: 560,
    coins: 2840,
    level: 12,
    dateOffset: 0,
    tasks: [
      { id: 'a1', title: 'Выпить воды', xp: 10, done: false },
      { id: 'a2', title: 'Вечерний отдых', xp: 10, done: false },
      { id: 'a3', title: 'Почитать 10 минут', xp: 15, done: false },
      { id: 'a4', title: 'Занятие в академии', xp: 30, done: true },
      { id: 'a5', title: 'Нарисовать скетч', xp: 20, done: true }
    ]
  };

  let state;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    state = saved && Array.isArray(saved.tasks) ? { ...initialState, ...saved } : initialState;
  } catch (_) {
    state = initialState;
  }

  const style = document.createElement('style');
  style.textContent = `
    .bookavy-task-layer { position:absolute; inset:0; z-index:5; pointer-events:none; }
    .bookavy-task-list { position:absolute; left:41px; width:627px; display:grid; gap:5px; pointer-events:auto; }
    .bookavy-task-list.open { top:211px; }
    .bookavy-task-list.done { top:0; }
    .bookavy-task-row { min-height:44px; display:flex; align-items:center; gap:12px; padding:5px 9px; border-radius:13px; background:#fff9fb; color:#54203e; font:700 15px Nunito, sans-serif; box-shadow:0 1px 3px #8f55701a; }
    .bookavy-task-row.completed { background:#edf4e6; color:#354d42; }
    .bookavy-task-check { flex:0 0 25px; width:25px; height:25px; border:1.5px solid #d69abb; border-radius:8px; background:#fff4fb; color:#8c4d72; cursor:pointer; font-size:15px; }
    .bookavy-task-row.completed .bookavy-task-check { background:#d8eacb; border-color:#a6c58e; color:#42664a; }
    .bookavy-task-title { flex:1; min-width:0; overflow-wrap:anywhere; }
    .bookavy-task-reward { white-space:nowrap; color:#89627a; font-size:12px; }
    .bookavy-task-actions { display:flex; gap:4px; }
    .bookavy-task-actions button { border:0; background:#f8e8f1; color:#80516b; border-radius:7px; padding:5px 7px; cursor:pointer; font:700 11px Nunito,sans-serif; }
    .bookavy-task-row.completed .bookavy-task-actions { display:none; }
    .bookavy-task-head { position:absolute; left:42px; z-index:6; color:#642845; font:900 17px Nunito,sans-serif; }
    .bookavy-task-head.open { top:183px; }
    .bookavy-task-head.done { z-index:6; }
    .bookavy-count { position:absolute; z-index:6; color:#842951; font:900 13px Nunito,sans-serif; }
    .bookavy-progress-copy { position:absolute; left:80px; top:126px; z-index:6; color:#754867; font:700 13px Nunito,sans-serif; }
    .bookavy-progress-track { position:absolute; left:140px; top:140px; width:474px; height:7px; border-radius:8px; background:#edd5ec; z-index:6; overflow:hidden; }
    .bookavy-progress-fill { height:100%; background:#b86eaa; border-radius:8px; transition:width .2s; }
    .bookavy-date-nav { cursor:pointer; user-select:none; }
    .bookavy-date-nav span { cursor:pointer; }
    .bookavy-toast { position:fixed; left:50%; bottom:24px; transform:translateX(-50%); z-index:1000; background:#fff9fc; color:#642845; border:1px solid #efc9dc; box-shadow:0 5px 20px #75486730; border-radius:14px; padding:10px 16px; font:700 14px Nunito,sans-serif; }
    @media (max-width: 700px) {
      .bookavy-task-list { width:calc(100% - 82px); }
      .bookavy-task-row { font-size:13px; }
      .bookavy-task-actions button { padding:5px; }
    }
  `;
  document.head.appendChild(style);

  // The exported Figma page contains decorative placeholder rows. Hide only those
  // rows; the original layout, typography, illustrations and surrounding panels stay intact.
  ['.v1_688','.v1_694','.v1_700','.v1_709','.v1_715'].forEach(sel => {
    document.querySelectorAll(sel).forEach(el => { el.style.display = 'none'; });
  });
  document.querySelectorAll('.v1_685,.v1_686,.v1_706,.v1_707').forEach(el => { el.style.display = 'none'; });

  const layer = document.createElement('div');
  layer.className = 'bookavy-task-layer';
  board.appendChild(layer);
  const openHead = document.createElement('div');
  openHead.className = 'bookavy-task-head open';
  openHead.textContent = 'Открытые квесты';
  layer.appendChild(openHead);
  const openList = document.createElement('div');
  openList.className = 'bookavy-task-list open';
  layer.appendChild(openList);
  const doneHead = document.createElement('div');
  doneHead.className = 'bookavy-task-head done';
  doneHead.textContent = 'Завершённые';
  layer.appendChild(doneHead);
  const doneList = document.createElement('div');
  doneList.className = 'bookavy-task-list done';
  layer.appendChild(doneList);

  const xpValue = document.querySelector('.v1_609');
  const levelValue = document.querySelector('.v1_608');
  const coinValue = document.querySelector('.v1_616');
  const dateValue = document.querySelector('.v1_628');
  const progressText = document.querySelector('.v1_676');
  const progressPercent = document.querySelector('.v1_677');
  const progressFill = document.querySelector('.v1_679');
  const openCount = document.querySelector('.v1_687');
  const doneCount = document.querySelector('.v1_708');

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }
  function toast(message) {
    const el = document.createElement('div');
    el.className = 'bookavy-toast';
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }
  function updateStats() {
    const xpIntoLevel = state.xp % 1000;
    const level = Math.floor(state.xp / 1000) + 12;
    if (xpValue) xpValue.textContent = xpIntoLevel + ' / 1000 XP';
    if (levelValue) levelValue.textContent = 'Уровень ' + level;
    if (coinValue) coinValue.textContent = state.coins.toLocaleString('ru-RU');
    const open = state.tasks.filter(t => !t.done).length;
    const done = state.tasks.filter(t => t.done).length;
    const total = state.tasks.length;
    const percent = total ? Math.round(done / total * 100) : 0;
    if (progressText) progressText.textContent = 'Пройдено ' + done + ' из ' + total + ' квестов';
    if (progressPercent) progressPercent.textContent = percent + '%';
    if (progressFill) progressFill.style.width = percent + '%';
    if (openCount) openCount.textContent = open;
    if (doneCount) doneCount.textContent = done;
  }
  function render() {
    openList.replaceChildren();
    doneList.replaceChildren();
    const open = state.tasks.filter(t => !t.done);
    const done = state.tasks.filter(t => t.done);
    open.forEach(task => openList.appendChild(makeRow(task)));
    done.forEach(task => doneList.appendChild(makeRow(task)));
    doneHead.style.top = (211 + open.length * 49 + 22) + 'px';
    doneList.style.top = (211 + open.length * 49 + 49) + 'px';
    board.style.height = Math.max(533, 211 + open.length * 49 + 49 + done.length * 47 + 20) + 'px';
    updateStats();
    save();
  }
  function makeRow(task) {
    const row = document.createElement('div');
    row.className = 'bookavy-task-row' + (task.done ? ' completed' : '');
    const check = document.createElement('button');
    check.className = 'bookavy-task-check';
    check.type = 'button';
    check.textContent = task.done ? '✓' : '';
    check.setAttribute('aria-label', task.done ? 'Вернуть квест' : 'Завершить квест');
    check.addEventListener('click', () => toggleTask(task.id));
    const title = document.createElement('span');
    title.className = 'bookavy-task-title';
    title.textContent = task.title;
    const reward = document.createElement('span');
    reward.className = 'bookavy-task-reward';
    reward.textContent = task.done ? '+' + task.xp + ' XP' : task.xp + ' XP';
    row.append(check, title, reward);
    if (!task.done) {
      const actions = document.createElement('span');
      actions.className = 'bookavy-task-actions';
      const edit = document.createElement('button');
      edit.type = 'button'; edit.textContent = 'Изменить';
      edit.addEventListener('click', () => editTask(task.id));
      const remove = document.createElement('button');
      remove.type = 'button'; remove.textContent = '×';
      remove.setAttribute('aria-label', 'Удалить квест');
      remove.addEventListener('click', () => deleteTask(task.id));
      actions.append(edit, remove);
      row.appendChild(actions);
    }
    return row;
  }
  function toggleTask(id) {
    const task = state.tasks.find(t => t.id === id);
    if (!task) return;
    if (!task.done) {
      task.done = true;
      state.xp += task.xp;
      state.coins += Math.max(5, Math.round(task.xp / 2));
      toast('Квест выполнен! +' + task.xp + ' XP ✨');
    } else {
      task.done = false;
      state.xp = Math.max(0, state.xp - task.xp);
      state.coins = Math.max(0, state.coins - Math.max(5, Math.round(task.xp / 2)));
      toast('Квест возвращён в открытые');
    }
    render();
  }
  function addTask() {
    const title = prompt('Название нового квеста:');
    if (!title || !title.trim()) return;
    const rewardInput = prompt('Сколько XP дать за выполнение?', '10');
    if (rewardInput === null) return;
    const xp = Math.max(1, Math.min(500, Math.round(Number(rewardInput) || 10)));
    state.tasks.push({ id: 'q' + Date.now(), title: title.trim().slice(0, 90), xp, done: false });
    render();
    toast('Квест добавлен');
  }
  function editTask(id) {
    const task = state.tasks.find(t => t.id === id);
    if (!task) return;
    const title = prompt('Изменить название квеста:', task.title);
    if (title === null || !title.trim()) return;
    task.title = title.trim().slice(0, 90);
    render();
  }
  function deleteTask(id) {
    const task = state.tasks.find(t => t.id === id);
    if (!task || !confirm('Удалить квест «' + task.title + '»?')) return;
    state.tasks = state.tasks.filter(t => t.id !== id);
    render();
    toast('Квест удалён');
  }

  addButton.setAttribute('role', 'button');
  addButton.setAttribute('tabindex', '0');
  addButton.addEventListener('click', addTask);
  addButton.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); addTask(); } });

  const dateNav = document.querySelector('.v1_625');
  if (dateNav && dateValue) {
    dateNav.classList.add('bookavy-date-nav');
    const prev = dateNav.querySelector('.v1_626');
    const next = dateNav.querySelector('.v1_629');
    const formatter = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' });
    const base = new Date();
    base.setHours(0, 0, 0, 0);
    function showDate() {
      const date = new Date(base);
      date.setDate(base.getDate() + state.dateOffset);
      const label = formatter.format(date).replace('.', '');
      dateValue.textContent = label.charAt(0).toUpperCase() + label.slice(1);
      save();
    }
    prev && prev.addEventListener('click', () => { state.dateOffset--; showDate(); });
    next && next.addEventListener('click', () => { state.dateOffset++; showDate(); });
    showDate();
  }

  render();
})();