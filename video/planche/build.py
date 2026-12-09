# Rangé dans video/planche/ (voir README.md). Avant le 8 décembre, il vivait dans un dossier temporaire.
# Construit index.html de la planche : nouvelle fiche Fonction 1, calendrier à jour,
# images en data: (petites, 540 px) pour que l'app iPhone les affiche, vidéo F1 légère en Blob.
import base64, io, json, re, sys
from pathlib import Path
from PIL import Image

D = Path(__file__).parent
h = (D / 'index.orig.html').read_text(encoding='utf-8')

def sub(old, new):
    global h
    assert h.count(old) == 1, old[:80]
    h = h.replace(old, new)

# 1. Calendrier
cal_old = h[h.index('const CAL=`'):h.index('</table></div>`;') + len('</table></div>`;')]
sub(cal_old, '''const CAL=`<div class="box"><h2>Le rythme des deux séries</h2><table class="cal">
<tr><td>dim. 6 déc.</td><td class="v">Le verdict 1 · Changer l’eau des fleurs, publié</td></tr>
<tr><td>mar. 8</td><td>Fonction 1 · Noter en groupe, vers 19 h</td></tr>
<tr><td>mer. 9</td><td>Story Dune ou Avengers · sortie de Changer l’eau des fleurs</td></tr>
<tr><td>jeu. 10</td><td>Fonction 2 · L’abonnement ciné, à fabriquer</td></tr>
<tr><td>sam. 12</td><td>Fonction 3 · Le billet, vidéo prête</td></tr>
<tr><td>lun. 14</td><td>Fonction 4 · Ton jumeau ciné, vidéo prête</td></tr>
<tr><td>mer. 16</td><td>Séance de Dune : Troisième partie, sortie le jour même</td></tr>
<tr><td>jeu. 17</td><td class="v">Le verdict 2 · Dune : Troisième partie</td></tr>
<tr><td>sam. 19</td><td>Fonction 5 · On se fait un ciné ? (proposé)</td></tr>
<tr><td>lun. 21</td><td>Fonction 6 · Quoi regarder ce soir (proposé)</td></tr>
</table></div>`;''')

# 2. Verdict 1 : publié
sub("'À publier le <b>dimanche 6 décembre</b>','Couleur : <b>celle de l’affiche</b>'",
    "'Publié le <b>dimanche 6 décembre</b>','Couleur : <b>celle de l’affiche</b>'")
sub("'<b>1080 × 1920</b>, 20,8 s, 60 i/s','À publier le <b>mardi 8 décembre</b>'",
    "'<b>1080 × 1920</b>, 20,8 s, 60 i/s','À publier le <b>jeudi 10 décembre</b>'")

# 3. Nouvelle fiche Fonction 1
a = h.index("{id:'fonction-1',")
b = h.index("{id:'fonction-2',")
f1 = r"""{id:'fonction-1',tab:'<b>Fonction 1</b> · Noter en groupe',pre:'f1',
 title:'Fonction 1 : on sort du ciné, personne n’est d’accord',
 lead:'Premier épisode de la série des fonctionnalités. On part d’une galère que tout le monde connaît, et <b>les Espaces arrivent comme la réponse</b> : chacun note de son côté, le verdict du groupe tombe, on voit qui a mis quoi, critère par critère, et on le partage en story.',
 video:'video/fonction-1-musique.mp4',blob:'F1V',alt:'video/fonction-1.mp4',
 videoNote:'<b>Avec la musique, pour vérifier le calage.</b> 41 s. French Riviera (RimK &amp; L2B, instrumental) démarre à <b>1:06</b> du morceau : la basse revient à 12,2 s, pile sur la bascule verte du 6,7, puis chaque changement de plan tombe sur une mesure, et la basse se coupe sur l’écran de fin. Pour publier : la version sans musique, puis le morceau remis dans TikTok à 1:06.',
 facts:['<b>1080 × 1920</b>, 41 s, 60 i/s','À publier le <b>mardi 8 décembre</b>, vers 19 h','Couleur : <b>le vert de l’icône</b>','Validée le 6 décembre'],
 warn:'Le groupe, ses notes et ses prénoms sont des données de démonstration, avec des photos de banque d’images libre. Dune : Deuxième partie prépare le Verdict 2, sur la Troisième partie qui sort le 16.',
 cap:'Sur The Bitter, tu crées un Espace avec ta bande : chacun note les films que vous voyez ensemble, critère par critère, et vous comparez vos notes. Le verdict du groupe tombe dès que plus de la moitié a noté. C’est qui le Lucas de ta bande ? Lien en bio.',
 tags:'#dune #cinema #entrepotes #critiquefilm #thebitter',
 shots:[
 [0,2.9,'L’accroche','avant la batterie',[['Texte','« On sort du ciné. Personne n’est d’accord. », qui se met au point en montant. Rien de l’app pour l’instant.']]],
 [2.9,6.2,'Quatre avis','un visage par frappe',[['Objet','Quatre visages avec leur prénom, chacun avec son avis en bulle, posés de travers.']]],
 [6.2,9.8,'Chacun note','une coche par frappe',[['Objet','Les bulles s’effacent, les visages glissent jusqu’à leur place dans la rangée. Une coche verte par note, Sarah reste grise.'],['Dans l’app','Plus de la moitié du groupe suffit. À quatre, trois notes.']]],
 [9.8,12.2,'Le verdict est tombé','la coupure',[['Objet','La notification de l’app descend : « Le verdict est tombé », « Dune, deuxième partie ». Petite notif sonore.']]],
 [12.2,15.9,'La note du groupe','le drop',[['Bascule','Le fond passe au vert de l’icône, l’affiche monte, la note défile jusqu’à 6,7/10, sur le retour de la basse.']]],
 [15.9,21.3,'Qui a mis quoi','un point par frappe',[['Objet','La réglette de 0 à 10 : une pastille par membre, la note du public en pointillé.'],['Chute','« J’ai dormi » revient au-dessus du 4 de Lucas, puis « Lucas, on doit parler. »']]],
 [21.3,25.7,'Critère par critère','un critère par frappe',[['Objet','La fiche du verdict en grand, une pastille par personne sur chaque critère.'],['Texte','La ligne Écriture se surligne : « 6 points d’écart sur l’écriture. »']]],
 [25.7,30,'Les rôles','deux frappes',[['Bascule','Fond vert, façon Wrapped : « La plus généreuse, Inès, 9,0 », puis « Le plus sévère, Lucas, 4,0 ».']]],
 [30,32.6,'La story','tenu',[['Objet','La carte de la story. Le doigt touche « Partager en story », la carte s’agrandit en s’effaçant.']]],
 [32.4,36.5,'La story partagée','la bascule',[['Objet','Un téléphone s’approche et montre la story en plein écran : affiche, « Le verdict est tombé », 6,7/10, les quatre visages avec leur note, le logo.']]],
 [36.5,41,'La fin','la basse se coupe',[['Forme','Logo, « The Bitter. » et « Lien en bio », chacun à son tour, comme le Verdict 1.']]]],
 foot:CAL+`<div class="box"><h2>Les règles de la série</h2><ul><li><b>Une galère dans la première seconde</b>, la fonctionnalité n’arrive qu’après.</li><li><b>Une seule fonctionnalité par vidéo</b>, montrée jusqu’au bout.</li><li><b>Le vert de l’icône</b> pour la série, la couleur du film pour le Verdict.</li><li><b>Une question à la fin</b> qui fait parler de son groupe d’amis.</li></ul></div>`},
"""
h = h[:a] + f1 + h[b:]

