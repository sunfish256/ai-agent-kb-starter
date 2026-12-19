// Offline integration tests. Exercise the shipped script through the page and storage interfaces.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const html = readFileSync(join(__dirname, '..', 'task-board-template.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const tick = () => new Promise(resolve => setImmediate(resolve));

// Only the DOM operations used by this single-file template. Fields come from the actual form.
class Element {
  childNodes = [];
  set textContent(value) { this.childNodes = []; this.valueText = value; }
  get textContent() { return this.valueText ?? ''; }
  hidden = false;
  disabled = false;
  value = '';
  setAttribute(key, value) { this[key] = value; }
  replaceChildren(...nodes) { this.childNodes = nodes; }
  append(...nodes) { this.childNodes.push(...nodes); }
  focus() {}
  reset() {
    for (const field of Object.values(this.elements)) {
      field.value = '';
      field.checked = false;
    }
  }
  click() {
    assert.ok(!this.hidden && !this.disabled, 'control must be available');
    return this.onclick();
  }
  get text() { return this.textContent + this.childNodes.map(n => n.text ?? n).join(''); }
}

async function openBoard({ store, claude, snapshot, mode } = {}) {
  const dom = Object.fromEntries([...html.matchAll(/<[^>]*\sid="([^"]+)"[^>]*>/g)]
    .map(([tag, id]) => [id, Object.assign(new Element(), { hidden: /\bhidden\b/.test(tag) })]));
  dom['board-data'].dataset = { store: mode };
  dom['board-data'].textContent = snapshot ?? html.match(/id="board-data"[^>]*>([\s\S]*?)<\/script>/)[1];
  dom.form.elements = Object.fromEntries([...html.matchAll(/\sname="([^"]+)"/g)]
    .map(([, name]) => [name, new Element()]));
  const events = {};
  const document = {
    createElement: () => new Element(),
    createTextNode: s => s,
    getElementById: id => dom[id],
    addEventListener: (event, handler) => { events[event] = handler; }
  };
  const window = { TASKBOARD_STORE: store, claude };
  const context = vm.createContext({ window, document, clearTimeout,
    setTimeout: (fn, ms) => setTimeout(fn, ms).unref() });
  for (const script of scripts) vm.runInContext(script, context);
  await tick();
  return {
    dom, fields: dom.form.elements,
    edit: (index = 0) => dom.cards.childNodes[index].childNodes.find(n => n.text === 'Edit').click(),
    escape: () => events.keydown({ key: 'Escape' }),
    submit: () => dom.form.onsubmit({ target: dom.form, preventDefault() {} })
  };
}

const item = { id: 'a', title: 'First', next: 'Read', status: 'queued', revision: 7 };
function live(tasks, save) {
  return { atomicSave: true, async init() { return true; },
    subscribe(onData) { onData(tasks, {}); return () => {}; }, save };
}

test('a title edit preserves list details as separate lines', async () => {
  let saved;
  const store = live([{ ...item, detail: ['One', 'Two'] }], async task => { saved = task; });
  const page = await openBoard({ store });
  page.edit();
  page.fields.title.value = 'Renamed';
  await page.submit();
  assert.equal(saved.detail, 'One\nTwo');
});

test('closing a saving editor and editing another card keeps the new draft open', async () => {
  let finish;
  const save = () => new Promise(resolve => { finish = resolve; });
  const page = await openBoard({ store: live([item, { ...item, id: 'b', title: 'Second' }], save) });
  page.edit();
  const pending = page.submit();
  page.escape();
  page.edit(1);
  page.fields.title.value = 'Draft for B';
  finish();
  await pending;
  assert.equal(page.dom.editor.hidden, false);
  assert.equal(page.fields.title.value, 'Draft for B');
  assert.equal(page.dom.saveBtn.disabled, false);
});

test('a failed connection never looks empty or switches to another storage provider', async () => {
  for (const init of [async () => false, async () => { throw Error('offline'); }]) {
    let switched = false;
    const claude = { async use() { switched = true; } };
    const { dom } = await openBoard({ store: { init }, claude });
    assert.equal(switched, false);
    assert.doesNotMatch(dom.cards.text, /No items/);
    assert.equal(dom.add.hidden, true);
    assert.equal(dom.syncError.hidden, false);
    assert.match(dom.syncError.textContent, /connect|unavailable/i);
  }
});

