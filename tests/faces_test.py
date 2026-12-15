#!/usr/bin/env python3
"""Checks the face finder's rules (tools/find_faces.py) without the feed.
  python3 tests/faces_test.py"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import find_faces as ff

fails = 0


def check(name, ok, extra=""):
    global fails
    print(("ok   " if ok else "FAIL ") + name + (("  " + str(extra)) if extra else ""))
    fails += 0 if ok else 1


child = (0.40, 0.48, 0.42, 0.52, 0.93)
check("one child: the box around their face, in thousandths", ff.focus_of([child]) == [400, 480, 420, 520], ff.focus_of([child]))
check("no faces found: []", ff.focus_of([]) == [])
check("not sure enough it's a face: left out", ff.focus_of([(0.1, 0.2, 0.1, 0.2, 0.6)]) == [])
dad = (0.28, 0.33, 0.45, 0.55, 0.93)
check("a parent and a child: one box around both", ff.focus_of([child, dad]) == [280, 480, 420, 550], ff.focus_of([child, dad]))
poster = (0.05, 0.07, 0.9, 0.92, 0.9)   # a small face on a poster or a pillow
check("a much smaller face (a poster, a pillow) doesn't count", ff.focus_of([child, poster]) == [400, 480, 420, 520])
check("a box running off the photo is kept inside it", ff.focus_of([(-0.01, 0.1, 0.95, 1.02, 0.9)]) == [0, 100, 950, 1000])
check("today is Grande Prairie's date", len(ff.today()) == 10 and ff.today()[4] == "-")
ff.URL, ff.TOKEN = "", ""
check("without the feed settings it does nothing (and doesn't fail)", ff.main() == 0)
check("the face model is in the repo", os.path.getsize(ff.MODEL) > 100000)
try:
    import cv2  # noqa: F401
    import numpy as np
    blank = cv2.imencode(".jpg", np.full((400, 300, 3), 200, np.uint8))[1].tobytes()
    check("a photo with nobody in it: no faces", ff.faces_in(blank) == [])
except ImportError:
    print("skip a real photo (OpenCV not installed here)")

print("\n" + (f"{fails} failed" if fails else "all passed"))
sys.exit(1 if fails else 0)