# 3 bis. Textes des prochaines vidéos : ce que fait la fonctionnalité, une question, « Lien en bio » (retours du Verdict 1)
sub("cap:'Le contrôleur attend, toute la file souffle et tu fouilles tes mails ? Une capture de ton billet UGC ou mk2 suffit. Le jour J, un geste, bip, tu passes. Tag celui qui bloque toujours la file.'",
    "cap:'Sur The Bitter, une capture de ton billet UGC ou mk2 suffit : l’app retrouve la séance, lit le QR code et la range dans ton calendrier. Le jour J, ton billet s’ouvre en un geste depuis « Ta place ». Tag celui qui bloque toujours la file. Lien en bio.'")
sub("cap:'Tu lis 200 avis avant d’aller voir un film et tu tombes sur la fin ? The Bitter les lit pour toi : la note du public, celle de la presse, ce qui divise, et zéro spoiler.'",
    "cap:'Sur chaque fiche de film, The Bitter lit les avis à ta place : la note du public, celle de la presse, ce qu’on adore, ce qui divise, sans spoiler. Une fois le film noté, la carte se replie pour ne pas influencer ta note. Tu lis les avis avant d’y aller, toi ? Lien en bio.'")
sub("cap:'Dans ta bande, qui a vraiment les mêmes goûts que toi ? Spoiler : pas celle que tu crois. Tag ton jumeau ciné.'",
    "cap:'Dans les Stats de The Bitter, l’onglet Amis compare tes notes à celles de ta bande, sur les films notés en commun dans vos Espaces : ton pourcentage d’accord avec chacun, et ton jumeau ciné. C’est qui, le tien ? Tag-le. Lien en bio.'")

# 3 ter. Le texte prêt à copier, avec les hashtags
sub('<div class="side"><div class="box caption"><small>Texte sous la vidéo</small><p>${E.cap}</p><p style="color:var(--mute);font-size:14px">${E.tags}</p></div></div>',
    '<div class="side"><div class="box caption"><small>Texte sous la vidéo, prêt à coller dans TikTok</small><p class="ready" id="ready">${E.cap}\n\n${E.tags}</p><button class="btn main" id="copy" style="margin-top:12px">Copier le texte</button></div></div>')
sub("  $('foot').innerHTML=E.foot;\n",
    "  $('foot').innerHTML=E.foot;\n  $('copy').onclick=()=>{const s=E.cap+'\\n\\n'+E.tags,ok=()=>{$('copy').textContent='Copié'};"
    "(navigator.clipboard?navigator.clipboard.writeText(s).then(ok,sel):sel());function sel(){const r=document.createRange();r.selectNodeContents($('ready'));const g=getSelection();g.removeAllRanges();g.addRange(r);$('copy').textContent='Sélectionné, copie-le'}};\n")
sub('.note{font-size:13px;color:#78716c;margin-top:26px}',
    '.note{font-size:13px;color:#78716c;margin-top:26px}\n.ready{white-space:pre-wrap;-webkit-user-select:all;user-select:all;background:#0f0e0d;border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-top:8px!important}\n'
    '.top.board{grid-template-columns:minmax(0,1fr)}.top.board .stagebox{display:none}\n'
    '.kan{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:18px;margin-top:26px;align-items:start}\n'
    '.col h3{margin:0;font-size:15px;font-weight:800;display:flex;justify-content:space-between;border-bottom:1px solid var(--line);padding-bottom:8px}.col h3 span{color:var(--mute);font-weight:600}\n'
    '.card{display:block;background:var(--panel);border:1px solid var(--line);border-left:4px solid var(--c,#444);border-radius:12px;padding:11px 13px;margin-top:10px;color:#fff;text-decoration:none}\n'
    'a.card:hover{background:#1d1b1a}.card b{display:block;font-size:14.5px;line-height:1.3}.card small{display:block;color:var(--mute);font-size:12.5px;margin-top:4px}.card i{font-style:normal;color:#f5e2a8;font-size:12.5px;display:block;margin-top:4px}')

# 3 quater. La page de suivi
sub("const EPS=[", r"""const BOARD=[];
const boardHTML=()=>`<h1>Le suivi des vidéos</h1><p class="lead">Toutes les vidéos des deux séries, de la publiée à l’idée. Touche une vidéo pour ouvrir sa planche. Les idées « à faire » viennent des écrans de l’app : à confirmer avant d’écrire la vidéo.</p><div class="kan">${BOARD.map(([h,c,l])=>`<div class="col"><h3>${h}<span>${l.length}</span></h3>${l.map(([id,ti,sub,w])=>`<${id?`a href="#${id}"`:'div'} class="card" style="--c:${c}"><b>${ti}</b><small>${sub}</small>${w?`<i>${w}</i>`:''}</${id?'a':'div'}>`).join('')}</div>`).join('')}</div>`;
const EPS=[
{id:'suivi',tab:'<b>Suivi</b> · toutes les vidéos',board:true},""")
sub("function render(){\n", "function render(){\n  document.querySelector('.top').classList.toggle('board',!!E.board);\n  if(E.board){$('info').innerHTML=boardHTML();$('reel').innerHTML='';$('foot').innerHTML=CAL;document.querySelectorAll('.tab[data-go]').forEach(t=>t.classList.toggle('on',t.dataset.go===E.id));return}\n")
sub("document.addEventListener('keydown',e=>{", "document.addEventListener('keydown',e=>{if(E.board)return;")

# 3 quinquies. Covers des Fonctions
for n in (1,2,3,5):
    sub(f"pre:'f{n}',", f"pre:'f{n}',cover:'f{n}-cover',")
sub('<br><br><a href="${E.video}" target="_blank"', '${E.cover?`<br><br><b>Cover</b> (à choisir dans TikTok au moment de publier)<br><img src="img/${E.cover}.jpg" data-img="${E.cover}" style="width:220px;border-radius:14px;margin-top:10px">`:""}<br><br><a href="${E.video}" target="_blank"')

# 3 sexies. Nouvelle liste des Fonctions (7 décembre) : l'abonnement en 2, le billet en 3, le jumeau en 4, « les avis » écartée.
# Les fichiers gardent leur ancien nom (motion-f2 = le billet, motion-f5 = le jumeau) ; seuls les numéros affichés changent.
a = h.index("{id:'fonction-3',"); b = h.index("{id:'fonction-5',")
h = h[:a] + h[b:]
sub("{id:'fonction-2',tab:'<b>Fonction 2</b> · Le billet'", "{id:'fonction-3',tab:'<b>Fonction 3</b> · Le billet'")
sub("title:'Fonction 2 : le billet", "title:'Fonction 3 : le billet")
sub("'À publier le <b>jeudi 10 décembre</b>'", "'À publier le <b>samedi 12 décembre</b>'")
sub("{id:'fonction-5',tab:'<b>Fonction 5</b> · Ton jumeau ciné'", "{id:'fonction-4',tab:'<b>Fonction 4</b> · Ton jumeau ciné'")
sub("title:'Fonction 5 : ton jumeau ciné'", "title:'Fonction 4 : ton jumeau ciné'")
sub("Même bande que les Fonctions 1 et 3.", "Même bande que la Fonction 1.")
sub("const UPCOMING=['<b>Le verdict 2</b> · Dune : Troisième partie, à venir'];",
    "const UPCOMING=['<b>Fonction 2</b> · L’abonnement ciné, à venir','<b>Le verdict 2</b> · Dune : Troisième partie, à venir'];")
