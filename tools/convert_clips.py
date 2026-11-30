#!/usr/bin/env python3
"""Make TV-sized copies of new 4K clips in the Tiny Stars Drive folder.

iPhone clips are 4K, which the reception TV's Fire TV Stick can't play smoothly.
This script asks the Apps Script feed (feed/Code.gs) which 4K clips don't have a
copy yet, shrinks each one to 720p H.264 (up to 8 seconds, no sound) with ffmpeg,
and sends the copy back. The feed saves it in the Drive subfolder
"TV clips (made automatically)", and the TV starts using it the next day.

Runs every night from .github/workflows/tv-clips.yml. Needs two settings:
  FEED_URL    the feed's web app address (the same one as in index.html)
  FEED_TOKEN  the converter password (run setupConverter() in the Apps Script)
"""
import base64
import json
import os
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request

URL = os.environ.get("FEED_URL", "").strip()
TOKEN = os.environ.get("FEED_TOKEN", "").strip()
MAX_PER_RUN = int(os.environ.get("MAX_PER_RUN", "50"))
SECONDS = 8      # the TV shows up to 4 seconds of each clip
SHORT_SIDE = 720


def call(params=None, body=None, timeout=300):
    """GET with query parameters, or POST a JSON body. Returns the response text."""
    url = URL + ("?" + urllib.parse.urlencode(params) if params else "")
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"} if data else {})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode()


def is_hdr(path):
    """iPhone HDR clips (HLG / Dolby Vision) need tone-mapping, or they look washed out."""
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                          "stream=color_transfer", "-of", "csv=p=0", path], capture_output=True, text=True).stdout
    return any(t in out for t in ("arib-std-b67", "smpte2084"))


def shrink(src, dst):
    scale = f"scale='if(gt(iw,ih),-2,{SHORT_SIDE})':'if(gt(iw,ih),{SHORT_SIDE},-2)'"
    sdr = f"{scale},fps=30,format=yuv420p"
    hdr = ("zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,"
           f"zscale=t=bt709:m=bt709:r=tv,{scale},fps=30,format=yuv420p")
    for chain in ([hdr, sdr] if is_hdr(src) else [sdr]):   # plain conversion if tone-mapping isn't available
        cmd = ["ffmpeg", "-v", "error", "-y", "-i", src, "-t", str(SECONDS), "-vf", chain, "-an",
               "-c:v", "libx264", "-profile:v", "main", "-preset", "medium", "-crf", "23",
               "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
               "-movflags", "+faststart", dst]
        if subprocess.run(cmd).returncode == 0 and os.path.exists(dst) and os.path.getsize(dst) > 10000:
            return True
    return False


def main():
    if not URL or not TOKEN:
        print("FEED_URL / FEED_TOKEN are not set; nothing to do.")
        return 0
    todo = json.loads(call({"todo": 1, "token": TOKEN}))
    if "error" in todo:
        print("Feed said:", todo["error"])
        return 1
    clips = todo["todo"][:MAX_PER_RUN]
    print(f"{todo['remaining']} clip(s) waiting; converting {len(clips)} now.")
    done = failed = 0
    with tempfile.TemporaryDirectory() as tmp:
        for n, clip in enumerate(clips, 1):
            src, dst = os.path.join(tmp, "in.mov"), os.path.join(tmp, "out.mp4")
            try:
                data = call({"src": clip["id"], "token": TOKEN}, timeout=600).strip()
                if data.startswith("{"):
                    raise RuntimeError(json.loads(data).get("error", "download failed"))
                with open(src, "wb") as f:
                    f.write(base64.b64decode(data))
                if not shrink(src, dst):
                    raise RuntimeError("ffmpeg could not convert it")
                with open(dst, "rb") as f:
                    payload = base64.b64encode(f.read()).decode()
                saved = json.loads(call(body={"token": TOKEN, "src": clip["id"], "data": payload}))
                if not saved.get("ok"):
                    raise RuntimeError(saved.get("error", "save failed"))
                done += 1
                print(f"[{n}/{len(clips)}] {clip['name']}: {os.path.getsize(src) // 1048576} MB -> {os.path.getsize(dst) // 1024} KB")
            except Exception as e:  # one bad clip shouldn't stop the rest
                failed += 1
                print(f"[{n}/{len(clips)}] {clip['name']}: skipped ({e})")
    print(f"Done: {done} converted, {failed} skipped, {todo['remaining'] - done} still waiting.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
