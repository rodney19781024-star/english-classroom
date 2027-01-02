export const css = `
:host{all:initial;position:fixed;inset:0;display:block;z-index:3050;font:15px/1.5 "Segoe UI","Microsoft Yahei",sans-serif;color:#eef5ff;background:#101b2d;--sub:#bfd0e5;--panel:#1f314a;--line:#374b65;--btn:#235cc9;--white:#fff;--text:#eef5ff;color-scheme:dark}
*{box-sizing:border-box}button{font:inherit;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:inherit;padding:10px 14px;min-height:46px;min-width:46px;cursor:pointer;touch-action:manipulation}button:hover,button:focus-visible{outline:2px solid #76a6ff;outline-offset:-2px}button:disabled{opacity:.65;cursor:default}
button.primary{background:var(--btn);color:white;border-color:transparent}button.danger{background:#a63243;color:white;border-color:transparent}
section{display:flex;flex-direction:column;gap:14px;max-width:1650px;height:100%;margin:auto;padding:16px clamp(12px,2vw,32px) max(16px,env(safe-area-inset-bottom))}
.settings{max-width:min(450px,calc(100vw - 24px));width:100%;max-height:calc(100dvh - 24px);overflow:auto;color:inherit;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:clamp(14px,3vw,24px);box-shadow:0 16px 44px #06122566}
.settings::backdrop{background:#091426a8}
.settings .line{margin-bottom:12px}
.oral.settings{max-width:min(630px,calc(100vw - 22px));font-size:16px}
.oral-panel{display:grid;gap:12px;line-height:1.5;padding-block:8px;overflow-wrap:anywhere}
.oral-panel .line{margin-bottom:0}
.oral-panel .oral-panel{border-top:1px solid var(--line)}
.oral .oral-seat{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
.oral-seat strong{flex:1 1 80px;overflow-wrap:anywhere}
.oral select{background:var(--panel);color:inherit;font:inherit;border:1px solid var(--sub);min-height:48px;border-radius:9px;padding:8px;max-width:100%}
.oral-result:not(:empty){padding:8px;border:1px solid var(--sub);border-radius:8px}
.oral-panel button[aria-pressed="true"],.pace button[aria-pressed="true"]{background:var(--btn);color:white;border-color:var(--btn)}
.oral-panel .choices[aria-label="选择鼓励对象"]{max-height:32dvh;overflow:auto}
.award-notice:not([hidden]){position:absolute;z-index:10;top:max(10px,env(safe-area-inset-top));inset-inline:0;margin:auto;width:max-content;max-width:92%;padding:10px 20px;border-radius:16px;pointer-events:none;background:#fff1bf;color:#633406;box-shadow:0 4px 14px #06122544;text-align:center}
.sheet .pace{gap:7px;flex-wrap:wrap;margin-block:12px}
.sheet .pace small{color:inherit;font-size:14px}
.device-check{grid-column:1/-1;display:flex;flex-direction:column;width:min(100%,720px);margin:0 auto;gap:12px;line-height:1.5;overflow:auto;max-height:100%}
.device-item{display:grid;gap:10px;grid-template-columns:minmax(90px,1fr) minmax(115px,1fr);align-items:center;padding:12px;border:1px solid var(--line);border-radius:12px}
.device-item :is(p,meter,video){grid-column:1/-1}
.device-item video.device-preview{max-height:25dvh;width:100%;object-fit:contain;position:static}
.device-item video[hidden]{display:none}
.device-item meter{width:100%;height:24px}
.room-timer:not([hidden]){display:block;text-align:center;color:inherit;background:var(--panel);border-radius:10px;padding:5px;font-weight:650;font-size:18px;font-variant-numeric:tabular-nums}
.management.settings{max-width:min(720px,calc(100vw - 18px))}
.management-body,.pupil-state{display:grid;gap:12px;padding-block:12px;font-size:16px;overflow-wrap:anywhere}
.pupil-state{border-top:1px solid var(--line);grid-template-columns:1fr minmax(120px,2fr)}
.pupil-state .choices{grid-column:1/-1}
.management input,.management select{font:inherit;font-size:16px;color:inherit;background:var(--panel);padding:10px;border-radius:10px;border:1px solid var(--sub);min-height:48px;max-width:100%;min-width:0}
.management .oral-panel[hidden]{display:none}
.management .timer-label{font-size:24px}
.management .operation-feedback:not(:empty){padding-block:8px}
.network-alert,.room-timer.network-alert{color:#ffce70}
:host(.light) .network-alert{color:#934408}
.grid .card.spotlight{grid-column:1/-1;border:2px solid #76a6ff}
.grid .card.spotlight .tile{width:100%;max-height:55dvh}
.settings.student-ink{max-width:min(1050px,calc(100vw - 20px));padding:12px}
.student-ink svg{display:block;width:min(100%,max(300px,calc((100dvh - 205px)*1.7857)));margin:10px auto;aspect-ratio:1000/560;border-radius:10px;background:white;touch-action:none;user-select:none}
.student-ink button[aria-pressed=true]{background:var(--btn);color:white}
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
.figure-view{width:100%;min-width:0;display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
.figure-tools{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px}
.figure-tools button{padding:6px 10px;min-width:44px;min-height:44px}
.figure-caption{display:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.figure-stage{position:relative;width:calc(100% * var(--zoom,1));margin:auto}
.figure-stage>img{display:block;width:100%;max-width:none;height:auto}
.figure-stage>svg{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;overflow:hidden}
.figure-full{position:fixed;inset:0;margin:0;padding:max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left));max-width:none;max-height:none;width:100%;height:100dvh;border:0;color:var(--text);background:var(--panel)}
.figure-full .figure-view{height:100%;grid-template-rows:auto minmax(0,1fr)}
.figure-full .figure-area{height:100%;max-height:none;container-type:size;display:flex;overscroll-behavior:contain}
.figure-full .figure-stage{flex:none;width:calc(min(100cqw,100cqh * var(--ratio)) * var(--zoom));margin:auto}
@media(min-width:560px){.figure-full .figure-caption{display:block;flex:1;min-width:0}}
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


/* Student H5. Only the published material scrolls; the call and current
   answer form keep their nodes through orientation and keyboard changes. */
:host(.learner:not(.compact)){container:student / size}
:host(.learner.writing:not(.compact)){top:var(--student-top);height:var(--student-height);bottom:auto}
:host(.learner:not(.compact)) section{overflow:auto;overscroll-behavior:contain;padding-inline:max(12px,env(safe-area-inset-left)) max(12px,env(safe-area-inset-right))}
:host(.learner:not(.compact)) header>div:first-child{min-width:0;flex:1}
:host(.learner:not(.compact)) header h2{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
:host(.learner:not(.compact)) header .choices{flex-wrap:nowrap;flex:none}
:host(.learner:not(.compact)) main.presenting{
 display:grid;grid-template-columns:clamp(210px,27%,380px) minmax(0,1fr);grid-template-rows:minmax(0,1fr);
 align-items:stretch;flex:1 1 0;min-height:182px;overflow:hidden
}
:host(.learner:not(.compact)) main.presenting aside{
 display:flex;flex-direction:column;position:static;align-items:stretch;gap:10px;overflow:auto;
 background:none;border:0;padding:0;overscroll-behavior:contain
}
:host(.learner:not(.compact)) main.presenting .viewer{flex:none;display:grid;grid-template-columns:minmax(0,1fr);width:100%}
:host(.learner:not(.compact)) main.presenting .tile{width:100%;height:auto;aspect-ratio:16/10;max-height:42dvh;flex:none}
:host(.learner:not(.compact)) main.presenting aside:not(.preview-on) .local{display:none}
:host(.learner:not(.compact)) main.presenting article{display:flex;min-height:0;padding:0;overflow:hidden}
:host(.learner:not(.compact)) .sheet{flex:1;display:flex;flex-direction:column;min-height:0}
:host(.learner:not(.compact)) .reading-pane{
 flex:1 1 auto;overflow:auto;overscroll-behavior:contain;min-height:64px;padding:clamp(14px,2.5vw,36px);
 scrollbar-gutter:stable;line-height:1.6
}
.reading-pane:focus-visible{outline:2px solid #76a6ff;outline-offset:-3px}
:host(.learner:not(.compact)) .answer-box{
 flex:none;max-height:54%;overflow:auto;overscroll-behavior:contain;margin:0;
 padding:10px clamp(12px,2vw,26px) 14px;gap:6px;line-height:1.4;
 background:color-mix(in srgb,var(--btn) 9%,var(--panel))
}
.deadline.urgent{color:#ffce70}
.teacher-comment{font-size:16px;color:inherit}
.showcase:not([hidden]){display:grid;gap:6px;padding:8px 12px;border-inline-start:4px solid #5390ec;min-width:0;background:color-mix(in srgb,#76a6ff 12%,var(--panel))}
.showcase-value{font-size:1.15em;overflow-wrap:anywhere;white-space:pre-wrap}
.showcase-actions{display:flex;gap:8px;flex-wrap:wrap}
.showcase-actions button{min-height:46px;flex:1}
.showcase-notice:empty{display:none}
.answer-choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:9px;min-width:0}
.answer-choices .answer-choice{text-align:left;min-height:48px;min-width:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:1em}
.answer-choices .answer-choice[aria-pressed=true]{outline:2px solid #76a6ff;outline-offset:-2px;font-weight:700;background:color-mix(in srgb,#76a6ff 20%,var(--panel))}
.answer-choice[aria-pressed=true]:before{content:"✓ "}
.answer-choices .answer-choice:disabled{opacity:0.8}
.word-hint{letter-spacing:.18em;font-size:1.35em;white-space:pre-wrap;overflow-wrap:anywhere}
.reading-passage{font-size:clamp(18px,2vw,25px);white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:1em}
.choices .practice{flex:1 0 100%;font-size:15px;overflow-wrap:anywhere}
:host(.light) .deadline.urgent{color:#964211}
.reply-error:not(:empty){font-size:14px;color:inherit}
:host(.learner) .submit-reply{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px}
:host(.learner) .submit-reply input{width:100%;scroll-margin:0}
:host(.learner:not(.compact)) footer{position:static;flex:none}
:host(.learner) footer .consent{font-size:15px;font-weight:600;color:inherit}
:host(.learner) footer:has(.consent){background:var(--panel);border-radius:12px;padding:8px}
@container student (max-width:760px) or (max-height:540px){
 section{padding-block:6px max(6px,env(safe-area-inset-bottom));gap:6px}
 header{gap:4px}
 header h2{font-size:15px}
 header button,footer button{padding:6px 8px;font-size:14px;min-height:48px}
 header small{font-size:12px;line-height:1.2}
 main.presenting{gap:8px}
 main.presenting aside>small{display:none}
 .sheet h3{margin-bottom:6px}
 .sheet .prompt{font-size:20px}
 .sheet .large{font-size:36px}
 footer{padding:4px 0 0;gap:5px}
 footer small{font-size:13px;line-height:1.3}
 .notice:not(:empty){max-height:70px;overflow:auto;flex:none;padding:6px 10px}
}
@container student (max-width:760px) and (height > 540px){
 :host(.learner:not(.compact)) main.presenting{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}
 :host(.learner:not(.compact)) main.presenting aside{flex-direction:row;gap:6px;max-height:22cqh}
 :host(.learner:not(.compact)) main.presenting .viewer{flex:2 1 0;overflow:auto;display:flex;scroll-snap-type:x proximity}
 :host(.learner:not(.compact)) main.presenting .tile{flex:0 0 100%;height:clamp(96px,19cqh,200px);aspect-ratio:auto;scroll-snap-align:start}
 :host(.learner:not(.compact)) main.presenting .local{flex:1 1 0;min-width:0}
}
@container student (max-width:520px){
 header h2{display:none}
 header>div:first-child{overflow:hidden}
 header small{display:block}
 footer>.choices{display:grid;grid-auto-flow:column;grid-auto-columns:1fr}
 footer>.choices button{white-space:normal!important;min-width:0}
 footer>.choices:has(>button:nth-child(4)) button{padding-inline:4px}
 footer>.choices:has(>button:nth-child(5)){grid-auto-flow:row;grid-template-columns:repeat(3,minmax(0,1fr))}
}
@container student (max-width:374px){
 footer>.choices:has(>button:nth-child(4)){grid-auto-flow:row;grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container student (max-height:540px){
 :host(.learner:not(.compact)) main.presenting{grid-template-columns:clamp(108px,25%,224px) minmax(0,1fr);min-height:154px}
 :host(.learner:not(.compact)) main.presenting .tile{max-height:35cqh;aspect-ratio:16/10}
 :host(.learner:not(.compact)) .reading-pane{padding:8px 12px}
 :host(.learner:not(.compact)) .answer-box{padding:5px 10px;gap:2px;font-size:14px;max-height:60%}
 :host(.learner:not(.compact)) .sheet .prompt{font-size:18px}
 :host(.learner:not(.compact)) .sheet .large{font-size:30px}
 :host(.learner:not(.compact)) footer small:not(.consent){flex:1}
 :host(.learner:not(.compact)) footer .choices{flex:1 0 auto}
}
@container student (max-height:540px) and (max-width:520px){
 :host(.learner:not(.compact)) main.presenting{grid-template-columns:minmax(0,1fr);grid-template-rows:66px minmax(0,1fr);min-height:232px}
 :host(.learner:not(.compact)) main.presenting aside{flex-direction:row}
 :host(.learner:not(.compact)) main.presenting .viewer{flex:1}
 :host(.learner:not(.compact)) main.presenting .tile{height:66px;aspect-ratio:auto}
 :host(.learner:not(.compact)) main.presenting .local{display:none}
 :host(.learner:not(.compact)) footer small:not(.consent){display:none}
}
@container student (max-height:320px){
 :host(.writing) header{display:none}
}

/* The teacher workspace reserves this space next to the lesson. */
:host(.docked){position:relative;inset:auto;z-index:auto;min-width:0;width:100%;height:100%;overflow:hidden;border:1px solid var(--line);border-radius:14px;container-type:inline-size}
:host(.docked) section{padding:10px;gap:8px;max-height:100%;overflow:auto;overscroll-behavior:contain}
:host(.docked) button{font-size:14px;min-width:48px;min-height:48px;padding:7px 9px;line-height:1.3}
:host(.docked) header{gap:6px}
:host(.docked) header small{display:block;color:inherit;font-size:14px;font-weight:600}
:host(.docked) .waiting small{color:#ffd076}
:host(.docked.light) .waiting small{color:#924500}
:host(.docked) header h2,:host(.docked) aside,:host(.docked) article h3,:host(.docked.tools) main{display:none}
:host(.docked) main{display:block;min-height:136px;overflow:auto;overscroll-behavior:contain}
:host(.docked) article{padding:0;gap:8px;border:0;display:block}
:host(.docked) .choices{gap:6px;min-width:0;flex-wrap:wrap}
:host(.docked) article .choices,:host(.docked) footer .choices{width:100%}
:host(.docked) article .line{padding-bottom:8px}
:host(.docked) .grid{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
:host(.docked) .card{display:flex;flex-wrap:wrap;padding:7px;gap:6px;border-radius:12px}
:host(.docked) .card.raised{border:2px solid #ecad22}
:host(.docked) .card button{flex:1 1 auto}
:host(.docked) .tile{flex:1 0 100%;aspect-ratio:16/9}
:host(.docked) .tile b{font-size:14px;line-height:1.3}
:host(.docked) footer{padding-top:8px;gap:6px}
:host(.docked) .notice{max-height:100px;overflow:auto;flex-shrink:0}
:host(.docked.tools) footer small{display:none}
:host(.docked.tools){height:auto}
:host(.docked.tools) section{height:auto;padding:6px 10px}
@container (min-width:580px){
 :host(.docked.tools) section{display:grid;grid-template-columns:1fr minmax(220px,35%);align-items:center}
 :host(.docked.tools) footer{border:0;padding:0}
}
@media(max-width:1119px),(max-height:600px){
 :host(.docked){height:auto}
 :host(.docked) section{height:auto;max-height:min(46dvh,360px);gap:6px;padding:7px}
 :host(.docked) main{display:block;flex:none;min-height:0;overflow:visible}
 :host(.docked) .grid{display:flex;gap:8px;overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x proximity}
 :host(.docked) .card{display:grid;grid-template-columns:minmax(0,1fr) 120px;flex:0 0 min(304px,100%);scroll-snap-align:start;align-items:center}
 :host(.docked) .tile{aspect-ratio:auto;height:98px;grid-row:1 / span 2}
 :host(.docked) .card button:only-of-type{grid-row:1 / span 2}
 :host(.docked) article{display:flex;flex-direction:column-reverse;gap:6px}
 :host(.docked) article .line{padding:0}
 :host(.docked) header{position:sticky;top:-7px;z-index:1;background:var(--panel);padding:3px 5px;border-radius:8px}
 :host(.docked) footer{padding-top:0;border:0}
 @container (max-width:579px){
  :host(.docked.tools) footer{display:none}
 }
 @container (min-width:580px){
  :host(.docked:not(.tools)) section{display:grid;grid-template-columns:minmax(0,1fr) minmax(286px,40%);align-items:center}
  :host(.docked) main,:host(.docked) article{display:contents}
  :host(.docked) .grid{grid-area:1 / 1 / 4 / 2}
  :host(.docked) .card{display:flex;flex-basis:clamp(166px,calc(50% - 4px),244px)}
  :host(.docked) .card:only-child{flex-basis:min(244px,100%)}
  :host(.docked) .tile{height:104px}
  :host(.docked) header{position:static}
  :host(.docked) footer{grid-area:3 / 2}
  :host(.docked) .notice{grid-column:1/-1}
 }
}
`;