a = h.index("const BOARD=["); b = h.index("const boardHTML")
h = h[:a] + """const BOARD=[
 ['Publiées','#7fb38f',[['verdict-1','Le verdict 1 · Changer l’eau des fleurs','Publiée le dimanche 6 décembre']]],
 ['Validée, programmée','#A7D7B8',[['fonction-1','Fonction 1 · Noter en groupe','Mardi 8 décembre, vers 19 h · cover et texte prêts']]],
 ['À fabriquer','#e08a5a',[['','Fonction 2 · Ton abonnement ciné est-il rentabilisé ?','Jeudi 10 décembre · dans une nouvelle conversation','Les deux côtés : j’ai un abonnement, il est rentabilisé ? Je n’en ai pas, j’y gagnerais ? Avec de vraies sorties ciné récentes et leurs vrais prix, avec et sans abonnement.']]],
 ['Prêtes, à revoir avant de publier','#d6b35a',[
   ['fonction-3','Fonction 3 · Le billet','Samedi 12 décembre · cover et texte prêts','À valider'],
   ['fonction-4','Fonction 4 · Ton jumeau ciné','Lundi 14 décembre · cover et texte prêts','À valider']]],
 ['En préparation','#8aa4d6',[['','Le verdict 2 · Dune : Troisième partie','Séance le mercredi 16, publication le jeudi 17']]],
 ['À faire, dans l’ordre','#9a958b',[
   ['','Fonction 5 · On se fait un ciné ?','Samedi 19 (proposé) · trois créneaux pris dans les vraies séances, l’autre choisit d’un geste'],
   ['','Fonction 6 · Quoi regarder ce soir','Lundi 21 (proposé) · décrire son envie en une phrase'],
   ['','Fonction 7 · Gratuit et légal','Ce qui se regarde gratuitement en France, et où'],
   ['','Ton année ciné, façon Wrapped','Fin décembre']]],
 ['Écartées','#6b6560',[
   ['','Les avis, sans spoiler (ancienne Fonction 3)','Pas un besoin assez fort pour une vidéo ; le Verdict montre déjà « Ce qu’en dit Internet ».'],
   ['','Qui a mis cette note ?','Écran de jeu sombre, trop de texte.']]]];
""" + h[b:]

# 3 septies. Fonction 2 · l'abonnement ciné (fabriquée le 7 décembre) : fiche avant le billet, suivi et calendrier à jour.
f2 = r"""{id:'fonction-2',tab:'<b>Fonction 2</b> · Ton abo ciné',pre:'ab',cover:'ab-cover',
 title:'Fonction 2 : ton abonnement ciné est-il rentabilisé ?',
 lead:'Les deux côtés du même abonnement, avec <b>les vraies cartes, les vrais prix et les vraies affiches</b> : en décembre, sans carte, cinq films coûtent 79,50 € au lieu de 23,90 € ; en janvier, l’abonné qui ne voit qu’un film perd 8 €. Tout se joue à 2 séances par mois, et <b>The Bitter compte pour toi</b>. Version 5 (9 décembre) : <b>raccord avec la série</b>, c’est <b>mon</b> décembre (Behemoth! déjà vu et noté 7,1 dans l’avis du mercredi 2, Dune 3 le 16 à 13 h, la séance de la Fonction 4), et <b>chaque écran tient plus longtemps</b> pour qu’on ait le temps de lire.',
 video:'video/fonction-2-abonnement-musique.mp4',blob:'ABV',
 videoNote:'<b>Avec la musique, tout calé sur le beat.</b> 36,6 s. René Caovilla (Gambi) démarre à <b>0:42,0</b> du morceau (deux temps plus tôt qu’en version 4, pour laisser l’accroche respirer) : la basse se coupe sur Behemoth!, puis les quatre « claque » posent les quatre autres affiches dans la grille de « Mon décembre », <b>le dernier sur Jumanji</b>. La basse revient sur « Sans abonnement » ; chaque place tombe sur un temps (128 par minute), les gros chiffres battent sur la grosse caisse, et la carte passe à « rentabilisé » pile quand la basse revient après le break. Pour publier : la version sans musique, puis le morceau remis dans TikTok à 0:42,0.',alt:'video/fonction-2-abonnement.mp4',
 facts:['<b>1080 × 1920</b>, 36,6 s, 60 i/s','À publier le <b>vendredi 11 décembre</b>','Couleur : <b>papier sable, puis le vert de l’icône</b>','Tarifs relevés le 7 décembre'],
 warn:'Vrais chiffres : UGC Illimité 23,90 € par mois, CinéPass Pathé au même prix, place plein tarif à l’UGC Ciné Cité Les Halles 15,90 €, dates de sortie de décembre 2026 d’après AlloCiné. Raccord : Behemoth! 7,1 (avis 2), Dune 3 le mer. 16 à 13 h (Fonction 4). Les cartes UGC et Pathé sont les vraies, découpées dans l’image fournie (montage-illimite). Seules les économies de l’année (143,10 €) sont un exemple, signalé à l’écran.',
 cap:'UGC Illimité et CinéPass Pathé coûtent tous les deux 23,90 € par mois. Une place plein tarif aux Halles, c’est 15,90 € : l’abonnement est rentabilisé dès la 2e séance du mois. Dans The Bitter, tu entres ton abonnement et le prix de ta place, tu notes tes films, et l’app compte tes séances, ce qui te manque pour le rentabiliser et ce que tu as économisé. Tarifs relevés le 7 décembre. Et toi, combien de séances ce mois-ci ? Tag celui qui paie l’abo pour rien. Lien en bio.',
 tags:'#cinema #ugc #pathe #abonnement #thebitter',
 shots:[
 [0,3.74,'L’accroche','les cartes tombent',[['Objet','Les vraies cartes UGC Illimité et CinéPass Pathé tombent en tournant. « 23,90 € par mois. Rentable ? » reste à l’écran près de 2 s.']]],
 [3.74,5.68,'Mon décembre','la basse se coupe, puis un « claque » par affiche',[['Objet','« Mon décembre » : Behemoth! arrive quand la basse se coupe, avec sa pastille verte « Vu · 7,1 » (l’avis du mercredi 2). Puis une affiche par « claque » : Astérix (2 déc.), Dune 3 (16 déc.)…']]],
 [5.68,7.13,'','la grille reste lisible',[['Objet','…Avengers (16 déc.), Jumanji (23 déc.) sur le dernier claque. Les cinq affiches et leurs dates restent ensemble 1,5 s, jusqu’au retour de la basse.']]],
 [7.13,10.88,'Sans abonnement','la basse revient, une place par temps',[['Objet','Les cinq places tombent en pile, chacune avec son affiche et son talon à 15,90 €. Le compteur monte jusqu’à 79,50 €. Source en petit.']]],
 [10.88,12.9,'Avec la carte','une place par demi-temps',[['Objet','La carte UGC monte du bas ; les places plongent dedans une par une, le compteur redescend…']]],
 [12.9,15.1,'','la notif, tenue 2 s',[['Objet','…jusqu’à 23,90 €. Pastille verte : « 55,60 € de gagnés ». Le côté de celui qui n’est pas abonné.']]],
 [15.1,19.32,'Mais janvier','une ligne par temps',[['Objet','Le mois de janvier apparaît case par case ; une seule case porte une affiche. « 1 film · 15,90 € », « payé 23,90 € », pastille rouge « − 8 € perdus », tenue 2 s. Le côté de l’abonné.']]],
 [19.32,21.66,'Donc, le seuil','la basse se coupe sur le 2',[['Objet','Un 2 géant, Behemoth! et Dune 3 de part et d’autre. « séances par mois, et c’est rentable. »']]],
 [21.66,25.41,'The Bitter compte','le break, sans basse',[['Bascule','Fond vert. La carte de l’app : UGC Illimité, « Encore 1 séance pour rentabiliser ton abonnement ». Ma séance du mois : Behemoth!, « Vu · 7,1 ».']]],
 [25.41,28.7,'Rentabilisé','la basse revient',[['Objet','Le doigt ajoute Dune 3, « 16 déc. · 13 h » (la séance de la Fonction 4), la deuxième barre se remplit, « 7,90 € économisés ce mois-ci », tenu plus de 2 s.']]],
 [28.7,32.45,'La réponse','le compteur',[['Bascule','Sur un mur d’affiches qui glisse : « Depuis janvier, 143,10 € économisés. » Mention « Exemple ».']]],
 [32.45,36.65,'La fin','fondu doux',[['Forme','Logo, « The Bitter. » et « Lien en bio ».']]]],
 foot:CAL+`<div class="box"><h2>Contrôle</h2><ul><li><b>Format</b> : le calcul « ça vaut le coup ? » avec les vraies cartes et les vraies affiches, puis un chiffre révélé façon Wrapped.</li><li><b>Rupture</b> : la même carte fait gagner 55,60 € en décembre et perdre 8 € en janvier.</li><li><b>Question</b> posée à 2 s, résolue à 28,7 s.</li><li><b>Chutes</b> : la carte UGC du début avale les places ; Dune 3, posé dans « Mon décembre », est la séance qui rentabilise, celle du 16 à 13 h qu’on retrouve dans la Fonction 4.</li><li><b>Fil rouge</b> : Behemoth! revient avec ma note de l’avis 2 (7,1).</li><li><b>Partage</b> : « T’as l’abo UGC ? Faut y aller deux fois par mois, sinon tu perds de l’argent. »</li></ul></div>`},
"""
a = h.index("{id:'fonction-3',tab:'<b>Fonction 3</b> · Le billet'")
h = h[:a] + f2 + h[a:]
sub("const UPCOMING=['<b>Fonction 2</b> · L’abonnement ciné, à venir','<b>Le verdict 2</b>", "const UPCOMING=['<b>Le verdict 2</b>")
sub("<tr><td>jeu. 10</td><td>Fonction 2 · L’abonnement ciné, à fabriquer</td></tr>", "<tr><td>jeu. 10</td><td>Fonction 2 · Ton abo ciné, vidéo à valider</td></tr>")
sub(" ['À fabriquer','#e08a5a',[['','Fonction 2 · Ton abonnement ciné est-il rentabilisé ?','Jeudi 10 décembre · dans une nouvelle conversation','Les deux côtés : j’ai un abonnement, il est rentabilisé ? Je n’en ai pas, j’y gagnerais ? Avec de vraies sorties ciné récentes et leurs vrais prix, avec et sans abonnement.']]],\n", "")
sub("   ['fonction-3','Fonction 3 · Le billet','Samedi 12 décembre · cover et texte prêts','À valider'],",
    "   ['fonction-2','Fonction 2 · Ton abonnement ciné est-il rentabilisé ?','Jeudi 10 décembre · fabriquée le 7, cover et texte prêts','À valider : version 4, musique de Gambi calée sur le beat'],\n   ['fonction-3','Fonction 3 · Le billet','Samedi 12 décembre · cover et texte prêts','À valider'],")

