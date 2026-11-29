"""Synthesises a calm two-minute music bed (pad, arpeggio, soft bass) as public/audio/music.m4a.

A placeholder that needs no licence. Swap in a real track by pointing `music.src` in
src/config.ts to another file. Pure Python, no dependencies; ffmpeg adds the room reverb.
"""
import math
import os
import struct
import subprocess
import wave

SR = 44100
BPM = 96
EIGHTH = 60 / BPM / 2
BAR = 60 / BPM * 4
LENGTH = 121.0
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "audio")

def hz(midi: float) -> float:
    return 440 * 2 ** ((midi - 69) / 12)

# Two bars per chord: Fmaj7, Am7, Cmaj7, G6 (MIDI notes).
CHORDS = [
    (41, [53, 57, 60, 64]),
    (45, [57, 60, 64, 67]),
    (48, [55, 60, 64, 71]),
    (43, [55, 59, 62, 64]),
]
CHORD_LEN = BAR * 2
ARP = [0, 1, 2, 3, 2, 1, 2, 3]

n = int(LENGTH * SR)
left = [0.0] * n
right = [0.0] * n

def add(start: float, dur: float, fn, gain: float, pan: float = 0.0):
    i0 = max(0, int(start * SR))
    i1 = min(n, int((start + dur) * SR))
    gl, gr = gain * (1 - pan) / 2 * 2, gain * (1 + pan) / 2 * 2
    for i in range(i0, i1):
        v = fn(i / SR - start)
        left[i] += v * gl
        right[i] += v * gr

# Pad: soft detuned sines with slow swells, one chord every two bars.
t = 0.0
k = 0
while t < LENGTH:
    root, notes = CHORDS[k % len(CHORDS)]
    dur = CHORD_LEN + 1.2
    for j, m in enumerate(notes):
        f1, f2 = hz(m), hz(m) * 1.004
        def pad(x, f1=f1, f2=f2, dur=dur):
            env = min(1, x / 1.0) * min(1, max(0, (dur - x) / 1.2))
            return env * (math.sin(2 * math.pi * f1 * x) + math.sin(2 * math.pi * f2 * x) + 0.25 * math.sin(4 * math.pi * f1 * x)) / 2.25
        add(t, dur, pad, 0.055, pan=(j - 1.5) * 0.3)
    # Bass on beats 1 and 3.
    for beat in (0, 2, 4, 6):
        fb = hz(root)
        add(t + beat * 60 / BPM, 1.4, lambda x, fb=fb: math.exp(-x * 2.2) * min(1, x / 0.02) * math.sin(2 * math.pi * fb * x), 0.11)
    # Arpeggio from the fourth bar on, an octave up, eighth notes.
    if t >= BAR * 4 - 0.01:
        for step in range(int(CHORD_LEN / EIGHTH)):
            m = notes[ARP[step % len(ARP)]] + 12
            fa = hz(m)
            add(t + step * EIGHTH, 0.9, lambda x, fa=fa: math.exp(-x * 5) * min(1, x / 0.004) * (math.sin(2 * math.pi * fa * x) + 0.2 * math.sin(6 * math.pi * fa * x)), 0.05, pan=0.35 if step % 2 else -0.35)
    t += CHORD_LEN
    k += 1

# Fade in and out.
for i in range(n):
    x = i / SR
    g = min(1, x / 2.5) * min(1, max(0, (LENGTH - x) / 4))
    left[i] *= g
    right[i] *= g

os.makedirs(OUT, exist_ok=True)
raw = os.path.join(OUT, "music.raw.wav")
with wave.open(raw, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    peak = max(1e-9, max(max(abs(v) for v in left), max(abs(v) for v in right)))
    s = 0.9 / peak
    w.writeframes(b"".join(struct.pack("<hh", int(l * s * 32767), int(r * s * 32767)) for l, r in zip(left, right)))

subprocess.run([
    "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", raw,
    "-af", "aecho=0.8:0.6:70|140|230:0.22|0.14|0.08,lowpass=f=7000,loudnorm=I=-20:TP=-2",
    "-c:a", "aac", "-b:a", "160k", os.path.join(OUT, "music.m4a"),
], check=True)
os.remove(raw)
print("✓ public/audio/music.m4a")
