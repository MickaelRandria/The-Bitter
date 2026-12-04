"""Ajoute les bruitages aux MP4 de video/out/.

Les sons viennent de video/sfx/clips/NN.wav (découpés dans video/sfx/compilation.mp3,
non versionnés). Chaque son est calé sur son point d'attaque : le choc tombe pile au
moment indiqué dans CUES, pas le début du fichier.

    python video/source/sfx.py            # toutes les vidéos
    python video/source/sfx.py f2 f5      # seulement celles-là

Écrit video/out/<nom>-sfx.mp4 (vidéo copiée telle quelle, son AAC).
Le niveau reste bas (crête à -6 dB) pour laisser la place à la musique ajoutée dans TikTok.
"""
import subprocess, sys, wave, os
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLIPS = os.path.join(ROOT, 'sfx', 'clips')
OUT = os.path.join(ROOT, 'out')
FFMPEG = os.environ.get('FFMPEG', 'C:/Python310/lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe')
SR = 48000

# rôle -> (extrait, gain en dB, durée max en s ou None)
KIT = {
    'whoosh': ('14', -9, None),   # passage d'un plan à l'autre
    'swish':  ('16', -12, None),  # petit glissé (texte qui entre de côté)
    'reveal': ('23', -7, None),   # le vert qui s'ouvre en cercle
    'pop':    ('04', -10, None),  # un élément qui apparaît
    'tap':    ('10', -11, None),  # le doigt qui touche
    'click':  ('03', -4, None),   # la capture d'écran
    'tick':   ('19', -14, None),  # compteur qui défile (coupé à la durée du compteur)
    'ding':   ('12', -2, None),   # coche, bonne réponse
    'impact': ('07', -10, 0.9),   # gros chiffre qui tombe
    'beep':   ('27', -14, 0.25),  # le « bip » du contrôleur
    'bleep':  ('29', -16, 0.45),  # spoiler masqué
    'logo':   ('20', -8, None),   # écran de fin
}

def shots(*cuts):
    return [(t, 'whoosh') for t in cuts]

# (seconde, rôle) ou (seconde, rôle, durée) pour les tick
CUES = {
    'f2': ('fonction-2-billet', shots(2.4, 6.4, 8.8, 12, 16.6) + [
        (4.9, 'pop'), (7.6, 'click'), (9.0, 'swish'),
        (10.1, 'pop'), (10.75, 'pop'), (11.4, 'pop'), (11.35, 'ding'),
        (13.25, 'tap'), (14.0, 'reveal'), (17.2, 'swish'), (18.1, 'beep'),
        (19.6, 'logo')]),
    'f3': ('fonction-3-ce-qu-en-dit-internet', shots(2.2, 4.6, 6.8, 10.2, 18) + [
        (2.25, 'pop'), (2.51, 'pop'), (2.77, 'pop'), (3.03, 'pop'), (3.29, 'pop'), (3.6, 'impact'),
        (5.15, 'pop'), (5.3, 'tick', 1.1), (7.4, 'pop'), (7.7, 'tick', 1.2),
        (13.6, 'reveal'), (16.2, 'ding'), (18.7, 'bleep'), (20.6, 'logo')]),
    'f5': ('fonction-5-jumeau-cine', shots(2.6, 6.4, 10.4, 18.2) + [
        (3.4, 'swish'), (4.9, 'ding'), (7.2, 'swish'), (8.8, 'impact'),
        (11.3, 'tick', 1.9), (13.4, 'ding'), (14.2, 'reveal'), (15.0, 'tick', 1.1),
        (20.6, 'logo')]),
    'f1': ('fonction-1-verdict-de-groupe', shots(1.8, 4.2, 7, 11.2, 14.5, 17.5) + [
        (1.85, 'pop'), (2.35, 'pop'), (2.85, 'pop'), (3.35, 'pop'),
        (5.0, 'ding'), (5.45, 'ding'), (5.9, 'ding'), (7.35, 'pop'),
        (8.8, 'reveal'), (9.05, 'impact'), (9.05, 'tick', .9), (13.55, 'pop'),
        (17.55, 'swish'), (19.35, 'tap'), (20.5, 'logo')]),
    'v1': ('verdict-1-changer-l-eau-des-fleurs', shots(1.8, 3.4, 4.6, 15, 19) + [
        (1.8, 'reveal'), (4.75, 'tick', .55), (6.25, 'tick', .55), (7.75, 'tick', .55), (9.25, 'tick', .55),
        (10.75, 'pop'), (12.4, 'reveal'), (12.5, 'impact'), (12.5, 'tick', 1.0),
        (15.45, 'pop'), (15.6, 'tick', 1.2), (21.0, 'tap'), (22.0, 'logo')]),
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
    cache = {}
    for c in cues:
        t, role = c[0], c[1]
        clip, gain, maxd = KIT[role]
        x = cache.setdefault(clip, load(clip))
        hit = int(np.argmax(np.abs(x).mean(1)))  # le point d'attaque
        if role == 'tick':
            x = fade(x[:int(SR * c[2])], 60); hit = 0
        if maxd:
            x = fade(x[:int(SR * maxd)], 40)
        x = x * 10 ** (gain / 20)
        s = max(0, int(SR * t) - hit)
        e = min(len(mix), s + len(x))
        mix[s:e] += x[:e - s]
    mix = mix[:int(SR * dur)]
    pk = np.abs(mix).max()
    if pk > 0.5:  # crête max -6 dB
        mix *= 0.5 / pk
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