# 3 octies. Le suivi refait (8 décembre) : dans le langage de l'app, en direct depuis la base « videos » de la planche.
# La logique est dans suivi.js, le style dans suivi.css. Nouveau calendrier : un Verdict 2 sur une sortie du 9 décembre,
# Dune passe en Verdict 3 (le film du Verdict 2 est Behemoth!, choisi le 8).
# Planning revu le 8 au soir : Behemoth! avancé au mercredi 9, puis une vidéo tous les deux jours
# (abo ciné ven. 11, billet dim. 13, jumeau mar. 15, Dune jeu. 17, on se fait un ciné sam. 19, quoi regarder lun. 21).
sub("</style>", (D / 'suivi.css').read_text(encoding='utf-8') + "</style>")
sub("const BOARD=[", (D / 'suivi.js').read_text(encoding='utf-8') + "\nconst BOARD=[")
sub("$('info').innerHTML=boardHTML();$('reel').innerHTML='';$('foot').innerHTML=CAL;",
    "$('info').innerHTML='<div id=\"sv\"></div>';SV.mount($('sv'));$('reel').innerHTML='';$('foot').innerHTML='';")
sub("<title>Planches TikTok The Bitter</title>",
    "<title>Planches TikTok The Bitter</title>\n<meta name=\"claude:search\" content=\"Planche de montage et suivi des vidéos TikTok de The Bitter, une app de notes de films. On y lit chaque vidéo en animatique, plan par plan, avec son texte à publier. L’onglet Suivi montre la file de publication en direct : covers en grand, vidéos montées d’avance, statuts et dates modifiables dans une feuille.\">")
sub("{id:'suivi',tab:'<b>Suivi</b> · toutes les vidéos',board:true}", "{id:'suivi',tab:'<b>Suivi</b> · la file',board:true}")
sub("'À publier le <b>mardi 8 décembre</b>, vers 19 h'", "'Publiée le <b>mardi 8 décembre</b>, vers 19 h'")
sub("'À publier le <b>lundi 14 décembre</b>'", "'À publier le <b>dimanche 13 décembre</b>'")
sub("'À publier le <b>samedi 12 décembre</b>'", "'À publier le <b>dimanche 13 décembre</b>'")
sub("Dune : Deuxième partie prépare le Verdict 2, sur la Troisième partie qui sort le 16", "Dune : Deuxième partie prépare le Verdict 3, sur la Troisième partie qui sort le 16")
sub("const UPCOMING=['<b>Le verdict 2</b> · Dune : Troisième partie, à venir'];",
    "const UPCOMING=['<b>Le verdict 2</b> · Behemoth!','<b>Le verdict 3</b> · Dune : Troisième partie'];")
a = h.index('const CAL=`'); b = h.index('</table></div>`;') + len('</table></div>`;')
h = h[:a] + '''const CAL=`<div class="box"><h2>Le rythme des deux séries</h2><p style="margin:0 0 10px;color:var(--mute);font-size:14px">Un avis chaque mercredi, jour des sorties, et une Fonction le vendredi et le dimanche. Les Fonctions suivent le benchmark du 9 décembre : d’abord celles qu’aucun concurrent ne propose. L’état en direct est dans l’onglet Suivi.</p><table class="cal">
<tr><td>dim. 6 déc.</td><td class="v">Le verdict 1 · Changer l’eau des fleurs, publié</td></tr>
<tr><td>mar. 8</td><td>Fonction 1 · Noter en groupe, publiée</td></tr>
<tr><td>mer. 9</td><td class="v">L’avis du mercredi 2 · Behemoth!</td></tr>
<tr><td>ven. 11</td><td>Fonction 2 · Ton abo ciné</td></tr>
<tr><td>dim. 13</td><td>Fonction 3 · Ton jumeau ciné</td></tr>
<tr><td>mer. 16</td><td class="v">L’avis du mercredi 3 · Dune : Troisième partie (séance le jour de la sortie, vers 21 h)</td></tr>
<tr><td>ven. 18</td><td>Fonction 4 · Le billet, refait : une capture, toute ta soirée est prête</td></tr>
<tr><td>dim. 20</td><td>Fonction 5 · On se fait un ciné ? (proposé)</td></tr>
<tr><td>mer. 23</td><td class="v">L’avis du mercredi 4 · film à choisir dans les sorties</td></tr>
<tr><td>ven. 25</td><td>Fonction 6 · Le rappel de séance, avec le trajet</td></tr>
<tr><td>dim. 27</td><td class="v">Ton année ciné, façon Wrapped (proposé)</td></tr>
<tr><td>mer. 30</td><td class="v">L’avis du mercredi 5 · film à choisir dans les sorties</td></tr>
<tr><td>ven. 1er janv.</td><td>Fonction 7 · La note à chaud</td></tr>
<tr><td>dim. 3</td><td>Fonction 8 · Les bandes originales</td></tr>
<tr><td>mer. 6</td><td class="v">L’avis du mercredi 6 · film à choisir dans les sorties</td></tr>
<tr><td>ven. 8</td><td>Fonction 9 · Ton profil de critique</td></tr>
<tr><td>dim. 10</td><td>Fonction 10 · Quoi regarder ce soir</td></tr>
</table></div>`;''' + h[b:]

