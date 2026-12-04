#!/usr/bin/env python3
"""Make TV-sized clips and still photos from the videos in the Tiny Stars Drive folder.

The reception TV's Fire TV Stick can't play iPhone 4K video, or long heavy videos,
smoothly. This script asks the Apps Script feed (feed/Code.gs) which videos are
waiting, fetches each one (big videos arrive in pieces), and with ffmpeg:

  - cuts short 720p H.264 clips, up to 8 seconds each and without sound: one from a
    short video, two or three from different moments of a long one;
  - saves one or two sharp still photos from each new video.

It sends them back to the feed, which keeps them in the Drive subfolder
"TV clips (made automatically)". The TV starts using them within about 20 minutes.
When it has finished its list it asks again, so videos uploaded while it runs are done too.
Several copies can run side by side (SHARD="0/3", "1/3", "2/3"); each takes its own share.

Runs every night from .github/workflows/tv-clips.yml. Needs two settings:
  FEED_URL    the feed's web app address (the same one as in index.html)
  FEED_TOKEN  the converter password (run setupConverter() in the Apps Script)
"""
import base64
import glob
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor

URL = os.environ.get("FEED_URL", "").strip()
TOKEN = os.environ.get("FEED_TOKEN", "").strip()
MAX_PER_RUN = int(os.environ.get("MAX_PER_RUN", "50"))
BUDGET_MIN = float(os.environ.get("BUDGET_MIN", "70"))   # stop starting new videos after this long; the rest wait for the next run
SECONDS = 8        # the TV shows up to 4 seconds of each clip
SHORT_SIDE = 720   # clips
STILL_SIDE = 1920  # still photos (long side)
PIECES_AT_ONCE = int(os.environ.get("PIECES_AT_ONCE", "4"))   # pieces of a big video fetched together
SHARD = os.environ.get("SHARD", "0/1")                  # "k/N": worker k of N running side by side, each with its own share
IDLE_WAIT_MIN = float(os.environ.get("IDLE_WAIT_MIN", "0"))   # when nothing is left, keep looking this long for videos still uploading


def call(params=None, body=None, timeout=300, tries=3):
    """GET with query parameters, or POST a JSON body. Returns the response text."""
    url = URL + ("?" + urllib.parse.urlencode(params) if params else "")
    data = json.dumps(body).encode() if body is not None else None
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"} if data else {})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode()
        except Exception:
            if attempt == tries - 1:
                raise
            time.sleep(5 * (attempt + 1))


def download(clip, path, chunk):
    """Fetch a video from the feed. With a piece size it comes piece by piece, so size doesn't matter."""
    if not chunk:   # the first version of the feed: the whole video in one answer
        data = call({"src": clip["id"], "token": TOKEN}, timeout=600).strip()
        if data.startswith("{"):
            raise RuntimeError(json.loads(data).get("error", "download failed"))
        with open(path, "wb") as f:
            f.write(base64.b64decode(data))
        return
    size = clip["size"]

    def piece(start):
        # each piece is a separate feed call, so a few can come at once (each takes 10-40 s)
        data = call({"src": clip["id"], "token": TOKEN, "from": start}, timeout=600).strip()
        if data.startswith("{"):
            raise RuntimeError(json.loads(data).get("error", "download failed"))
        raw = base64.b64decode(data)
        if len(raw) != min(chunk, size - start):
            raise RuntimeError(f"piece at {start} has {len(raw)} bytes")
        return start, raw

    with open(path, "wb") as f:
        f.truncate(size)
        with ThreadPoolExecutor(max_workers=PIECES_AT_ONCE) as pool:
            for start, raw in pool.map(piece, range(0, size, chunk)):
                f.seek(start)
                f.write(raw)
    if os.path.getsize(path) != size:
        raise RuntimeError(f"only {os.path.getsize(path)} of {size} bytes arrived")


def probe(path):
    """(seconds, is_hdr). iPhone HDR video (HLG / Dolby Vision) needs tone-mapping, or it looks washed out."""
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                          "stream=color_transfer:format=duration", "-of", "json", path], capture_output=True, text=True).stdout
    try:
        info = json.loads(out)
        seconds = float(info.get("format", {}).get("duration") or 0)
        transfer = (info.get("streams") or [{}])[0].get("color_transfer", "")
    except (ValueError, IndexError):
        seconds, transfer = 0.0, ""
    return seconds, transfer in ("arib-std-b67", "smpte2084")


