import hashlib
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import library  # noqa: E402

SITE = ROOT / "dist-pages"
RUNTIME = SITE / "runtime"
CACHE = ROOT / ".pages-cache"
NPM = ROOT / "node_modules"
MODEL = "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/1110a243fdf4706b3f48f1d95db1a4f5529b4d41/"
WEIGHTS = "b941bf19f1f1283680f449fa6a7336bb5600bdcd5f84d10ddc5cd72218a0fd21"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def asset(name, url, checksum, destination=RUNTIME):
    cached = CACHE / name
    if not cached.exists() or digest(cached) != checksum:
        subprocess.run(
            ["curl", "--retry", "3", "-fsSL", url, "-o", str(cached)], check=True
        )
    if digest(cached) != checksum:
        raise ValueError("Checksum mismatch for " + name)
    shutil.copyfile(cached, destination / name)


def browser_notices():
    output = SITE / "licenses"
    output.mkdir(exist_ok=True)
    shutil.copyfile(NPM / "@huggingface/tokenizers/LICENSE", output / "apache-2.0.txt")
    (output / "browser.txt").write_text(
        """Offline browser edition

Pyodide 0.29.3, MPL 2.0. Source at https://github.com/pyodide/pyodide/tree/0.29.3
CPython 3.13.2, Python Software Foundation license. SQLite is public domain.
ONNX Runtime Web 1.22.0, Microsoft, MIT. See onnxruntime-notices.txt.
Hugging Face Tokenizers.js 0.2.0, Apache 2.0.
Sentence Transformers all-MiniLM-L6-v2, Apache 2.0.
https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/tree/1110a243fdf4706b3f48f1d95db1a4f5529b4d41
The ONNX quantized model is distributed unchanged as minilm.onnx.
""",
        encoding="utf-8",
    )
    sources = {
        "pyodide.txt": (
            "pyodide/pyodide/0.29.3/LICENSE",
            "1f256ecad192880510e84ad60474eab7589218784b9a50bc7ceee34c2b91f1d5",
        ),
        "python.txt": (
            "python/cpython/v3.13.2/LICENSE",
            "78b12c3a81360b357002334f0e70ea0e92eebf7a9b358805c03c48484945f3bb",
        ),
        "onnxruntime.txt": (
            "microsoft/onnxruntime/v1.22.0/LICENSE",
            "2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c",
        ),
        "onnxruntime-notices.txt": (
            "microsoft/onnxruntime/v1.22.0/ThirdPartyNotices.txt",
            "e9e90971a8e75a9a8ac0c6412e29c1202d079998389915aa485f46c816c3b4cc",
        ),
    }
    for name, (path, checksum) in sources.items():
        asset(name, "https://raw.githubusercontent.com/" + path, checksum, output)
    notices = output / "onnxruntime-notices.txt"
    notices.write_bytes(notices.read_bytes().replace(chr(0x2014).encode() * 2, b"--"))


def runtime():
    RUNTIME.mkdir()
    for filename in ("browser.py", "embeddings.mjs", "storage.mjs", "worker.mjs"):
        shutil.copyfile(ROOT / "pages/runtime" / filename, RUNTIME / filename)
    browser_notices()
    for name in ["academic.py", "library.py", "retrieval.py"]:
        shutil.copyfile(ROOT / name, RUNTIME / name)
    for name in [
        "pyodide.mjs",
        "pyodide.asm.js",
        "pyodide.asm.wasm",
        "python_stdlib.zip",
        "pyodide-lock.json",
    ]:
        shutil.copyfile(NPM / "pyodide" / name, RUNTIME / name)
    package = json.loads((RUNTIME / "pyodide-lock.json").read_text())["packages"][
        "sqlite3"
    ]
    wheel = package["file_name"]
    asset(
        wheel,
        "https://cdn.jsdelivr.net/pyodide/v0.29.3/full/" + wheel,
        package["sha256"],
    )
    for name in [
        "ort.wasm.min.mjs",
        "ort-wasm-simd-threaded.wasm",
        "ort-wasm-simd-threaded.mjs",
    ]:
        shutil.copyfile(NPM / "onnxruntime-web/dist" / name, RUNTIME / name)
    shutil.copyfile(
        NPM / "@huggingface/tokenizers/dist/tokenizers.min.mjs",
        RUNTIME / "tokenizers.min.mjs",
    )
    asset("minilm.onnx", MODEL + "onnx/model_quint8_avx2.onnx", WEIGHTS)
    asset(
        "tokenizer.json",
        MODEL + "tokenizer.json",
        "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037",
    )
    asset(
        "tokenizer_config.json",
        MODEL + "tokenizer_config.json",
        "acb92769e8195aabd29b7b2137a9e6d6e25c476a4f15aa4355c233426c61576b",
    )


def build_seed():
    seed = ROOT / "data/seed.json"
    version = digest(seed)
    target = RUNTIME / "initial.db"
    if target.exists():
        raise RuntimeError(
            "Run npm run build:pages to start with an empty output directory"
        )
    library.DB = str(target)
    os.environ.pop("RESTORE_JSON", None)
    os.environ.pop("EMPTY_REVIEW", None)
    library.init(browser=True)
    with library.db() as c:
        rows = c.execute("select id,doc from records order by id").fetchall()
        groups = [library.passages(doc) for _, doc in rows]
        passages = [text for group in groups for text in group]
        source = CACHE / "passages.json"
        source.write_text(json.dumps(passages))
        key = hashlib.sha256(
            (digest(source) + digest(RUNTIME / "embeddings.mjs") + WEIGHTS).encode()
        ).hexdigest()
        vectors = CACHE / (key + ".bin")
        stride = 384 * 4
        if not vectors.exists() or vectors.stat().st_size != stride * len(passages):
            print(f"Encoding {len(passages)} passages", flush=True)
            subprocess.run(
                ["node", "scripts/embed-pages.mjs", source, vectors], check=True
            )
        with vectors.open("rb") as f:
            for (record_id, _), group in zip(rows, groups):
                vector = f.read(stride * len(group))
                if len(vector) != stride * len(group):
                    raise ValueError("Incomplete seed embeddings")
                c.execute("update records set vector=? where id=?", (vector, record_id))
        c.execute("create table publication(version text)")
        c.execute("insert into publication values(?)", (version,))
    (RUNTIME / "version.json").write_text(json.dumps(version))
    print(f"Packaged {len(rows)} public records")


if __name__ == "__main__":
    os.chdir(ROOT)
    CACHE.mkdir(exist_ok=True)
    runtime()
    build_seed()
    files = {
        str(path.relative_to(SITE)): digest(path)
        for path in sorted(SITE.rglob("*"))
        if path.is_file()
    }
    version = hashlib.sha256(json.dumps(files).encode()).hexdigest()
    (SITE / "sw.js").write_text(
        f"const VERSION={json.dumps(version)}, FILES={json.dumps(list(files))};\n"
        + (ROOT / "pages/service-worker.js").read_text()
    )

    with ZipFile(ROOT / "rl4ed-pages.zip", "w", compression=ZIP_DEFLATED) as archive:
        for path in sorted(SITE.rglob("*")):
            if path.is_file():
                info = ZipInfo(path.relative_to(SITE).as_posix())
                archive.writestr(info, path.read_bytes(), compress_type=ZIP_DEFLATED)
                os.utime(path, (315532800, 315532800))
        archive.writestr(ZipInfo(".nojekyll"), b"")
    os.utime(ROOT / "rl4ed-pages.zip", (315532800, 315532800))
