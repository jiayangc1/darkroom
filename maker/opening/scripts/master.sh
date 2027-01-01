#!/bin/sh
# sh master.sh JOB : two-pass loudness of build/mix.wav to -14 LUFS with a true-peak limiter -> build/master.wav
set -e; cd "$1"
L='acompressor=threshold=-16dB:ratio=2.5:attack=6:release=120,volume=-3dB,alimiter=limit=0.7:level=false'
I=$(ffmpeg -hide_banner -nostats -i build/mix.wav -af "$L,loudnorm=print_format=json" -f null - 2>&1 | grep input_i | grep -o '[-0-9.]*' | head -1)
G=$(python3 -c "print(-14-($I))"); echo "pre $I LUFS, gain $G dB"
ffmpeg -v error -y -i build/mix.wav -af "$L,volume=${G}dB,aresample=192000,alimiter=limit=0.84:level=false,aresample=48000" -c:a pcm_s16le build/master.wav
