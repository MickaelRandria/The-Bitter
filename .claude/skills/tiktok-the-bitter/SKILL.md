---
name: tiktok-the-bitter
description: Écrire, revoir ou animer une vidéo TikTok de The Bitter (séries « L’avis du mercredi » (fichiers verdict-*) et « Fonctions », dossier video/). À utiliser avant d'écrire le découpage d'une nouvelle vidéo, quand on retouche une vidéo existante, ou quand on juge si une vidéo est prête à publier.
---

# Vidéos TikTok de The Bitter

Une vidéo tous les deux jours, en deux séries qui alternent :
- **L’avis du mercredi** (anciennement « Le verdict », nom choisi le 9 décembre) : chaque mercredi, jour des sorties, un film de la semaine, noté critère par critère (Écriture, Jeu, Visuel, Son) avec la vraie note du propriétaire après sa séance, puis comparé à « Ce qu'en dit Internet ».
- **Fonctions** : une galère de spectateur, puis une seule fonctionnalité de l'app.

Le fonctionnement technique (moteur, rendu MP4, planche, Notion) est dans `video/README.md`.

## Le style, qui ne change pas

- Motion produit, comme le Wrapped : formes et gros textes sur papier sable (#F2EFE9), bascule sur le vert de l'icône au moment fort, un doigt qui touche. Aucune capture d'écran de l'app.
- Pas de vert citron fluo (#D9FF00) en dehors du point du logo. Pas d'emoji. Des phrases qui sonnent parlées.
- Chaque plan reste à l'écran assez longtemps pour être lu : 3 à 4 secondes, peu de mots par plan.
- Pas de voix off, donc c'est l'image qui doit impressionner : éviter les plans « fond clair + phrase écrite devant ». Chaque plan montre un objet réel (affiche, carte d'abonnement, place, calendrier, carte de l'app) qui bouge, et le texte se réduit à une étiquette ou un chiffre. On reste sur le papier sable : le fond noir avec un faisceau clair au milieu (« salle de ciné ») a été refusé. Coupes rapides (une affiche toutes les 0,5 s, sur son propre flou) pour donner du rythme. Les objets de marque (cartes UGC, Pathé…) sont les vraies images, jamais redessinés (Fonction 2, version 4).
- Des visuels de films à chaque plan dès qu'on parle de films : les vraies affiches (posées en éventail, sur une place de ciné, en vignette dans une carte de l'app). Une suite de plans de texte seul a été jugée « trop de textes qui s'enchaînent » (Fonction 2, 7 décembre). Les affiches restent hors de git (`video/source/assets/`, téléchargées depuis AlloCiné).
- Les chiffres se révèlent en grand (compteurs, barres) plutôt que dans des écrans chargés de texte. Pas d'écran de jeu sombre rempli de texte (la Fonction 4 « Qui a mis cette note ? » a été écartée pour ça).
- Une seule fonctionnalité par vidéo. Toute donnée d'exemple (notes, pourcentages, chiffres d'Internet) est rangée dans un seul objet en bas du fichier et signalée comme à remplacer.

## La cover

Dans la grille du profil, on doit reconnaître la série d'un coup d'œil.

- **Fonctions** (modèle : `video/source/cover-f1.html` et `cover-fonction.css`) : fond sable, les objets de l'app (visages, pastilles), puis **le nom de la fonctionnalité en très grand** (« Noter en groupe »), et l'accroche en plus petit (« Qui a mis 4 ? »). Jamais d'affiche de film en héros. La série se signe par **le numéro de l'épisode comme un point de liste, en vert, au début du titre** (« 1. Noter en groupe »), et « The Bitter. » en bas. Jamais le mot « Fonction » ; écartés aussi : le chiffre en exposant (ça se lit comme une puissance), le gros chiffre seul en tête, l'amorce de film.
- **L’avis du mercredi** (modèle : `video/source/cover-v2.html`) : l'affiche du film en grand sur son propre flou, « Ma note ? », accent de la couleur de l'affiche. Repère de série : la pastille « L’avis du mercredi » au-dessus de l’affiche, et le numéro en point de liste (« 2. Ma note ? »). La vidéo s’ouvre sur la même pastille ; la pastille « Le verdict… » avant la note reste.
- Écarté : la pilule avec l'icône (« trop cheap »), le sur-titre en capitales espacées entre deux filets (« fait trop IA »), le bandeau en tête au dégradé de l'icône (pas de bannière The Bitter en header), le mot « Fonction » écrit sur la cover.
- Tout le texte tient dans le cadre 3:4 du centre (y de 240 à 1680).

