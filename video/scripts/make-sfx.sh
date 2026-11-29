#!/bin/sh
# Synthesises the small UI sounds used in the video (no external assets needed).
set -e
cd "$(dirname "$0")/../public/sfx"
F="ffmpeg -hide_banner -loglevel error -y"
tone() { # freq duration volume
  echo "sine=f=$1:d=$2,volume=$3,afade=t=in:d=0.004,afade=t=out:st=0:d=$2:curve=exp"
}
# Double tap on the glasses: two soft clicks.
$F -f lavfi -i "$(tone 1900 0.05 0.9)" -f lavfi -i "$(tone 1900 0.05 0.9)" -filter_complex "[1]adelay=140[b];[0][b]amix=inputs=2:normalize=0,apad=pad_dur=0.1" tap.wav
# Recording starts: rising two-note chime.
$F -f lavfi -i "$(tone 784 0.35 0.7)" -f lavfi -i "$(tone 1175 0.6 0.7)" -filter_complex "[1]adelay=110[b];[0][b]amix=inputs=2:normalize=0" rec.wav
# Recording stops: falling two notes.
$F -f lavfi -i "$(tone 1175 0.3 0.6)" -f lavfi -i "$(tone 784 0.5 0.6)" -filter_complex "[1]adelay=110[b];[0][b]amix=inputs=2:normalize=0" stop.wav
# Whoosh for files flying.
$F -f lavfi -i "anoisesrc=color=pink:d=0.9:a=0.5" -af "highpass=f=300,lowpass=f=3500,afade=t=in:d=0.35:curve=qsin,afade=t=out:st=0.4:d=0.5:curve=qsin,volume=1.6" whoosh.wav
# Step done tick.
$F -f lavfi -i "$(tone 1760 0.1 0.6)" tick.wav
# All done: three-note arpeggio.
$F -f lavfi -i "$(tone 1047 0.5 0.5)" -f lavfi -i "$(tone 1319 0.5 0.5)" -f lavfi -i "$(tone 1568 0.8 0.5)" -filter_complex "[1]adelay=90[b];[2]adelay=180[c];[0][b][c]amix=inputs=3:normalize=0" done.wav
# Message ping on the phone.
$F -f lavfi -i "$(tone 1568 0.18 0.6)" -f lavfi -i "$(tone 2093 0.35 0.6)" -filter_complex "[1]adelay=120[b];[0][b]amix=inputs=2:normalize=0" ping.wav
# Mouse click: a short filtered noise tick plus a low body.
$F -f lavfi -i "anoisesrc=color=white:d=0.03:a=0.9" -f lavfi -i "$(tone 900 0.04 0.6)" -filter_complex "[0]highpass=f=1500,afade=t=out:st=0:d=0.03:curve=exp[a];[a][1]amix=inputs=2:normalize=0,apad=pad_dur=0.05" click.wav

# Peak-normalise every sound to -3 dBFS so the volumes in the scenes mean the same thing.
for f in *.wav; do
  peak=$(ffmpeg -hide_banner -i "$f" -af volumedetect -f null /dev/null 2>&1 | sed -n 's/.*max_volume: \(-*[0-9.]*\) dB/\1/p')
  gain=$(echo "-3 - ($peak)" | bc)
  $F -i "$f" -af "volume=${gain}dB" "n_$f" && mv "n_$f" "$f"
done