def clip_starts(seconds, most):
    """Where each short clip starts: the opening, and for long videos one or two later moments."""
    last = max(0.0, seconds - SECONDS)
    if seconds < 16 or most < 2:
        return [0.0]
    if seconds < 40 or most < 3:
        return [0.0, min(last, seconds * 0.55)]
    return [0.0, seconds * 0.4, min(last, seconds * 0.75)]


def still_times(seconds, most):
    """Moments to take still photos from: one from a short video, two from a longer one."""
    if seconds < 10 or most < 2:
        return [seconds * 0.4]
    return [seconds * 0.25, seconds * 0.7]


TONEMAP = "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,"


def cut(src, dst, start, hdr, max_bytes):
    """One short 720p clip starting at `start` seconds."""
    scale = f"scale='if(gt(iw,ih),-2,{SHORT_SIDE})':'if(gt(iw,ih),{SHORT_SIDE},-2)'"
    plain = f"{scale},fps=30,format=yuv420p"
    # tone-map after shrinking to 720p: about 5x faster than at 4K, and the picture looks the same on the TV
    mapped = f"fps=30,{scale}," + TONEMAP + "format=yuv420p"
    for chain in ([mapped, plain] if hdr else [plain]):   # plain conversion if tone-mapping isn't available
        for crf in ("23", "28"):                                     # a busy scene that comes out too heavy is squeezed harder
            cmd = ["ffmpeg", "-v", "error", "-y", "-ss", f"{start:.2f}", "-i", src, "-t", str(SECONDS), "-vf", chain, "-an",
                   "-c:v", "libx264", "-profile:v", "main", "-preset", "medium", "-crf", crf,
                   "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
                   "-movflags", "+faststart", dst]
            if subprocess.run(cmd).returncode != 0 or not os.path.exists(dst) or os.path.getsize(dst) <= 10000:
                break                                                # this chain doesn't work here: try the next one
            if os.path.getsize(dst) <= max_bytes:
                return True
    return False


def still(src, dst, at, hdr, tmp):
    """One still photo near `at` seconds: the sharpest of a few frames around that moment."""
    scale = f"scale='if(gt(iw,ih),min({STILL_SIDE},iw),-2)':'if(gt(iw,ih),-2,min({STILL_SIDE},ih))'"
    plain = f"fps=5,{scale},format=yuvj420p"
    mapped = "fps=5," + TONEMAP + f"{scale},format=yuvj420p"   # only the 6 frames used are tone-mapped, at full size
    for old in glob.glob(os.path.join(tmp, "frame_*.jpg")):
        os.remove(old)
    for chain in ([mapped, plain] if hdr else [plain]):
        cmd = ["ffmpeg", "-v", "error", "-y", "-ss", f"{max(0.0, at - 0.6):.2f}", "-i", src, "-t", "1.2", "-vf", chain,
               "-q:v", "2", os.path.join(tmp, "frame_%02d.jpg")]
        frames = glob.glob(os.path.join(tmp, "frame_*.jpg")) if subprocess.run(cmd).returncode == 0 else []
        if frames:
            # a sharp frame has more detail, and more detail makes a bigger JPEG: keep the biggest
            best = max(frames, key=os.path.getsize)
            if os.path.getsize(best) >= 20000:
                os.replace(best, dst)
                return True
    return False


def send(clip, kind, n, path):
    with open(path, "rb") as f:
        payload = base64.b64encode(f.read()).decode()
    saved = json.loads(call(body={"token": TOKEN, "src": clip["id"], "kind": kind, "n": n, "data": payload}))
    if not saved.get("ok"):
        raise RuntimeError(saved.get("error", "save failed"))


def ask():
    todo = json.loads(call({"todo": 1, "token": TOKEN}))
    if "error" in todo:
        raise PermissionError(todo["error"])
    return todo


