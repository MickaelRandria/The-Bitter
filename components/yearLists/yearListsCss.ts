/**
 * Les styles de « Ton top 5 » et « Ta tier list », repris de la maquette validée.
 * Dimensions en vrais pixels : un bloc mis à l'échelle ne défile pas bien sur iPhone.
 */
export const YEAR_LISTS_CSS = `
@font-face{font-family:BitterTitres;src:url(/fonts/titres-latin.woff2) format("woff2");font-display:swap}
.yl{position:fixed;inset:0;z-index:300;display:flex;align-items:center;justify-content:center;background:#050705;-webkit-tap-highlight-color:transparent}
.yl *{box-sizing:border-box;min-width:0}
.yl-s{position:relative;display:flex;flex-direction:column;width:100%;height:100dvh;background:#0b100d;color:#f3efe6;overflow:hidden;font:500 15px/1.4 Inter,system-ui,sans-serif;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;outline:none}
@media(min-width:640px){.yl-s{max-width:420px;height:min(880px,calc(100dvh - 48px));border-radius:36px}}
.yl button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:left}
.yl :focus-visible{outline:3px solid #f3efe6;outline-offset:2px}
.yl img{display:block;pointer-events:none;-webkit-user-drag:none}
.yl h2,.yl h3,.yl h4,.yl p{margin:0}
.yl .big{font-family:BitterTitres,Inter,sans-serif;font-weight:400;font-synthesis:none;line-height:1.02;letter-spacing:-.004em;text-wrap:balance}
.yl .ant{font-family:Anton,Impact,sans-serif;font-weight:400;line-height:1.05;text-transform:uppercase}
.yl-f{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.yl-bar{position:relative;z-index:4;flex:none;display:flex;align-items:center;gap:2px;padding:calc(env(safe-area-inset-top,0px) + 8px) 8px 0}
.yl-bar .ic{width:44px;height:44px;flex:none;display:grid;place-items:center;border-radius:14px}
.yl-bar .tx{min-height:44px;padding:0 10px;font-weight:700;white-space:nowrap}
.yl-bar .sp{flex:1}.yl-bar .ct{flex:1;text-align:center;font-weight:700}
.yl-hd{flex:none;padding:4px 20px 14px}.yl-hd h2{font-size:33px}.yl-hd p{margin-top:7px;color:#b5b1a8;font-size:14.5px;line-height:1.35}
.yl-pi{flex:none;position:relative;z-index:4;display:flex;gap:10px;padding:14px 20px calc(max(env(safe-area-inset-bottom,0px),10px) + 10px);background:#0b100d}
.yl .bt{flex:1;height:54px;border-radius:16px;background:#f3efe6;color:#0b100d;font-size:16px;font-weight:700;text-align:center;transition:transform .15s;display:flex;align-items:center;justify-content:center;gap:8px}
.yl .bt:active{transform:scale(.97)}.yl .bt.g{background:transparent;box-shadow:inset 0 0 0 1px #f3efe666;color:#f3efe6}.yl .bt:disabled{opacity:.4}
.yl-wait{flex:1;display:grid;place-content:center;justify-items:center;gap:14px;text-align:center;color:#b5b1a8;padding:0 32px}
.yl-wait svg{animation:yl-tour 1s linear infinite}@keyframes yl-tour{to{transform:rotate(1turn)}}

.yl-ac{position:absolute;inset:0;display:flex;flex-direction:column;gap:3px}
.yl-ac>button{position:relative;flex:1;overflow:hidden}.yl-ac>button::after{content:"";position:absolute;inset:0;background:linear-gradient(#0b100d00 35%,#0b100de6 88%)}
.yl-ac>button:disabled{cursor:default}.yl-ac .yl-f{object-position:50% 12%}
.yl-ac i{position:absolute;inset:0;display:grid;align-content:start}.yl-ac i img{width:100%;aspect-ratio:2/3;object-fit:cover}
.yl-ac span{position:absolute;z-index:1;left:20px;right:20px;bottom:24px;font-weight:600;font-size:16px;line-height:1.35}.yl-ac span b{display:block;font-size:46px;margin-bottom:6px}
.yl-ac .yl-tr{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:60px;padding:8px 20px calc(max(env(safe-area-inset-bottom,0px),4px) + 4px);font-weight:700}.yl-ac .yl-tr::after{display:none}
.yl-x{position:absolute;z-index:4;right:8px;top:calc(env(safe-area-inset-top,0px) + 8px);width:44px;height:44px;display:grid;place-items:center}.yl-x svg{filter:drop-shadow(0 1px 4px #000)}

.yl-mh{position:relative;flex:none;height:calc(env(safe-area-inset-top,0px) + 176px)}.yl-mh .yl-ph{position:absolute;inset:0;overflow:hidden}.yl-mh .yl-f{object-position:50% 25%;animation:yl-in .4s ease both}
.yl-mh .yl-ph::after{content:"";position:absolute;inset:0;background:linear-gradient(#0b100db3,#0b100d1a 40%,#0b100dbf 78%,#0b100d)}
@keyframes yl-in{from{opacity:0}}
.yl-mt{position:absolute;z-index:1;left:20px;right:20px;bottom:10px}.yl-mt h2{font-size:60px;line-height:1}.yl-mt h2.lo{font-size:42px}.yl-mt h2.ft{font-size:30px;text-transform:none}.yl-mt p{margin-top:7px;font-weight:600;font-size:14.5px}.yl-mt p.nt{color:#d9ff00;font-weight:800}
.yl-fr{flex:1;display:flex}.yl-fr button{flex:1;height:44px;text-align:center;font-weight:800;font-size:13.5px;color:#f3efe699;position:relative}.yl-fr .vu{color:#f3efe6}.yl-fr button:disabled{opacity:.4;cursor:default}.yl-fr [aria-current]{color:#fff}.yl-fr [aria-current]::after{content:"";position:absolute;left:3px;right:3px;bottom:5px;height:3px;border-radius:3px;background:#f3efe6}
.yl-mo{position:relative;flex:1;isolation:isolate;overflow:hidden}
.yl-rg{position:absolute;left:0;right:0;display:flex;align-items:center;padding-left:20px;transition:top .4s cubic-bezier(.16,1,.3,1),height .4s cubic-bezier(.16,1,.3,1),background .15s}
.yl-rg::before{content:"";position:absolute;left:20px;right:0;top:0;height:1px;background:#f3efe61c}.yl-rg:first-child::before{display:none}
.yl-rg b{width:108px;line-height:1.1;transform-origin:0 50%;transition:transform .2s,opacity .2s}.yl-rg.vi b{opacity:.5;width:220px}.yl-rg.on{background:#f3efe61a}.yl-rg.on b{transform:scale(1.1);opacity:1}
.yl .af{position:relative;flex:none;overflow:hidden;border-radius:7px;background:#1a211c}.yl .af img{width:100%;height:100%;object-fit:cover}.yl .af em{position:absolute;inset:0;display:grid;place-items:center;padding:4px;font:700 10px/1.15 Inter,sans-serif;text-align:center;overflow:hidden}
.yl-mo .af{position:absolute;left:0;top:0;width:92px;height:138px;transform-origin:0 0;touch-action:none;cursor:grab;transition:transform .4s cubic-bezier(.16,1,.3,1);box-shadow:0 3px 12px #0008}
.yl-mo .af.dr{transition:none;z-index:50!important;box-shadow:0 18px 40px #000;cursor:grabbing}.yl .af.on{box-shadow:0 0 0 3px #f3efe6}

.yl-sc{flex:1;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;-webkit-overflow-scrolling:touch}.yl-sc::-webkit-scrollbar{display:none}
.yl-tl{padding:0 20px 20px}.yl-tl section{padding:12px 0 4px}.yl-tl header{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:9px}.yl-tl header u{text-decoration:none;font-size:20px;opacity:.7}.yl-tl section>div{display:flex;flex-wrap:wrap;gap:6px 5px}.yl-tl p{color:#a8a49c}
.yl-gr{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding:5px 20px 20px;align-content:start}.yl-gr .af{width:100%;aspect-ratio:2/3;transition:transform .2s}.yl-gr .af.on{transform:scale(.93);box-shadow:0 0 0 3px #0b100d,0 0 0 6px #f3efe6}.yl-gr .af b{position:absolute;right:5px;bottom:5px;width:30px;height:30px;border-radius:10px;background:#f3efe6;color:#0b100d;font-size:19px;line-height:30px;text-align:center}

.yl-bk{position:absolute;inset:0;z-index:5;background:#05070599;animation:yl-in .2s both}
.yl-fe{position:absolute;inset:auto 0 0;z-index:6;max-height:88%;overflow-y:auto;background:#1a211c;border-radius:28px 28px 0 0;padding:22px 20px calc(max(env(safe-area-inset-bottom,0px),12px) + 12px);display:grid;gap:8px;animation:yl-mo .35s cubic-bezier(.16,1,.3,1)}@keyframes yl-mo{from{transform:translateY(40px);opacity:0}}
.yl-fe h3{margin-bottom:6px;font-size:18px;font-weight:800;line-height:1.25}.yl-fe small{font-weight:500;font-size:14px;color:#b5b1a8;margin-left:8px;white-space:nowrap}
.yl-fe .ch{display:block;width:100%;min-height:50px;font-size:25px;padding:0 14px;border-radius:12px}.yl-fe .ch[aria-pressed=true]{background:#f3efe6;color:#0b100d}
.yl-jx{display:flex;gap:6px;margin-bottom:4px}.yl-jx button{flex:1;height:44px;text-align:center;border-radius:12px;background:#ffffff17;font-weight:700;font-size:14px}.yl-jx [aria-pressed=true]{background:#f3efe6;color:#0b100d}
.yl input{width:100%;height:48px;border:1px solid #ffffff38;border-radius:12px;background:transparent;color:inherit;padding:0 14px;font:700 16px Inter,sans-serif;user-select:text;-webkit-user-select:text}.yl input::placeholder{color:#b5b1a8}.yl-fe .bt{margin-top:6px}

.yl-t5{position:relative;flex:1;overflow:hidden}.yl-tr5{position:absolute;left:0;right:0;top:0;overflow:hidden;touch-action:none;cursor:grab;transition:transform .3s cubic-bezier(.16,1,.3,1)}.yl-tr5.dr{transition:none;z-index:2;box-shadow:0 12px 34px #000;cursor:grabbing}.yl-tr5 img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 30%}.yl-tr5::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,#000c,#0003)}
.yl-tr5 b,.yl-tr5 span{position:absolute;z-index:1;top:50%;transform:translateY(-50%)}.yl-tr5 b{left:20px;font-size:60px;line-height:1}.yl-tr5 span{left:74px;right:20px;font-size:27px;line-height:1.05;max-height:2.15em;overflow:hidden}

.yl-px{position:relative;flex:0 0 42%;overflow:hidden}.yl-px .yl-f{object-position:50% 12%}.yl-px::after{content:"";position:absolute;inset:0;background:linear-gradient(#0b100da6,#0b100d33 30%,#0b100d80 60%,#0b100d)}.yl-px>div{position:absolute;z-index:1;inset:auto 20px 14px;display:grid;justify-items:center;gap:10px;text-align:center}
.yl-lo{position:relative;width:240px;height:128px}.yl-lo canvas{width:100%;height:100%;display:block}.yl-lo b{position:absolute;left:66px;right:66px;top:16px;height:84px;display:grid;place-items:center;line-height:1.1;text-wrap:balance}.yl-px h3{font-size:30px}
.yl-pl{padding:8px 12px 16px}.yl-pl h4{margin:0 8px 8px;font-size:15px;font-weight:600;color:#b5b1a8}.yl-pl button{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;min-height:48px;padding:0 12px;border-radius:13px}.yl-pl button b{flex:none;font-size:21px;white-space:nowrap}.yl-pl button span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;color:#b5b1a8}.yl-pl [aria-pressed=true]{background:#f3efe6;color:#0b100d}.yl-pl [aria-pressed=true] span{color:#4a4d48}.yl-pl input{width:calc(100% - 16px);margin:8px 8px 0}

.yl-cr{flex:1;display:flex;gap:14px;overflow-x:auto;overflow-y:hidden;overscroll-behavior:contain;scroll-snap-type:x mandatory;scrollbar-width:none;padding:0 max(20px,calc(50% - var(--yl-w)/2))}.yl-cr::-webkit-scrollbar{display:none}
.yl-cr figure{margin:0;flex:0 0 var(--yl-w);scroll-snap-align:center}.yl-cr figure>div{width:100%;aspect-ratio:9/16;border-radius:14px;overflow:hidden;background:#151a17;display:grid;place-items:center;text-align:center;color:#b5b1a8;padding:0}.yl-cr figure>div img{width:100%;height:100%;object-fit:cover;animation:yl-in .3s both}.yl-cr figcaption{margin-top:10px;font-weight:700;text-align:center}
.yl-cr figure>div svg{animation:yl-tour 1s linear infinite}
@media(prefers-reduced-motion:reduce){.yl *,.yl *::before,.yl *::after{animation-duration:.01s!important;transition-duration:.01s!important}}
`;
