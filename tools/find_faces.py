#!/usr/bin/env python3
"""Find where the faces are in the reception TV's photos, so the TV can crop each photo
around them and no face is cut off.

Asks the Apps Script feed (feed/Code.gs) for today's photos, looks at each one it hasn't
looked at yet with the YuNet face detector (tools/yunet.onnx, from the OpenCV model zoo,
MIT licence), and sends back the box around all the faces in it ("top, bottom, left, right"
in thousandths of the photo), or "none". Nothing is saved anywhere else: the photos are only
looked at in memory, and only the box goes back to the feed.

Runs every half hour in the daytime from .github/workflows/tv-faces.yml. Needs the same two
settings as the clip converter:
  FEED_URL    the feed's web app address (the same one as in index.html)
  FEED_TOKEN  the converter password (run setupConverter() in the Apps Script)
"""
import base64
import datetime
import json
import os
import sys
import time
import urllib.parse
import urllib.request

URL = os.environ.get("FEED_URL", "").strip()
TOKEN = os.environ.get("FEED_TOKEN", "").strip()
MODEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "yunet.onnx")
LOOK_SIDE = 960        # photos are looked at this big (long side): small faces in wide shots are still found
MIN_SCORE = 0.75       # how sure the detector must be that it's a face
MIN_SHARE = 0.4        # faces much smaller than the biggest one (a face on a poster, a pillow) are left out
SEND_EVERY = 15        # send what was found every this many photos


def call(params=None, body=None, timeout=120, tries=3):
    """GET with query parameters, or POST a JSON body. Returns the parsed JSON answer."""
    url = URL + ("?" + urllib.parse.urlencode(params) if params else "")
    data = json.dumps(body).encode() if body is not None else None
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"} if data else {})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read().decode())
        except Exception:
            if attempt == tries - 1:
                raise
            time.sleep(5 * (attempt + 1))


def focus_of(faces):
    """From the faces found ([(top, bottom, left, right, score)], shares of the photo), the box
    around the ones that count, in thousandths: [top, bottom, left, right], or [] for none."""
    sure = [f for f in faces if f[4] >= MIN_SCORE and f[1] > f[0] and f[3] > f[2]]
    if not sure:
        return []
    biggest = max(f[1] - f[0] for f in sure)
    keep = [f for f in sure if f[1] - f[0] >= MIN_SHARE * biggest]
    clamp = lambda v: max(0, min(1000, round(v * 1000)))
    return [clamp(min(f[0] for f in keep)), clamp(max(f[1] for f in keep)),
            clamp(min(f[2] for f in keep)), clamp(max(f[3] for f in keep))]


def faces_in(data):
    """The faces in a photo (its file's bytes): [(top, bottom, left, right, score)], shares of the photo."""
    import cv2
    import numpy as np
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return []
    h, w = img.shape[:2]
    s = min(1.0, LOOK_SIDE / max(h, w))
    if s < 1:
        img = cv2.resize(img, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)
    h, w = img.shape[:2]
    det = cv2.FaceDetectorYN.create(MODEL, "", (w, h), 0.6, 0.3, 5000)
    _, found = det.detect(img)
    if found is None:
        return []
    return [(f[1] / h, (f[1] + f[3]) / h, f[0] / w, (f[0] + f[2]) / w, float(f[14])) for f in found]


def today():
    """Today's date in Grande Prairie (no daylight saving there, always UTC-6)."""
    return (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=6)).date().isoformat()


def main():
    if not URL or not TOKEN:
        print("No FEED_URL / FEED_TOKEN set here, so there is nothing to do.")
        return 0
    day = call({"date": today()})
    ids = day.get("photos") or []
    focus = day.get("focus") or [None] * len(ids)
    todo = [i for i, f in zip(ids, focus) if f is None]
    print(f"{len(ids)} photos on the TV today, {len(todo)} not looked at yet.")
    found, sent = {}, 0

    def send():
        nonlocal found, sent
        if not found:
            return
        r = call(body={"action": "faces", "token": TOKEN, "faces": found})
        if r.get("error"):
            raise SystemExit("The feed said: " + r["error"])
        sent += r.get("saved", 0)
        found = {}

    for n, pid in enumerate(todo, 1):
        try:
            p = call({"photo": pid})
            if p.get("error"):
                print(f"  {pid[:6]}: {p['error']}")
                continue
            f = focus_of(faces_in(base64.b64decode(p["data"])))
        except Exception as e:   # one photo going wrong doesn't stop the others
            print(f"  {pid[:6]}: {e}")
            continue
        found[pid] = f
        print(f"  {n}/{len(todo)} {pid[:6]}: " + ("faces " + ",".join(map(str, f)) if f else "no faces"))
        if len(found) >= SEND_EVERY:
            send()
    send()
    print(f"Done: {sent} saved.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
