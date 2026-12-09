# Vidéos TikTok de The Bitter

Une vidéo tous les deux jours, en deux séries qui alternent :

- **L’avis du mercredi** (fichiers `verdict-*`) : chaque mercredi, jour des sorties, un film de la semaine, noté critère par critère (Écriture, Jeu, Visuel, Son) après la séance, puis comparé à « Ce qu'en dit Internet ». La couleur de l'épisode vient de l'affiche.
- **Fonctions** : une galère de spectateur, puis une seule fonctionnalité de l'app, montrée jusqu'au bout. La couleur est le vert de l'icône.

Le style est celui du Wrapped : une forme sur papier qui se transforme au rythme de la musique, un doigt qui touche, aucune capture d'écran, aucun emoji.

Planche en ligne, avec l'animatique : https://claude.ai/artifact/7sPaJfUiBzU3kZmn7Mjs7q

## Rangement

```
video/
  episodes/
    verdict-1-changer-l-eau-des-fleurs/   01.png … 12.png, plans.md
    fonction-1-verdict-de-groupe/         01.png … 09.png, plans.md
    fonction-2-billet/                    01.png … 09.png, plans.md
    fonction-3-ce-qu-en-dit-internet/     01.png … 09.png (tirées de la vidéo), plans.md
    fonction-5-jumeau-cine/               01.png … 07.png (tirées de la vidéo), plans.md
  source/
    scenes.html    dessine chaque plan en 1080 × 1920
    render.sh      refait toutes les images des épisodes
    motion-engine.js moteur commun des animations
    motion-v1.html animation du Verdict 1 (notes dans l'objet V)
    motion-f1.html animation de la Fonction 1, image par image
    motion-f2.html animation de la Fonction 2
    motion-f3.html animation de la Fonction 3 (chiffres dans l'objet D)
    motion-f5.html animation de la Fonction 5 (bande dans l'objet A)
    capture.cjs    enregistre une animation en MP4
  out/<vidéo>/     un dossier par vidéo : rendu muet, -son, -musique, cover.png (non commités)
    assets/        affiches (AlloCiné) et icône de l'app
```

Dans chaque épisode, les images sont dans l'ordre du montage. `plans.md` donne le début et la fin de chaque plan, sur quel temps de la musique le caler, et le texte à publier sous la vidéo.

## Numéros des Fonctions

La liste a été revue le 7 décembre : une Fonction doit répondre à un vrai besoin. Les fichiers gardent leur ancien nom ; seuls les numéros affichés (covers, planche, Notion) ont changé.

| Numéro publié | Vidéo | Fichiers |
|---|---|---|
| 1 | Noter en groupe | `motion-f1.html`, `cover-f1.html`, `episodes/fonction-1-verdict-de-groupe/` |
| 2 | Ton abonnement ciné est-il rentabilisé ? | `motion-abonnement.html`, `cover-abonnement.html`, `episodes/fonction-2-abonnement-cine/` |
| 3 | Ton jumeau ciné (publiée le 13 décembre, échangée avec le billet le 9) | refaite le 9 décembre : `motion-j2.html` (`sfx.py j2`, sortie `out/fonction-3-jumeau-refait/`), `storyboard-jumeau.html`, images dans `episodes/fonction-5-jumeau-cine/v2/` ; v1 : `motion-f5.html`, `cover-f5.html`, `episodes/fonction-5-jumeau-cine/` |
| 4 | Le billet, refait : « Une capture. Toute ta soirée est prête. » (storyboard du 9 décembre) | `motion-b2.html` (animée le 9 décembre, `sfx.py b2`, sortie `out/fonction-4-billet-refait/`), `storyboard-billet.html` (planche), `motion-f2.html` (v1), `cover-f2.html`, `episodes/fonction-2-billet/` (v2 dans `v2/`) |
| écartée | Les avis, sans spoiler | `motion-f3.html`, `episodes/fonction-3-ce-qu-en-dit-internet/` |

Les covers des Fonctions partagent `source/cover-fonction.css`.

## Avant d'écrire une vidéo

