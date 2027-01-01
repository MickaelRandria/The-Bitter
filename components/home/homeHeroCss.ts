/**
 * Les styles de l'accueil en grand, repris de la maquette validée. Dimensions en
 * vrais pixels. Sur téléphone, l'image remplit l'écran ; au-delà, c'est une carte.
 */
export const HOME_HERO_CSS = `
/* --hh-foot : la barre du bas. L'image lui laisse sa place à l'écran ; en descendant, les films suivent sans vide. */
.hh{position:relative;margin:0 -1.5rem 10px;background:#0c0c0c;color:#fff;font:500 15px/1.4 Inter,system-ui,sans-serif;--hh-foot:calc(env(safe-area-inset-bottom,0px) + 2rem + 66px + 10px);-webkit-tap-highlight-color:transparent}
.hh *{box-sizing:border-box;min-width:0}
.hh p,.hh h2{margin:0}
.hh img{display:block;-webkit-user-drag:none}
.hh-r{display:flex;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;scrollbar-width:none;overscroll-behavior-x:contain;height:max(470px,calc(100vh - var(--hh-foot) - 74px));height:max(470px,calc(100svh - var(--hh-foot) - 74px));outline-offset:-4px}
.hh-r::-webkit-scrollbar{display:none}
.hh-p{position:relative;flex:none;width:100%;height:100%;overflow:hidden;scroll-snap-align:start;scroll-snap-stop:always;container-type:inline-size}
.hh-i{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 25%;animation:hh-in .5s ease-out both}
.hh-v{position:absolute;inset:0;pointer-events:none;background:linear-gradient(#000a,#0000 16%,#0000 40%,#0c0c0cd9 68%,#0c0c0c 92%)}
.hh-v.m{background:linear-gradient(#000a,#0000 16%,#0000 36%,#0c0c0ce0 60%,#0c0c0c 74%)}
.hh-v.b{background:linear-gradient(#000a,#0000 16%)}
.hh-t{position:absolute;left:0;right:0;bottom:16px;padding:0 24px;animation:hh-up .5s cubic-bezier(.16,1,.3,1) both}
@keyframes hh-up{from{opacity:0;transform:translateY(18px)}}
@keyframes hh-in{from{opacity:0}}
.hh-k{display:flex;align-items:center;gap:9px;font-weight:700;font-size:15px;text-shadow:0 0 14px #000c,0 1px 3px #0009}
.hh-k img,.hh-k i{width:30px;height:30px;border-radius:99px;object-fit:cover;display:grid;place-items:center;background:#1b3a28;font:900 12px/1 Inter;flex:none}
.hh-k.g{font:400 46px/1 BitterTitres,Inter,sans-serif;text-shadow:none}
.hh-g{font-family:BitterTitres,Inter,sans-serif;font-weight:400;font-synthesis:none;letter-spacing:-.004em;line-height:.94;font-size:64px;text-wrap:balance;margin-top:6px!important;overflow-wrap:break-word;padding-bottom:.05em}
.hh-g.y{letter-spacing:-.02em;line-height:.8;margin:4px 0 20px -5px!important;white-space:nowrap}
.hh-d{margin-top:12px!important;font-size:17px;line-height:1.4;max-width:34ch;text-wrap:pretty}
.hh-d.f{font-size:19px;font-weight:800;letter-spacing:-.02em}
.hh-d.f+.hh-d{margin-top:4px!important;font-size:15px;color:#ffffffd6}
.hh-a{display:flex;gap:8px;margin-top:20px}
.hh-b{flex:1;min-height:56px;padding:0 18px;border-radius:16px;background:#f3efe6;color:#0b100d;font-size:15.5px;font-weight:700;letter-spacing:-.01em;text-align:center;display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:transform .15s}
.hh-b:active{transform:scale(.97)}
.hh-b:disabled{opacity:.6}
.hh-b.n{flex:0 1 auto;background:#0006;box-shadow:inset 0 0 0 1px #ffffff52;color:#fff}
.hh-b.n.w{flex:1}
.hh-q{display:flex;justify-content:center;gap:28px}.hh-q .hh-l{margin-inline:0}
.hh-l{display:block;min-height:44px;padding:0 4px;margin:4px auto -8px;font-size:14px;font-weight:700;color:#ffffffc7}
.hh-n{display:grid;grid-template-columns:repeat(10,1fr);gap:4px;margin-top:18px}
.hh-n button{height:48px;border-radius:13px;background:#ffffff29;font-weight:900;font-size:15px;text-align:center;padding:0}
.hh-n [aria-checked=true]{background:#d9ff00;color:#111}
.hh-w{position:absolute;inset:0;display:grid;align-content:start}
.hh-w img{width:100%;aspect-ratio:2/3;object-fit:cover}
.hh-s{position:absolute;inset:0 0 auto;height:calc(100% - 232px);max-height:470px;display:grid;gap:3px;grid-template-rows:3fr;grid-auto-rows:1fr}
.hh-s>div{position:relative;overflow:hidden;background:#171717}
.hh-s img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.hh-s>div::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,#000a,#0000 80%)}
.hh-s>div:first-child::after{content:none}
.hh-s b,.hh-s span{position:absolute;z-index:1;top:50%;transform:translateY(-50%);font:400 25px/1.1 BitterTitres,Inter}
.hh-s b{left:24px;font-size:38px}.hh-s span{left:62px;right:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hh-c{position:absolute;inset:0;display:grid;align-content:start}
.hh-c button{position:relative;display:block;padding:0;aspect-ratio:2/3;background:#171717;overflow:hidden}
.hh-c img{width:100%;height:100%;object-fit:cover}
.hh-c button::after{content:"";position:absolute;inset:0;transition:box-shadow .2s}
.hh-c [aria-pressed=true]::after{box-shadow:inset 0 0 0 4px #f3efe6}
.hh-c svg{position:absolute;z-index:1;right:8px;bottom:8px;width:28px;height:28px;padding:6px;border-radius:99px;background:#f3efe6;color:#0b100d}
.hh-x{display:flex;gap:6px;padding:0 24px;height:20px;align-items:center}
.hh-x button{flex:1;height:20px;padding:0;position:relative}
.hh-x button::before{content:"";position:absolute;inset:8.5px 0;border-radius:9px;background:#ffffff38;transition:background .3s}
.hh-x [aria-current]::before{background:#f3efe6}
.hh-f{padding:8px 24px 8px}
.hh :focus-visible{outline:3px solid #f3efe6;outline-offset:2px}
@media(max-height:700px){.hh-s b{font-size:28px}.hh-s span{font-size:20px;left:54px}.hh-k.g{font-size:36px}.hh-d{font-size:15.5px}.hh-d.f{font-size:17px}}
@media(min-width:640px){
.hh{max-width:448px;margin:0 auto 1.75rem;border-radius:32px;overflow:hidden;--hh-foot:6px}
.hh-f{padding-bottom:14px}
.hh-r{height:clamp(470px,calc(100vh - 290px),700px)}
}
@media(prefers-reduced-motion:reduce){.hh-t,.hh-i{animation:none}}
`;