function database(initial = item) {
  // Two clients can read the same snapshot. Only the transaction serializes read + write.
  let current = initial;
  const snapshot = () => {
    const data = current;
    return { exists: true, id: data.id, data: () => data };
  };
  const doc = {
    async get() { return snapshot(); },
    async set(data) { current = data; }
  };
  let tail = Promise.resolve();
  const db = {
    doc: path => path === 'meta/board' ? { onSnapshot: () => () => {} } : doc,
    collection: () => ({
      onSnapshot(cb) {
        cb({ docs: [snapshot()], metadata: { fromCache: false } });
        return () => {};
      }
    }),
    runTransaction(fn) {
      const work = tail.then(() => fn({ get: ref => ref.get(), set: (ref, data) => ref.set(data) }));
      tail = work.catch(() => {});
      return work;
    }
  };
  return { db, claude: { use: async () => db } };
}

test('two editors of the same revision cannot both succeed and the loser keeps the draft', async () => {
  const { claude } = database();
  const [a, b] = await Promise.all([openBoard({ claude }), openBoard({ claude })]);
  a.edit();
  b.edit();
  a.fields.title.value = 'One';
  b.fields.title.value = 'Two';
  await Promise.all([a.submit(), b.submit()]);
  const open = [a, b].filter(p => !p.dom.editor.hidden);
  assert.equal(open.length, 1);
  assert.match(open[0].dom.editError.text, /not saved/i);
  const fresh = await openBoard({ claude });
  fresh.edit();
  assert.equal(fresh.fields.title.value, open[0] === a ? 'Two' : 'One');
  assert.equal(open[0].fields.title.value, open[0] === a ? 'One' : 'Two');
});

test('hosts without atomic saves still display tasks but offer no edit or review controls', async () => {
  const pending = { ...item, status: 'done', reviewState: 'pending' };
  const { db, claude } = database(pending);
  delete db.runTransaction;
  const store = live([pending], async () => assert.fail('unsafe save'));
  delete store.atomicSave;
  for (const config of [{ claude }, { store }]) {
    const { dom } = await openBoard(config);
    assert.match(dom.cards.text, /First/);
    assert.doesNotMatch(dom.cards.text, /Mark as reviewed|Edit/);
    assert.equal(dom.add.hidden, true);
    assert.equal(dom.modeLabel.hidden, false);
    assert.match(dom.modeLabel.text, /Read-only/);
  }
});

test('a real empty result, interruption and recovery have distinct states', async () => {
  let publish, disconnect;
  const store = live([], async () => {});
  store.subscribe = (data, error) => { publish = data; disconnect = error; };
  const { dom } = await openBoard({ store });
  assert.doesNotMatch(dom.cards.text, /No items/);
  assert.equal(dom.add.hidden, true);
  publish([], {});
  assert.match(dom.cards.text, /No items/);
  publish([item], {});
  disconnect('offline');
  assert.match(dom.cards.text, /First/);
  assert.equal(dom.add.hidden, true);
  assert.equal(dom.syncError.hidden, false);
  publish([{ ...item, title: 'Back online' }], {});
  assert.match(dom.cards.text, /Back online/);
  assert.equal(dom.syncError.hidden, true);
  assert.equal(dom.add.hidden, false);
});

test('invalid details and unusable revisions stay out of edits until corrected', async () => {
  let publish;
  const store = live([], async () => {});
  store.subscribe = data => { publish = data; };
  const page = await openBoard({ store });
  const bad = [{ detail: ['line', {}] }, { revision: 0 }, { revision: -1 },
    { revision: Number.MAX_SAFE_INTEGER }, { revision: '7' }];
  publish([item, ...bad.map((rule, i) => ({ ...item, id: 'bad-' + i, ...rule }))]);
  assert.equal(page.dom.cards.childNodes.length, 1);
  page.edit();
  await page.submit();
  assert.match(page.dom.dataError.text, /5 item/);
  assert.equal(page.dom.dataError.hidden, false);
  publish([item]);
  assert.equal(page.dom.dataError.hidden, true);
});