# 3 nonies. Le verdict 2 · Behemoth! (fabriqué le 8 décembre) : fiche entre la Fonction 2 et le billet.
v2 = r"""{id:'verdict-2',tab:'<b>Le verdict 2</b> · Behemoth!',pre:'v2',cover:'v2-cover',
 title:'Le verdict 2 : Behemoth!, neuf compositeurs pour un film',
 lead:'Le film de Tony Gilroy avec Pedro Pascal, en violoncelliste. <b>Neuf compositeurs de légende pour une seule musique</b> : on ouvre là-dessus, et la réponse tombe au critère Son. Ta note, 7,1, est au-dessus de la France (6,2 et 6,4) et <b>pile celle de la presse américaine</b> (Metacritic 71).',
 video:'video/verdict-2.mp4',blob:'V2V',
 videoNote:'<b>Avec la musique, tout calé sur le beat.</b> 38,9 s. Make Mine Salty (The Behemoth! Collective, Haley Reinhart) démarre à <b>1:09,5</b> du morceau : chaque coupe tombe sur un temps (89 par minute), la basse se retire sur « J’ai tendu l’oreille », chaque critère arrive sur une frappe, puis la musique se coupe : <b>les trois points du « Le verdict » s’allument sur les trois coups dans le silence</b>, et le groupe revient pile sur le 7,1. Pour publier : la version sans musique, puis le morceau remis dans TikTok à 1:09,5.',
 facts:['<b>1080 × 1920</b>, 38,9 s, 60 i/s','En salle depuis le <b>mercredi 2 décembre</b>','À publier le <b>mercredi 9 décembre</b>','Couleur : <b>le bleu canard de l’affiche</b>'],
 warn:'<b>Vraies notes</b> : les tiennes (écriture 7, jeu 8, visuel 5,5, son 8, moyenne 7,1) et celles d’Internet relevées le 8 décembre : AlloCiné spectateurs 3,1/5 (188 notes) et presse 3,2/5 (25 titres), soit 6,2 et 6,4 sur 10 ; Metacritic 71/100 (45 critiques). SensCritique n’a pas de fiche pour ce film et IMDb n’a pas pu être lu. Cover : repère de série proposé, le numéro en point de liste comme les Fonctions (« 2. Ma note ? »).',
 cap:'Behemoth!, de Tony Gilroy (Michael Clayton, la série Andor), en salle depuis le 2 décembre. Pedro Pascal y joue un violoncelliste qui rentre à Los Angeles après vingt ans de tournées ; il a appris le violoncelle pour le rôle. La musique est signée par neuf compositeurs, dont Michael Giacchino, Alan Silvestri et James Newton Howard, et l’Académie des Oscars l’a jugée inéligible pour cette raison. 2 h 07. Tu l’as vu ? Tu lui mets combien ? Note tes films sur The Bitter, lien en bio.',
 tags:'#behemoth #pedropascal #tonygilroy #critiquefilm #cinema #thebitter',
 shots:[
 [0,3.4,'L’accroche','',[['Texte','« Moi vs Internet », puis « Neuf compositeurs », leurs neuf noms en pastilles, « sur un seul film. » et « Ça donne quoi ? ».']]],
 [3.4,5.12,'Le film','le cercle s’ouvre, sur un temps',[['Objet','L’affiche monte sur son propre flou, « Tony Gilroy, avec Pedro Pascal » dessous.']]],
 [5.12,6.7,'J’ai tendu l’oreille','la basse se retire',[['Mouvement','L’affiche part en haut à gauche, la phrase arrive.'],['Texte','La relance garde les neuf compositeurs en tête jusqu’au critère Son.']]],
 [6.7,10.4,'Écriture · 7','la carte sur le temps fort, une frappe',[['Objet','La carte de notation de l’app, curseur bleu canard.'],['Texte','« Un puzzle de souvenirs, malin et prenant. »']]],
 [10.4,12.65,'Jeu · 8','une frappe',[['Texte','« Pedro Pascal porte tout, archet compris. »']]],
 [12.65,13.97,'Visuel · 5,5','une frappe',[['Texte','« Propre, sans plus. »']]],
 [13.97,16.07,'Son · 8','la réponse à l’accroche',[['Texte','« Neuf compositeurs, et ça s’entend. »']]],
 [16.07,17.6,'L’attente','la musique se coupe',[['Objet','Les quatre curseurs restent, la pilule « Le verdict » arrive sur le premier coup.'],['Mouvement','Ses trois points s’allument un à un sur les trois coups suivants.']]],
 [17.6,19.68,'La note','le groupe revient',[['Bascule','Le fond passe sur l’affiche floutée, la note défile jusqu’à 7,1.']]],
 [19.68,25.65,'Mon avis','',[['Texte','« Des plans un peu sages, » puis « mais Pascal et la musique sont exceptionnels. », tapé lettre par lettre.'],['Geste','Tap sur « Publier », qui passe au bleu « Publié ».']]],
 [25.65,30.99,'Ce qu’en dit Internet','la chute',[['Objet','La carte : « Mitigé en France », 6,2 (spectateurs), 6,4 (presse), 7,1 (presse américaine) en bleu.'],['Texte','« Pile comme les Américains. »']]],
 [30.99,34.2,'La question','',[['Texte','« Et toi, tu mets combien ? », seule et en grand.']]],
 [33.9,38.9,'La fin','fondu, la musique s’éteint',[['Forme','Logo, « The Bitter. » et « Lien en bio ».']]]],
 foot:CAL+`<div class="box"><h2>Contrôle</h2><ul><li><b>Format</b> : « Je note Behemoth! sur 10 » et « Moi vs Internet ».</li><li><b>Rupture</b> : la France boude (6,2 et 6,4), ta note tombe pile sur celle de la presse américaine (7,1).</li><li><b>Question</b> « Ça donne quoi ? » posée à 2 s, résolue au Son (14 s), puis « qui a raison ? » résolue à 27 s.</li><li><b>Chutes</b> : les neuf compositeurs de l’accroche reviennent au critère Son.</li><li><b>Partage</b> : « Il a mis 7,1, comme la presse américaine. Toi t’en as pensé quoi ? »</li></ul></div>`},
"""
a = h.index("{id:'fonction-3',tab:'<b>Fonction 3</b> · Le billet'")
h = h[:a] + v2 + h[a:]
sub("const UPCOMING=['<b>Le verdict 2</b> · Behemoth!','<b>Le verdict 3</b> · Dune : Troisième partie'];",
    "const UPCOMING=['<b>Le verdict 3</b> · Dune : Troisième partie'];")

