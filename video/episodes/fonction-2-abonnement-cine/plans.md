# Fonction 2 : ton abonnement ciné est-il rentabilisé ?

1080 × 1920, 36,6 s · À publier le vendredi 11 décembre · Couleur : papier sable, puis le vert de l’icône (version 4)

> Vrais prix et vraies sorties dans l’objet D de `source/motion-abonnement.html` (relevés le 7 décembre 2026). Seules les économies de l’année (plan 8) sont un exemple, signalé à l’écran. Pas de vert citron.

> **Version 5 (9 décembre)** : raccord avec le fil rouge de la série et écrans tenus plus longtemps. C’est « Mon décembre » : Behemoth! (déjà vu, pastille « Vu · 7,1 », la note de l’avis 2) remplace Changer l’eau des fleurs (vu en avant-première, pas une séance de décembre) et passe en tête ; Astérix, Dune 3, Avengers, Jumanji suivent. Les coupes plein écran deviennent une grille de cinq affiches qui reste lisible 1,5 s. Dans la carte de l’app, ma séance du mois est Behemoth!, et le doigt ajoute Dune 3 « 16 déc. · 13 h », la séance de la Fonction 4. Musique démarrée deux temps plus tôt (0:42,0) ; chaque résultat tient 1,5 à 2 s.

## Les chiffres

- UGC Illimité : 23,90 € par mois (le CinéPass Pathé est au même prix).
- Place plein tarif à l’UGC Ciné Cité Les Halles : 15,90 €.
- Mon décembre 2026, cinq films : Behemoth! (en salle depuis le 2, vu, 7,1), Astérix, le royaume de Nubie (2), Dune, troisième partie (16, ma séance de 13 h), Avengers : Doomsday (16), Jumanji : Bienvenue dans notre monde (23).
- Affiches (hors git, `source/assets/`) : asterix.jpg, fleurs.jpg, dune3.jpg, avengers.jpg, jumanji.jpg, prises sur les fiches AlloCiné.
- Sans abonnement : 5 × 15,90 = 79,50 €. Avec : 23,90 €. Gagné : 55,60 €.
- Un mois à un film : 15,90 € de place pour 23,90 € payés, 8 € de perdus.
- Seuil : 23,90 / 15,90 = 1,5, donc 2 séances par mois. Avec 2 séances : 31,80 − 23,90 = 7,90 € économisé## Plans

Version 4 (7 décembre). Retours : « trop de textes qui s’enchaînent », puis le fond noir de salle refusé et les vraies cartes demandées. Papier sable, les vraies cartes UGC Illimité et CinéPass Pathé (`assets/carte-ugc.png`, `assets/carte-cinepass.png`, découpées dans `assets/montage-illimite.jpg` fourni par le propriétaire, hors git), les affiches en coupes rapides, presque plus de texte.

| Image | Début | Fin | Plan | Notes |
|---|---|---|---|---|
| 01.png | 0:00,0 | 0:03,7 | L’accroche | Les vraies cartes UGC Illimité et CinéPass Pathé tombent en tournant. « 23,90 € par mois. Rentable ? », tenu près de 2 s. |
| 02.png | 0:03,7 | 0:05,7 | Mon décembre | Une affiche par « claque » dans une grille : Behemoth! « Vu · 7,1 » (pastille verte), Astérix 2 déc., Dune 3 16 déc.… |
| 03.png | 0:05,7 | 0:07,1 | | …Avengers 16 déc., Jumanji 23 déc. La grille reste lisible jusqu’au retour de la basse. |
| 04.png | 0:07,1 | 0:10,9 | Sans abonnement | Les cinq places (affiche + talon à 15,90 €) tombent en pile, le compteur monte à 79,50 €. |
| 05.png | 0:10,9 | 0:12,9 | Avec la carte | La carte UGC monte, les places plongent dedans, le compteur redescend… |
| 06.png | 0:12,9 | 0:15,1 | | …à 23,90 €. « 55,60 € de gagnés », tenu 2 s. |
| 07.png | 0:15,1 | 0:19,3 | Mais janvier | Le mois case par case, une seule case porte une affiche. « 1 film · 15,90 € », « payé 23,90 € », « − 8 € perdus », tenu 2 s. |
| 08.png | 0:19,3 | 0:21,7 | Donc, le seuil | Un 2 géant entre Behemoth! et Dune 3. « séances par mois, et c’est rentable. » |
| 09.png | 0:21,7 | 0:25,4 | The Bitter compte | Fond vert, carte de l’app : « Encore 1 séance ». Ma séance du mois : Behemoth!, « Vu · 7,1 ». |
| 10.png | 0:25,4 | 0:28,7 | Rentabilisé | Le doigt ajoute Dune 3, « 16 déc. · 13 h » : « 7,90 € économisés ce mois-ci », tenu plus de 2 s. |
| 11.png | 0:28,7 | 0:32,4 | La réponse | Mur d’affiches qui glisse : « Depuis janvier, 143,10 € économisés. » Mention « Exemple ». |
| 12.png | 0:32,4 | 0:36,6 | La fin | Logo, The Bitter., Lien en bio. |

