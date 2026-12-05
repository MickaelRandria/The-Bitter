// Compte les mots affichés par plan, pour vérifier qu'une vidéo se lit sans le son.
//   PLAYWRIGHT=<chemin vers node_modules/playwright> node video/source/mots.cjs video/source/motion-f2.html
// Le compte inclut le décor (initiales, axes, mails) : seules les phrases doivent rester à 3 mots/s au plus.
const {chromium}=require(process.env.PLAYWRIGHT||'playwright');
const path=require('path'),url=require('url');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:1920}});
for(const f of process.argv.slice(2)){
  await p.goto(url.pathToFileURL(path.resolve(f)).href);await p.waitForTimeout(400);
  const r=await p.evaluate(()=>[...document.querySelectorAll('.shot')].map(s=>{const [a,b]=s.dataset.t.split(' ').map(Number);
    s.style.visibility='visible';return {a,b,t:s.innerText.replace(/\s+/g,' ').trim()}}));
  console.log('=== '+f);
  for(const s of r){const w=s.t?s.t.split(' ').filter(x=>/[A-Za-zÀ-ÿ0-9]/.test(x)).length:0,d=s.b-s.a;
    console.log(`${s.a.toFixed(1)}-${s.b.toFixed(1)} (${d.toFixed(1)} s) ${w} mots, ${(w/d).toFixed(1)}/s | ${s.t.slice(0,140)}`)}
}
await b.close()})();
