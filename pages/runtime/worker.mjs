import { loadPyodide } from "./pyodide.mjs";
import { openStorage, read, commit, name } from "./storage.mjs";
import { createEncoder } from "./embeddings.mjs";

let py, db, revision, encode, handle;
let state = "Loading MiniLM";
const mutations = new Set([
  "save",
  "record",
  "delete-year",
  "import",
  "restore",
  "resolve",
]);
const base = new URL("./", import.meta.url);
async function asset(file) {
  const response = await fetch(new URL(file, base));
  if (!response.ok) throw Error("Could not load " + file);
  return new Uint8Array(await response.arrayBuffer());
}

async function restore() {
  revision = await read(db, "revision");
  const data = revision
    ? await read(db, "database")
    : await asset("initial.db");
  if (!data) throw Error("Browser database unavailable. Restore a backup.");
  py.FS.writeFile("review.db", data);
}
async function persist() {
  try {
    revision = await commit(db, py.FS.readFile("review.db"), revision);
  } catch (error) {
    await restore();
    throw error;
  }
}

async function setup() {
  db = await openStorage();
  py = await loadPyodide({ indexURL: base.href });
  await Promise.all([
    py.loadPackage("sqlite3"),
    ...[
      "library.py",
      "academic.py",
      "retrieval.py",
      "browser.py",
      "version.json",
    ].map(async (file) => py.FS.writeFile(file, await asset(file))),
  ]);
  py.registerJsModule("atlas_runtime", { embed: (text) => encode(text) });
  handle = py.runPython("import browser; browser.handle");
  await navigator.locks.request(name, async () => {
    await restore();
    if (revision && py.runPython("browser.update_available()")) {
      py.FS.writeFile("initial.db", await asset("initial.db"));
      if (py.runPython("browser.upgrade()")) await persist();
      py.FS.unlink("initial.db");
    } else if (!revision) await persist();
  });
  createEncoder(asset)
    .then((model) => {
      encode = model;
      enqueue(scheduleIndex);
    })
    .catch(keywordOnly);
}
function keywordOnly(error) {
  console.error(error);
  state = "Keyword only";
}

let queue = Promise.resolve();
function enqueue(task) {
  queue = queue.then(task).catch(keywordOnly);
}

let indexing = false;
function scheduleIndex() {
  if (!encode || indexing) return;
  if (!py.runPython("browser.pending()")) {
    state = "Hybrid";
    return;
  }
  state = "Indexing";
  indexing = true;
  setTimeout(
    () =>
      enqueue(async () => {
        try {
          await navigator.locks.request(name, async () => {
            if (revision !== (await read(db, "revision"))) await restore();
            await py.runPythonAsync("await browser.index_batch()");
            await persist();
          });
        } finally {
          indexing = false;
        }
        scheduleIndex();
      }),
    0,
  );
}

async function execute(message) {
  const writing = mutations.has(message.op);
  if (message.op === "state") return state;
  return navigator.locks.request(name, async () => {
    if (revision !== (await read(db, "revision"))) await restore();
    const response = JSON.parse(await handle(JSON.stringify(message), state));
    if (response.error) throw Error(response.error);
    if (writing) {
      await persist();
      scheduleIndex();
    }
    return response.result;
  });
}
const ready = setup();
self.onmessage = ({ data }) =>
  enqueue(async () => {
    try {
      await ready;
      const result = await execute(data);
      self.postMessage({ id: data.id, result });
    } catch (error) {
      self.postMessage({ id: data.id, error: error.message });
    }
  });