## Le son

La référence, ce sont les films produit Apple : le son se remarque à peine. La musique se pose dans TikTok.

- Bruitages très légers seulement, fabriqués par `video/source/sfx.py` (aucun fichier externe) : un clic feutré, une petite notification à deux notes, un souffle d'air. Crête vers -20 dB, pour passer sous la musique.
- Un son seulement sur un geste ou une bascule : un doigt qui touche, une coche, la capture, l'ouverture du vert, un « Le verdict est tombé ». Jamais un son par texte, jamais de pop, ding, tic-tac ou whoosh appuyé.
- Un souffle court et bas (`passe` dans `sfx.py`) à chaque changement de plan : sans lui, les plans s'enchaînent à sec (retour sur la Fonction 2, 7 décembre).
- Les sons de la compilation (`video/sfx/`) ont été jugés « trop goofy » : on ne les utilise plus.
- Une nouvelle vidéo, ou un minutage changé, veut dire de nouvelles lignes dans `CUES` de `sfx.py`. Le fichier à publier est `video/out/<nom>-son.mp4`.
- Pas de voix off pour l'instant (plus d'accès à ElevenLabs). Les `voix-off.md` et `video/source/voix.py` restent prêts au cas où. Donc la vidéo doit se comprendre entièrement en lisant.
- Toute donnée simulée qui se présente comme un fait (chiffres d'Internet, avis) porte une mention en petit en bas du plan (« Avis d'Internet simulés »).

## Le texte sous la vidéo

Il apporte ce que la vidéo ne montre pas, il ne la résume pas : l'histoire en une phrase sans spoiler, le casting, la durée, la date de sortie, d'où vient le film (roman, suite). Que des faits vérifiés, aucun avis inventé. Il finit par une question qui appelle un commentaire.

## Les notes (série L’avis du mercredi)

Une note dit la même chose que la phrase du critère, sinon elle sonne faux :
- ce qu'on trouve « pas ouf » (trop sage, trop appuyé, raté) : sous 6 ;
- ce qu'on trouve cool, sans plus : autour de 7 ;
- un critère vraiment incroyable : 8 et plus.
La moyenne des quatre critères donne la note, comme le mode Bitter ; la phrase « Moi vs Internet » se choisit d'après elle, et l'avis tapé doit rester raccord.

## Le texte à l'écran

