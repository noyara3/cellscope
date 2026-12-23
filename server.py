#!/usr/bin/env python3
"""Local static app and single-worker Seurat importer. Python 3.9+, stdlib only."""
import argparse
import gzip
import json
import mimetypes
import os
import re
import secrets
import signal
import shutil
import subprocess
import tempfile
import threading
import time
import zlib
from email.message import Message
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent
SITE = (ROOT / "docs").resolve()
SCRIPT = ROOT / "analysis" / "import.R"
R = shutil.which("Rscript") or next((p for p in (
    "/usr/local/bin/Rscript", "/opt/homebrew/bin/Rscript",
    "/Library/Frameworks/R.framework/Resources/bin/Rscript") if os.access(p, os.X_OK)), None)
LIMIT = 512 * 1024**2
TTL = 4 * 3600
CHUNK = 256 * 1024
FIELDS = {"matrix": "matrix.mtx", "barcodes": "barcodes.tsv", "features": "features.tsv"}
DEFAULTS = {"minGenes":"300", "maxGenes":"4000", "mt":"20", "resolution":"0.4", "includeTags":"0"}
TABLE = {}
MUTEX = threading.Lock()
WORKER = threading.Lock()
STOP = threading.Event()


class Problem(Exception):
    """A public validation message, never reflecting user input."""


class FormReader:
    """A length-bounded streaming multipart reader with a fixed set of destinations."""
    def __init__(self, stream, size, boundary):
        self.stream = stream
        self.remaining = size
        self.end = b"\r\n--" + boundary
        self.buf = b""
        self.deadline = time.monotonic() + 150

    def fill(self):
        if not self.remaining or time.monotonic() > self.deadline:
            raise Problem("Upload incomplete or missing its final boundary.")
        part = self.stream.read(min(CHUNK, self.remaining))
        if not part:
            raise Problem("Upload interrupted.")
        self.remaining -= len(part)
        self.buf += part

    def line(self):
        while b"\r\n" not in self.buf:
            if len(self.buf)>8192:
                raise Problem("Invalid form header.")
            self.fill()
        line, self.buf = self.buf.split(b"\r\n", 1)
        if len(line)>8192:
            raise Problem("Invalid form header.")
        return line

    def body(self):
        while True:
            pos = self.buf.find(self.end)
            if pos >= 0:
                yield self.buf[:pos]
                self.buf = self.buf[pos+len(self.end):]
                return
            if len(self.buf)>len(self.end):
                yield self.buf[:-len(self.end)]
                self.buf = self.buf[-len(self.end):]
            self.fill()

    def read(self, folder):
        if self.line() != self.end[2:]:
            raise Problem("Expected a multipart form.")
        seen, options = set(), DEFAULTS.copy()
        while True:
            h = Message()
            for _ in range(12):
                line = self.line()
                if not line:
                    break
                k, sep, v = line.partition(b":")
                if not sep:
                    raise Problem("Invalid form header.")
                h[k.decode("ascii")] = v.strip().decode("latin-1")
            else:
                raise Problem("Too many form headers.")
            field = h.get_param("name", header="content-disposition")
            if not isinstance(field,str) or field in seen or field not in {*FIELDS, *DEFAULTS}:
                raise Problem("Unexpected or duplicated form field.")
            seen.add(field)
            if field in FIELDS:
                with (folder/field).open("xb") as f:
                    for part in self.body():
                        f.write(part)
                    if not f.tell():
                        raise Problem("Each of the three 10x files must contain data.")
            else:
                value = b""
                for part in self.body():
                    value += part
                    if len(value)>32:
                        raise Problem("Invalid numeric option.")
                options[field] = value.decode("ascii").strip()
            while len(self.buf)<2:
                self.fill()
            ending,self.buf = self.buf[:2],self.buf[2:]
            if ending == b"--":
                if self.remaining>2:
                    raise Problem("Unexpected trailing form data.")
                if self.remaining:
                    self.fill()
                if self.buf not in (b"\r\n", b""):
                    raise Problem("Unexpected trailing form data.")
                break
            if ending != b"\r\n":
                raise Problem("Invalid multipart boundary.")
        if not seen.issuperset(FIELDS):
            raise Problem("Choose the matrix, barcodes and features files.")
        try:
            lo, hi = int(options["minGenes"]), int(options["maxGenes"])
            mt, res = float(options["mt"]), float(options["resolution"])
        except ValueError:
            raise Problem("QC parameters must be numeric.")
        if not (1<=lo<=hi<=100000 and 0<=mt<=100 and 0.05<=res<=3):
            raise Problem("Use 1–100,000 genes with min ≤ max, mitochondrial RNA 0–100%, and resolution 0.05–3.")
        if options["includeTags"] not in ("0","1"):
            raise Problem("includeTags must be 0 or 1.")
        return list(map(str, (lo,hi,mt,res,options["includeTags"])))


