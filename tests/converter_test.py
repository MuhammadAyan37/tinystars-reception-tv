"""End-to-end test of tools/convert_clips.py with made-up videos and a pretend feed.

Makes four test videos with ffmpeg (4K short, 4K long, portrait, small 1080p), serves them
from a small local web server that speaks the feed's converter protocol (old and new),
runs the converter against it, and checks every clip and still that comes back.

    python3 tests/converter_test.py        (needs ffmpeg and ffprobe)
"""
import base64, http.server, json, os, pathlib, subprocess, sys, tempfile, threading, urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent
TOKEN = "test-token"
CHUNK = 1024 * 1024   # small pieces, so even the test videos arrive in several
fails = 0


def check(name, ok, extra=""):
    global fails
    print(("ok   " if ok else "FAIL ") + name + (("  " + extra) if extra else ""))
    if not ok:
        fails += 1


def make(path, size, seconds, source="testsrc2"):
    """A moving test picture with a running clock in the corner, so different moments look different."""
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"{source}=size={size}:rate=30:duration={seconds}",
                    "-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}",
                    "-c:v", "libx264", "-preset", "ultrafast", "-crf", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(path)], check=True)


def info(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,pix_fmt:format=duration",
                          "-of", "json", str(path)], capture_output=True, text=True).stdout
    j = json.loads(out)
    v = [s for s in j["streams"] if s["codec_type"] == "video"][0]
    return {"codec": v["codec_name"], "w": v["width"], "h": v["height"], "pix": v.get("pix_fmt"), "secs": float(j["format"].get("duration") or 0),
            "audio": any(s["codec_type"] == "audio" for s in j["streams"])}


class Feed(http.server.BaseHTTPRequestHandler):
    videos, saved, order, new, requests = {}, {}, [], True, []
    late, asked = None, 0   # a video that "finishes uploading" on the third look at the list

    def log_message(self, *a):
        pass

    def answer(self, text):
        body = text.encode()
        self.send_response(200); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)

    def do_GET(self):
        q = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).items()}
        Feed.requests.append(q)
        if q.get("token") != TOKEN:
            return self.answer(json.dumps({"error": "not allowed"}))
        if "todo" in q:
            Feed.asked += 1
            if Feed.late and Feed.asked >= 3:
                Feed.videos.update(Feed.late); Feed.late = None
            items = [dict(id=k, name=v["name"], size=os.path.getsize(v["path"]), secs=v["secs"], clips=v["clips"], stills=v["stills"]) for k, v in Feed.videos.items()]
            if Feed.new:
                return self.answer(json.dumps({"v": 2, "chunk": CHUNK, "maxClips": 3, "maxStills": 2, "maxClipBytes": 12 * 1048576, "todo": items, "remaining": len(items)}))
            return self.answer(json.dumps({"todo": [{"id": i["id"], "name": i["name"]} for i in items], "remaining": len(items)}))
        v = Feed.videos.get(q.get("src"))
        if not v:
            return self.answer(json.dumps({"error": "not a clip to convert"}))
        data = open(v["path"], "rb").read()
        if "from" in q:
            a = int(q["from"]); data = data[a:a + CHUNK]
        elif Feed.new:
            return self.answer(json.dumps({"error": "too large for one piece"}))
        self.answer(base64.b64encode(data).decode())

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if body.get("token") != TOKEN:
            return self.answer(json.dumps({"error": "not allowed"}))
        still, n = body.get("kind") == "still", int(body.get("n", 1))
        name = "tv_" + body["src"] + (f"~f{n}.jpg" if still else f"~{n}.mp4" if n > 1 else ".mp4")
        Feed.saved[name] = base64.b64decode(body["data"]); Feed.order.append(name)
        self.answer(json.dumps({"ok": True, "id": name}))