- Au plus 3 mots par seconde pour les phrases à lire (le décor ne compte pas : initiales, axes, mails qui défilent, chiffres des tuiles). Vérifier avec `video/source/mots.cjs`.
- Une seule idée par plan. Une liste (ce qu'on adore, ce qui divise, ce qui déçoit) devient une seule ligne en grand.
- Pas de petite phrase d'explication sous un gros texte (« Plus de la moitié a noté : ça suffit », « Sur tous nos films notés en commun ») : si elle compte, elle passe dans le texte sous la vidéo.
- Ne pas donner la chute trop tôt (« Sans spoiler » au plan 3 de la Fonction 3 a été retiré : c'est la chute).
- Une question finale se pose seule et en grand ; les réponses possibles vont dans le texte sous la vidéo.
- Pas de point au milieu d'une phrase à l'écran (« Va le voir. Prends des mouchoirs. », « Bekhti est incroyable. Mais… ») : une virgule et on enchaîne, ou un retour à la ligne entre les deux idées.
- Laisser le temps de lire : un plan de texte tient au moins 1,5 s, l'affiche au moins 2 s, l'écran de fin près de 4 s (logo, nom, « Lien en bio »), arrivé en fondu doux.
- Vérifier les retours à la ligne sur la planche contact : un mot seul en début de ligne (« 1 / spoiler ») se corrige avec une espace insécable ou un `<br>`.

## Les 5 étapes, appliquées à The Bitter

D'après « The Psychology Behind Addictive Storytelling » (Tuan Le) : une vidéo qu'on regarde jusqu'au bout fait passer le spectateur par Stop, Stay, Feel, Finish, Send.

### 1. Stop : un format connu, puis une rupture
Le cerveau décide en moins d'une seconde, et il préfère ce qu'il a déjà vu (effet de simple exposition). Le style motion n'est pas un format : il faut glisser la vidéo dans un format que les gens reconnaissent, dessiné en motion.

Formats à reprendre :
- « Je note [film] sur 10 », critère par critère
- « Moi vs Internet » : ma note contre celle du public
- « POV : … »
- le Wrapped : un chiffre sur toi, révélé en grand
- « Le classement de ma bande », « Red flag / green flag », « Les gens qui… »

Puis casser la prédiction : une note qui surprend, un écart avec Internet, un gagnant inattendu.

### 2. Stay : une question dans les 2 premières secondes, la réponse à la fin
- Ouvrir une question (curiosité, « c'est moi », incrédulité) et ne pas y répondre avant la fin. Répondre trop tôt fait partir les gens.
- Ne pas montrer l'app ou le logo dans l'accroche : sinon la vidéo est rangée dans les pubs.
- Répondre tout de suite à « où suis-je, et pourquoi écouter ? ». Pour Le verdict, la preuve est le vrai compteur du propriétaire (« 312 films notés cette année ») en haut de l'écran.

### 3. Feel : la vie du spectateur, pas la fonctionnalité
- Remonter de « ce que c'est » (QR code lu) à « ce que ça fait » (plus besoin de fouiller ses mails) puis à « ce que ça veut dire » (ne plus être celui qui bloque la file).
- Des mots qu'on voit : lire le texte les yeux fermés ; si on n'imagine rien, réécrire.

### 4. Finish : tout ce qui est posé se paie, les plans s'enchaînent par « mais » ou « donc »
- Tout ce qu'on montre au début doit revenir plus tard (le contrôleur du début scanne le QR code à la fin ; le spoiler du début se fait masquer).
- Entre deux plans, « mais » ou « donc », jamais « et puis ». Une liste de fonctionnalités, c'est « et puis ».
- Un plan qui n'apporte rien de neuf est coupé. L'écran de fin dure 1,2 s : une fin courte fait boucler la vidéo.

### 5. Send : faire bien paraître celui qui partage
- La vidéo se raconte en une phrase.
- Une émotion forte : surprise ou humour. Une vraie chute par vidéo.
- Le texte sous la vidéo pousse à identifier quelqu'un (« Tag ton jumeau », « C'est qui qui met 4 dans ta bande ? »).

## Le contrôle avant de rendre une vidéo

Écrire les réponses dans `plans.md` de l'épisode, sous « Contrôle » :

1. **Format** : quel format connu ?
2. **Rupture** : qu'est-ce qui casse la prédiction ?
3. **Question** : laquelle, posée à quelle seconde, résolue à quelle seconde ?
4. **Enchaînement** : la suite des plans, chacun relié au précédent par « mais » ou « donc ».
5. **Chutes** : chaque élément posé au début, et le moment où il revient.
6. **Partage** : la phrase que dit celui qui envoie la vidéo à un ami.


Puis vérifier le rendu sur une planche contact à 2 images par seconde : rien ne se chevauche, chaque plan se lit, pas de vert fluo.
