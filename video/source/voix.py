"""Pose la voix off ElevenLabs sur les vidéos.

    python video/source/voix.py                 # tous les épisodes qui ont leur voix
    python video/source/voix.py fonction-2-billet

Pour chaque épisode, il faut video/voix/<épisode>.mp3 : une seule génération ElevenLabs
du bloc « À coller dans ElevenLabs » de episodes/<épisode>/voix-off.md (pauses de 1,2 s
entre les répliques). Le script coupe aux pauses, pose chaque réplique à la seconde du
tableau « Calage », et écrit deux fichiers :

    video/out/<épisode>/<épisode>-voix.mp4        avec la voix
    video/out/<épisode>/<épisode>-sans-voix.mp4   la même vidéo, muette

Pas de bruitages : la référence, ce sont les films produit Apple (voix et musique,
la musique se pose dans TikTok).
"""
import os, re, subprocess, sys, wave
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FFMPEG = os.environ.get('FFMPEG', 'C:/Python310/lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe')
SR = 48000
PAUSE = 0.8   # un silence plus long que ça sépare deux répliques
TARGET = -16  # niveau de la voix, en dB RMS sur les passages parlés

def cues(ep):
    md = open(os.path.join(ROOT, 'episodes', ep, 'voix-off.md'), encoding='utf-8').read()
    out = []
    for m in re.finditer(r'^\| (\d+) \| (\d+):(\d+),(\d+) \| (.+?) \|$', md, re.M):
        out.append((int(m[2]) * 60 + float(f'{m[3]}.{m[4]}'), m[5]))
    return out

def read(path):
    raw = subprocess.run([FFMPEG, '-loglevel', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768

def split(x):
    hop = SR // 100
    env = np.array([np.abs(x[i:i + hop]).max() for i in range(0, len(x) - hop, hop)])
    loud = env > max(env.max() * 0.03, 1e-3)
    segs, start, quiet = [], None, 0
    for i, v in enumerate(loud):
        if v:
            if start is None: start = i
            quiet = 0
        elif start is not None:
            quiet += 1
            if quiet * hop / SR >= PAUSE:
                segs.append((start, i - quiet + 1)); start = None
    if start is not None:
        segs.append((start, len(loud)))
    pad = int(0.04 * SR)
    return [x[max(0, a * hop - pad):b * hop + pad] for a, b in segs]

def video_name(ep):
    return os.path.join(ROOT, 'out', ep, ep + '.mp4')

def duration(path):
    err = subprocess.run([FFMPEG, '-i', path], capture_output=True).stderr.decode('utf-8', 'replace')
    h, m, s = err.split('Duration: ')[1].split(',')[0].split(':')
    return int(h) * 3600 + int(m) * 60 + float(s)

def build(ep):
    src, vo = video_name(ep), os.path.join(ROOT, 'voix', ep + '.mp3')
    if not os.path.exists(vo):
        print(f'{ep} : pas de voix ({vo})'); return
    cs, segs = cues(ep), split(read(vo))
    if len(segs) != len(cs):
        sys.exit(f'{ep} : {len(segs)} morceaux trouvés pour {len(cs)} répliques. Regénérer avec les pauses, ou ajuster PAUSE.')
    dur = duration(src)
    mix = np.zeros(int(SR * (dur + 2)), np.float32)
    end = 0
    for (t, line), s in zip(cs, segs):
        start = max(int(t * SR), end)
        if start > int(t * SR) + SR // 10:
            print(f'  « {line} » décalée de {(start / SR - t):.2f} s : la réplique d’avant est trop longue')
        mix[start:start + len(s)] += s
        end = start + len(s) + SR // 10
    if end / SR > dur:
        print(f'  attention : la voix finit à {end / SR:.1f} s, après la fin de la vidéo ({dur:.1f} s)')
    mix = mix[:int(SR * dur)]
    speech = mix[np.abs(mix) > 0.02]
    mix *= 10 ** (TARGET / 20) / (np.sqrt((speech ** 2).mean()) + 1e-9)
    mix = np.clip(mix, -0.89, 0.89)
    wav = os.path.join(ROOT, 'out', ep, ep + '-voix.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((mix * 32767).astype(np.int16).tobytes())
    run = lambda *a: subprocess.run([FFMPEG, '-y', '-loglevel', 'error', *a], check=True)
    run('-i', src, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ac', '2',
        '-shortest', os.path.join(ROOT, 'out', ep, ep + '-voix.mp4'))
    run('-i', src, '-c', 'copy', '-an', os.path.join(ROOT, 'out', ep, ep + '-sans-voix.mp4'))
    os.remove(wav)
    print(f'{ep} : -voix.mp4 et -sans-voix.mp4')

if __name__ == '__main__':
    eps = sys.argv[1:] or sorted(os.listdir(os.path.join(ROOT, 'episodes')))
    for ep in eps:
        build(ep)