def run_converter(port, extra_env=None, args=()):
    env = dict(os.environ, FEED_URL=f"http://127.0.0.1:{port}/exec", FEED_TOKEN=TOKEN, PYTHONUNBUFFERED="1")
    env.update(extra_env or {})
    r = subprocess.run([sys.executable, str(ROOT / "tools" / "convert_clips.py"), *args], env=env, capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr


def quick_look(port, tmp, extra_env=None):
    """The workflow's first step (--check): what it tells GitHub."""
    out = tmp / "github_output"; out.write_text("")
    code, log = run_converter(port, dict(extra_env or {}, GITHUB_OUTPUT=str(out)), ("--check",))
    return code, out.read_text().strip(), log


def main():
    with tempfile.TemporaryDirectory() as tmp:
        tmp = pathlib.Path(tmp)
        print("making test videos…")
        make(tmp / "short4k.mp4", "3840x2160", 6)                 # like a short iPhone clip
        make(tmp / "long4k.mp4", "3840x2160", 45)                 # a long one: three clips, two stills
        make(tmp / "portrait.mp4", "1080x1920", 20)               # held upright: two clips
        make(tmp / "small.mp4", "1920x1080", 5)                   # already plays on the TV: stills only
        (tmp / "broken.mov").write_bytes(b"this is not a video" * 5000)
        Feed.videos = {
            "short4k": dict(path=tmp / "short4k.mp4", name="IMG_0001.MOV", secs=6, clips=1, stills=1),
            "long4k": dict(path=tmp / "long4k.mp4", name="IMG_0002.MOV", secs=45, clips=1, stills=1),
            "portrait": dict(path=tmp / "portrait.mp4", name="IMG_0003.MOV", secs=20, clips=1, stills=0),
            "small": dict(path=tmp / "small.mp4", name="IMG_0004.MOV", secs=5, clips=0, stills=1),
            "broken": dict(path=tmp / "broken.mov", name="IMG_0005.MOV", secs=9, clips=1, stills=1),
        }
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Feed)
        port = srv.server_address[1]
        threading.Thread(target=srv.serve_forever, daemon=True).start()

        # ---- the quick first look: run the workers only when something is waiting
        code, said, log = quick_look(port, tmp)
        check("quick look: videos waiting -> work=yes", code == 0 and said == "work=yes" and "5 video(s) waiting" in log, said)
        keep_videos, Feed.videos = Feed.videos, {}
        code, said, log = quick_look(port, tmp)
        check("quick look: nothing waiting -> work=no, so the daytime checks cost almost nothing", code == 0 and said == "work=no", said)
        Feed.videos = keep_videos
        code, said, log = quick_look(port, tmp, {"FEED_TOKEN": "wrong"})
        check("quick look: if the feed can't be asked, look properly to be safe", code == 0 and said == "work=yes", said)
        Feed.requests.clear()

        # ---- the new feed
        code, log = run_converter(port)
        print(log.strip())
        s = Feed.saved
        out = tmp / "out"; out.mkdir()
        for name, data in s.items():
            (out / name).write_bytes(data)
        check("converter finishes without crashing", code == 0)
        check("big videos were fetched in pieces", sum(1 for q in Feed.requests if q.get("src") == "long4k") > 3,
              f"{sum(1 for q in Feed.requests if q.get('src') == 'long4k')} pieces for the long video")
        check("short 4K video: one clip and one still", {n for n in s if n.startswith("tv_short4k")} == {"tv_short4k.mp4", "tv_short4k~f1.jpg"})
        check("45 s video: three clips and two stills", {n for n in s if n.startswith("tv_long4k")} ==
              {"tv_long4k.mp4", "tv_long4k~2.mp4", "tv_long4k~3.mp4", "tv_long4k~f1.jpg", "tv_long4k~f2.jpg"})
        check("20 s upright video: two clips, no stills asked for", {n for n in s if n.startswith("tv_portrait")} == {"tv_portrait.mp4", "tv_portrait~2.mp4"})
        check("video that already plays: stills only", {n for n in s if n.startswith("tv_small")} == {"tv_small~f1.jpg"})
        check("a broken file is skipped and the rest carry on", not any(n.startswith("tv_broken") for n in s) and "IMG_0005.MOV: skipped" in log)
        check("number 1 is always sent last", Feed.order.index("tv_long4k.mp4") > Feed.order.index("tv_long4k~3.mp4") and
              Feed.order.index("tv_long4k~f1.jpg") > Feed.order.index("tv_long4k~f2.jpg"))
        clips = {n: info(out / n) for n in s if n.endswith(".mp4")}
        check("every clip is 720p H.264, at most 8 s, without sound", all(c["codec"] == "h264" and min(c["w"], c["h"]) == 720 and c["pix"] == "yuv420p"
              and 2 < c["secs"] <= SECONDS_MAX and not c["audio"] for c in clips.values()), str({n: (c["w"], c["h"], round(c["secs"], 1)) for n, c in clips.items()}))
        check("upright video stays upright", clips["tv_portrait.mp4"]["h"] > clips["tv_portrait.mp4"]["w"])
        check("clips are light enough for the TV", all(len(s[n]) < 12 * 1048576 for n in clips), str({n: len(s[n]) // 1024 for n in clips}) + " KB")
        stills = {n: info(out / n) for n in s if n.endswith(".jpg")}
        check("every still is a JPEG, 1920 on the long side", all(st["codec"] == "mjpeg" and max(st["w"], st["h"]) == 1920 and s[n][:3] == b"\xff\xd8\xff" for n, st in stills.items()),
              str({n: (st["w"], st["h"], len(s[n]) // 1024) for n, st in stills.items()}))
        check("the long video's clips come from different moments", len({s["tv_long4k.mp4"][-4000:], s["tv_long4k~2.mp4"][-4000:], s["tv_long4k~3.mp4"][-4000:]}) == 3)
        for n in ("tv_long4k~f1.jpg", "tv_long4k~f2.jpg", "tv_long4k~2.mp4", "tv_portrait.mp4"):
            keep = pathlib.Path(os.environ.get("KEEP_DIR", "")) if os.environ.get("KEEP_DIR") else None
            if keep:
                keep.mkdir(exist_ok=True); (keep / n).write_bytes(s[n])

        # ---- the first version of the feed (whole videos, one clip each, no stills)
        Feed.new, Feed.saved, Feed.order, Feed.requests = False, {}, [], []
        code, log = run_converter(port)
        check("with the old feed: one clip per video, no stills, no pieces", code == 0 and
              set(Feed.saved) == {"tv_short4k.mp4", "tv_long4k.mp4", "tv_portrait.mp4", "tv_small.mp4"} and not any("from" in q for q in Feed.requests), str(sorted(Feed.saved)))

        # ---- out of time: stops cleanly and leaves the rest for the next run
        Feed.new, Feed.saved, Feed.order = True, {}, []
        code, log = run_converter(port, {"BUDGET_MIN": "0"})
        check("stops when the time for one run is used up", code == 0 and "Out of time" in log and len({n.split("~")[0].split(".")[0] for n in Feed.saved}) <= 1)

        # ---- three workers side by side: each takes its own share, nothing is done twice
        everything = dict(Feed.videos)
        Feed.videos = {k: everything[k] for k in ("short4k", "portrait", "small", "broken")}
        shares = []
        for k in range(3):
            Feed.saved, Feed.order = {}, []
            code, log = run_converter(port, {"SHARD": f"{k}/3"})
            shares.append({n.split("~")[0].split(".")[0][3:] for n in Feed.saved} | ({"broken"} if "IMG_0005.MOV: skipped" in log else set()))
        check("workers split the videos between them with none done twice",
              all(not (shares[a] & shares[b]) for a in range(3) for b in range(a + 1, 3)) and set().union(*shares) == set(Feed.videos), str(shares))

        # ---- a video that is still uploading when the run starts is done once it arrives
        Feed.videos, Feed.late, Feed.asked, Feed.saved, Feed.order = {"short4k": everything["short4k"]}, {"small": everything["small"]}, 0, {}, []
        code, log = run_converter(port, {"IDLE_WAIT_MIN": "0.1"})
        check("a video uploaded during the run is picked up", code == 0 and "tv_small~f1.jpg" in Feed.saved and "tv_short4k.mp4" in Feed.saved, log.strip().splitlines()[-1])
        Feed.videos = everything

        # ---- wrong password
        env_log = run_converter(port, {"FEED_TOKEN": "wrong"})
        check("wrong password: stops with a clear message", env_log[0] == 1 and "not allowed" in env_log[1])
        srv.shutdown()
    print("\nall passed" if not fails else f"\n{fails} failed")
    sys.exit(1 if fails else 0)


SECONDS_MAX = 8.1

if __name__ == "__main__":
    main()