n | Logo, The Bitter., Lien en bio. |

## Son

Un souffle court à chaque changement de plan, un clic net sur chaque affiche en coupe rapide, une touche très basse par carte ou place qui tombe, la notif sur « 55,60 € de gagnés », le grand souffle à l’ouverture du vert, le clic du doigt et la petite notif quand la carte passe à « rentabilisé » (`CUES['ab']` de `sfx.py`). Fichier à publier : `out/fonction-2-abonnement-cine/fonction-2-abonnement-cine-son.mp4`.

## Musique

René Caovilla (Gambi), dans `musiques/fonction 2/` (hors git), démarré à 0:42,0 (version 5). Tout est posé sur sa grille (128 battements par minute, un temps = 0,47 s) :
- la basse se coupe à 0:45,74 → Behemoth! (3,74 s) ; les quatre « claque » (0:46,22 · 46,72 · 47,17 · 47,68) → Astérix, Dune 3, Avengers, puis **Jumanji sur le dernier** (5,68 s) ;
- la basse revient à 0:49,135 → « Sans abonnement » (7,13 s), une place par temps ;
- avec la carte : une place avalée par demi-temps ; janvier : une ligne par temps ; le 2 sur un temps ;
- le break sans basse (19,3 à 25,9 s) porte le 2 puis la carte de l’app ; la basse revient pile quand la carte passe à « rentabilisé » ;
- les gros chiffres et les pastilles battent sur chaque coup de grosse caisse.

Version de calage : `out/fonction-2-abonnement-cine/fonction-2-abonnement-cine-musique.mp4`. Pour publier : la version `-son`, puis le morceau posé dans TikTok à 0:42,0.

## Contrôle

1. Format : le calcul « est-ce que ça vaut le coup ? » avec un vrai ticket de caisse, puis un chiffre révélé façon Wrapped.
2. Rupture : le même abonnement fait gagner 55,60 € en décembre et perdre 8 € en janvier ; tout tient à un seul chiffre, 2.
3. Question : « C’est rentable, vraiment ? » posée à 2 s, résolue à 28,7 s (« 143,10 € économisés »).
4. Enchaînement : sans abonnement 79,50 €, mais avec 23,90 €, mais en janvier tu perds 8 €, donc tout se joue à 2 séances, donc The Bitter compte, donc tu sais si c’est rentable.
5. Chutes : la carte UGC du début avale les places, puis revient en vignette dans la carte de l’app ; Dune 3, posé dans « Mon décembre », est la séance que le doigt ajoute (celle du 16 à 13 h de la Fonction 4) ; Behemoth! revient avec ma note de l’avis 2 ; la question du début a sa réponse au plan 9.
6. Partage : « T’as l’abo UGC, regarde, faut y aller deux fois par mois sinon tu perds de l’argent. »

## Texte sous la vidéo

UGC Illimité et CinéPass Pathé coûtent tous les deux 23,90 € par mois. Une place plein tarif aux Halles, c’est 15,90 € : l’abonnement est rentabilisé dès la 2e séance du mois. Dans The Bitter, tu entres ton abonnement et le prix de ta place, tu notes tes films, et l’app compte tes séances, ce qui te manque pour le rentabiliser et ce que tu as économisé. Tarifs relevés le 7 décembre. Et toi, combien de séances ce mois-ci ? Tag celui qui paie l’abo pour rien. Lien en bio.

#cinema #ugc #pathe #abonnement #thebitter
