type Pending = {
  resolve: (result: unknown) => void;
  reject: (reason: Error) => void;
};
let worker: Worker | undefined;
let nextId = 0;
const pending = new Map<number, Pending>();

function openWorker() {
  const url = new URL("runtime/worker.mjs", document.baseURI);
  const instance = new Worker(url, { type: "module" });
  instance.onmessage = ({ data: { id, result, error } }) => {
    const call = pending.get(id);
    if (!call) return;
    pending.delete(id);
    if (error) call.reject(new Error(error));
    else call.resolve(result);
  };
  instance.onerror = (event) => {
    const error = new Error(
      event.message || "Browser database failed to start. Reload to retry.",
    );
    pending.forEach((call) => call.reject(error));
    pending.clear();
    instance.terminate();
    worker = undefined;
  };
  return instance;
}

export async function localRequest(
  path: string,
  options?: RequestInit,
): Promise<any> {
  const [op, params] = path.split("?");
  const query = Object.fromEntries(new URLSearchParams(params));
  let body: unknown;
  if (options?.body instanceof FormData) {
    const file = options.body.get("file");
    if (!(file instanceof File)) throw Error("Choose a database file.");
    body = { name: file.name, text: await file.text() };
  } else if (typeof options?.body === "string") body = JSON.parse(options.body);
  const signal = options?.signal;
  signal?.throwIfAborted();
  const id = nextId++;
  const abort = () => {
    pending.get(id)?.reject(signal!.reason);
    pending.delete(id);
  };
  try {
    worker ??= openWorker();
    return await new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      signal?.addEventListener("abort", abort, { once: true });
      worker!.postMessage({ id, op, query, body });
    });
  } finally {
    signal?.removeEventListener("abort", abort);
    pending.delete(id);
  }
}