# 3 decies. La série s'appelle « L'avis du mercredi » (choix du 9 décembre) : un avis chaque mercredi, jour des sorties.
# Seul le nom affiché change ; les identifiants (verdict-2, v2…) et la pastille « Le verdict… » de la vidéo restent.
h = re.sub(r"\b[Ll]e verdict (\d)", lambda m: "L’avis du mercredi " + m.group(1), h)
h = re.sub(r"\bVerdict (\d)", lambda m: "L’avis du mercredi " + m.group(1), h)
h = h.replace("title:'Le verdict : Changer", "title:'L’avis du mercredi 1 : Changer")
for a, b in [("au Verdict de la semaine", "à l’avis du mercredi"), ("le Verdict montre", "l’avis du mercredi montre"),
             ("la couleur du film pour le Verdict", "la couleur du film pour l’avis du mercredi")]:
    assert a in h, a
    h = h.replace(a, b)
for a, b in [("[['Texte','« Moi vs Internet », puis « Neuf compositeurs »", "[['Texte','« L’avis du mercredi », puis « Neuf compositeurs »"),
             ("sur 10 » et « Moi vs Internet ».", "sur 10 » et « L’avis du mercredi »."),
             ("'À publier le <b>mercredi 9 décembre</b>'", "'À publier le <b>mercredi 9 décembre</b>, vers 19 h'")]:
    sub(a, b)

# 3 undecies. Le billet refait (9 décembre) : storyboard « Une capture. Toute ta soirée est prête. », publié le ven. 18.
# Il échange sa date avec le jumeau, qui sort le dim. 13 et devient la Fonction 3 ; le billet devient la Fonction 4.
a = h.index("{id:'fonction-3',tab:'<b>Fonction 3</b> · Le billet'")
b = h.index("{id:'", a + 10)
b2 = r"""{id:'fonction-3',tab:'<b>Fonction 4</b> · Le billet, refait',pre:'b2',
 title:'Fonction 4 : une capture, toute ta soirée est prête',
 video:'video/fonction-4-billet.mp4',blob:'B2V',
 videoNote:'<b>Animée le 9 décembre, sans musique pour l’instant.</b> 29,6 s, 60 i/s, chaque écran tenu environ une seconde de plus pour qu’on ait le temps de lire. Seuls des souffles doux marquent les transitions (le billet qui monte, qui vole au 16, la carte qui s’ouvre en plein cadre, les lumières qui se rallument), 5 à 6 dB sous les autres vidéos. Le geste de « Qui vient » : le doigt touche « Inviter l’espace », « Invitation envoyée à Hugo, Lucas, Sarah », puis <b>Sarah, mon jumeau ciné, dit oui la première</b> et « Et les autres ? » devient « Sarah dit oui. ». Raccord avec le fil rouge (refaite le 9 décembre) : séance réelle du mercredi 16 à 13 h, mon avatar en « M », l’espace « Ciné entre potes » au complet. <b>La note à chaud (8 pour l’instant) sera remplacée par ma vraie note de Dune 3</b>, après la séance.',
 lead:'La première version vendait « retrouver son billet vite », ce que l’app du cinéma fait déjà. <b>Celle-ci montre ce que le billet déclenche</b>, ce qu’aucun concurrent ne fait : la séance au calendrier, qui vient avec toi, le rappel avec le trajet, le QR à la borne, puis la note à chaud en sortant. Un seul objet, le billet de Dune, traverse toute la vidéo.',
 facts:['<b>1080 × 1920</b>, 23 s, 60 i/s','À publier le <b>vendredi 18 décembre</b>, deux jours après la sortie de Dune','Couleur : <b>le vert de l’icône</b>, puis l’ambre de l’affiche de Dune au moment de la séance'],
 warn:'<b>Storyboard validé, animation v1 à valider</b> (sans musique). Billet de démonstration, sans logo de cinéma ; le QR ne contient rien. Les potes sont ceux du fil rouge (profils de démonstration). Plan 3 refait le 9 décembre : c’est l’écran réel « La séance » de l’app, plus un plan de salle (l’app ne connaît pas la place de tes amis).',
 cap:'Dune : Troisième partie sort le 16. Sur The Bitter, une capture de ton billet UGC ou mk2 suffit : la séance se range dans ton calendrier, tu vois qui vient et tu invites les autres, l’app te dit quand partir, ton QR est prêt à la borne, et en sortant tu notes à chaud. Tag celui avec qui tu vas voir Dune. Lien en bio.',
 tags:'#dune #cinema #ugc #mk2 #thebitter',
 shots:[
 [0,2,'La capture','avant la batterie, un clic d’obturateur',[['Objet','Flash blanc sur les bords de l’écran : le billet de Dune sort de la capture en 3D, plein cadre, papier, perforation, un reflet qui glisse.'],['Texte','« J’ai juste fait une capture. »']]],
 [2,5.5,'Le calendrier','la batterie entre',[['Mouvement','Le billet se plie, rétrécit et tombe dans la semaine, avec un flou de mouvement ; le mercredi 16 s’allume en vert.'],['Objet','La séance se pose : mercredi 16, 13 h, salle 4, place F7.'],['Texte','« Il se range tout seul. »']]],
 [5.5,10.5,'Qui vient','le temps fort',[['Bascule','La séance du calendrier s’ouvre en plein cadre : l’écran « La séance » de l’app, le fond prend l’ambre de l’affiche.'],['Objet','Le billet crème se pose, puis « Qui vient » : moi, Inès qui va à la même séance, Hugo, Lucas et Sarah en pointillé. Le doigt touche « Inviter l’espace » ; Sarah, mon jumeau ciné, dit oui la première : son rond se remplit, une frappe. Lucas, qui a dormi devant le 2, reste en pointillé.'],['Texte','« Tu vois qui vient. Et les autres ? » puis « Sarah dit oui. » C’est ce que l’app du cinéma ne fait pas.']]],
 [10.5,13.5,'Le rappel','un temps',[['Objet','L’écran verrouillé, 12:25 ; la notification descend : « Dune, dans 35 min. Pars à 12 h 37 : 18 min en tram. » La ligne du trajet se remplit.'],['Texte','« Il te dit quand partir. »']]],
 [13.5,16.5,'La borne','la frappe',[['Mouvement','Le billet revient, se tourne vers la borne ; le laser vert passe sur le QR.'],['Texte','« Bip. » puis « Et tu passes. »']]],
 [16.5,19.5,'La sortie','les lumières se rallument',[['Bascule','Le noir s’ouvre sur le papier : la carte « à chaud » monte, la molette tourne et se pose sur 8.'],['Texte','« Et en sortant, ta note à chaud. »']]],
 [19.5,22,'La fin','le dernier temps, puis fondu',[['Texte','« Une capture. Toute ta soirée est prête. »'],['Forme','L’icône et « The Bitter. », pour que la vidéo boucle.']]]],
 foot:CAL+`<div class="box"><h2>À trancher</h2><ul><li><b>La musique</b> : un morceau avec une vraie montée et une coupure nette avant le plan « Qui vient », puis un retour sur « Bip. ». Comme pour les autres Fonctions, c’est toi qui choisis.</li><li><b>Ma note à chaud</b> : à remplacer par ma vraie note de Dune 3 après la séance du 16 (constante NOTE dans motion-b2.html), pour rester raccord avec l’avis du mercredi 3.</li><li><b>Le rythme</b> : 22 s, une idée par plan ; si c’est trop long, le plan du calendrier peut fondre dans celui de la séance.</li></ul></div><div class="box"><h2>Contrôle</h2><ul><li><b>Format</b> : « POV : t’as juste fait une capture de ton billet ».</li><li><b>Rupture</b> : on croit à une astuce de rangement, et c’est toute la soirée qui s’organise.</li><li><b>Question</b> : « qu’est-ce qu’elle fait, cette capture ? », posée à 0 s, résolue à 20 s.</li><li><b>Chutes</b> : le billet du début revient à la borne, la capture du début revient dans la phrase de fin.</li><li><b>Partage</b> : « On va voir Dune, importe ton billet, que je t’invite. »</li></ul></div>`},
"""
h = h[:a] + b2 + h[b:]
sub("tab:'<b>Fonction 4</b> · Ton jumeau ciné'", "tab:'<b>Fonction 3</b> · Ton jumeau ciné'")
sub("title:'Fonction 4 : ton jumeau ciné", "title:'Fonction 3 : ton jumeau ciné")
# l'onglet du jumeau passe avant celui du billet, dans l'ordre de publication
a = h.index("{id:'fonction-4',"); b = h.index("`},\n", h.index("foot:", a)) + 4
jum = h[a:b]; h = h[:a] + h[b:]
c = h.index("{id:'fonction-3',tab:'<b>Fonction 4</b> · Le billet, refait'")
h = h[:c] + jum + h[c:]

