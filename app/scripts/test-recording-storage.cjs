/* global __dirname */
// Run with: node --test scripts/test-recording-storage.cjs (Node 22.13+).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const ts = require('typescript');

const sourceRoot = path.resolve(__dirname, '../src');
const modules = new Map();
const deletedRecordingFiles = [];
function loadSource(filename) {
  if (modules.has(filename)) return modules.get(filename).exports;
  const loaded = new Module(filename, module);
  modules.set(filename, loaded);
  loaded.require = (name) => {
    if (name === 'expo-audio' || name === 'expo-sqlite' || name === 'react-native') return {};
    if (name === '@/utils/StoreFile') return { saveRecording: async (uri) => uri, deleteRecordingFile: async (path) => { deletedRecordingFiles.push(path); } };
    if (name.startsWith('@/')) return loadSource(path.join(sourceRoot, `${name.slice(2)}.ts`));
    if (name.startsWith('.')) return loadSource(path.resolve(path.dirname(filename), `${name}.ts`));
    return require(name);
  };
  loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, filename);
  return loaded.exports;
}
const { Database } = loadSource(path.join(sourceRoot, 'models/DB/Database.ts'));
const { RecordingService } = loadSource(path.join(sourceRoot, 'services/RecordingService.ts'));
const { RecordingStatus } = loadSource(path.join(sourceRoot, 'enum/RecordingStatus.ts'));

function sqliteAdapter(sqlite) {
  return {
    execAsync: async (sql) => { sqlite.exec(sql); },
    getAllAsync: async (sql, ...args) => sqlite.prepare(sql).all(...args),
    getFirstAsync: async (sql, ...args) => sqlite.prepare(sql).get(...args) ?? null,
    runAsync: async (sql, ...args) => {
      const result = sqlite.prepare(sql).run(...args);
      return { changes: result.changes, lastInsertRowId: result.lastInsertRowid };
    },
    withTransactionAsync: async (task) => {
      sqlite.exec('BEGIN');
      try { await task(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
}

for (const legacy of [false, true]) {
  test(`${legacy ? 'legacy' : 'fresh'} database saves and reads recordings after repeated initialization`, async () => {
    const sqlite = new DatabaseSync(':memory:');
    try {
      if (legacy) sqlite.exec(`
        CREATE TABLE groups (id INTEGER PRIMARY KEY, group_name TEXT, hex_color TEXT, parent_id INTEGER);
        CREATE TABLE recordings (id INTEGER PRIMARY KEY, recording_name TEXT, file_path TEXT,
          length INTEGER, group_id INTEGER, categorized INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (group_id) REFERENCES groups(id));
        CREATE TABLE transcriptions (id INTEGER PRIMARY KEY, transcription_name TEXT, file_path TEXT,
          status TEXT, recording_id INTEGER, FOREIGN KEY (recording_id) REFERENCES recordings(id));
        INSERT INTO groups VALUES (7, 'Lectures', '#abc123', NULL);
        INSERT INTO recordings (id, recording_name, file_path, length, group_id, categorized)
          VALUES (4, 'Existing lecture', 'recordings/old.m4a', 12345, 7, 1);
        INSERT INTO transcriptions VALUES (2, 'Original transcript', 'old.txt', 'Ready', 4);
      `);
      const database = new Database(sqliteAdapter(sqlite));
      if (legacy) await assert.rejects(
        database.createRecording('blob:test', 3713, RecordingStatus.NotUploaded),
        /no column named upload_status/,
      );
      await database.initialize();
      await database.initialize();
      const id = await database.createRecording('blob:test', 3713, RecordingStatus.NotUploaded);
      const lesson = await database.createLesson(null, 'New lecture', id);
      const detail = await database.getLessonDetail(lesson.id);
      assert.equal(detail.recording.durationMs, 3713);
      assert.equal(detail.recording.filePath, 'blob:test');
      assert.equal(detail.transcription, null);
      if (legacy) {
        const previous = sqlite.prepare('SELECT * FROM recordings WHERE id = 4').get();
        assert.equal(previous.duration_ms, 12345);
        assert.equal(previous.recording_name, 'Existing lecture');
        assert.equal(previous.group_id, 7);
        assert.equal(sqlite.prepare('SELECT file_path FROM transcriptions WHERE id = 2').get().file_path, 'old.txt');
      }
    } finally { sqlite.close(); }
  });
}

test('stop recording preserves the underlying database error', async () => {
  const cause = new Error('table recordings has no column named upload_status');
  const service = new RecordingService({ createRecording: async () => { throw cause; } }, {
    stop: async () => {}, uri: 'blob:test',
  });
  service.recordingStartTime = Date.now() - 3713;
  await assert.rejects(service.stopRecording(), (error) => {
    assert.match(error.message, /database: table recordings has no column named upload_status/);
    assert.equal(error.cause, cause);
    return true;
  });
});

const { loadRecordedItems } = loadSource(path.join(sourceRoot, 'services/RecordedItemsService.ts'));

test('folders remain available and can be created when recording loading fails', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    const database = new Database(sqliteAdapter(sqlite));
    await database.initialize();
    await database.createSubject('Interviews', '#abc123');
    database.getUncategorizedLessons = async () => { throw new Error('Unreadable recording'); };
    const first = await loadRecordedItems(database);
    assert.equal(first.folders.status, 'fulfilled');
    assert.equal(first.folders.value[0].name, 'Interviews');
    assert.equal(first.lessons.status, 'rejected');
    await database.createSubject('New folder');
    const second = await loadRecordedItems(database);
    assert.equal(second.folders.status, 'fulfilled');
    assert.equal(second.folders.value.length, 2);
    assert.equal(second.lessons.status, 'rejected');
  } finally { sqlite.close(); }
});

test('folders survive invalid recording metadata without showing fabricated counts', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    const database = new Database(sqliteAdapter(sqlite));
    await database.initialize();
    await database.createSubject('Lectures');
    const id = await database.createRecording('recordings/test.m4a', 3713, RecordingStatus.NotUploaded);
    await database.createLesson(1, 'Invalid date', id);
    sqlite.exec("UPDATE lessons SET created_at = 'invalid'");
    const result = await loadRecordedItems(database);
    assert.equal(result.folders.status, 'fulfilled');
    assert.equal(result.folders.value[0].name, 'Lectures');
    assert.equal(result.folders.value[0].detailsUnavailable, true);
    assert.equal(result.lessons.status, 'rejected');
  } finally { sqlite.close(); }
});


