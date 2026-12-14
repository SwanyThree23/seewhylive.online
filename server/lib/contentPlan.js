'use strict';
// A workspace's content plan: what the team is making, from idea to
// published. Stored in SQLite next to the workspace's rooms and broadcasts
// (lib/workspaceData.js), keyed by workspace id, so it works the same with
// or without Postgres. Who may read or change it is decided in
// routes/workspaces.js (content.view / content.manage); this file only
// validates and stores.

var crypto = require('crypto');

var STAGES = ['idea', 'script', 'shoot', 'edit', 'review', 'approved', 'published'];
var KINDS = ['stream', 'video', 'short', 'post', 'clip'];
var MAX_ITEMS = 500;
var MAX_CHECKLIST = 20;
var YEAR_MS = 365 * 86400000;

function clean(s, max) {
  return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
}

function cleanLink(v) {
  if (v == null || v === '') return { ok: true, value: null };
  var s = String(v).trim();
  if (s.length > 500) return { ok: false };
  try {
    var u = new URL(s);
    if (u.protocol !== 'https:' || u.username || u.password) return { ok: false };
    return { ok: true, value: u.toString() };
  } catch (e) { return { ok: false }; }
}

function cleanChecklist(v) {
  if (!Array.isArray(v) || v.length > MAX_CHECKLIST) return null;
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var c = v[i] || {};
    var text = clean(c.text, 140);
    if (!text) continue;
    out.push({ text: text, done: c.done === true });
  }
  return out;
}

// input -> { fields } or { error }. partial: only the keys present are checked.
function validate(input, partial, now) {
  var b = input || {};
  var f = {};
  var has = function (k) { return Object.prototype.hasOwnProperty.call(b, k); };
  if (!partial || has('title')) {
    f.title = clean(b.title, 140);
    if (!f.title) return { error: 'title_required' };
  }
  if (!partial || has('kind')) {
    f.kind = b.kind == null && !partial ? 'video' : String(b.kind);
    if (KINDS.indexOf(f.kind) === -1) return { error: 'invalid_kind' };
  }
  if (!partial || has('stage')) {
    f.stage = b.stage == null && !partial ? 'idea' : String(b.stage);
    if (STAGES.indexOf(f.stage) === -1) return { error: 'invalid_stage' };
  }
  if (has('due_at')) {
    if (b.due_at == null || b.due_at === '') f.due_at = null;
    else {
      var d = Number(b.due_at);
      if (!isFinite(d) || Math.abs(d - now) > 5 * YEAR_MS) return { error: 'invalid_date' };
      f.due_at = Math.round(d);
    }
  }
  if (has('assignee_id')) {
    f.assignee_id = b.assignee_id == null || b.assignee_id === '' ? null : clean(b.assignee_id, 64);
  }
  if (has('notes')) f.notes = clean(b.notes, 2000).replace(/\r/g, '');
  if (has('link')) {
    var l = cleanLink(b.link);
    if (!l.ok) return { error: 'invalid_link' };
    f.link = l.value;
  }
  if (has('checklist')) {
    var c = cleanChecklist(b.checklist);
    if (!c) return { error: 'invalid_checklist' };
    f.checklist = JSON.stringify(c);
  }
  return { fields: f };
}

function shape(r) {
  if (!r) return null;
  var list = [];
  try { list = JSON.parse(r.checklist || '[]'); } catch (e) {}
  return {
    id: r.id, title: r.title, kind: r.kind, stage: r.stage, due_at: r.due_at == null ? null : r.due_at,
    assignee_id: r.assignee_id || null, notes: r.notes || '', link: r.link || null, checklist: list,
    created_by: r.created_by, created_at: r.created_at, updated_at: r.updated_at,
  };
}

function create(opts) {
  var db = opts.db;
  var now = opts.now || Date.now;
  db.exec('CREATE TABLE IF NOT EXISTS content_items (' +
    'id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, title TEXT NOT NULL, kind TEXT NOT NULL, stage TEXT NOT NULL, ' +
    'due_at INTEGER, assignee_id TEXT, notes TEXT NOT NULL DEFAULT \'\', link TEXT, checklist TEXT NOT NULL DEFAULT \'[]\', ' +
    'created_by TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_content_items_ws ON content_items(workspace_id, stage)');

  var sel = db.prepare('SELECT * FROM content_items WHERE workspace_id = ? AND id = ?');
  var all = db.prepare('SELECT * FROM content_items WHERE workspace_id = ? ORDER BY COALESCE(due_at, 9e15), created_at LIMIT ' + MAX_ITEMS);
  var count = db.prepare('SELECT COUNT(*) AS n FROM content_items WHERE workspace_id = ?');
  var del = db.prepare('DELETE FROM content_items WHERE workspace_id = ? AND id = ?');
  var ins = db.prepare('INSERT INTO content_items (id, workspace_id, title, kind, stage, due_at, assignee_id, notes, link, checklist, created_by, created_at, updated_at) ' +
    'VALUES (@id, @workspace_id, @title, @kind, @stage, @due_at, @assignee_id, @notes, @link, @checklist, @created_by, @created_at, @updated_at)');
  var COLS = ['title', 'kind', 'stage', 'due_at', 'assignee_id', 'notes', 'link', 'checklist'];

  function list(wsId) { return all.all(String(wsId)).map(shape); }
  function get(wsId, id) { return shape(sel.get(String(wsId), String(id))); }

  function add(wsId, userId, input) {
    var v = validate(input, false, now());
    if (v.error) return { error: v.error, status: 400 };
    if (count.get(String(wsId)).n >= MAX_ITEMS) return { error: 'plan_full', status: 409 };
    var t = now();
    var row = Object.assign({ due_at: null, assignee_id: null, notes: '', link: null, checklist: '[]' }, v.fields, {
      id: crypto.randomUUID(), workspace_id: String(wsId), created_by: String(userId), created_at: t, updated_at: t,
    });
    ins.run(row);
    return { item: get(wsId, row.id) };
  }

  function update(wsId, id, input) {
    var before = get(wsId, id);
    if (!before) return { error: 'item_not_found', status: 404 };
    var v = validate(input, true, now());
    if (v.error) return { error: v.error, status: 400 };
    var keys = Object.keys(v.fields).filter(function (k) { return COLS.indexOf(k) !== -1; });
    if (keys.length) {
      var sql = 'UPDATE content_items SET ' + keys.map(function (k) { return k + ' = @' + k; }).join(', ') + ', updated_at = @updated_at WHERE workspace_id = @ws AND id = @id';
      db.prepare(sql).run(Object.assign({}, v.fields, { updated_at: now(), ws: String(wsId), id: String(id) }));
    }
    return { item: get(wsId, id), before: before };
  }

  function remove(wsId, id) {
    var before = get(wsId, id);
    if (!before) return null;
    del.run(String(wsId), String(id));
    return before;
  }

  return { list: list, get: get, add: add, update: update, remove: remove };
}

module.exports = { create: create, validate: validate, STAGES: STAGES, KINDS: KINDS, MAX_ITEMS: MAX_ITEMS, MAX_CHECKLIST: MAX_CHECKLIST };
