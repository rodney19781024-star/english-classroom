export const css = `
:host{all:initial;position:fixed;inset:0;display:block;z-index:3050;font:15px/1.5 "Segoe UI","Microsoft Yahei",sans-serif;color:#eef5ff;background:#101b2d;--sub:#bfd0e5;--panel:#1f314a;--line:#374b65;--btn:#235cc9;--white:#fff;--text:#eef5ff;color-scheme:dark}
*{box-sizing:border-box}button{font:inherit;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:inherit;padding:10px 14px;min-height:46px;min-width:46px;cursor:pointer;touch-action:manipulation}button:hover,button:focus-visible{outline:2px solid #76a6ff;outline-offset:-2px}button:disabled{opacity:.65;cursor:default}
button.primary{background:var(--btn);color:white;border-color:transparent}button.danger{background:#a63243;color:white;border-color:transparent}
section{display:flex;flex-direction:column;gap:14px;max-width:1650px;height:100%;margin:auto;padding:16px clamp(12px,2vw,32px) max(16px,env(safe-area-inset-bottom))}
.settings{max-width:min(450px,calc(100vw - 24px));width:100%;max-height:calc(100dvh - 24px);overflow:auto;color:inherit;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:clamp(14px,3vw,24px);box-shadow:0 16px 44px #06122566}
.settings::backdrop{background:#091426a8}
.settings .line{margin-bottom:12px}
.signal{font-size:14px;color:var(--sub)}
.signal.weak{color:#ffd076}
:host(.light) .signal.weak{color:#914a11}
.device-inputs{display:grid;gap:12px;margin-block:14px}
.device-inputs label{display:grid;gap:6px;min-width:0}
.device-inputs select{box-sizing:border-box;width:100%;max-width:100%;background:var(--panel);border:1px solid var(--sub);border-radius:10px;color:inherit;font:inherit;font-size:16px;min-height:48px;text-overflow:ellipsis;padding:8px;touch-action:manipulation}
.device-inputs select:focus-visible{outline:2px solid #76a6ff}
.device-result:not(:empty){margin-bottom:12px}
header,footer,.line,.choices{display:flex;align-items:center;gap:10px;flex-wrap:wrap}header,footer,.line{justify-content:space-between}h2,h3,p{margin:0}h2{font-size:20px}h3{font-size:16px}small{color:var(--sub);font:inherit;font-size:13px}
main{display:grid;grid-template-columns:minmax(245px,28%) minmax(0,1fr);gap:18px;min-height:0;flex:1;overflow:auto;align-items:start}
aside,article,.card{background:var(--panel);border:1px solid var(--line);border-radius:16px;display:grid;gap:12px;padding:14px;min-width:0}
.card{align-content:start}
aside{position:sticky;top:0}article{background:transparent}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(224px,100%),1fr));gap:12px}
.tile{border-radius:12px;overflow:hidden;min-width:0;background:#0b1524;color:#fff;display:grid;position:relative;aspect-ratio:16/10;place-items:center}
.tile span{color:#ced9e9;font-size:15px}.tile video{width:100%;height:100%;object-fit:contain;position:absolute;inset:0}.tile b{position:absolute;bottom:0;left:0;padding:20px 12px 8px;width:100%;font-weight:500;background:linear-gradient(transparent,#091123ce);overflow-wrap:anywhere}
.tile.local video{transform:scaleX(-1)}.raised{border:2px solid #ecad22}.raised b{color:#ffe8b4}
.viewer{grid-template-columns:1fr}.viewer .tile{max-height:62vh;width:100%}.viewer .tile video{object-fit:contain}
.status{background:#213e62;color:#e6f3ff;border-radius:10px;padding:11px 14px;overflow-wrap:anywhere}
.alert:has(button){display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.alert button{flex:none}.alert{background:#fff0c9;color:#6d3c00}.notice:empty{display:none}
footer{border-top:1px solid var(--line);padding-top:12px}.choices button{flex:auto}.choices{gap:8px}
:host(.light){background:#f2f6fc;color:#163353;--sub:#475e7a;--panel:white;--line:#cedae9;color-scheme:light}
@media(max-width:760px),(max-height:530px){main{display:flex;flex-direction:column;align-items:stretch}aside{position:static;grid-template-columns:minmax(120px,40%) 1fr;align-items:center}aside .line{grid-column:1/-1}section{gap:9px;padding:10px 10px max(10px,env(safe-area-inset-bottom))}h2{font-size:17px}button{font-size:14px;padding:9px 11px}header,footer{gap:6px}footer .choices{flex:1}article,aside,.card{padding:10px;gap:9px}.grid{grid-template-columns:repeat(auto-fit,minmax(min(155px,100%),1fr))}.choices{gap:6px}.viewer .tile{max-height:44vh}}
@media(max-height:530px){section{overflow:auto}main{overflow:visible;flex:none}aside{grid-template-columns:160px 1fr}footer{position:sticky;bottom:0;background:var(--panel);padding:6px}}
button{min-height:48px}
footer button,.card button{min-height:52px}
:host(.compact){z-index:950;inset:auto 12px max(86px,env(safe-area-inset-bottom)) auto;width:min(358px,calc(100vw - 24px));height:auto;box-shadow:0 8px 32px #05132838;border:1px solid var(--line);border-radius:16px}
:host(.compact[inert]){visibility:hidden;pointer-events:none}
:host(.compact.left){left:12px;right:auto}
:host(.compact) section{padding:10px;height:auto;max-height:calc(100dvh - 100px);gap:8px;overflow:auto}
:host(.compact) main{display:block;flex:none;overflow:visible}
:host(.compact.tools) main{display:none}
:host(.compact.tools) section{padding:7px;gap:6px}
:host(.compact) .waiting small{color:#ffdd91;font-weight:700}
:host(.light.compact) .waiting small{color:#8b4500}
:host(.compact) header button{white-space:nowrap}
:host(.compact) header>.choices{min-width:max-content}
:host(.compact) header>div:first-child{flex-shrink:1;min-width:64px}
:host(.compact) aside,:host(.compact) footer small,:host(.compact) h2,:host(.compact) article>.line{display:none}
:host(.compact) footer small.consent{display:block;font-size:14px}
:host(.compact) footer:has(.consent) .choices{flex-wrap:wrap}
:host(.compact) header{gap:6px}
:host(.compact) header .choices,:host(.compact) footer .choices{flex:1;flex-wrap:nowrap;gap:6px}
:host(.compact) header small{display:block;font-size:13px;line-height:1.3;max-width:112px}
:host(.compact) button{font-size:14px;padding:6px 9px;line-height:1.25}
:host(.compact) article,:host(.compact) .card{padding:0;gap:6px;background:transparent;border:none}
:host(.compact) .grid{display:flex;gap:6px;overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain}
:host(.compact) .card{flex:0 0 calc(50% - 3px);scroll-snap-align:start}
:host(.compact) .card:only-child,:host(.compact) .grid>.tile{flex-basis:100%}
:host(.compact) .tile{aspect-ratio:auto;height:108px}
:host(.compact) .tile b{font-size:13px;line-height:1.35;padding:14px 8px 8px}
:host(.compact) .raised .tile{box-shadow:inset 0 0 0 2px #ffb540}
:host(.compact) footer{padding:0;border:none;position:static}
:host(.compact) .status{font-size:14px;margin:0}
:host(.compact) .notice{max-height:90px;overflow:auto}
@media(max-width:500px),(max-height:530px){
 :host(.compact){bottom:max(8px,env(safe-area-inset-bottom))}
 :host(.compact.left){top:max(8px,env(safe-area-inset-top));bottom:auto}
 :host(.compact) section{max-height:65dvh}
 :host(.compact) .tile{height:84px}
}


.answer-box{display:grid;gap:10px;margin-top:18px;padding-top:16px;border-top:1px solid var(--line);font-size:clamp(16px,1.3vw,22px);min-width:0}
.deadline{font-variant-numeric:tabular-nums}
.submit-reply{display:flex;gap:10px;flex-wrap:wrap;min-width:0}
.submit-reply input{flex:1 0 168px;min-width:0;max-width:100%;min-height:50px;font:inherit;font-size:max(16px,1em);background:var(--panel);color:inherit;border:1px solid var(--sub);border-radius:10px;padding:10px 12px;scroll-margin:20px}
.submit-reply input::placeholder{color:var(--sub)}
.submit-reply input:focus{outline:2px solid #76a6ff;outline-offset:1px}
.submit-reply button{flex:0 1 auto;min-height:50px}
.reply-error:empty{display:none}
.receipt{color:#76efd2}
:host(.light) .receipt{color:#12665c}
@media(max-width:600px){
 :host(:not(.compact)) footer>small,:host(:not(.compact)) footer>.choices{flex:1 0 100%}
 :host(:not(.compact)) footer button{white-space:nowrap}
 :host(:not(.compact)) footer .choices{flex-wrap:wrap}
 :host(:not(.compact)) main.presenting article{padding:10px 12px}
 main.presenting .answer-box{margin-top:12px;padding-top:10px;gap:7px}
 main.presenting .chalkboard{margin-top:8px}
}
@media(max-width:500px){
 :host(:not(.compact)) header>.choices{gap:5px}
 :host(:not(.compact)) header button{padding:8px;min-width:48px}
 :host(:not(.compact)) h2{overflow-wrap:anywhere}
}
@media(max-width:375px){.submit-reply button{width:100%}}
main.presenting aside .local{max-width:60%;width:100%}
main.presenting article{background:var(--panel);padding:clamp(16px,3vw,48px);line-height:1.7}
.figure{display:grid;justify-items:start;gap:10px;margin:14px 0;min-width:0;grid-template-columns:minmax(0,1fr)}
.figure-area{width:100%;max-height:58dvh;overflow:auto;border-radius:10px;border:1px solid var(--line);background:#fff}
.chalkboard{margin-top:14px}
.chalkboard>div:first-child{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.chalkboard svg{display:block;background:#fff;width:100%;height:auto}
.chalkboard .magnify svg{width:220%}
.figure-area img{display:block;width:100%;height:auto}
.figure-area.magnify img{width:220%;max-width:none}
.sheet{text-wrap:pretty;white-space:pre-wrap;overflow-wrap:anywhere;min-width:0}
.sheet h3{color:var(--sub);font-size:clamp(16px,1.6vw,25px);margin-bottom:16px}
.sheet .prompt{font-size:clamp(21px,2.4vw,36px);font-weight:500}
.sheet .large{font-size:clamp(38px,5vw,78px);text-align:center}
.solution{font-size:clamp(18px,1.8vw,28px);border-top:1px solid var(--line);margin-top:22px;padding-top:16px}
.solution strong{font-size:.8em;color:#76efd2}
:host(.light) .solution strong{color:#12665c}
:host(.compact) main.presenting article{max-height:220px;overflow:auto;padding:10px}
:host(.compact) .sheet .prompt{font-size:17px}
:host(.compact) .sheet h3{font-size:14px;margin-bottom:4px}
@media(max-width:760px),(max-height:530px){
 main.presenting aside{display:flex;align-items:start;gap:8px;padding:0;background:none;border:0}
 main.presenting aside .grid{flex:2}
 main.presenting aside .local{flex:1;width:auto}
 main.presenting aside .tile{height:clamp(82px,min(28vw,18vh),160px);aspect-ratio:auto}
 main.presenting aside .tile b{font-size:12px;padding:8px}
 main.presenting aside>small{display:none}
 main.presenting article{padding:14px}
 main.presenting .sheet h3{margin-bottom:6px}
 main.presenting .solution{padding-top:10px;margin-top:10px}
}


`;
