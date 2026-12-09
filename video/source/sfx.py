"""Bruitages très légers, fabriqués ici (aucun fichier externe) : un clic, une petite
notification, un souffle d'air. Référence : les films produit Apple, où le son se
remarque à peine. Peu de sons par vidéo, seulement sur un geste ou une bascule.

    python video/source/sfx.py            # toutes les vidéos
    python video/source/sfx.py v1 f2      # seulement celles-là

Écrit video/out/<nom>/<nom>-son.mp4 (vidéo copiée telle quelle, son AAC). La musique se pose
ensuite dans TikTok, par-dessus : les bruitages restent très bas (crête vers -18 dB).

Musique de calage : si MUSIQUE donne un morceau pour la vidéo, écrit aussi
video/out/<nom>/<nom>-musique.mp4, le temps fort du morceau posé sur le temps fort de la vidéo.
Cette version sert à vérifier le rythme ; on publie la version -son et on remet la
musique dans TikTok, au même endroit. Les morceaux restent hors de git (video/musiques/).
"""
import os, subprocess, sys, wave
import numpy as np
from scipy.signal import butter, sosfilt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'out')
FFMPEG = os.environ.get('FFMPEG', 'C:/Python310/lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe')
SR = 48000
rng = np.random.default_rng(7)  # toujours les mêmes sons

def db(x): return 10 ** (x / 20)

def click():
    """Un clic sec et feutré, comme une touche d'écran : 25 ms."""
    n = int(.025 * SR); t = np.arange(n) / SR
    body = np.sin(2 * np.pi * 1900 * t) * np.exp(-t / .004)
    tick = sosfilt(butter(2, [2500, 9000], 'band', fs=SR, output='sos'), rng.standard_normal(n)) * np.exp(-t / .0015)
    return .7 * body + .35 * tick / np.abs(tick).max()

def notif():
    """Une petite notification : deux notes douces (mi, puis la), 0,5 s."""
    out = np.zeros(int(.55 * SR))
    for start, f in ((0, 1318.5), (.09, 1760.0)):
        n = int(.42 * SR); t = np.arange(n) / SR
        env = (1 - np.exp(-t / .004)) * np.exp(-t / .11)
        tone = np.sin(2 * np.pi * f * t) + .18 * np.sin(2 * np.pi * 2 * f * t)
        s = int(start * SR); out[s:s + n] += tone * env
    return out

def swoosh(dur=.45):
    """Un souffle d'air : bruit filtré dont la bande monte, attaque et fin douces."""
    n = int(dur * SR); t = np.linspace(0, 1, n)
    noise = rng.standard_normal(n)
    out = np.zeros(n); hop = 960
    for i in range(0, n, hop):  # filtre qui glisse de 500 à 2500 Hz
        c = 500 + 2000 * t[i] ** 1.5
        seg = sosfilt(butter(2, [c * .6, c * 1.6], 'band', fs=SR, output='sos'), noise[max(0, i - 2000):i + hop])
        out[i:i + hop] = seg[-len(out[i:i + hop]):]
    env = np.sin(np.pi * t) ** 2  # monte puis redescend, sans claquement
    return sosfilt(butter(2, 6000, 'low', fs=SR, output='sos'), out * env)

# son -> (fabrique, niveau de crête en dB, décalage : où tombe le moment fort du son)
KIT = {'clic': (click, -20, 0.0), 'touche': (click, -31, 0.0), 'notif': (notif, -21, 0.0), 'swoosh': (swoosh, -22, .26),
       'passe': (lambda: swoosh(.32), -26, .18),  # passe : souffle court et plus bas, à chaque changement de plan
       # versions douces, 5 à 6 dB sous les autres, pour les vidéos sans musique où seules les transitions sonnent
       'souffle': (swoosh, -28, .26), 'frole': (lambda: swoosh(.32), -31, .18)}

