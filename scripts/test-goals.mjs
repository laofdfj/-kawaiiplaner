import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../js/goals.js', import.meta.url), 'utf8');
const appEntry = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
const htmlEntry = await readFile(new URL('../index.html', import.meta.url), 'utf8');
assert.ok(appEntry.startsWith("import './goals.js';"), 'Main planner entry must bundle the goal module');
assert.ok(htmlEntry.includes('<script type="module" src="./js/app.js"></script>'), 'HTML must load the main planner as a module');
assert.ok(!htmlEntry.includes('./js/goals.js'), 'HTML must not load a separate goal module');
const sandbox = { window: {} };
vm.runInNewContext(source, sandbox, { filename: 'js/goals.js' });

const goals = sandbox.window.KawaiiGoals;
assert.ok(goals, 'Goal module should expose its API');

const legacyState = {
  weekStart: '1',
  days: {},
  goalDrafts: [],
  goalCollapsed: [],
  goals: [{
    id: 'legacy-goal',
    title: 'Старая цель',
    description: 'Старое описание',
    deadline: '2027-03-01',
    steps: [
      { id: 'legacy-step-done', title: 'Готовый шаг', done: true },
      { id: 'legacy-step-open', title: 'Открытый шаг', done: false }
    ]
  }]
};

goals.migrate(legacyState);
assert.equal(legacyState.goalTreeVersion, 2);
assert.equal(legacyState.goals[0].type, 'goal');
assert.equal(legacyState.goals[0].why, 'Старое описание');
assert.equal(legacyState.goals[0].children.length, 2);
assert.equal(legacyState.goals[0].children[0].status, 'completed');
assert.equal(legacyState.goals[0].children[1].status, 'active');
assert.equal(goals.stats(legacyState).completedNodes, 1);

// Migration must be repeatable and preserve the original checklist.
goals.migrate(legacyState);
assert.equal(legacyState.goals[0].children.length, 2);
assert.equal(legacyState.goals[0].steps.length, 2);

// Render a tree deeper than the common goal -> stage -> action pattern.
const nested = {
  id: 'root-goal', type: 'goal', title: 'Большая цель', status: 'active',
  summary: 'Измеримый результат', why: 'Личная причина', successCriteria: 'Критерий',
  children: [{
    id: 'stage-one', type: 'milestone', title: 'Этап 1', status: 'active',
    children: [{
      id: 'action-one', type: 'action', title: 'Действие 1', status: 'active',
      cycles: [{
        id: 'cycle-one', number: 1, title: 'Трёхдневный цикл',
        startDate: '2027-01-01', endDate: '2027-01-03',
        days: 3, rewardAmount: 3, status: 'active',
        checkpoint: { question: 'Готово ли действие?' }
      }],
      children: [{
        id: 'sub-action', type: 'action', title: 'Вложенное действие',
        status: 'active', children: [], cycles: []
      }]
    }]
  }]
};
const nestedState = {
  goals: [nested], days: {
    '2027-01-01': [{ id: 'quest-1', goalCycleId: 'cycle-one', title: 'День 1', done: true }]
  },
  goalDrafts: [], goalCollapsed: [], weekStart: '1'
};
const markup = goals.render(nestedState, (_eyebrow, title) => '<h1>' + title + '</h1>');
for (const token of ['Большая цель', 'Этап 1', 'Действие 1', 'Вложенное действие', 'data-node-id="sub-action"']) {
  assert.ok(markup.includes(token), 'Rendered goal tree should include: ' + token);
}

// An overdue cycle should surface a checkpoint, not silently disappear.
const cycle = nested.children[0].children[0].cycles[0];
cycle.endDate = '2020-01-01';
const overdueMarkup = goals.render(nestedState, () => '');
assert.equal(cycle.status, 'checkpoint_due');
assert.ok(overdueMarkup.includes('Контрольная точка'));
assert.ok(overdueMarkup.includes('data-goal-checkpoint="continue"'));
assert.ok(!overdueMarkup.includes('data-goal-start-cycle="action-one"'), 'An action with an open cycle must not offer a duplicate cycle');

// The click handler also guards against a duplicate cycle if a stale button is clicked.
let duplicateCycleWarning = '';
const duplicateCycleTarget = {
  closest(selector) {
    return selector === '[data-goal-start-cycle]' ? { dataset: { goalStartCycle: 'action-one' } } : null;
  }
};
const duplicateHandled = goals.handleClick({ target: duplicateCycleTarget }, {
  state: nestedState,
  toast(message) { duplicateCycleWarning = message; }
});
assert.equal(duplicateHandled, true);
assert.ok(duplicateCycleWarning.includes('незавершённый цикл'));

// Goal-cycle cards expose each dated quest and can jump straight to that day.
const firstQuestDate = '2027-01-01';
const openEventTarget = {
  closest(selector) {
    return selector === '[data-goal-open-quest]' ? { dataset: { goalOpenQuest: firstQuestDate } } : null;
  }
};
let openedView = null;
const openHandled = goals.handleClick({ target: openEventTarget }, {
  state: nestedState,
  setView(view) { openedView = view; }
});
assert.equal(openHandled, true);
assert.equal(nestedState.selectedDate, firstQuestDate);
assert.equal(openedView, 'today');

// Pausing and resuming moves unfinished work forward without moving completed history.
const actionNode = nested.children[0].children[0];
const pausedCycle = actionNode.cycles[0];
pausedCycle.status = 'paused';
pausedCycle.endDate = '2020-01-02';
nestedState.days = {
  '2020-01-01': [{ id: 'quest-done', goalCycleId: pausedCycle.id, title: 'Уже выполнен', done: true, archived: false }],
  '2020-01-02': [{ id: 'quest-open', goalCycleId: pausedCycle.id, title: 'Ещё сделать', done: false, archived: false }]
};
const today = new Date();
const todayDate = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
const resumeEventTarget = {
  closest(selector) {
    return selector === '[data-goal-resume-cycle]' ? { dataset: { goalResumeCycle: pausedCycle.id } } : null;
  }
};
const resumeHandled = goals.handleClick({ target: resumeEventTarget }, {
  state: nestedState, persist() {}, render() {}, toast() {}
});
assert.equal(resumeHandled, true);
assert.equal(pausedCycle.status, 'active');
assert.equal(nestedState.days['2020-01-01'][0].done, true);
assert.ok(nestedState.days[todayDate].some(task => task.id === 'quest-open'));
assert.equal(pausedCycle.endDate, todayDate);

console.log('Проверки целей пройдены: миграция, вложенность, контрольная точка, переход к дню и пауза цикла.');