def prepare(job):
    """Check matrix sizes before R allocates a sparse matrix. Bound expansion of gzip streams."""
    folder = job.folder
    for key in ("matrix","features","barcodes"):
        raw = folder/key
        target = folder/("data."+FIELDS[key]+".gz")
        with raw.open("rb") as f:
            compressed = f.read(2) == b"\x1f\x8b"
        with (gzip.open(raw,"rb") if compressed else raw.open("rb")) as src:
            if key == "matrix":
                if src.readline(512).lower().split() != [b"%%matrixmarket",b"matrix",b"coordinate",b"integer",b"general"]:
                    raise Problem("Choose a 10x Matrix Market coordinate integer matrix (.mtx or .mtx.gz).")
                for _ in range(64):
                    line = src.readline(4096)
                    if not line.startswith(b"%"):
                        break
                if not re.fullmatch(rb"\d{1,9}\s+\d{1,9}\s+\d{1,9}\s*", line) or not line.endswith(b"\n"):
                    raise Problem("Invalid Matrix Market dimensions.")
                rows, cols, nnz = map(int,line.split())
                if not (31<=rows<=100000 and 50<=cols<=4000000 and 50<=nnz<=50000000):
                    raise Problem("Use 31–100,000 features, 50–4 million barcodes and at most 50 million nonzero entries.")
                expected, max_size = nnz, 1600*1024**2
            elif key=="features":
                expected, max_size = rows, 32*1024**2
            else:
                expected, max_size = cols, 170*1024**2
            size = n = 0
            tail = b""
            while True:
                if job.cancelled.is_set():
                    raise Problem("Cancelled.")
                part = src.read(CHUNK)
                if not part:
                    break
                size += len(part)
                if size>max_size or b"\x00" in part:
                    raise Problem("Invalid or oversized decompressed "+key+" file.")
                n += part.count(b"\n")
                if n>expected:
                    raise Problem("The "+key+" file has too many rows for this matrix.")
                if key=="features":
                    lines = (tail+part).split(b"\n")
                    tail = lines.pop()
                    for record in lines:
                        check_feature(record)
                else:
                    tail = part[-1:] if not part.endswith(b"\n") else b""
                if len(tail)>4096:
                    raise Problem("Invalid features table.")
            if tail and key=="features":
                check_feature(tail)
            if n+bool(tail)!=expected:
                raise Problem("The "+key+" row count does not match the matrix. Use files from the same sample.")
        if compressed:
            raw.rename(target)
        else:
            with raw.open("rb") as src, gzip.open(target,"wb",compresslevel=1) as out:
                shutil.copyfileobj(src,out,CHUNK)
            raw.unlink()
    return [str(nnz),str(rows)]


def check_feature(record):
    parts = record.rstrip(b"\r").split(b"\t")
    if not (2<=len(parts)<=3 and parts[1] and len(record)<=4096):
        raise Problem("Use features.tsv with a gene ID and human gene symbol in columns one and two.")
    if len(parts)==3 and not parts[2]:
        raise Problem("Provide feature types in column three, or a two-column RNA-only features file.")