def main():
    if not URL or not TOKEN:
        print("FEED_URL / FEED_TOKEN are not set; nothing to do.")
        return 0
    try:
        todo = ask()
    except PermissionError as e:
        print("Feed said:", e)
        return 1
    new_feed = todo.get("v", 1) >= 2
    chunk = todo.get("chunk", 0) if new_feed else 0
    max_clips = todo.get("maxClips", 1) if new_feed else 1
    max_stills = todo.get("maxStills", 0) if new_feed else 0
    max_bytes = todo.get("maxClipBytes", 12 * 1048576)
    part, parts = (int(x) for x in SHARD.split("/"))
    mine = lambda clip: zlib.crc32(clip["id"].encode()) % parts == part   # the same video always goes to the same worker
    print(f"{todo['remaining']} video(s) waiting" + (f"; this is worker {part + 1} of {parts}." if parts > 1 else "."))
    started, done, failed, made_clips, made_stills, n = time.time(), 0, 0, 0, 0, 0
    tried, idle_since = set(), None
    with tempfile.TemporaryDirectory() as tmp:
        while True:
            batch = [c for c in todo["todo"] if c["id"] not in tried and mine(c)]
            if not batch:
                # nothing left for this worker; videos may still be uploading, so look again for a while
                idle_since = idle_since or time.time()
                if not new_feed or time.time() - idle_since >= IDLE_WAIT_MIN * 60 or time.time() - started > BUDGET_MIN * 60:
                    break
                time.sleep(min(60, max(1, IDLE_WAIT_MIN * 30)))
                todo = ask()
                continue
            idle_since = None
            for clip in batch:
                if n >= MAX_PER_RUN or time.time() - started > BUDGET_MIN * 60:
                    print(f"Out of time for this run after {n} video(s); the rest wait for the next run.")
                    batch = None
                    break
                tried.add(clip["id"])
                n += 1
                src = os.path.join(tmp, "in.mov")
                want_clips = bool(clip.get("clips", 1)) if new_feed else True
                want_stills = bool(clip.get("stills")) and max_stills > 0
                try:
                    download(clip, src, chunk)
                    seconds, hdr = probe(src)
                    notes = []
                    if want_stills:
                        # number 1 is sent last: the feed takes "number 1 is there" to mean the video is finished
                        times = still_times(seconds, max_stills)
                        for k in range(len(times), 0, -1):
                            dst = os.path.join(tmp, f"still{k}.jpg")
                            if still(src, dst, times[k - 1], hdr, tmp):
                                send(clip, "still", k, dst)
                                made_stills += 1
                            elif k == 1:
                                raise RuntimeError("ffmpeg could not take a still photo")
                        notes.append(f"{len(times)} still(s)")
                    if want_clips:
                        starts = clip_starts(seconds, max_clips)
                        for k in range(len(starts), 0, -1):
                            dst = os.path.join(tmp, f"clip{k}.mp4")
                            if cut(src, dst, starts[k - 1], hdr, max_bytes):
                                if new_feed:
                                    send(clip, "clip", k, dst)
                                else:   # the first version of the feed takes one clip per video and no numbers
                                    with open(dst, "rb") as f:
                                        saved = json.loads(call(body={"token": TOKEN, "src": clip["id"], "data": base64.b64encode(f.read()).decode()}))
                                    if not saved.get("ok"):
                                        raise RuntimeError(saved.get("error", "save failed"))
                                made_clips += 1
                            elif k == 1:
                                raise RuntimeError("ffmpeg could not convert it")
                        notes.append(f"{len(starts)} clip(s)")
                    done += 1
                    print(f"[{n}] {clip['name']}: {os.path.getsize(src) // 1048576} MB, {seconds:.0f} s -> {', '.join(notes) or 'nothing needed'}")
                except Exception as e:  # one bad video shouldn't stop the rest
                    failed += 1
                    print(f"[{n}] {clip['name']}: skipped ({e})")
                finally:
                    if os.path.exists(src):
                        os.remove(src)
            if batch is None or not new_feed:   # out of time, or the first feed (one list per run)
                break
            todo = ask()   # anything new since (uploads still arriving)?
    left = todo["remaining"] - (0 if new_feed else done)
    print(f"Done: {done} video(s) finished ({made_clips} clips, {made_stills} stills), {failed} skipped; about {max(0, left)} still waiting (all workers).")
    return 0


def check():
    """The workflow's quick first look (--check): is anything waiting? Writes work=yes/no for GitHub,
    so the daytime checks finish in seconds when nothing new has been uploaded."""
    try:
        waiting = int(ask().get("remaining", 0)) if URL and TOKEN else 0
    except Exception as e:
        print(f"Could not ask the feed ({e}); looking properly to be safe.")
        waiting = 1
    print(f"{waiting} video(s) waiting.")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(f"work={'yes' if waiting else 'no'}\n")
    return 0


if __name__ == "__main__":
    sys.exit(check() if "--check" in sys.argv[1:] else main())