Le skill `.claude/skills/tiktok-the-bitter/SKILL.md` donne les règles de la série et les 5 étapes (Stop, Stay, Feel, Finish, Send), avec un contrôle en six questions à écrire dans le `plans.md` de chaque épisode avant le rendu.

Les images des Fonctions 2, 3 et 5 sont tirées de la vidéo rendue (une par plan) ; `render.sh` ne refait plus que celles du Verdict 1 et de la Fonction 1 depuis `scenes.html`.

## Refaire les images

1. Modifier le texte ou les notes dans `source/scenes.html`. Les notes du Verdict sont dans l'objet `V`.
2. Lancer `bash video/source/render.sh` depuis la racine du dépôt. Il faut Chrome.

Pour voir un plan dans le navigateur, ouvrir `source/scenes.html#v1-0` : `v1`, `f1` ou `f2` pour l'épisode, puis le numéro du plan en partant de 0.

## Fabriquer une vidéo

Une animation (`source/motion-*.html`) se joue en boucle si on l'ouvre dans Chrome. Pour l'enregistrer en MP4 (1080 × 1920, 60 images/s, H.264) :

```
PLAYWRIGHT=<chemin vers node_modules/playwright> FFMPEG=<chemin vers ffmpeg>   node video/source/capture.cjs video/source/motion-f1.html video/out/fonction-1-verdict-de-groupe/fonction-1-verdict-de-groupe.mp4
```

Il faut Chrome, Playwright et ffmpeg (`pip install imageio-ffmpeg` en fournit un). La vidéo sort muette. `--fps=4` donne un aperçu rapide.

### Le son

```
python video/source/sfx.py          # toutes les vidéos, ou : python video/source/sfx.py v1 f2
```

Écrit `video/out/<nom>/<nom>-son.mp4` : la vidéo avec des bruitages très légers fabriqués par le script (clic, petite notif, souffle d'air), seulement sur les gestes et les bascules. C'est ce fichier qu'on publie ; la musique se pose ensuite dans TikTok.

Pour vérifier qu'une vidéo se lit sans le son, `PLAYWRIGHT=… node video/source/mots.cjs video/source/motion-f2.html` compte les mots de chaque plan (au plus 3 mots par seconde pour les phrases).

Voix off, en réserve : chaque `episodes/<épisode>/voix-off.md` a un bloc prêt pour ElevenLabs. Si on retrouve un accès, enregistrer la génération en `video/voix/<épisode>.mp3` puis lancer `python video/source/voix.py` : il sort une version avec voix et une sans voix.

## À savoir

- Les images 04 à 10 du Verdict 1 contiennent des notes d'exemple, à remplacer après la séance.
- Le billet de la Fonction 2 et les QR codes sont des démonstrations. Les QR codes ne contiennent rien.
- Le dépôt est public : les affiches et les images rendues (qui les contiennent) ne sont pas commitées. `render.sh` retélécharge les affiches et refait les images ; les images finales sont aussi sur la planche en ligne.

## Changer d'ordinateur

Dans git : les animations (`source/*.html`), les scripts (`capture.cjs`, `sfx.py`, `mots.cjs`), les découpages (`episodes/*/plans.md`), le skill (`.claude/skills/tiktok-the-bitter/`) et la planche (`planche/build.py`).

Hors git (dépôt public : affiches, photos, musiques), à copier à la main en gardant les chemins :
`source/assets/` (affiches, cartes UGC et Pathé, photos de profil), `musiques/`, `out/` (MP4 et covers), `episodes/**/*.png`, `planche/img/`, `planche/video/`, `planche/*.mp4`.

Outils : Node avec Playwright et Chrome, Python 3 avec numpy, scipy et Pillow, ffmpeg. Les scripts lisent les variables `PLAYWRIGHT` (chemin du module playwright) et `FFMPEG` (chemin de ffmpeg) ; sur l'ordinateur d'origine, c'était `C:/Users/vrymi/Downloads/WINTERY/node_modules/playwright` et le ffmpeg d'imageio_ffmpeg.