# (seconde, son) : seulement les gestes et les bascules, jamais un son par texte.
CUES = {
    'f1': ('fonction-1-verdict-de-groupe', [(7.4, 'clic'), (7.9, 'clic'), (8.4, 'clic'), (10.3, 'notif'),
            (12.2, 'swoosh'), (21.33, 'swoosh'), (25.67, 'swoosh'), (32.1, 'clic'), (32.4, 'swoosh')]),
    'f2': ('fonction-2-billet', [(7.6, 'clic'), (11.35, 'notif'), (13.25, 'clic'), (14.0, 'swoosh'), (18.15, 'notif')]),
    'f3': ('fonction-3-ce-qu-en-dit-internet', [(5.15, 'clic'), (13.6, 'swoosh'), (18.7, 'clic')]),
    # Abonnement : un souffle court à chaque changement de plan, une touche par affiche ou par place qui tombe,
    # le grand souffle sur l'ouverture du vert, le doigt et la petite notif quand la carte passe à « rentabilisé ».
    # Abonnement : tout est posé sur la grille de René Caovilla (128 battements par minute, un temps = 0,46875 s,
    # premier temps après la coupure à 7,1325 s depuis la version 5 du 9 décembre). Les coupes d'affiches n'ont pas de son : les « claque » du morceau suffisent.
    # Souffle court aux changements de plan, touche très basse sur chaque carte ou place qui tombe, notif sur les deux
    # résultats, grand souffle à l'ouverture du vert, le doigt, et la notif quand la basse revient sur « rentabilisé ».
    'ab': ('fonction-2-abonnement-cine', [(7.1325 + n * .46875, 'passe') for n in (8, 17, 26, 46, 54)]
            + [(.57, 'touche'), (1.04, 'touche')] + [(7.1325 + i * .46875, 'touche') for i in range(5)]
            + [(11.57 + i * .234, 'touche') for i in range(5)] + [(13.14, 'notif'), (16.0, 'touche'), (17.45, 'clic'),
               (19.789, 'touche'), (20.258, 'touche'), (21.664, 'swoosh'), (25.414, 'clic'), (25.883, 'notif')]),
    # Billet refait (Fonction 4), sans musique pour l'instant : seulement les transitions, en douceur.
    # Souffle sur les mouvements qui portent le passage (le billet qui monte, qui vole au 16, la carte qui s'ouvre,
    # les lumières qui se rallument), frôlement sur les coupes simples.
    'b2': ('fonction-4-billet-refait', [(.35, 'souffle'), (3.45, 'souffle'), (7.52, 'souffle'), (13.82, 'frole'),
            (18.1, 'frole'), (21.92, 'souffle'), (26.02, 'frole')]),  # temps avec les écrans tenus (9 déc.)
    # Jumeau refait (Fonction 3), même grammaire douce que le billet : souffle sur l'affiche qui monte, le noir qui
    # s'ouvre sur Sarah et le retour à l'affiche ; frôlement sur les coupes simples.
    'j2': ('fonction-3-jumeau-refait', [(.5, 'souffle'), (4.82, 'frole'), (9.12, 'souffle'), (14.22, 'frole'),
            (18.42, 'frole'), (22.8, 'souffle'), (27.92, 'frole')]),  # temps avec les écrans tenus (9 déc.)
    'f5': ('fonction-5-jumeau-cine', [(13.4, 'clic'), (14.2, 'swoosh'), (14.6, 'notif')]),
    # Mon avis : une touche très basse par mot tapé, puis « Publié » (notif)
    # Verdict 2 (Behemoth!) : même grammaire que le Verdict 1, plus le souffle court aux changements de plan.
    'v2': ('verdict-2-behemoth', [(t, 'passe') for t in (5.12, 6.7, 25.65, 30.99)] + [(3.4, 'swoosh'), (17.6, 'swoosh')]
            + [(t, 'clic') for t in (7.04, 10.40, 12.65, 13.97)]
            + [(20.31 + (i + .5) * .25, 'touche') for i in range(4)] + [(21.64 + (i + .5) * 2 / 7, 'touche') for i in range(7)]
            + [(24.35, 'notif'), (26.3, 'clic')]),
    'v1': ('verdict-1-changer-l-eau-des-fleurs', [(2.6, 'swoosh'), (6.55, 'clic'), (8.35, 'clic'), (10.15, 'clic'),
            (11.95, 'clic'), (15.4, 'swoosh')] + [(x, 'touche') for x in (18.08, 18.24, 18.44, 19.0, 19.77, 20.09,
            20.22, 20.54, 21.03, 21.3)] + [(21.45, 'notif'), (23.05, 'clic')]),
}

