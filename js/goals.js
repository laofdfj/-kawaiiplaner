(() => {
  'use strict';

  const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const uid = prefix => prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  const dateKey = date => date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  const parseDate = key => {
    const parts = String(key || '').split('-').map(Number);
    return parts.length === 3 && parts.every(Number.isFinite) ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
  };
  const addDays = (key, count) => {
    const date = parseDate(key);
    date.setDate(date.getDate() + count);
    return dateKey(date);
  };
  const todayKey = () => dateKey(new Date());
  const fmtDate = key => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(parseDate(key));
  const shortDate = key => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(parseDate(key));
  const sameOrAfter = (left, right) => String(left || '') >= String(right || '');

  let wizardStep = 1;
  let goalCalendarMonth = new Date();
  let goalStartCalendarMonth = new Date();
  let cycleCalendarMonth = new Date();

  function migrate(state) {
    state.goals = Array.isArray(state.goals) ? state.goals : [];
    state.goalDrafts = Array.isArray(state.goalDrafts) ? state.goalDrafts : [];
    state.goalCollapsed = Array.isArray(state.goalCollapsed) ? state.goalCollapsed : [];
    state.goalTreeVersion = 2;
    state.goals = state.goals.map(goal => {
      if (goal && goal.type === 'goal' && Array.isArray(goal.children)) {
        goal.children = goal.children.map(normalizeNode);
        goal.status = goal.status || 'active';
        return goal;
      }
      const oldSteps = Array.isArray(goal.steps) ? goal.steps : [];
      const children = oldSteps.map(step => ({
        id: step.id || uid('node'),
        type: 'action',
        title: step.title || 'Старый шаг',
        description: '',
        status: step.done ? 'completed' : 'active',
        rewardAmount: 0,
        rewardClaimed: false,
        children: [],
        cycles: [],
        legacy: true
      }));
      return {
        ...goal,
        type: 'goal',
        why: goal.why || goal.description || '',
        successCriteria: goal.successCriteria || '',
        startDate: goal.startDate || '',
        status: goal.status || (children.length && children.every(item => item.status === 'completed') ? 'completed' : 'active'),
        children,
        schemaVersion: 2
      };
    });
    state.goals.forEach(normalizeNode);
    return state;
  }

  function normalizeNode(node) {
    if (!node || typeof node !== 'object') return node;
    node.type = node.type || 'action';
    node.status = node.status || 'active';
    node.children = Array.isArray(node.children) ? node.children : [];
    node.cycles = Array.isArray(node.cycles) ? node.cycles : [];
    node.rewardAmount = Math.max(0, Number(node.rewardAmount) || 0);
    node.rewardClaimed = Boolean(node.rewardClaimed);
    node.children.forEach(normalizeNode);
    return node;
  }

  function walk(nodes, callback, parent, root) {
    (nodes || []).forEach(node => {
      callback(node, parent || null, root || node);
      walk(node.children || [], callback, node, root || node);
    });
  }

  function findNode(state, id) {
    let found = null, parent = null, root = null;
    walk(state.goals, (node, owner, top) => {
      if (node.id === id) { found = node; parent = owner; root = top; }
    });
    return found ? { node: found, parent, root } : null;
  }

  function flatten(state) {
    const all = [];
    walk(state.goals, (node, parent, root) => all.push({ node, parent, root }));
    return all;
  }

  function goalStats(state) {
    const all = flatten(state);
    return {
      completedNodes: all.filter(item => item.node.type !== 'goal' && item.node.status === 'completed').length,
      completedGoals: state.goals.filter(goal => goal.status === 'completed').length,
      totalNodes: all.length
    };
  }

  function nodeProgress(node) {
    if (!node.children || !node.children.length) return node.status === 'completed' ? 100 : 0;
    const values = node.children.map(nodeProgress);
    return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  }

  function findQuestTasks(state, cycleId) {
    const found = [];
    Object.values(state.days || {}).forEach(tasks => {
      if (!Array.isArray(tasks)) return;
      tasks.forEach(task => { if (task.goalCycleId === cycleId) found.push(task); });
    });
    return found;
  }

  function refreshCycles(state) {
    const today = todayKey();
    flatten(state).forEach(item => {
      (item.node.cycles || []).forEach(cycle => {
        if (cycle.status !== 'active') return;
        const tasks = findQuestTasks(state, cycle.id);
        const allDone = tasks.length > 0 && tasks.every(task => task.done || task.status === 'skipped');
        if (allDone || (cycle.endDate && today > cycle.endDate)) {
          cycle.status = 'checkpoint_due';
          cycle.checkpoint = cycle.checkpoint || { status: 'pending', question: 'Готово ли это действие?' };
          cycle.checkpoint.status = 'pending';
          cycle.checkpoint.dueAt = new Date().toISOString();
        }
      });
    });
  }

  function calendarMarkup(selected, month, prefix, weekStart) {
    const year = month.getFullYear(), monthIndex = month.getMonth();
    const first = new Date(year, monthIndex, 1), count = new Date(year, monthIndex + 1, 0).getDate();
    const offset = weekStart === '0' ? first.getDay() : (first.getDay() + 6) % 7;
    const days = weekStart === '0' ? ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'] : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    const cells = Array.from({ length: 42 }, (_, index) => {
      const day = index - offset + 1;
      if (day < 1 || day > count) return '<span class="goal-calendar-blank"></span>';
      const key = dateKey(new Date(year, monthIndex, day));
      const classes = 'goal-calendar-day' + (key === selected ? ' selected' : '') + (key === todayKey() ? ' today' : '');
      return '<button type="button" class="' + classes + '" data-' + prefix + '-date="' + key + '">' + day + '</button>';
    }).join('');
    const title = escapeHtml(new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(month));
    return '<div class="goal-calendar-head"><button type="button" data-' + prefix + '-month="-1" aria-label="Предыдущий месяц">‹</button><b>' + title + '</b><button type="button" data-' + prefix + '-month="1" aria-label="Следующий месяц">›</button></div><div class="goal-calendar-weekdays">' + days.map(day => '<span>' + day + '</span>').join('') + '</div><div class="goal-calendar-grid">' + cells + '</div>';
  }

  function modal(content, extraClass) {
    document.querySelector('.goal-modal-backdrop')?.remove();
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop goal-modal-backdrop';
    backdrop.innerHTML = '<section class="modal goal-modal ' + (extraClass || '') + '" role="dialog" aria-modal="true">' + content + '</section>';
    document.body.append(backdrop);
    backdrop.addEventListener('click', event => {
      if (event.target === backdrop || event.target.closest('[data-goal-modal-close]')) backdrop.remove();
    });
    return backdrop;
  }

  function openGoalWizard(state, draft) {
    wizardStep = 1;
    const value = draft || {};
    goalCalendarMonth = parseDate(value.deadline || todayKey());
    goalStartCalendarMonth = parseDate(value.startDate || todayKey());
    const backdrop = modal(
      '<form id="goal-wizard-form">' +
        '<div class="goal-wizard-progress"><span>СОЗДАНИЕ БОЛЬШОЙ ЦЕЛИ</span><b data-wizard-progress>Шаг 1 из 3</b></div>' +
        '<div class="goal-wizard-step active" data-wizard-step="1"><h2>Чего ты хочешь достичь?</h2><p>Сформулируй результат так, чтобы через время можно было понять, что ты действительно к нему пришла.</p><label>Название цели<input class="input" name="title" maxlength="120" placeholder="Например: развить блог до 1 000 подписчиков" required value="' + escapeHtml(value.title || '') + '"></label><label>Краткое описание результата<input class="input" name="summary" maxlength="180" placeholder="Что изменится, когда цель будет достигнута?" value="' + escapeHtml(value.summary || '') + '"></label></div>' +
        '<div class="goal-wizard-step" data-wizard-step="2" hidden><h2>Почему это важно?</h2><p>Личное «зачем» поможет вспомнить смысл цели, когда энтузиазм временно уйдёт в отпуск.</p><label>Моя причина<textarea class="textarea" name="why" rows="3" placeholder="Почему мне хочется этого?">' + escapeHtml(value.why || '') + '</textarea></label><label>Как я пойму, что получилось?<textarea class="textarea" name="successCriteria" rows="2" placeholder="Измеримый результат или критерий">' + escapeHtml(value.successCriteria || '') + '</textarea></label></div>' +
        '<div class="goal-wizard-step" data-wizard-step="3" hidden><h2>Выбери комфортный горизонт</h2><p>Дедлайн необязателен. Можно начать без жёсткого срока и определить его позже.</p><label>Дата начала</label><input type="hidden" name="startDate" value="' + escapeHtml(value.startDate || todayKey()) + '"><button type="button" class="button soft tiny goal-date-trigger" data-goal-start-date-toggle>' + fmtDate(value.startDate || todayKey()) + ' ▾</button><div class="goal-date-calendar" data-goal-start-date-calendar hidden>' + calendarMarkup(value.startDate || todayKey(), goalStartCalendarMonth, 'goal-start', state.weekStart) + '</div><label>Срок достижения</label><input type="hidden" name="deadline" value="' + escapeHtml(value.deadline || '') + '"><button type="button" class="button soft tiny goal-date-trigger" data-goal-date-toggle>' + (value.deadline ? fmtDate(value.deadline) : 'Без срока') + ' ▾</button><div class="goal-date-calendar" data-goal-date-calendar hidden>' + calendarMarkup(value.deadline || '', goalCalendarMonth, 'goal', state.weekStart) + '</div></div>' +
        '<div class="goal-wizard-footer"><button type="button" class="button soft" data-goal-modal-close>Отмена</button><button type="button" class="button soft" data-goal-wizard-save>Сохранить черновик</button><div class="goal-wizard-spacer"></div><button type="button" class="button soft" data-goal-wizard-back hidden>Назад</button><button type="button" class="button" data-goal-wizard-next>Далее</button><button type="submit" class="button" data-goal-wizard-create hidden>Создать цель</button></div>' +
      '</form>', 'goal-wizard-modal'
    );
    backdrop.querySelector('#goal-wizard-form').dataset.draftId = value.id || '';
    backdrop.querySelector('[name="title"]')?.focus();
  }

  function showWizardStep(backdrop, step) {
    wizardStep = Math.max(1, Math.min(3, step));
    backdrop.querySelectorAll('[data-wizard-step]').forEach(section => {
      const active = Number(section.dataset.wizardStep) === wizardStep;
      section.hidden = !active;
      section.classList.toggle('active', active);
    });
    backdrop.querySelector('[data-wizard-progress]').textContent = 'Шаг ' + wizardStep + ' из 3';
    backdrop.querySelector('[data-goal-wizard-back]').hidden = wizardStep === 1;
    backdrop.querySelector('[data-goal-wizard-next]').hidden = wizardStep === 3;
    backdrop.querySelector('[data-goal-wizard-create]').hidden = wizardStep !== 3;
  }

  function openNodeModal(state, parentId, type) {
    const parentInfo = findNode(state, parentId);
    if (!parentInfo) return;
    const typeLabel = type === 'milestone' ? 'этап' : 'действие';
    const options = (state.bank || []).map(item => '<option value="' + escapeHtml(item.id) + '">' + escapeHtml(item.title) + '</option>').join('');
    modal(
      '<form id="goal-node-form"><h2>Добавить ' + typeLabel + '</h2><p>Новый узел станет дочерним элементом «' + escapeHtml(parentInfo.node.title) + '».</p>' +
      '<input type="hidden" name="parentId" value="' + escapeHtml(parentId) + '"><input type="hidden" name="nodeType" value="' + type + '">' +
      '<label>Название<input class="input" name="title" maxlength="120" placeholder="' + (type === 'milestone' ? 'Например: опубликовать 10 роликов' : 'Например: подготовить сценарий') + '"></label>' +
      '<label>Описание<textarea class="textarea" name="description" rows="2" placeholder="Что входит в этот этап?"></textarea></label>' +
      '<label>Шаблон из банка (необязательно)<select class="select" name="bankTemplateId"><option value="">Создать своё действие</option>' + options + '</select></label>' +
      '<label>Бонус за завершение этапа, XP и монеты<input class="input" name="rewardAmount" type="number" min="0" max="500" value="0"></label>' +
      '<div class="goal-wizard-footer"><button type="button" class="button soft" data-goal-modal-close>Отмена</button><button class="button">Добавить</button></div></form>', 'goal-node-modal'
    ).querySelector('[name="title"]')?.focus();
  }

  function openCycleModal(state, nodeId, existingCycle) {
    const info = findNode(state, nodeId);
    if (!info) return;
    const cycle = existingCycle || {};
    const nextCycleDate = addDays(cycle.endDate || todayKey(), 1);
    const startDate = existingCycle ? (nextCycleDate > todayKey() ? nextCycleDate : todayKey()) : todayKey();
    cycleCalendarMonth = parseDate(startDate);
    const options = (state.bank || []).map(item => '<option value="' + escapeHtml(item.id) + '">' + escapeHtml(item.title) + ' · ' + (Number(item.xp) || 3) + ' XP</option>').join('');
    const taskLines = Array.isArray(cycle.taskTitles) ? cycle.taskTitles.join('\n') : '';
    modal(
      '<form id="goal-cycle-form"><div class="goal-wizard-progress"><span>ЦИКЛ РАБОТЫ</span><b>Ежедневные квесты</b></div><h2>' + (existingCycle ? 'Новый цикл' : 'Запланировать цикл') + '</h2><p>Разбей действие «' + escapeHtml(info.node.title) + '» на посильные шаги. Пропущенный день не отнимает прогресс.</p>' +
      '<input type="hidden" name="nodeId" value="' + escapeHtml(nodeId) + '"><input type="hidden" name="sourceCycleId" value="' + escapeHtml(existingCycle?.id || '') + '">' +
      '<label>Название цикла<input class="input" name="title" maxlength="100" required value="' + escapeHtml(cycle.title || info.node.title) + '"></label>' +
      '<div class="goal-cycle-grid"><label>Длительность, дней<input class="input" name="days" type="number" min="1" max="30" value="' + (Number(cycle.days) || 3) + '"></label><label>Награда за день<input class="input" name="rewardAmount" type="number" min="1" max="50" value="' + (Number(cycle.rewardAmount) || 3) + '"></label></div>' +
      '<label>Дата начала</label><input type="hidden" name="startDate" value="' + escapeHtml(startDate) + '"><button type="button" class="button soft tiny goal-date-trigger" data-goal-cycle-date-toggle>' + fmtDate(startDate) + ' ▾</button><div class="goal-date-calendar" data-goal-cycle-date-calendar hidden>' + calendarMarkup(startDate, cycleCalendarMonth, 'goal-cycle', state.weekStart) + '</div>' +
      '<label>Задания по дням<textarea class="textarea" name="taskTitles" rows="4" placeholder="Одна строка — один ежедневный квест. Если оставить пустым, будет повторяться название действия.">' + escapeHtml(taskLines) + '</textarea></label>' +
      '<label>Взять название и награду из банка<select class="select" name="bankTemplateId"><option value="">Не использовать шаблон банка</option>' + options + '</select></label>' +
      '<p class="goal-field-hint">Каждая строка превращается в отдельный квест. Изменения шаблона банка не меняют уже созданные квесты.</p>' +
      '<div class="goal-wizard-footer"><button type="button" class="button soft" data-goal-modal-close>Отмена</button><div class="goal-wizard-spacer"></div><button class="button">Создать цикл</button></div></form>', 'goal-cycle-modal'
    ).querySelector('[name="title"]')?.focus();
  }

  function rescheduleOpenCycleTasks(state, cycle) {
    const pending = [];
    Object.entries(state.days || {}).forEach(([key, tasks]) => {
      if (!Array.isArray(tasks)) return;
      const keep = [];
      tasks.forEach(task => {
        if (task.goalCycleId === cycle.id && !task.done && !task.archived) pending.push({ task, oldDate: key });
        else keep.push(task);
      });
      state.days[key] = keep;
    });
    pending.sort((left, right) => left.oldDate.localeCompare(right.oldDate));
    pending.forEach((entry, index) => {
      const nextDate = addDays(todayKey(), index);
      entry.task.scheduledFor = nextDate;
      state.days[nextDate] = Array.isArray(state.days[nextDate]) ? state.days[nextDate] : [];
      state.days[nextDate].push(entry.task);
    });
    if (pending.length) cycle.endDate = addDays(todayKey(), pending.length - 1);
    cycle.resumedAt = new Date().toISOString();
  }
  function archiveOpenCycleTasks(state, cycle) {
    findQuestTasks(state, cycle.id).forEach(task => {
      if (!task.done) {
        task.status = 'skipped';
        task.archived = true;
      }
    });
  }

  function awardNodeBonus(node, awardReward) {
    const amount = Math.max(0, Number(node.rewardAmount) || 0);
    if (!amount || node.rewardClaimed) return false;
    const awarded = awardReward('milestone_completion', node.id, amount, 'Завершение этапа: ' + node.title);
    if (awarded) node.rewardClaimed = true;
    return awarded;
  }

  function completeNode(state, node, awardReward) {
    node.status = 'completed';
    node.completedAt = node.completedAt || new Date().toISOString();
    awardNodeBonus(node, awardReward);
    const info = findNode(state, node.id);
    let parent = info && info.parent;
    while (parent && parent.children && parent.children.length && parent.children.every(child => child.status === 'completed')) {
      parent.status = 'completed';
      parent.completedAt = parent.completedAt || new Date().toISOString();
      awardNodeBonus(parent, awardReward);
      const parentInfo = findNode(state, parent.id);
      parent = parentInfo && parentInfo.parent;
    }
  }

  function renderCycle(state, node, cycle) {
    const tasks = findQuestTasks(state, cycle.id);
    const datedTasks = Object.entries(state.days || {}).flatMap(([date, items]) => (Array.isArray(items) ? items : []).filter(task => task.goalCycleId === cycle.id).map(task => ({ date, task }))).sort((a, b) => a.date.localeCompare(b.date));
    const taskMarkup = datedTasks.map(({ date, task }) => '<div class="goal-cycle-quest ' + (task.done ? 'done' : '') + '"><span><small>' + fmtDate(date) + '</small><b>' + escapeHtml(task.title) + '</b></span><button type="button" class="button soft tiny" data-goal-open-quest="' + date + '">' + (task.done ? 'Посмотреть' : 'Открыть день') + '</button></div>').join('');
    const completed = tasks.filter(task => task.done).length;
    const total = tasks.length;
    const statusLabels = { active: 'Идёт', checkpoint_due: 'Нужна контрольная точка', paused: 'На паузе', continued: 'Продолжен новым циклом', completed: 'Завершён', cancelled: 'Отменён' };
    const progress = total ? Math.round(completed / total * 100) : 0;
    let controls = '';
    if (cycle.status === 'checkpoint_due') {
      controls = '<div class="goal-checkpoint"><b>Контрольная точка</b><p>' + escapeHtml((cycle.checkpoint && cycle.checkpoint.question) || 'Действие выполнено?') + '</p><button class="button" data-goal-checkpoint="done" data-cycle-id="' + escapeHtml(cycle.id) + '">Да, готово</button><button class="button soft" data-goal-checkpoint="continue" data-cycle-id="' + escapeHtml(cycle.id) + '">Пока нет, новый цикл</button><button class="button soft tiny" data-goal-checkpoint="early" data-cycle-id="' + escapeHtml(cycle.id) + '">Завершить досрочно</button></div>';
    } else if (cycle.status === 'active') {
      controls = '<button class="button soft tiny" data-goal-pause-cycle="' + escapeHtml(cycle.id) + '">Пауза</button>';
    } else if (cycle.status === 'paused') {
      controls = '<button class="button soft tiny" data-goal-resume-cycle="' + escapeHtml(cycle.id) + '">Продолжить цикл</button>';
    }
    return '<article class="goal-cycle-card"><header><div><b>' + escapeHtml(cycle.title || node.title) + '</b><small>' + fmtDate(cycle.startDate) + ' – ' + fmtDate(cycle.endDate) + '</small></div><span class="goal-cycle-status ' + escapeHtml(cycle.status) + '">' + (statusLabels[cycle.status] || 'Запланирован') + '</span></header><div class="goal-progress-track"><i style="width:' + progress + '%"></i></div><small class="goal-cycle-progress">' + completed + ' из ' + total + ' квестов · ' + progress + '% · +' + (Number(cycle.rewardAmount) || 3) + ' XP / монет за день</small><div class="goal-cycle-quests">' + taskMarkup + '</div><div class="goal-cycle-controls">' + controls + '</div></article>';
  }

  function renderNode(state, node, depth) {
    const collapsed = state.goalCollapsed.includes(node.id);
    const typeLabels = { goal: 'Большая цель', milestone: 'Этап', action: 'Действие' };
    const statusLabels = { active: 'В работе', completed: 'Завершено', paused: 'Пауза' };
    const progress = nodeProgress(node);
    const children = node.children || [];
    const childMarkup = collapsed ? '' : children.map(child => renderNode(state, child, depth + 1)).join('');
    const cycles = (node.cycles || []).map(cycle => renderCycle(state, node, cycle)).join('');
    const hasOpenCycle = (node.cycles || []).some(cycle => ['active', 'paused', 'checkpoint_due'].includes(cycle.status));
    const isRoot = node.type === 'goal';
    let actions = '<button class="button soft tiny" data-goal-add-child="' + escapeHtml(node.id) + '" data-child-type="milestone">＋ Этап</button><button class="button soft tiny" data-goal-add-child="' + escapeHtml(node.id) + '" data-child-type="action">＋ Действие</button>';
    if (node.type === 'action' && node.status === 'active' && !hasOpenCycle) actions += '<button class="button soft tiny" data-goal-start-cycle="' + escapeHtml(node.id) + '">＋ Цикл квестов</button>';
    if (node.status === 'completed') actions += '<button class="button soft tiny" data-goal-reopen="' + escapeHtml(node.id) + '">Вернуть в работу</button>';
    else actions += '<button class="button soft tiny" data-goal-node-complete="' + escapeHtml(node.id) + '">Завершить</button>';
    if (node.status === 'paused') actions += '<button class="button soft tiny" data-goal-node-resume="' + escapeHtml(node.id) + '">Возобновить</button>';
    else if (node.status !== 'completed') actions += '<button class="button soft tiny" data-goal-node-pause="' + escapeHtml(node.id) + '">Пауза</button>';
    actions += '<button class="icon-button" data-goal-node-edit="' + escapeHtml(node.id) + '" aria-label="Изменить узел">✎</button><button class="icon-button" data-goal-node-delete="' + escapeHtml(node.id) + '" aria-label="Удалить узел">×</button>';
    const why = isRoot ? '<p class="goal-node-why">' + escapeHtml(node.why || 'Добавь личное «зачем», чтобы помнить смысл этой цели.') + '</p>' : (node.description ? '<p class="goal-node-description">' + escapeHtml(node.description) + '</p>' : '');
    const criteria = isRoot && node.successCriteria ? '<p class="goal-node-criteria"><b>Критерий успеха:</b> ' + escapeHtml(node.successCriteria) + '</p>' : '';
    const deadline = node.deadline ? '<small class="goal-node-deadline">Срок: ' + fmtDate(node.deadline) + '</small>' : '';
    const summary = isRoot && node.summary ? '<p class="goal-node-summary">' + escapeHtml(node.summary) + '</p>' : '';
    const bonus = Number(node.rewardAmount) > 0 ? '<small class="goal-node-bonus">Бонус за этап: +' + Number(node.rewardAmount) + ' XP / монет</small>' : '';
    return '<section class="goal-tree-node depth-' + Math.min(depth, 6) + '" style="margin-left:' + Math.min(depth, 6) * 16 + 'px" data-node-id="' + escapeHtml(node.id) + '">' +
      '<article class="goal-node-card type-' + escapeHtml(node.type) + ' status-' + escapeHtml(node.status) + '">' +
      '<header class="goal-node-header"><button class="goal-collapse" data-goal-collapse="' + escapeHtml(node.id) + '" aria-label="' + (collapsed ? 'Развернуть' : 'Свернуть') + '">' + (collapsed ? '＋' : '−') + '</button><div class="goal-node-heading"><span class="goal-node-type">' + (typeLabels[node.type] || 'Узел цели') + '</span><h3>' + escapeHtml(node.title) + '</h3></div><span class="goal-node-status">' + (statusLabels[node.status] || 'В работе') + '</span></header>' +
      summary + why + criteria + deadline + bonus +
      '<div class="goal-progress-meta"><span>Прогресс ветви</span><b>' + progress + '%</b></div><div class="goal-progress-track"><i style="width:' + progress + '%"></i></div>' +
      '<div class="goal-node-actions">' + actions + '</div>' +
      cycles +
      (children.length || !collapsed ? '<div class="goal-node-children">' + childMarkup + '</div>' : '') +
      (collapsed && children.length ? '<small class="goal-collapsed-hint">Скрыто этапов: ' + children.length + '</small>' : '') +
      '</article></section>';
  }

  function render(state, pageHeading) {
    refreshCycles(state);
    const active = state.goals.filter(goal => !goal.archived);
    const drafts = (state.goalDrafts || []).map(draft =>
      '<button class="goal-draft-card" data-goal-draft="' + escapeHtml(draft.id) + '"><span>Черновик</span><b>' + escapeHtml(draft.title || 'Новая цель') + '</b><small>Продолжить создание →</small></button>'
    ).join('');
    const roots = active.map(goal => renderNode(state, goal, 0)).join('');
    const stats = goalStats(state);
    return pageHeading('ТВОЁ ДЕРЕВО ПУТИ', 'Мои цели', 'Большая мечта превращается в этапы, повторяемые действия и небольшие ежедневные квесты.', '🎯') +
      '<section class="goal-overview"><div><span>Целей</span><b>' + active.length + '</b></div><div><span>Завершено этапов</span><b>' + stats.completedNodes + '</b></div><div><span>Всего узлов</span><b>' + stats.totalNodes + '</b></div><button class="button" data-goal-create>＋ Создать большую цель</button></section>' +
      (drafts ? '<section class="goal-drafts"><h2>Черновики</h2>' + drafts + '</section>' : '') +
      '<section class="goal-tree-list">' + (roots || '<div class="goal-empty"><span>🌱</span><b>Здесь появится твоя первая большая цель</b><p>Сформулируй желаемый результат, добавь личный смысл, а затем разбей путь на этапы и квесты.</p><button class="button" data-goal-create>Создать цель</button></div>') + '</section>';
  }

  function handleClick(event, ctx) {
    const state = ctx.state;
    const close = event.target.closest('[data-goal-modal-close]');
    if (close) { close.closest('.goal-modal-backdrop')?.remove(); return true; }

    const create = event.target.closest('[data-goal-create]');
    if (create) { openGoalWizard(state); return true; }

    const draftButton = event.target.closest('[data-goal-draft]');
    if (draftButton) {
      const draft = state.goalDrafts.find(item => item.id === draftButton.dataset.goalDraft);
      if (draft) openGoalWizard(state, draft);
      return true;
    }

    const next = event.target.closest('[data-goal-wizard-next]');
    if (next) {
      const backdrop = next.closest('.goal-modal-backdrop');
      if (wizardStep === 1 && !backdrop.querySelector('[name="title"]').value.trim()) {
        backdrop.querySelector('[name="title"]').focus();
        return true;
      }
      showWizardStep(backdrop, wizardStep + 1);
      return true;
    }

    const back = event.target.closest('[data-goal-wizard-back]');
    if (back) { showWizardStep(back.closest('.goal-modal-backdrop'), wizardStep - 1); return true; }

    const saveDraft = event.target.closest('[data-goal-wizard-save]');
    if (saveDraft) {
      const form = saveDraft.closest('form');
      const data = new FormData(form);
      const draft = {
        id: saveDraft.closest('form').dataset.draftId || uid('goal-draft'),
        title: String(data.get('title') || '').trim(),
        summary: String(data.get('summary') || '').trim(),
        why: String(data.get('why') || '').trim(),
        successCriteria: String(data.get('successCriteria') || '').trim(),
        startDate: String(data.get('startDate') || ''),
        deadline: String(data.get('deadline') || '')
      };
      if (!draft.title) { form.querySelector('[name="title"]').focus(); return true; }
      state.goalDrafts = state.goalDrafts.filter(item => item.id !== draft.id);
      state.goalDrafts.unshift(draft);
      saveDraft.closest('.goal-modal-backdrop').remove();
      ctx.persist(); ctx.render(); ctx.toast('Черновик цели сохранён.');
      return true;
    }

    const goalStartToggle = event.target.closest('[data-goal-start-date-toggle]');
    if (goalStartToggle) {
      const backdrop = goalStartToggle.closest('.goal-modal-backdrop'), field = backdrop.querySelector('[name="startDate"]'), calendar = backdrop.querySelector('[data-goal-start-date-calendar]');
      calendar.hidden = !calendar.hidden; goalStartCalendarMonth = parseDate(field.value || todayKey());
      calendar.innerHTML = calendarMarkup(field.value, goalStartCalendarMonth, 'goal-start', state.weekStart); return true;
    }
    const goalStartShift = event.target.closest('[data-goal-start-month]');
    if (goalStartShift) {
      goalStartCalendarMonth.setMonth(goalStartCalendarMonth.getMonth() + Number(goalStartShift.dataset.goalStartMonth));
      const backdrop = goalStartShift.closest('.goal-modal-backdrop');
      backdrop.querySelector('[data-goal-start-date-calendar]').innerHTML = calendarMarkup(backdrop.querySelector('[name="startDate"]').value, goalStartCalendarMonth, 'goal-start', state.weekStart); return true;
    }
    const goalStartDate = event.target.closest('[data-goal-start-date]');
    if (goalStartDate) {
      const backdrop = goalStartDate.closest('.goal-modal-backdrop');
      backdrop.querySelector('[name="startDate"]').value = goalStartDate.dataset.goalStartDate;
      backdrop.querySelector('[data-goal-start-date-toggle]').textContent = fmtDate(goalStartDate.dataset.goalStartDate) + ' ▾';
      backdrop.querySelector('[data-goal-start-date-calendar]').hidden = true; return true;
    }
    const goalDateToggle = event.target.closest('[data-goal-date-toggle]');
    if (goalDateToggle) {
      const backdrop = goalDateToggle.closest('.goal-modal-backdrop');
      const field = backdrop.querySelector('[name="deadline"]');
      const calendar = backdrop.querySelector('[data-goal-date-calendar]');
      if (calendar) {
        calendar.hidden = !calendar.hidden;
        goalCalendarMonth = parseDate(field.value || todayKey());
        calendar.innerHTML = calendarMarkup(field.value, goalCalendarMonth, 'goal', state.weekStart);
      }
      return true;
    }

    const goalDateShift = event.target.closest('[data-goal-month]');
    if (goalDateShift) {
      goalCalendarMonth.setMonth(goalCalendarMonth.getMonth() + Number(goalDateShift.dataset.goalMonth));
      const backdrop = goalDateShift.closest('.goal-modal-backdrop');
      backdrop.querySelector('[data-goal-date-calendar]').innerHTML = calendarMarkup(backdrop.querySelector('[name="deadline"]').value, goalCalendarMonth, 'goal', state.weekStart);
      return true;
    }

    const goalDate = event.target.closest('[data-goal-date]');
    if (goalDate) {
      const backdrop = goalDate.closest('.goal-modal-backdrop');
      backdrop.querySelector('[name="deadline"]').value = goalDate.dataset.goalDate;
      backdrop.querySelector('[data-goal-date-toggle]').textContent = fmtDate(goalDate.dataset.goalDate) + ' ▾';
      backdrop.querySelector('[data-goal-date-calendar]').hidden = true;
      return true;
    }

    const cycleDateToggle = event.target.closest('[data-goal-cycle-date-toggle]');
    if (cycleDateToggle) {
      const backdrop = cycleDateToggle.closest('.goal-modal-backdrop');
      const field = backdrop.querySelector('[name="startDate"]');
      const calendar = backdrop.querySelector('[data-goal-cycle-date-calendar]');
      if (calendar) {
        calendar.hidden = !calendar.hidden;
        cycleCalendarMonth = parseDate(field.value || todayKey());
        calendar.innerHTML = calendarMarkup(field.value, cycleCalendarMonth, 'goal-cycle', state.weekStart);
      }
      return true;
    }

    const cycleDateShift = event.target.closest('[data-goal-cycle-month]');
    if (cycleDateShift) {
      cycleCalendarMonth.setMonth(cycleCalendarMonth.getMonth() + Number(cycleDateShift.dataset.goalCycleMonth));
      const backdrop = cycleDateShift.closest('.goal-modal-backdrop');
      backdrop.querySelector('[data-goal-cycle-date-calendar]').innerHTML = calendarMarkup(backdrop.querySelector('[name="startDate"]').value, cycleCalendarMonth, 'goal-cycle', state.weekStart);
      return true;
    }

    const cycleDate = event.target.closest('[data-goal-cycle-date]');
    if (cycleDate) {
      const backdrop = cycleDate.closest('.goal-modal-backdrop');
      backdrop.querySelector('[name="startDate"]').value = cycleDate.dataset.goalCycleDate;
      backdrop.querySelector('[data-goal-cycle-date-toggle]').textContent = fmtDate(cycleDate.dataset.goalCycleDate) + ' ▾';
      backdrop.querySelector('[data-goal-cycle-date-calendar]').hidden = true;
      return true;
    }

    const collapse = event.target.closest('[data-goal-collapse]');
    if (collapse) {
      const id = collapse.dataset.goalCollapse;
      state.goalCollapsed = state.goalCollapsed.includes(id) ? state.goalCollapsed.filter(value => value !== id) : [...state.goalCollapsed, id];
      ctx.persist(); ctx.render(); return true;
    }

    const addChild = event.target.closest('[data-goal-add-child]');
    if (addChild) { openNodeModal(state, addChild.dataset.goalAddChild, addChild.dataset.childType || 'milestone'); return true; }

    const startCycle = event.target.closest('[data-goal-start-cycle]');
    if (startCycle) {
      const info = findNode(state, startCycle.dataset.goalStartCycle);
      if (info && !(info.node.cycles || []).some(cycle => ['active', 'paused', 'checkpoint_due'].includes(cycle.status))) openCycleModal(state, info.node.id);
      else ctx.toast('У этого действия уже есть незавершённый цикл.');
      return true;
    }

    const openQuest = event.target.closest('[data-goal-open-quest]');
    if (openQuest) { ctx.state.selectedDate = openQuest.dataset.goalOpenQuest; if (ctx.setView) ctx.setView('today'); else { ctx.persist(); ctx.render(); } return true; }

    const checkpoint = event.target.closest('[data-goal-checkpoint]');
    if (checkpoint) {
      const cycleId = checkpoint.dataset.cycleId, answer = checkpoint.dataset.goalCheckpoint;
      const item = flatten(state).find(entry => (entry.node.cycles || []).some(cycle => cycle.id === cycleId));
      if (!item) return true;
      const cycle = item.node.cycles.find(entry => entry.id === cycleId);
      if (answer === 'continue') {
        openCycleModal(state, item.node.id, cycle);
      } else {
        const early = answer === 'early';
        if (early && !confirm('Закрыть действие досрочно? Невыполненные квесты останутся в истории без награды.')) return true;
        cycle.status = 'completed';
        cycle.checkpoint = cycle.checkpoint || {};
        cycle.checkpoint.answer = early ? 'finish_early' : 'done';
        cycle.checkpoint.answeredAt = new Date().toISOString();
        archiveOpenCycleTasks(state, cycle);
        completeNode(state, item.node, ctx.awardReward);
        ctx.persist(); ctx.render(); ctx.toast('Этап завершён. Ты продвинулась ещё на один шаг.');
      }
      return true;
    }

    const pauseCycle = event.target.closest('[data-goal-pause-cycle]');
    if (pauseCycle) {
      const item = flatten(state).find(entry => (entry.node.cycles || []).some(cycle => cycle.id === pauseCycle.dataset.goalPauseCycle));
      const cycle = item && item.node.cycles.find(entry => entry.id === pauseCycle.dataset.goalPauseCycle);
      if (cycle) { cycle.status = 'paused'; cycle.pausedAt = new Date().toISOString(); ctx.persist(); ctx.render(); ctx.toast('Цикл поставлен на паузу. Прогресс сохранён.'); }
      return true;
    }

    const resumeCycle = event.target.closest('[data-goal-resume-cycle]');
    if (resumeCycle) {
      const item = flatten(state).find(entry => (entry.node.cycles || []).some(cycle => cycle.id === resumeCycle.dataset.goalResumeCycle));
      const cycle = item && item.node.cycles.find(entry => entry.id === resumeCycle.dataset.goalResumeCycle);
      if (cycle) { rescheduleOpenCycleTasks(state, cycle); cycle.status = 'active'; cycle.pausedAt = null; ctx.persist(); ctx.render(); ctx.toast('Цикл продолжен. Невыполненные квесты перенесены на ближайшие дни.'); }
      return true;
    }

    const complete = event.target.closest('[data-goal-node-complete]');
    if (complete) {
      const info = findNode(state, complete.dataset.goalNodeComplete);
      if (info) {
        if (info.node.type === 'action' && (info.node.cycles || []).some(cycle => cycle.status === 'active' || cycle.status === 'checkpoint_due')) {
          const cycle = info.node.cycles.find(item => item.status === 'active' || item.status === 'checkpoint_due');
          if (cycle) {
            cycle.status = 'completed';
            cycle.checkpoint = cycle.checkpoint || {};
            cycle.checkpoint.answer = 'finish_early';
            archiveOpenCycleTasks(state, cycle);
          }
        }
        completeNode(state, info.node, ctx.awardReward);
        ctx.persist(); ctx.render(); ctx.toast('Этап отмечен завершённым.');
      }
      return true;
    }

    const reopen = event.target.closest('[data-goal-reopen]');
    if (reopen) {
      const info = findNode(state, reopen.dataset.goalReopen);
      if (info) {
        info.node.status = 'active'; info.node.completedAt = null;
        if (info.node.parent) { info.node.parent.status = 'active'; info.node.parent.completedAt = null; }
        ctx.persist(); ctx.render();
      }
      return true;
    }

    const pauseNode = event.target.closest('[data-goal-node-pause]');
    if (pauseNode) {
      const info = findNode(state, pauseNode.dataset.goalNodePause);
      if (info) { info.node.status = 'paused'; ctx.persist(); ctx.render(); ctx.toast('Этап поставлен на паузу, прогресс сохранён.'); }
      return true;
    }

    const resumeNode = event.target.closest('[data-goal-node-resume]');
    if (resumeNode) {
      const info = findNode(state, resumeNode.dataset.goalNodeResume);
      if (info) { info.node.status = 'active'; ctx.persist(); ctx.render(); }
      return true;
    }

    const edit = event.target.closest('[data-goal-node-edit]');
    if (edit) {
      const info = findNode(state, edit.dataset.goalNodeEdit);
      if (info) {
        const title = prompt('Название этапа', info.node.title);
        if (title && title.trim()) { info.node.title = title.trim(); ctx.persist(); ctx.render(); }
      }
      return true;
    }

    const remove = event.target.closest('[data-goal-node-delete]');
    if (remove) {
      const info = findNode(state, remove.dataset.goalNodeDelete);
      if (info && confirm('Удалить этот узел и вложенные этапы? Уже выполненные квесты останутся в истории.')) {
        if (info.parent) info.parent.children = info.parent.children.filter(child => child.id !== info.node.id);
        else state.goals = state.goals.filter(goal => goal.id !== info.node.id);
        ctx.persist(); ctx.render();
      }
      return true;
    }
    return false;
  }

  function handleSubmit(event, ctx) {
    const form = event.target;
    if (form.id === 'goal-wizard-form') {
      event.preventDefault();
      const data = new FormData(form);
      const title = String(data.get('title') || '').trim();
      if (!title) { form.querySelector('[name="title"]').focus(); return true; }
      const draftId = form.dataset.draftId;
      const goal = {
        id: uid('goal'),
        type: 'goal',
        title,
        summary: String(data.get('summary') || '').trim(),
        why: String(data.get('why') || '').trim(),
        successCriteria: String(data.get('successCriteria') || '').trim(),
        startDate: String(data.get('startDate') || todayKey()),
        deadline: String(data.get('deadline') || ''),
        status: 'active',
        children: [],
        cycles: [],
        rewardAmount: 0,
        schemaVersion: 2,
        createdAt: new Date().toISOString()
      };
      ctx.state.goals.unshift(goal);
      if (draftId) ctx.state.goalDrafts = ctx.state.goalDrafts.filter(item => item.id !== draftId);
      form.closest('.goal-modal-backdrop').remove();
      ctx.persist(); ctx.render(); ctx.toast('Большая цель создана. Теперь можно добавить этапы и действия.');
      return true;
    }

    if (form.id === 'goal-node-form') {
      event.preventDefault();
      const data = new FormData(form), info = findNode(ctx.state, String(data.get('parentId')));
      const bankItem = ctx.state.bank.find(item => item.id === String(data.get('bankTemplateId') || ''));
      const title = String(data.get('title') || '').trim() || (bankItem && bankItem.title) || '';
      if (!info || !title) { form.querySelector('[name="title"]').focus(); return true; }
      const node = {
        id: uid('node'),
        type: String(data.get('nodeType') || 'action'),
        title: bankItem && !title ? bankItem.title : title,
        description: String(data.get('description') || '').trim(),
        status: 'active',
        children: [],
        cycles: [],
        rewardAmount: Math.max(0, Math.min(500, Number(data.get('rewardAmount')) || 0)),
        rewardClaimed: false,
        templateId: bankItem ? bankItem.id : null,
        createdAt: new Date().toISOString()
      };
      if (bankItem && !node.description) node.description = 'Шаблон из банка дел';
      info.node.children.push(node);
      form.closest('.goal-modal-backdrop').remove();
      ctx.persist(); ctx.render(); ctx.toast(node.type === 'action' ? 'Действие добавлено в дерево цели.' : 'Этап добавлен в дерево цели.');
      return true;
    }

    if (form.id === 'goal-cycle-form') {
      event.preventDefault();
      const data = new FormData(form), info = findNode(ctx.state, String(data.get('nodeId')));
      if (!info) return true;
      const title = String(data.get('title') || '').trim() || info.node.title;
      const days = Math.max(1, Math.min(30, Math.round(Number(data.get('days')) || 3)));
      const startDate = String(data.get('startDate') || todayKey());
      const template = ctx.state.bank.find(item => item.id === String(data.get('bankTemplateId') || ''));
      const taskTitles = String(data.get('taskTitles') || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 30);
      const rewardAmount = Math.max(1, Math.min(50, Math.round(Number(data.get('rewardAmount')) || 3)));
      const sourceCycleId = String(data.get('sourceCycleId') || '');
      if (sourceCycleId) {
        const old = (info.node.cycles || []).find(cycle => cycle.id === sourceCycleId);
        if (old) { old.status = 'continued'; old.checkpoint = old.checkpoint || {}; old.checkpoint.answer = 'continue'; archiveOpenCycleTasks(ctx.state, old); }
      }
      const cycleNumber = Math.max(0, ...(info.node.cycles || []).map(cycle => Number(cycle.number) || 0)) + 1;
      const cycle = {
        id: uid('cycle'),
        number: cycleNumber,
        title,
        days,
        startDate,
        endDate: addDays(startDate, days - 1),
        taskTitles,
        rewardAmount: template ? Math.max(1, Number(template.xp) || rewardAmount) : rewardAmount,
        templateId: template ? template.id : null,
        status: 'active',
        checkpoint: { status: 'pending', question: 'Готово ли действие «' + info.node.title + '»?' },
        createdAt: new Date().toISOString(),
        questIds: []
      };
      info.node.cycles.push(cycle);
      for (let index = 0; index < days; index++) {
        const date = addDays(startDate, index);
        const titleForDay = taskTitles[index] || (template ? template.title : info.node.title);
        const task = {
          id: uid('task'),
          title: titleForDay,
          category: template ? template.category || 'Цели' : 'Цели',
          xp: cycle.rewardAmount,
          done: false,
          rewardClaimed: false,
          origin: 'goal',
          goalId: info.root.id,
          goalNodeId: info.node.id,
          goalCycleId: cycle.id,
          status: 'planned',
          templateId: template ? template.id : null
        };
        ctx.state.days[date] = Array.isArray(ctx.state.days[date]) ? ctx.state.days[date] : [];
        ctx.state.days[date].push(task);
        cycle.questIds.push(task.id);
      }
      form.closest('.goal-modal-backdrop').remove();
      ctx.persist(); ctx.render(); ctx.toast('Создан цикл на ' + days + ' дней. Ежедневные квесты добавлены в план.');
      return true;
    }
    return false;
  }

  window.KawaiiGoals = {
    migrate,
    render,
    handleClick,
    handleSubmit,
    stats: goalStats
  };
})();