test('a pinned live board never falls back to an embedded snapshot', async () => {
  const snapshot = JSON.stringify({ tasks: [item] });
  for (const config of [{ mode: 'custom', store: null }, { mode: 'claude' }]) {
    const { dom } = await openBoard({ ...config, snapshot });
    assert.equal(dom.syncError.hidden, false);
    assert.doesNotMatch(dom.cards.text, /First|No items/);
  }
  const { dom } = await openBoard({ mode: 'snapshot', snapshot, store: live([], async () => {}) });
  assert.match(dom.cards.text, /First/);
  assert.equal(dom.add.hidden, true);
  const broken = await openBoard({ mode: 'snapshot', snapshot: '{}' });
  assert.equal(broken.dom.syncError.hidden, false);
  assert.doesNotMatch(broken.dom.cards.text, /No items/);
});

test('a late failure from a closed form leaves a reopened draft for the same card alone', async () => {
  let reject;
  const page = await openBoard({ store: live([item], () => new Promise((_, fail) => { reject = fail; })) });
  page.edit();
  const pending = page.submit();
  page.dom.cancel.click();
  page.edit();
  page.fields.title.value = 'Replacement draft';
  reject(Error('conflict'));
  await pending;
  assert.equal(page.dom.editor.hidden, false);
  assert.equal(page.dom.editError.hidden, true);
  assert.match(page.dom.error.text, /not saved/i);
  assert.equal(page.fields.title.value, 'Replacement draft');
});

test('a retry after a lost create response cannot insert a duplicate', async () => {
  const created = new Map();
  const page = await openBoard({ store: live([], async (task, expected) => {
    assert.equal(expected, 0);
    if (created.has(task.id)) throw Error('conflict');
    created.set(task.id, task.title);
    throw Error('lost response');
  }) });
  page.dom.add.click();
  page.fields.title.value = 'New item';
  page.fields.next.value = 'Read';
  await page.submit();
  await page.submit();
  assert.equal(created.size, 1);
  assert.match(page.dom.editError.text, /not saved/i);
});

test('a metadata refresh cannot turn a failed or cached task read into a successful sync', async () => {
  let data, fail, metadata;
  const { db, claude } = database();
  db.collection = () => ({ onSnapshot(next, error) { data = next; fail = error; } });
  db.doc = () => ({ onSnapshot(next) { metadata = next; } });
  const { dom } = await openBoard({ claude });
  data({ docs: [], metadata: { fromCache: true } });
  metadata({ exists: false });
  assert.equal(dom.syncError.hidden, false);
  assert.doesNotMatch(dom.cards.text, /No items/);
  data({ docs: [{ exists: true, id: item.id, data: () => item }], metadata: { fromCache: false } });
  assert.equal(dom.syncError.hidden, true);
  fail(Error('offline'));
  metadata({ exists: false });
  assert.equal(dom.syncError.hidden, false);
  assert.match(dom.cards.text, /First/);
  assert.equal(dom.add.hidden, true);
});

test('lost sync during editing disables saving and explains why inside the dialog', async () => {
  let disconnect, publish;
  const store = live([], async () => {});
  store.subscribe = (next, error) => { disconnect = error; publish = next; next([item]); };
  const page = await openBoard({ store });
  page.edit();
  page.fields.title.value = 'Keep this draft';
  disconnect('offline');
  assert.equal(page.dom.saveBtn.disabled, true);
  assert.equal(page.dom.editSyncError.hidden, false);
  publish([item]);
  assert.equal(page.dom.editSyncError.hidden, true);
  assert.equal(page.dom.saveBtn.disabled, false);
  assert.equal(page.fields.title.value, 'Keep this draft');
});

test('stale review cannot overwrite a newer edit', async () => {
  const { claude } = database({ ...item, status: 'done', reviewState: 'pending' });
  const review = await openBoard({ claude });
  const editor = await openBoard({ claude });
  editor.edit();
  editor.fields.title.value = 'Updated before review';
  await editor.submit();
  const action = review.dom.cards.childNodes[0].childNodes.find(n => n.className === 'review-action');
  await action.childNodes[0].click();
  assert.match(review.dom.error.text, /not saved/i);
  const fresh = await openBoard({ claude });
  assert.match(fresh.dom.cards.text, /Updated before review/);
  assert.match(fresh.dom.cards.text, /Mark as reviewed/);
});
