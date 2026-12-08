# La planche (artefact « Planches TikTok The Bitter »)

Page en ligne : https://claude.ai/artifact/7sPaJfUiBzU3kZmn7Mjs7q (slug `379feeac-31c1-4d6b-846f-8eb5d7061964`).

`build.py` lit `index.orig.html` (la page de départ, du 6 décembre), lui applique des retouches numérotées (`sub(ancien, nouveau)`, chaque ancien texte doit exister une seule fois ; l'ordre compte), met les images en `data:` (540 px) et les vidéos légères en Blob, puis écrit `index.html`.

    cd video/planche && python build.py

Hors git (affiches, photos, vidéos), à copier à la main d'un ordinateur à l'autre :

- `img/<pré>-<n>.jpg` : une image par plan, tirée de `video/episodes/<épisode>/NN.png` (préfixes : `v1` Verdict 1, `f1` Noter en groupe, `ab` Ton abo ciné, `f2` le billet, `f5` le jumeau) et `img/<pré>-cover.jpg` ;
- `video/*.mp4` : les vidéos en 1080 (copies de `video/out/...`) ;
- `f1-leger.mp4`, `ab-leger.mp4` : les versions légères (540 × 960) lues en Blob sur iPhone ;
- `index.html` : la page construite, à publier avec `img/` et `video/`.

Pour publier : outil `publish_files` de l'artefact, avec le slug ci-dessus et la dernière version comme `base_version` (la lire avec `get_artifact`).

Attention aux retouches : un `index()` qui cherche un texte présent dans plusieurs fiches (ex. « Avec la musique, pour vérifier le calage », dans F1 et F2) coupe la mauvaise fiche. Toujours viser un texte unique.

## L'onglet Suivi (depuis le 8 décembre)

Le suivi n'est plus écrit dans la page : il lit en direct la base de l'artefact, collection `videos` (une fiche par vidéo : `serie`, `num`, `titre`, `date`, `heure`, `seance` pour un Verdict, `statut`, `fiche` = onglet de la planche, `cover` = image de `img/`, `note`). La logique est dans `suivi.js`, le style dans `suivi.css` ; `build.py` les intègre.

- Statuts : `idee`, `montage`, `montee` (à valider), `validee` (programmée), `publiee`, `ecartee`.
- Automatique : une vidéo `montee` ou `validee` passe en `publiee` à son heure ; les 3 prochaines de la file sont toujours au moins `montage` (2 montées d'avance, 1 en cours). Le changement est enregistré dans la base par la page, quand le propriétaire l'ouvre.
- Le propriétaire change statut, date, heure ou note dans la feuille d'une vidéo ; « Copier la consigne » donne le texte pour ouvrir la conversation de montage.
- Depuis une conversation : outils `db_list` / `db_write` de l'artefact, collection `videos` (une écriture sur une fiche existante demande sa `version`).
- Une vidéo montée : passer sa fiche à `montee`, ajouter sa cover dans `img/` et son onglet dans `build.py`.