# 3 duodecies. Le jumeau refait (9 décembre) : jugé sans vraie plus-value ni effet premium, et « ta bande » à bannir.
# Nouvelle histoire : « à qui faire confiance pour un film ? », quatre avis au début, un seul compte à la fin.
a = h.index("{id:'fonction-4',"); b = h.index("`},\n", h.index("foot:", a)) + 4
j2 = r"""{id:'fonction-4',tab:'<b>Fonction 3</b> · Ton jumeau ciné, refait',pre:'j2',
 title:'Fonction 3 : à qui faire confiance pour un film',
 video:'video/fonction-3-jumeau.mp4',blob:'J2V',
 videoNote:'<b>Animée le 9 décembre, sans musique pour l’instant.</b> 31,4 s, 60 i/s, chaque écran tenu environ une seconde de plus pour qu’on ait le temps de lire. Souffles doux aux transitions, comme le billet : l’affiche de Dune 2 qui monte, le noir de la carte qui s’ouvre depuis l’avatar de Sarah, le retour à l’affiche. Les avis tombent un par frappe, les barres font la course, 86 % monte en citron, puis seul l’avis de Sarah reste allumé.',
 lead:'La première version révélait un pourcentage, sans dire à quoi il sert. <b>Celle-ci part d’un vrai problème, déjà vu dans la Fonction 1</b> : sur Dune 2, quatre potes, quatre avis, et moi qui l’avais raté. Pour le 3, j’écoute qui ? Les notes tranchent : ton jumeau ciné, la preuve par les films où vous êtes d’accord, le contrepoint avec celui qui te divise, puis <b>la chute qui revient à l’affiche du début, où un seul avis compte désormais : « Trop long »</b>, et qui donne rendez-vous mercredi pour l’avis sur Dune 3. Tous les écrans sont ceux de l’onglet Amis des Stats.',
 facts:['<b>1080 × 1920</b>, 24,6 s, 60 i/s','À publier le <b>dimanche 13 décembre</b>','Couleur : <b>le sable de l’app</b>, le noir de la carte du jumeau pour la révélation, le citron seulement sur ton avatar et le pourcentage, comme dans l’app'],
 warn:'<b>Storyboard validé, animation v1 à valider</b> (sans musique). Raccord avec la série (voir le fil rouge plus bas) : les notes de Dune 2 sont celles de la Fonction 1, les miennes sont les vraies des avis du mercredi ; les autres notes et les pourcentages sont d’exemple. Jamais « ta bande » : « tes potes », « ton groupe d’amis ».',
 cap:'Dune 2 : Inès a mis 9, Lucas a dormi, Sarah l’a trouvé trop long. Pour le 3, j’écoute qui ? Sur The Bitter, l’onglet Amis des Stats compare tes notes à celles de tes potes, sur les films que vous avez notés tous les deux : ton pourcentage d’accord avec chacun, ton jumeau ciné, et le film qui vous divise. Tag celui ou celle dont tu suis les conseils les yeux fermés. Mercredi, mon avis sur Dune 3. Lien en bio.',
 tags:'#cinema #amis #cinephile #dune #thebitter',
 shots:[
 [0,3,'Dune 2, quatre avis','avant la batterie',[['Objet','La pastille « Dans la Fonction 1 », puis l’affiche de Dune 2 ; les avis de la Fonction 1 tombent dessus, un par frappe : Inès 9, Hugo 7, Lucas 4 « J’ai dormi », Sarah grisée « Trop long ».'],['Texte','« Dune 2, quatre potes, quatre avis. » puis « Moi, je l’avais raté. Pour le 3, j’écoute qui ? »']]],
 [3,6.5,'Les notes tranchent','la batterie entre',[['Objet','« Tes affinités » : les barres font la course, Sarah finit en tête, sa barre passe au vert.'],['Texte','« J’ai laissé mes notes trancher. »']]],
 [6.5,11,'Le jumeau','le drop',[['Bascule','Tout passe au noir de la carte « Ton jumeau ciné », en plein cadre ; les deux avatars se rejoignent.'],['Objet','« Sarah », 41 films en commun, puis 86 % qui monte en citron, et l’écart moyen de 0,6 point.'],['Texte','« Celle qui n’avait même pas noté. »']]],
 [11,14,'La preuve','un temps',[['Objet','« Vous êtes d’accord sur » : Changer l’eau des fleurs (Sarah 6,5, moi 6,4), Behemoth! (7 et 7,1), Astérix ; une affiche par frappe. Mes notes sont celles des avis du mercredi 1 et 2.'],['Texte','« Les mêmes notes, à 0,1 près. »']]],
 [14,17.5,'Le contrepoint','tenu',[['Objet','« Le film qui vous divise » : Behemoth!, 7,1 contre 3 ; les deux notes s’écartent sur la ligne.'],['Texte','« Lucas, lui, a encore dormi. » (rappel de la Fonction 1) et le bouton « Lancer le débat ».']]],
 [17.5,20.8,'La chute','la frappe',[['Objet','Retour à l’affiche de Dune 2 : les avis d’Inès, Hugo et Lucas pâlissent, celui de Sarah grandit, cerclé de citron, avec ses 86 %.'],['Texte','« Le seul avis qui compte : « Trop long ». » puis « Mercredi, je vois le 3. Je vous dis si elle avait raison. »']]],
 [20.8,23.5,'La question','le dernier temps',[['Texte','« Et toi, ton jumeau ciné, c’est qui ? » « Dans Stats › Amis. » « Mercredi : mon avis sur Dune 3. »'],['Forme','L’icône et « The Bitter. », pour que la vidéo boucle.']]]],
 foot:CAL+`<div class="box"><h2>À trancher</h2><ul><li><b>La musique</b> : sans musique d’abord, comme le billet, avec des souffles doux aux transitions ? Ou un morceau dont le drop tombe sur le passage au noir (6,5 s).</li><li><b>La cover</b> : la cover actuelle (« 3. Ton jumeau ciné », « Qui a vraiment tes goûts ? ») reste juste ; on peut aussi la passer sur la question « J’écoute qui ? ».</li></ul></div><div class="box"><h2>Contrôle</h2><ul><li><b>Format</b> : « POV : quatre potes, quatre avis sur le même film ».</li><li><b>Problème</b> : posé dans la première seconde, réglé par la fonction.</li><li><b>Plus-value</b> : savoir à qui faire confiance avant d’aller voir un film, pas un chiffre pour un chiffre.</li><li><b>Chute</b> : l’affiche du début revient, un seul avis reste allumé.</li><li><b>Partage</b> : « Tag celui ou celle dont tu suis les conseils les yeux fermés. »</li></ul></div>`},
"""
h = h[:a] + j2 + h[b:]
sub("<tr><td>dim. 13</td><td>Fonction 3 · Ton jumeau ciné</td></tr>", "<tr><td>dim. 13</td><td>Fonction 3 · Ton jumeau ciné, refait : à qui faire confiance pour un film</td></tr>")