# vidéo -> (morceau dans video/musiques/, seconde du temps fort dans le morceau,
#           seconde du temps fort dans la vidéo, gain en dB)
MUSIQUE = {
    # Dernière danse (instrumental) : le refrain éclate à 1:40,65 ; il tombe sur le 8 sur 10.
    'v1': ('verdict 1/Indila - Dernière Danse Instrumental.mp3', 100.65, 15.4, -5),
    # French Riviera (instrumental) : après 8 s de coupure, la basse revient à 1:18,38 ; elle tombe sur la bascule verte.
    'f1': ('fonction 1/RimK & L2B - French Riviera (instrumental).mp3', 78.38, 12.2, -5),
    # René Caovilla (Gambi) : la basse se coupe à 0:45,74 (première affiche, 2,8 s), puis les quatre « claque »
    # (0:46,22 · 46,72 · 47,17 · 47,68) tombent sur les quatre affiches suivantes ; le dernier sur Jumanji (4,742 s).
    # La basse revient à 0:49,135, sur « Sans abonnement » (6,195 s).
    'ab': ('fonction 2/Gambi - RENÉ CAOVILLA (Clip Officiel).mp3', 47.682, 5.6795, -5),
    # Make Mine Salty (Behemoth!) démarré à 1:09,48 : la basse se retire à 1:14,60 (plan 3), se coupe à 1:25,03,
    # quatre stabs dans le silence (1:25,55 · 26,22 · 26,55 · 26,79) allument « Le verdict… », et le groupe revient
    # à 1:27,08 sur la note (17,6 s). Toutes les coupes tombent sur un temps (89 BPM, 0,672 s).
    'v2': ('verdict 2/The Behemoth! Collective, Haley Reinhart - Make Mine Salty (From BEHEMOTH!Audio).mp3', 87.08, 17.6, -5),
}

def duration(path):
    err = subprocess.run([FFMPEG, '-i', path], capture_output=True).stderr.decode('utf-8', 'replace')
    h, m, s = err.split('Duration: ')[1].split(',')[0].split(':')
    return int(h) * 3600 + int(m) * 60 + float(s)

def build(key):
    name, cues = CUES[key]
    src = os.path.join(OUT, name, name + '.mp4')
    dur = duration(src)
    mix = np.zeros(int(SR * (dur + 1)))
    for t, kind in cues:
        make, level, hit = KIT[kind]
        x = make(); x = x / np.abs(x).max() * db(level)
        s = max(0, int((t - hit) * SR)); e = min(len(mix), s + len(x))
        mix[s:e] += x[:e - s]
    mix = mix[:int(SR * dur)]
    st = np.stack([mix, mix], 1)
    wav = os.path.join(OUT, name, name + '-son.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((st * 32767).astype(np.int16).tobytes())
    dst = os.path.join(OUT, name, name + '-son.mp4')
    subprocess.run([FFMPEG, '-y', '-loglevel', 'error', '-i', src, '-i', wav, '-map', '0:v', '-map', '1:a',
                    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', dst], check=True)
    os.remove(wav)
    print(dst)
    if key in MUSIQUE:
        song, hit, at, gain = MUSIQUE[key]
        start = hit - at  # où commence le morceau pour que les deux temps forts coïncident
        mus = os.path.join(ROOT, 'musiques', song)
        fx = (f'[1:a]atrim=start={start:.3f}:duration={dur:.3f},asetpts=PTS-STARTPTS,aresample={SR},'
              f'highpass=f=150:p=2,volume={gain}dB,afade=t=in:d=0.4,afade=t=out:st={dur - 2.5:.3f}:d=2.5[m];'
              '[0:a][m]amix=inputs=2:duration=first:normalize=0[a]')
        out = os.path.join(OUT, name, name + '-musique.mp4')
        subprocess.run([FFMPEG, '-y', '-loglevel', 'error', '-i', dst, '-i', mus, '-filter_complex', fx,
                        '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', out], check=True)
        print(out, f'(morceau à partir de {int(start // 60)}:{start % 60:05.2f})')

if __name__ == '__main__':
    for k in (sys.argv[1:] or list(CUES)):
        build(k)
