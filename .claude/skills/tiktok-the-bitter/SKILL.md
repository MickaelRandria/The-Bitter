---
name: tiktok-the-bitter
description: Écrire, revoir ou animer une vidéo TikTok de The Bitter (séries « Le verdict » et « Fonctions », dossier video/). À utiliser avant d'écrire le découpage d'une nouvelle vidéo, quand on retouche une vidéo existante, ou quand on juge si une vidéo est prête à publier.
---

# Vidéos TikTok de The Bitter

Une vidéo tous les deux jours, en deux séries qui alternent :
- **Le verdict** : un film de la semaine, noté critère par critère (Écriture, Jeu, Visuel, Son) avec la vraie note du propriétaire après sa séance, puis comparé à « Ce qu'en dit Internet ».
- **Fonctions** : une galère de spectateur, puis une seule fonctionnalité de l'app.

Le fonctionnement technique (moteur, rendu MP4, planche, Notion) est dans `video/README.md`.

## Le style, qui ne change pas

- Motion produit, comme le Wrapped : formes et gros textes sur papier sable (#F2EFE9), bascule sur le vert de l'icône au moment fort, un doigt qui touche. Aucune capture d'écran de l'app.
- Pas de vert citron fluo (#D9FF00) en dehors du point du logo. Pas d'emoji. Des phrases qui sonnent parlées.
- Chaque plan reste à l'écran assez longtemps pour être lu : 3 à 4 secondes, peu de mots par plan.
- Les chiffres se révèlent en grand (compteurs, barres) plutôt que dans des écrans chargés de texte. Pas d'écran de jeu sombre rempli de texte (la Fonction 4 « Qui a mis cette note ? » a été écartée pour ça).
- Une seule fonctionnalité par vidéo. Toute donnée d'exemple (notes, pourcentages, chiffres d'Internet) est rangée dans un seul objet en bas du fichier et signalée comme à remplacer.

## Le son

- Seulement des transitions, légères : un souffle doux à chaque changement de plan, un souffle plus long et plus grave quand le vert s'ouvre. Rien d'autre : pas de pop, de clic, de ding, de tic-tac ni de bip (jugé trop cliché, « trop grossier »).
- Les souffles viennent de `video/sfx/` (les sons choisis par le propriétaire, pas d'autres) et sont posés par `video/source/sfx.py` : attaque adoucie, aigus coupés, crête à -12 dB pour passer sous la voix off et la musique.
- Une nouvelle vidéo, ou un minutage changé, veut dire de nouvelles coupes dans `CUES`.

## La voix off

Chaque épisode a un `voix-off.md`, à enregistrer par le propriétaire (dans l'éditeur TikTok, « Voix off », ou au téléphone puis posée au montage).

- À la première personne, comme un vocal à un pote, jamais comme une pub. Même histoire que la vidéo : question à 0 s, « mais » et « donc » entre les plans, la chute dite sur l'image qui la montre.
- La voix complète l'écran au lieu de le lire mot à mot : l'écran garde la phrase, la voix donne la note, l'émotion, la blague (« J'ai dormi », « Non ! » sur le spoiler). La vidéo doit rester compréhensible sans le son.
- Au plus 3 mots par seconde ; une réplique peut déborder sur le début du plan suivant. Silence sur les compteurs qui montent et sur l'écran de fin.
- Chaque réplique a sa seconde de départ, calée sur ce qui apparaît à l'écran, et une note de ton. Le texte d'un bloc est en dessous, pour s'entraîner.
- Toute donnée d'exemple dite à voix haute est signalée, et la voix off se réécrit en même temps que la vidéo.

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

Puis écrire `voix-off.md` (voir « La voix off ») et ajouter les coupes du plan dans `CUES` de `sfx.py`.

Puis vérifier le rendu sur une planche contact à 2 images par seconde : rien ne se chevauche, chaque plan se lit, pas de vert fluo.