class Job:
    def __init__(self, folder):
        self.folder = folder
        self.id = secrets.token_hex(16)
        self.touched = time.monotonic()
        self.state = "running"
        self.msg = "Checking 10x files"
        self.cancelled = threading.Event()

    def status(self):
        state, msg, pc = self.state, self.msg, 3
        if state == "running":
            try:
                val, msg = (self.folder/"progress").read_text().strip().split("\t",1)
                pc = int(val)
            except (OSError,ValueError):
                pass
        result = {"id":self.id, "state":state, "message":msg, "progress":100 if state=="ready" else pc}
        if state=="error":
            result["error"] = msg
        return result

    def run(self, options):
        proc = None
        try:
            params = prepare(self)
            if self.cancelled.is_set():
                return
            env = dict(os.environ, R_MAX_VSIZE="6Gb", TMPDIR=str(self.folder), OMP_NUM_THREADS="1",
                       OPENBLAS_NUM_THREADS="1", VECLIB_MAXIMUM_THREADS="1")
            proc = subprocess.Popen([R,"--vanilla",str(SCRIPT),*options,*params],
                                    cwd=str(self.folder),env=env,stdin=subprocess.DEVNULL,
                                    stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            deadline = time.monotonic()+900
            while proc.poll() is None:
                if self.cancelled.wait(.4) or STOP.is_set():
                    raise Problem("Cancelled.")
                if time.monotonic()>deadline:
                    raise Problem("Time limit reached. Try a smaller sample.")
            if proc.returncode or not (self.folder/"out/expression/index.json").is_file():
                err = self.folder/"error"
                if err.is_file():
                    raise Problem(err.read_text()[:300].strip())
                step = self.status()["message"].lower()
                raise Problem("Seurat stopped while "+step+". Check the sample, available memory and R packages.")
            self.msg, self.state = "Analysis ready", "ready"
        except Problem as e:
            self.msg, self.state = str(e), "error"
        except (gzip.BadGzipFile,EOFError,zlib.error):
            self.msg, self.state = "Damaged gzip input. Check all three files and try again.", "error"
        except Exception:
            self.msg, self.state = "Import failed. Check disk space, R installation and input files.", "error"
        finally:
            if proc and proc.poll() is None:
                proc.kill()
                proc.wait()
            self.touched = time.monotonic()
            try:
                for item in self.folder.iterdir():
                    if item.name=="out" and self.state=="ready" and not self.cancelled.is_set():
                        continue
                    if item.is_dir():
                        shutil.rmtree(item,ignore_errors=True)
                    else:
                        item.unlink(missing_ok=True)
            except OSError:
                pass
            if self.cancelled.is_set():
                shutil.rmtree(self.folder,ignore_errors=True)
            WORKER.release()


def retire(job):
    job.cancelled.set()
    TABLE.pop(job.id,None)
    if job.state!="running":
        shutil.rmtree(job.folder,ignore_errors=True)


def cleanup(new=False):
    with MUTEX:
        jobs = sorted((j for j in TABLE.values() if j.state!="running"),key=lambda j:j.touched,reverse=True)
        for i,job in enumerate(jobs):
            if time.monotonic()-job.touched>TTL or (new and i>=2):
                retire(job)


def available():
    return bool(R and SCRIPT.is_file())


class Handler(BaseHTTPRequestHandler):
    server_version = "LocalViewer"
    sys_version = ""
    timeout = 45

    def log_message(self,*args):
        pass  # Never log job identifiers, requests or filenames.

    def send_file(self,root,relative):
        try:
            if "\0" in relative or "\\" in relative or any(p.startswith(".") for p in relative.split("/")):
                raise ValueError()
            path = (root/relative).resolve(strict=True)
            path.relative_to(root)
            if not path.is_file():
                raise ValueError()
            f = path.open("rb")
        except (ValueError,OSError,RuntimeError):
            return self.reply(404,{"error":"File not found."})
        with f:
            mime = {".mjs":"text/javascript", ".js":"text/javascript", ".gz":"application/gzip",
                    ".wasm":"application/wasm",".csv":"text/csv"}.get(path.suffix.lower()) or mimetypes.guess_type(str(path))[0]
            self.headers_for(200,mime or "application/octet-stream",os.fstat(f.fileno()).st_size)
            if self.command!="HEAD":
                shutil.copyfileobj(f,self.wfile,CHUNK)

    def headers_for(self,code,mime,count):
        self.send_response(code)
        self.send_header("Content-Type",mime)
        self.send_header("Content-Length",str(count))
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Cross-Origin-Resource-Policy","same-origin")
        self.send_header("X-Frame-Options","DENY")
        self.send_header("Referrer-Policy","no-referrer")
        self.end_headers()

    def reply(self,code,obj):
        data = json.dumps(obj).encode("utf8")
        self.headers_for(code,"application/json; charset=utf-8",len(data))
        if self.command!="HEAD":
            self.wfile.write(data)

    def valid(self):
        host = self.headers.get("Host","")
        origin = self.headers.get("Origin")
        p = self.server.server_port
        # A user can follow a link to the public home page from another app.
        # All analysis and job routes still require same-site requests.
        landing = self.path=="/" and self.command=="GET" and self.headers.get("Sec-Fetch-Mode")=="navigate"
        if (host not in (f"localhost:{p}",f"127.0.0.1:{p}")
            or len(self.headers.get_all("Host",[]))!=1 or len(self.headers.get_all("Origin",[]))>1
            or ((origin is not None or self.command in ("POST","DELETE")) and origin!="http://"+host)
            or (not landing and self.headers.get("Sec-Fetch-Site","same-origin") not in ("same-origin","none"))):
            self.reply(403,{"error":"Use the local app from this server."})
            return False
        return True

    def do_GET(self):
        if not self.valid():
            return
        path = unquote(self.path.split("?",1)[0])
        if path=="/api/tenx" and self.command!="DELETE":
            return self.reply(200,{"available":available(),"busy":WORKER.locked(),"maxBytes":LIMIT})
        if path.startswith("/api/") or self.command=="DELETE":
            match = re.fullmatch(r"/api/jobs/([a-f0-9]{32})(?:/(status|cells\.csv|expression/(?:index\.json|[0-9]{3}\.f32\.gz)))?",path)
            if match:
                token, name = match.groups()
                with MUTEX:
                    job = TABLE.get(token)
                    if job:
                        job.touched = time.monotonic()
                        if self.command=="DELETE" and not name:
                            retire(job)
                            return self.reply(200,{"deleted":True})
                if job and self.command!="DELETE":
                    if name=="status":
                        return self.reply(200,job.status())
                    if name and job.state=="ready":
                        return self.send_file(job.folder/"out",name)
            return self.reply(404,{"error":"Job unavailable or expired. Import the files again."})
        self.send_file(SITE,"index.html" if path=="/" else path.lstrip("/"))

    do_HEAD = do_GET
    do_DELETE = do_GET

    def do_POST(self):
        if not self.valid():
            return
        if self.path!="/api/tenx":
            return self.reply(404,{"error":"Unknown endpoint."})
        if not available():
            return self.reply(503,{"error":"Rscript or the import script is unavailable."})
        length = self.headers.get("Content-Length","")
        if not re.fullmatch(r"[0-9]{1,12}",length) or self.headers.get("Transfer-Encoding") or len(self.headers.get_all("Content-Length",[]))!=1:
            return self.reply(411,{"error":"A fixed upload size is required."})
        if not 0<int(length)<=LIMIT:
            return self.reply(413,{"error":"Keep the combined upload under 512 MiB."})
        boundary = self.headers.get_boundary()
        if self.headers.get_content_type()!="multipart/form-data" or not boundary or not re.fullmatch(r"[A-Za-z0-9_'()+,./:=?-]{1,70}",boundary):
            return self.reply(400,{"error":"Submit the three files as multipart form data."})
        if not WORKER.acquire(blocking=False):
            return self.reply(409,{"error":"One sample is already processing. Wait for it to finish."})
        folder = None
        started = False
        try:
            if shutil.disk_usage(TMP).free < 4*1024**3:
                raise Problem("At least 4 GiB of free disk space is needed to process 10x files.")
            folder = Path(tempfile.mkdtemp(dir=TMP)).resolve()
            opts = FormReader(self.rfile,int(length),boundary.encode("ascii")).read(folder)
            cleanup(new=True)
            job = Job(folder)
            with MUTEX:
                TABLE[job.id] = job
            thread = threading.Thread(target=job.run,args=(opts,),daemon=False)
            thread.start()
            started = True
            self.reply(202,job.status())
        except Problem as exc:
            self.reply(400,{"error":str(exc)})
        except (ValueError,UnicodeError,OSError):
            if not started:
                self.reply(400,{"error":"Invalid or interrupted file upload."})
        finally:
            if not started:
                if folder:
                    shutil.rmtree(folder,ignore_errors=True)
                WORKER.release()


def janitor():
    while not STOP.wait(60):
        cleanup()


if __name__=="__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("port",nargs="?",type=int,default=8765)
    parser.add_argument("--port",dest="override",type=int)
    opts = parser.parse_args()
    port = opts.override if opts.override is not None else opts.port
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    with tempfile.TemporaryDirectory(prefix="seurat-local-") as TMP:
        with ThreadingHTTPServer(("127.0.0.1",port),Handler) as server:
            threading.Thread(target=janitor,daemon=True).start()
            print(f"http://127.0.0.1:{server.server_port}/",flush=True)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
            finally:
                STOP.set()
                with MUTEX:
                    for j in TABLE.values():
                        j.cancelled.set()
                if WORKER.acquire(timeout=8):
                    WORKER.release()
