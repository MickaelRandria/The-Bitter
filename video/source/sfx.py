"""Ajoute les bruitages aux MP4 de video/out/.

Seulement des souffles de transition, légers. Les sons viennent de video/sfx/clips/NN.wav
(découpés dans video/sfx/compilation.mp3, non versionnés). Le plus fort de chaque souffle
tombe pile sur la coupe indiquée dans CUES.

    python video/source/sfx.py            # toutes les vidéos
    python video/source/sfx.py f2 f5      # seulement celles-là

Écrit video/out/<nom>-sfx.mp4 (vidéo copiée telle quelle, son AAC).
Le niveau reste très bas (crête à -12 dB) pour laisser la place à la musique ajoutée dans TikTok.
"""
import subprocess, sys, wave, os
import numpy as np
from scipy.signal import butter, sosfilt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLIPS = os.path.join(ROOT, 'sfx', 'clips')
OUT = os.path.join(ROOT, 'out')
FFMPEG = os.environ.get('FFMPEG', 'C:/Python310/lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe')
SR = 48000

# Seulement des transitions : un souffle léger à chaque changement de plan, un souffle plus
# long et plus grave quand le vert s'ouvre. Pas de pop, de ding, de tic-tac ni de bip
# (jugé trop cliché par le propriétaire).
# rôle -> (extrait, gain en dB, durée max en s, montée en s, coupe des aigus en Hz)
KIT = {
    'whoosh': ('23', -16, 0.9, 0.10, 6000),   # changement de plan
    'reveal': ('18', -14, 1.4, 0.35, 4000),   # le vert qui s'ouvre
}

def shots(*cuts):
    return [(t, 'whoosh') for t in cuts]

# Les secondes où un plan en remplace un autre (data-t des motion-*.html).
CUES = {
    'f2': ('fonction-2-billet', shots(2.4, 6.4, 8.8, 12, 16.6, 19.6) + [(14.0, 'reveal')]),
    'f3': ('fonction-3-ce-qu-en-dit-internet', shots(2.2, 4.6, 6.8, 10.2, 18, 20.6) + [(13.6, 'reveal')]),
    'f5': ('fonction-5-jumeau-cine', shots(2.6, 6.4, 10.4, 18.2, 20.6) + [(14.2, 'reveal')]),
    'f1': ('fonction-1-verdict-de-groupe', shots(1.8, 4.2, 7, 11.2, 14.5, 17.5) + [(8.8, 'reveal'), (20.5, 'reveal')]),
    'v1': ('verdict-1-changer-l-eau-des-fleurs', shots(3.4, 4.6, 15, 19) + [(1.8, 'reveal'), (12.4, 'reveal'), (22.0, 'reveal')]),
}

def load(name):
    w = wave.open(os.path.join(CLIPS, name + '.wav'))
    assert w.getframerate() == SR
    x = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, w.getnchannels()).astype(np.float32) / 32768
    if x.shape[1] == 1:
        x = np.repeat(x, 2, 1)
    return x / (np.abs(x).max() + 1e-9)  # crête à 0 dB, le gain du KIT fait le reste

def fade(x, ms=12):
    n = min(len(x), int(SR * ms / 1000))
    x = x.copy(); x[-n:] *= np.linspace(1, 0, n)[:, None]
    return x

def build(key):
    name, cues = CUES[key]
    src = os.path.join(OUT, name + '.mp4')
    dur = float(subprocess.run([FFMPEG, '-i', src], capture_output=True).stderr.decode('utf-8', 'replace')
                .split('Duration: ')[1].split(',')[0].split(':')[-1])  # vidéos < 1 min
    mix = np.zeros((int(SR * (dur + 1)), 2), np.float32)
    for t, role in cues:
        clip, gain, maxd, rise, lp = KIT[role]
        x = load(clip)[:int(SR * maxd)]
        x = sosfilt(butter(2, lp, 'low', fs=SR, output='sos'), x, axis=0)
        n = int(SR * rise)
        x[:n] *= (np.sin(np.linspace(0, np.pi / 2, n)) ** 2)[:, None]  # montée douce
        x = fade(x, 250) / (np.abs(x).max() + 1e-9) * 10 ** (gain / 20)
        hit = int(np.argmax(np.abs(x).mean(1)))  # le plus fort tombe sur la coupe
        s = max(0, int(SR * t) - hit)
        e = min(len(mix), s + len(x))
        mix[s:e] += x[:e - s]
    mix = mix[:int(SR * dur)]
    pk = np.abs(mix).max()
    if pk > 0.25:  # crête max -12 dB
        mix *= 0.25 / pk
    wav = os.path.join(OUT, name + '-sfx.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((mix * 32767).astype(np.int16).tobytes())
    dst = os.path.join(OUT, name + '-sfx.mp4')
    subprocess.run([FFMPEG, '-y', '-loglevel', 'error', '-i', src, '-i', wav, '-map', '0:v', '-map', '1:a',
                    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', dst], check=True)
    os.remove(wav)
    print(dst)

if __name__ == '__main__':
    for k in (sys.argv[1:] or list(CUES)):
        build(k)
