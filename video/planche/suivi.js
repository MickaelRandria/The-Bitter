// Suivi des vidéos : lit la collection « videos » de la base de la planche, en direct.
// Règles automatiques :
//  - une vidéo montée ou validée dont l'heure de publication est passée devient « Publiée » ;
//  - les 3 prochaines vidéos de la file sont toujours au moins « En montage » : 2 montées d'avance, 1 en cours.
//    Dès qu'une vidéo est publiée, la suivante de la file passe donc en montage.
// Sans base (déconnecté, ou base injoignable), la page montre l'état du 9 décembre, en lecture seule.
const SV=(()=>{
const SEED=[
 {id:'v1',serie:'verdict',num:'1',titre:'Changer l’eau des fleurs',date:'2026-12-06',heure:'19:00',statut:'publiee',fiche:'verdict-1',cover:'v1-cover'},
 {id:'f1',serie:'fonction',num:'1',titre:'Noter en groupe',date:'2026-12-08',heure:'19:00',statut:'publiee',fiche:'fonction-1',cover:'f1-cover'},
 {id:'f2',serie:'fonction',num:'2',titre:'Ton abo ciné',date:'2026-12-11',heure:'19:00',statut:'montee',fiche:'fonction-2',cover:'ab-cover',note:'Version 5 : raccord avec le fil rouge (Behemoth! 7,1, Dune 3 le 16 à 13 h), écrans tenus plus longtemps.'},
 {id:'v2',serie:'verdict',num:'2',titre:'Behemoth!',date:'2026-12-09',heure:'19:00',statut:'montee',fiche:'verdict-2',cover:'v2-cover',note:'Tony Gilroy, avec Pedro Pascal. En salle depuis le 2 décembre.'},
 {id:'f3',serie:'fonction',num:'4',titre:'Le billet',date:'2026-12-18',heure:'19:00',statut:'montee',fiche:'fonction-3',cover:'f2-cover',note:'Refaite : « Une capture. Toute ta soirée est prête. »'},
 {id:'v3',serie:'verdict',num:'3',titre:'Dune : Troisième partie',date:'2026-12-16',heure:'21:00',seance:'2026-12-16',statut:'idee',cover:'v3-affiche',note:'Sortie le mercredi 16 : séance le matin ou à midi, montage l’après-midi, publication vers 21 h.'},
 {id:'v4',serie:'verdict',num:'4',titre:'Film à choisir',date:'2026-12-23',heure:'19:00',statut:'idee',note:'Une sortie de la semaine.'},
 {id:'v5',serie:'verdict',num:'5',titre:'Film à choisir',date:'2026-12-30',heure:'19:00',statut:'idee',note:'Une sortie de la semaine.'},
 {id:'f4',serie:'fonction',num:'3',titre:'Ton jumeau ciné',date:'2026-12-13',heure:'19:00',statut:'montee',fiche:'fonction-4',cover:'f5-cover'},
 {id:'f5',serie:'fonction',num:'5',titre:'On se fait un ciné ?',date:'2026-12-20',heure:'19:00',statut:'idee',note:'Trois créneaux pris dans les vraies séances, l’autre choisit d’un geste.'},
 {id:'f8',serie:'fonction',num:'6',titre:'Le rappel de séance',date:'2026-12-25',heure:'19:00',statut:'idee',note:'Avant la séance, l’app rappelle l’heure et le trajet en transports.'},
 {id:'f9',serie:'fonction',num:'7',titre:'La note à chaud',date:'2027-01-01',heure:'19:00',statut:'idee',note:'En sortant de la salle, une note rapide à affiner plus tard.'},
 {id:'f10',serie:'fonction',num:'8',titre:'Les bandes originales',date:'2027-01-03',heure:'19:00',statut:'idee',note:'Les morceaux du film, la note de la BO et « Tes oreilles de cinéma ».'},
 {id:'v6',serie:'verdict',num:'6',titre:'Film à choisir',date:'2027-01-06',heure:'19:00',statut:'idee',note:'Une sortie de la semaine.'},
 {id:'f11',serie:'fonction',num:'9',titre:'Ton profil de critique',date:'2027-01-08',heure:'19:00',statut:'idee',note:'Ton profil de critique et l’ADN de tes critères.'},
 {id:'f6',serie:'fonction',num:'10',titre:'Quoi regarder ce soir',date:'2027-01-10',heure:'19:00',statut:'idee',note:'Décrire son envie en une phrase. Repoussée après les fonctions qui se démarquent plus.'},
 {id:'wr',serie:'special',num:'',titre:'Ton année ciné, façon Wrapped',date:'2026-12-27',heure:'19:00',statut:'idee'},
 {id:'f7',serie:'fonction',num:'',titre:'Gratuit et légal',date:'',heure:'19:00',statut:'idee',note:'Attention : l’onglet est masqué dans l’app depuis le 12 octobre.'},
 {id:'x1',serie:'fonction',num:'',titre:'Les avis, sans spoiler',date:'',statut:'ecartee',note:'Pas un besoin assez fort ; le Verdict montre déjà « Ce qu’en dit Internet ».'},
 {id:'x2',serie:'fonction',num:'',titre:'Qui a mis cette note ?',date:'',statut:'ecartee',note:'Écran de jeu sombre, trop de texte.'}];
const ST={idee:'Idée',montage:'En montage',montee:'Montée, à valider',validee:'Validée, programmée',publiee:'Publiée',ecartee:'Écartée'};
const SER={verdict:'L’avis du mercredi',fonction:'Fonction',special:'Spécial'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const img=k=>k&&typeof IMG!=='undefined'&&IMG[k]?IMG[k]:'';
let rows=null,mode='wait',db=null,ro=false,root=null,tick=null,tried=new Set(),sheet=null;

const when=v=>v.date?new Date(`${v.date}T${v.heure||'19:00'}:00`):null;
const day=d=>new Intl.DateTimeFormat('fr-FR',{weekday:'short',day:'numeric',month:'short'}).format(d);
const hour=v=>(v.heure||'19:00').replace(':00',' h').replace(':',' h ');
const dateTxt=v=>v.date?`${day(when(v))} · ${hour(v)}`:'Sans date';
const sday=s=>s?day(new Date(s+'T12:00:00')):'';
const label=v=>`${SER[v.serie]||''}${v.num?' '+v.num:''}`;
function until(d){const m=Math.round((d-new Date())/6e4);if(m<=0)return'maintenant';if(m<60)return`dans ${m} min`;const h=Math.floor(m/60);if(h<24)return`dans ${h} h ${m%60?String(m%60).padStart(2,'0'):''}`.trim();const j=Math.floor(h/24);return`dans ${j} j ${h%24} h`}

function plan(){
  const now=new Date();
  const all=rows.map(v=>{let s=v.statut||'idee';if((s==='montee'||s==='validee')&&v.date&&when(v)<=now)s='publiee';return{...v,s}});
  const up=all.filter(v=>v.date&&v.s!=='publiee'&&v.s!=='ecartee').sort((a,b)=>when(a)-when(b));
  up.slice(0,3).forEach(v=>{if(v.s==='idee')v.s='montage'});
  return{all,up,
    pub:all.filter(v=>v.s==='publiee').sort((a,b)=>when(b)-when(a)),
    loose:all.filter(v=>!v.date&&v.s!=='ecartee'&&v.s!=='publiee'),
    out:all.filter(v=>v.s==='ecartee')};
}
// Ce que la règle a changé est enregistré dans la base (une fois par vidéo et par statut).
function persist(all){
  if(!db||ro||mode!=='live')return;
  all.filter(v=>v.s!==(v.statut||'idee')).forEach(v=>{const k=v.id+v.s;if(tried.has(k))return;tried.add(k);
    db.collection('videos').doc(v.id).update({statut:v.s}).catch(()=>{ro=true;draw()})});
}

function pic(v){
  const src=img(v.cover);
  return`<div class="sv-pic">${src?`<img src="${src}" alt="">`:`<div class="sv-type ${v.serie==='verdict'?'v':'f'}"><small>${esc(label(v))}</small><em>${esc(v.titre)}</em></div>`}</div>`;
}
// Ce qu'il reste à faire, tiré de la file : valider, voir le film, monter.
function todo(up){
  return up.slice(0,4).map(v=>{const d=esc(day(when(v)));
    if(v.s==='validee')return`<li><b>${esc(label(v))}</b> est validée : programmée pour le ${d}</li>`;
    if(v.s==='montee')return`<li>Valider <b>${esc(label(v))} · ${esc(v.titre)}</b> avant le ${d}</li>`;
    if(v.seance&&new Date(v.seance+'T23:59:00')>new Date())return`<li>Voir le film le ${esc(sday(v.seance))}, puis monter <b>${esc(label(v))}</b> pour le ${d}</li>`;
    if(v.s==='montage')return`<li>Monter <b>${esc(label(v))} · ${esc(v.titre)}</b> avant le ${d}</li>`;
    return'';}).join('');
}
function late(v){
  if(v.s!=='montage'&&v.s!=='idee')return'';
  const h=(when(v)-new Date())/36e5;
  if(v.seance&&new Date(v.seance+'T23:59:00')>new Date())return`<span class="sv-flag">Séance ${esc(sday(v.seance))}, montage juste après</span>`;
  return h<48?`<span class="sv-flag">À finir avant ${esc(day(when(v)))}</span>`:'';
}
const pill=v=>`<span class="sv-pill ${v.s}">${ST[v.s]}</span>`;
const card=(v,small)=>`<button class="sv-card${small?' small':''} sv-in" data-id="${esc(v.id)}">${pic(v)}<span class="sv-lab">${esc(label(v))}</span><span class="sv-when">${esc(dateTxt(v))}</span>${pill(v)}${small?'':late(v)}</button>`;
const row=v=>`<button class="sv-row" data-id="${esc(v.id)}"><b>${esc(v.titre)}</b><small>${esc(v.note||label(v))}</small><span>${esc(v.date?dateTxt(v):ST[v.s])}</span></button>`;

function draw(){
  if(!root||!root.isConnected)return;
  if(!rows){root.innerHTML=`<div class="sv"><h1>Le suivi</h1><p class="sv-next">Chargement de la file…</p></div>`;return}
  const P=plan();persist(P.all);
  const next=P.up[0],ahead=P.up.filter(v=>v.s==='montee'||v.s==='validee'),inMont=P.up.filter(v=>v.s==='montage');
  const ok=ahead.length>=2;
  const live=mode==='live'?(ro?'<span class="sv-live ro"><i></i>Lecture seule</span>':'<span class="sv-live"><i></i>À jour en direct</span>'):'<span class="sv-live ro"><i></i>Hors ligne, état du 8 décembre</span>';
  const head=next?`Prochaine publication : <b>${esc(label(next))} · ${esc(next.titre)}</b>, <span class="sv-nw">${esc(day(when(next)))} à ${esc(hour(next))}</span>, <span class="sv-nw">${esc(until(when(next)))}</span>.`:'Aucune vidéo programmée.';
  const m=inMont[0];
  const rule=ok
    ?`<p><b>La règle tient :</b> ${ahead.length} vidéos montées d’avance${m?`, et ${esc(label(m))} en montage`:''}.</p>`
    :`<p><b>Il manque ${2-ahead.length} vidéo${2-ahead.length>1?'s':''} montée${2-ahead.length>1?'s':''} d’avance.</b>${m?` À lancer : ${esc(label(m))} · ${esc(m.titre)}.`:''}</p>`;
  const after=`<p>Chaque vidéo passe en « Publiée » toute seule à son heure. La suivante de la file entre alors en montage.</p>`;
  root.innerHTML=`<div class="sv">
  <div class="sv-top"><h1>Le suivi</h1>${live}</div>
  <p class="sv-next">${head}</p>
  <div class="sv-hero">
    ${next?`<button class="sv-card sv-in" data-id="${esc(next.id)}" style="flex:none">${pic(next)}</button>`:'<div></div>'}
    <div class="sv-side">
      <div class="sv-tiles"><div class="${ok?'ok':'ko'}"><span class="sv-lab">Montées d’avance</span><b>${ahead.length}</b></div><div><span class="sv-lab">En montage</span><b>${inMont.length}</b></div><div><span class="sv-lab">Publiées</span><b>${P.pub.length}</b></div></div>
      <div class="sv-rule">${rule}${after}</div>
      <div class="sv-acts">${m?`<button class="sv-btn main" data-ask="${esc(m.id)}">Lancer ${esc(label(m))} : copier la consigne</button>`:''}${next&&next.fiche?`<a class="sv-btn" href="#${esc(next.fiche)}">Ouvrir la planche de ${esc(label(next))}</a>`:''}</div>
      <p class="sv-ask" id="svAskTop"></p>
      <div class="sv-todo"><span class="sv-lab">À faire</span><ol>${todo(P.up)}</ol></div>
    </div>
  </div>
  <section class="sv-sec"><h2>La file <span>${P.up.length}</span></h2><p>Dans l’ordre de publication. Touche une vidéo pour changer son statut ou sa date.</p><div class="sv-rail">${P.up.map(v=>card(v)).join('')}</div></section>
  <section class="sv-sec"><h2>Publiées <span>${P.pub.length}</span></h2><div class="sv-rail">${P.pub.map(v=>card(v,true)).join('')}</div></section>
  <section class="sv-sec"><h2>Idées sans date <span>${P.loose.length}</span></h2><div class="sv-list">${P.loose.map(row).join('')}</div>
    ${db&&!ro?'<button class="sv-btn sv-add" data-new="1">Ajouter une idée</button>':''}
    <details style="margin-top:18px"><summary>Écartées (${P.out.length})</summary><div class="sv-list">${P.out.map(row).join('')}</div></details></section>
  </div>`;
}

function ask(v){
  const vd=v.serie==='verdict';
  return`Je reprends le travail TikTok de The Bitter (branche video-tiktok ; fichiers hors git dans video/).
Lis d’abord .claude/skills/tiktok-the-bitter/SKILL.md puis video/README.md.
Monte la vidéo « ${label(v)} · ${v.titre} », à publier le ${v.date?day(when(v))+' à '+hour(v):'(date à fixer)'}.${v.note?'\n'+v.note:''}${vd?`\nMa séance : ${v.seance?sday(v.seance):'à fixer'}. Demande-moi le film, mes notes critère par critère et mon avis avant d’écrire le découpage.`:''}
Quand elle est prête, passe sa fiche « ${v.id} » à « montee » dans le suivi de la planche (base « videos »).
Une conversation par vidéo.`;
}
async function copy(text,box,btn){
  box.textContent=text;box.classList.add('on');
  try{await navigator.clipboard.writeText(text);if(btn)btn.textContent='Consigne copiée, colle-la dans une nouvelle conversation'}
  catch{const r=document.createRange();r.selectNodeContents(box);const g=getSelection();g.removeAllRanges();g.addRange(r);if(btn)btn.textContent='Consigne sélectionnée, copie-la'}
}

function openSheet(id){
  const P=plan(),v=id==='new'?{id:'n'+Date.now().toString(36),serie:'fonction',num:'',titre:'',date:'',heure:'19:00',statut:'idee',s:'idee'}:P.all.find(x=>x.id===id);
  if(!v)return;
  const dis=!db||ro?' disabled':'';
  const opts=['idee','montage','montee','validee','publiee','ecartee'].map(k=>`<label><input type="radio" name="svs" value="${k}"${(v.s===k)?' checked':''}${dis}><span>${ST[k]}</span></label>`).join('');
  sheet=document.createElement('div');sheet.className='sv-veil';
  sheet.innerHTML=`<div class="sv-sheet" role="dialog" aria-modal="true" aria-labelledby="svT">
   <div class="sv-grip"></div><span class="sv-lab">${esc(label(v)||'Nouvelle idée')}</span>
   <h2 id="svT">${esc(v.titre||'Nouvelle idée')}</h2>${v.note?`<p class="note">${esc(v.note)}</p>`:''}
   ${v.s!==(v.statut||'idee')?`<p class="note" style="color:var(--mute)">Statut posé par la règle automatique.</p>`:''}
   <div class="sv-seg" role="radiogroup" aria-label="Statut">${opts}</div>
   <div class="sv-f">
    <label class="wide">Titre<input id="svTi" value="${esc(v.titre)}"${dis}></label>
    <label>Date de publication<input type="date" id="svD" value="${esc(v.date||'')}"${dis}></label>
    <label>Heure<input type="time" id="svH" value="${esc(v.heure||'19:00')}"${dis}></label>
    ${v.serie==='verdict'?`<label>Séance<input type="date" id="svSe" value="${esc(v.seance||'')}"${dis}></label>`:''}
    <label class="wide">Note<textarea id="svN"${dis}>${esc(v.note||'')}</textarea></label>
   </div>
   <div class="sv-acts">${dis?'':'<button class="sv-btn main" id="svSave">Enregistrer</button>'}
    ${v.fiche?`<a class="sv-btn" href="#${esc(v.fiche)}">Ouvrir la planche</a>`:''}
    ${id!=='new'&&v.s!=='publiee'&&v.s!=='ecartee'?'<button class="sv-btn" id="svAsk">Copier la consigne de montage</button>':''}
    <button class="sv-btn" id="svClose">Fermer</button></div>
   <p class="sv-msg" id="svMsg">${dis?'Lecture seule : la base n’est pas joignable depuis cette vue.':''}</p><p class="sv-ask" id="svAskBox"></p></div>`;
  document.body.appendChild(sheet);
  const q=s=>sheet.querySelector(s),close=()=>{sheet.remove();sheet=null};
  sheet.addEventListener('click',e=>{if(e.target===sheet||e.target.id==='svClose'||e.target.closest('a'))close()});
  q('#svAsk')?.addEventListener('click',e=>copy(ask(v),q('#svAskBox'),e.target));
  q('#svSave')?.addEventListener('click',async()=>{
    const d={titre:q('#svTi').value.trim()||v.titre||'Sans titre',date:q('#svD').value,heure:q('#svH').value||'19:00',note:q('#svN').value.trim(),statut:(q('input[name=svs]:checked')||{}).value||v.s};
    if(q('#svSe'))d.seance=q('#svSe').value;
    if(id==='new')Object.assign(d,{serie:'fonction',num:''});
    q('#svMsg').textContent='Enregistrement…';
    try{const ref=db.collection('videos').doc(v.id);await(id==='new'?ref.set(d):ref.update(d));tried.clear();close()}
    catch{q('#svMsg').textContent='Pas enregistré : seul le propriétaire de la planche peut modifier le suivi.'}
  });
  q('.sv-seg input:checked, .sv-seg input, #svClose')?.focus();
  document.addEventListener('keydown',function k(e){if(e.key==='Escape'&&sheet){close();document.removeEventListener('keydown',k)}});
}

function bind(){
  root.addEventListener('click',e=>{
    const a=e.target.closest('[data-ask]');if(a){const v=plan().all.find(x=>x.id===a.dataset.ask);if(v)copy(ask(v),root.querySelector('#svAskTop'),a);return}
    if(e.target.closest('[data-new]')){openSheet('new');return}
    const c=e.target.closest('[data-id]');if(c)openSheet(c.dataset.id);
  });
}
async function connect(){
  const fallback=setTimeout(()=>{if(!rows){rows=SEED;mode='seed';draw()}},10000);
  try{
    db=window.claude&&typeof window.claude.use==='function'?await window.claude.use('db'):null;
    if(!db){clearTimeout(fallback);rows=SEED;mode='seed';draw();return}
    db.collection('videos').onSnapshot(s=>{
      if(!s.docs.length&&s.metadata&&s.metadata.fromCache)return;
      clearTimeout(fallback);rows=s.docs.map(d=>({id:d.id,...d.data()}));mode='live';draw();
    },()=>{clearTimeout(fallback);if(!rows||mode!=='live'){rows=SEED;mode='seed';draw()}});
  }catch{clearTimeout(fallback);rows=SEED;mode='seed';draw()}
}
let started=false;
return{mount(el){
  root=el;bind();draw();
  if(!started){started=true;connect();tick=setInterval(draw,30000)}
}};
})();