# 3 terdecies. Le fil rouge (9 décembre) : les mêmes potes d'une vidéo à l'autre, des notes raccord, et chaque
# épisode qui reprend le précédent. Affiché sous chaque fiche, après le calendrier.
a = h.index('</table></div>`;', h.index('const CAL=`')) + len('</table></div>`;')
FIL = r"""
const FIL=`<div class="box"><h2>Le fil rouge de la série</h2><p style="margin:0 0 12px;color:var(--mute);font-size:14px">Les mêmes potes reviennent d’une vidéo à l’autre, dans l’espace « Ciné entre potes ». Une note montrée une fois ne change plus ; chaque épisode reprend le précédent. Jamais « ta bande » : « mes potes », « mon groupe d’amis ».</p>
<table class="cal"><tr><td><b>Moi</b></td><td>Le compte, rond citron « M ». Mes vraies notes : Changer l’eau des fleurs <b>6,4</b> (avis 1), Behemoth! <b>7,1</b> (avis 2), Dune 3 le 16 (avis 3). Je n’avais pas vu Dune 2.</td></tr>
<tr><td><b>Inès</b></td><td>La plus généreuse. Dune 2 : <b>9</b>, « Chef-d’œuvre » (Fonction 1).</td></tr>
<tr><td><b>Hugo</b></td><td>Le raisonnable. Dune 2 : <b>7</b>, « Très bon » (Fonction 1).</td></tr>
<tr><td><b>Lucas</b></td><td>Le plus sévère, il s’endort. Dune 2 : <b>4</b>, « J’ai dormi » (Fonction 1) ; Behemoth! <b>3</b> (Fonction 3).</td></tr>
<tr><td><b>Sarah</b></td><td>Note peu, mais a mes goûts. Dune 2 : pas notée, « Trop long » (Fonction 1) ; mon jumeau ciné à <b>86 %</b>, Changer l’eau des fleurs 6,5, Behemoth! 7 (Fonction 3).</td></tr></table>
<table class="cal" style="margin-top:14px"><tr><td>mar. 8</td><td><b>Fonction 1</b> · Dune 2 : personne n’est d’accord, Lucas a dormi, Sarah n’a pas noté. <i>Publiée.</i></td></tr>
<tr><td>dim. 13</td><td><b>Fonction 3</b> · « Dune 2, quatre avis. Moi, je l’avais raté. Pour le 3, j’écoute qui ? » Le jumeau, c’est Sarah, celle qui l’avait trouvé trop long. Fin : « Mercredi, je vois le 3. »</td></tr>
<tr><td>mer. 16</td><td><b>L’avis du mercredi 3</b> · Dune 3, ma vraie note ; l’ouverture rappelle « Sarah l’avait trouvé trop long », la fin dit si elle avait raison.</td></tr>
<tr><td>ven. 18</td><td><b>Fonction 4</b> · Le billet : la soirée Dune 3 vue de l’app. Ma séance de 13 h ; j’invite l’espace et <b>Sarah</b>, mon jumeau, dit oui la première ; Lucas reste en pointillé. La note à chaud reprend ma vraie note de l’avis 3.</td></tr>
<tr><td>dim. 20</td><td><b>Fonction 5</b> · On se fait un ciné ? Je propose le prochain film à Sarah, trois créneaux, elle choisit d’un geste.</td></tr></table></div>`;"""
h = h[:a] + FIL + h[a:]
h = h.replace("foot:CAL+", "foot:CAL+FIL+")

# 4. Images en data: (540 px, pour l'animatique et le mobile) ; les liens gardent le fichier 1080 en taille réelle
imgs = {}
for p in sorted((D / 'img').glob('*.jpg')):
    im = Image.open(p).convert('RGB')
    im = im.resize((540, round(540 * im.height / im.width)), Image.LANCZOS)
    buf = io.BytesIO(); im.save(buf, 'JPEG', quality=80, optimize=True, progressive=True)
    imgs[p.stem] = 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()
vid = base64.b64encode((D / 'f1-leger.mp4').read_bytes()).decode()
vab = base64.b64encode((D / 'ab-leger.mp4').read_bytes()).decode()
vv2 = base64.b64encode((D / 'v2-leger.mp4').read_bytes()).decode()
vb2 = base64.b64encode((D / 'b2-leger.mp4').read_bytes()).decode()
vj2 = base64.b64encode((D / 'j2-leger.mp4').read_bytes()).decode()

sub("const src=(e,i)=>`img/${e.pre}-${i+1}.jpg`;",
    "const IMG=JSON.parse(document.getElementById('imgs').textContent);\n"
    "const file=(e,i)=>`img/${e.pre}-${i+1}.jpg`;\n"
    "const src=(e,i)=>IMG[`${e.pre}-${i+1}`]||file(e,i);\n"
    "const fix=root=>root.querySelectorAll('img[data-img]').forEach(im=>{if(IMG[im.dataset.img])im.src=IMG[im.dataset.img]});\n"
    "const BL={};const blobOf=k=>{const el=document.getElementById(k.toLowerCase());if(!el)return null;if(!BL[k]){const b=atob(el.textContent.trim()),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);BL[k]=URL.createObjectURL(new Blob([u],{type:'video/mp4'}))}return BL[k]};")
# vidéo : le Blob léger d'abord (marche partout, y compris l'app iPhone), le fichier complet en lien
sub('<video src="${E.video}" controls playsinline preload="metadata" poster="img/${E.pre}-5.jpg"></video>',
    '<video src="${(E.blob&&blobOf(E.blob))||E.video}" controls playsinline preload="metadata" poster="${src(E,4)}"></video>')
sub("Ouvrir le MP4</a>", "Ouvrir le MP4 en 1080</a>")
sub("<p class=\"warn\">${E.warn}</p>", "<p class=\"warn\">${E.warn}</p>${E.blob?'':'<p class=\"now\">Sur l’app iPhone, cette vidéo ne se lit pas ici : ouvre la planche sur ordinateur, ou la fiche Notion.</p>'}")
sub("  $('foot').innerHTML=E.foot;", "  $('foot').innerHTML=E.foot;fix($('info'));")
# liens « taille réelle » : le fichier, pas la vignette
sub('<p class="file"><a href="${src(E,i)}"', '<p class="file"><a href="${file(E,i)}"')
# V1 : la cover passe aussi en data:
sub('<img src="img/v1-cover.jpg" style=', '<img src="img/v1-cover.jpg" data-img="v1-cover" style=')

data = ('<script type="application/json" id="imgs">' + json.dumps(imgs) + '</script>\n'
        '<script type="text/plain" id="f1v">' + vid + '</script>\n'
        '<script type="text/plain" id="abv">' + vab + '</script>\n'
        '<script type="text/plain" id="v2v">' + vv2 + '</script>\n'
        '<script type="text/plain" id="b2v">' + vb2 + '</script>\n'
        '<script type="text/plain" id="j2v">' + vj2 + '</script>\n')
sub('<script>\n{', data + '<script>\n{')
(D / 'index.html').write_text(h, encoding='utf-8')
print(len(h.encode()) / 1e6, 'Mo,', len(imgs), 'images')