test('migration repairs a transcript table without status and preserves its text', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(`
      CREATE TABLE transcriptions (id INTEGER PRIMARY KEY, recording_id INTEGER, text TEXT);
      INSERT INTO transcriptions VALUES (1, 1, 'Existing transcript text');
    `);
    assert.throws(() => sqlite.prepare('SELECT t.status FROM transcriptions t'), /no such column: t.status/);
    const database = new Database(sqliteAdapter(sqlite));
    await database.initialize();
    await database.initialize();
    const recordingId = await database.createRecording('recordings/existing.m4a', 3713, RecordingStatus.NotUploaded);
    const lesson = await database.createLesson(null, 'Existing recording', recordingId);
    sqlite.prepare('UPDATE lessons SET transcription_id = 1 WHERE id = ?').run(lesson.id);
    const result = await loadRecordedItems(database);
    assert.equal(result.lessons.status, 'fulfilled');
    assert.equal(result.lessons.value[0].transcription.status, 'Unknown');
    assert.equal(result.lessons.value[0].transcription.text, 'Existing transcript text');
    // Reinitializing must not reset a known status.
    sqlite.exec("UPDATE transcriptions SET status = 'Ready' WHERE id = 1");
    await database.initialize();
    assert.equal((await database.getLessonDetail(lesson.id)).transcription.status, 'Ready');
  } finally { sqlite.close(); }
});


test('deleting a recording also requests cleanup of its persisted audio', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    const database = new Database(sqliteAdapter(sqlite));
    await database.initialize();
    const path = 'browser-recordings/cleanup-regression';
    const id = await database.createRecording(path, 3713, RecordingStatus.NotUploaded);
    const lesson = await database.createLesson(null, 'Delete this recording', id);
    await database.deleteLesson(lesson.id);
    assert.equal(await database.getLessonDetail(lesson.id), null);
    assert.equal(deletedRecordingFiles.includes(path), true);
  } finally { sqlite.close(); }
});
