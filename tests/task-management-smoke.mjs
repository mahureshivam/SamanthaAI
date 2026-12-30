import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const api = fs.readFileSync(new URL('../functions/api/tasks.js', import.meta.url), 'utf8');

for (const id of ['openTasksBtn', 'tasksDialog', 'tasksList', 'tasksStatus', 'saveSettingsBtn']) {
  assert.ok(html.includes(`id="${id}"`), `Missing UI element: ${id}`);
}
for (const feature of ['saveAssistantResponseAsTask', 'loadTasks', 'addTaskManually', 'openTasksBtn', 'refreshTasksBtn']) {
  assert.ok(app.includes(feature), `Missing frontend task feature: ${feature}`);
}
for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
  assert.ok(api.includes(`"${method}"`), `Missing API method: ${method}`);
}
assert.ok(api.includes('X-Nexus-Access'), 'Missing task API access header');
assert.ok(api.includes('env.DB'), 'Missing D1 binding usage');
console.log('Task management smoke checks passed.');
