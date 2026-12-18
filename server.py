import os
import threading
import traceback
from pathlib import Path

from fastapi import FastAPI, UploadFile
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

import library
from library import db

app = FastAPI()
wake = threading.Event()
model = None
state = "Loading MiniLM"
encode_lock = threading.Lock()


def index():
    global model, state
    try:
        import torch

        torch.set_num_threads(4)
        from sentence_transformers import SentenceTransformer

        model = SentenceTransformer("./model", local_files_only=True, device="cpu")
        while True:
            wake.wait()
            wake.clear()
            while True:
                with db() as c:
                    batch = c.execute(
                        "select id,doc from records where vector is null limit 8"
                    ).fetchall()
                if not batch:
                    break
                state = "Indexing"
                chunks = []
                groups = []
                for k, doc in batch:
                    begin = len(chunks)
                    chunks.extend(library.passages(doc))
                    groups.append(slice(begin, len(chunks)))
                with encode_lock:
                    v = model.encode(chunks, normalize_embeddings=True)
                with db() as c:
                    for (k, doc), group in zip(batch, groups):
                        c.execute(
                            "update records set vector=? where id=? and doc=?",
                            (v[group].tobytes(), k, doc),
                        )
            state = "Hybrid"
    except Exception:
        traceback.print_exc()
        state = "Keyword only"


def init():
    library.init()
    wake.set()


init()
if not os.getenv("SKIP_INDEX"):
    threading.Thread(target=index, daemon=True).start()


@app.exception_handler(library.RecordError)
async def record_error(request, exc):
    return JSONResponse({"detail": str(exc)}, status_code=exc.status_code)


@app.get("/api/data")
def data():
    return library.data(state)


@app.get("/api/state")
def index_state():
    return state


@app.get("/api/search")
def search(q: str, details: bool = False, synthesis: bool = False):
    with db() as c:
        c.execute("begin")
        try:
            plan = library.prepare_search(c, q, synthesis)
        except ValueError as e:
            if details:
                return dict(ids=[], structured=True, error=str(e))
            library.reject(str(e))
        vector = None
        if model is not None and plan[0]:
            with encode_lock:
                vector = model.encode(plan[0], normalize_embeddings=True)
        result = library.finish_search(c, plan, vector)
        return result if details else result["ids"]


@app.post("/api/save")
def save(record: dict):
    key = library.save(record)
    wake.set()
    return key


@app.delete("/api/record")
def delete(id: str):
    library.delete(id)
    wake.set()


@app.post("/api/delete-year")
def delete_year(year: int, ids: list[str]):
    library.delete_year(year, ids)
    wake.set()


@app.post("/api/import")
def load(file: UploadFile):
    try:
        count = library.load(file.filename, file.file.read().decode("utf-8-sig"))
    except UnicodeDecodeError as e:
        library.reject(str(e))
    wake.set()
    return count


@app.post("/api/resolve")
def resolve(id: str, field: str, accept: bool):
    library.resolve(id, field, accept)
    wake.set()


history = app.get("/api/history")(library.history)
export = app.get("/api/export")(library.export)

if Path("dist").exists():
    app.mount("/", StaticFiles(directory="dist", html=True))
