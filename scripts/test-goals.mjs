import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../js/goals.js', import.meta.url), 'utf8');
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

console.log('Проверки целей пройдены: миграция, повторный запуск, вложенное дерево, контрольная точка.');
