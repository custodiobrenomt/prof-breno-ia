"use strict";
const IMG={seal:"/assets/seal.webp"};
const BRAND="Prof. Breno IA", OWNER="Prof. Breno", SUB="Academia Financeira";
function paintImgs(root=document){root.querySelectorAll("[data-img]").forEach(el=>{el.style.backgroundImage=`url(${IMG[el.dataset.img]})`;});}
/* ---------- Fundo vivo: fórmulas, código e um gráfico de candles ---------- */
const F1=`P/L = Preço ÷ LPA
ROE = Lucro Líquido ÷ PL
DY = Dividendos₁₂ₘ ÷ Preço
VPL = Σ FCₜ ÷ (1 + r)ᵗ
WACC = E/V·Kₑ + D/V·K_d·(1 − T)
Kₑ = R_f + β·(R_m − R_f)
EV/EBITDA = (Mkt Cap + Dív. Líq.) ÷ EBITDA
Sharpe = (R_p − R_f) ÷ σ_p
VaR₉₅ = μ − 1,645·σ
C = S·N(d₁) − K·e^(−rT)·N(d₂)
Graham = √(22,5 · LPA · VPA)
Gordon = D₁ ÷ (k − g)
M = C·(1 + i)ⁿ
σ²_p = wᵀ Σ w
`;
const F2=`import yfinance as yf
df = yf.download("AAPL", period="5y")
df["ret"] = df.Close.pct_change()
df["mm200"] = df.Close.rolling(200).mean()

prompt = """
Analise {ticker}: fundamentos,
valuation, riscos e cenários.
"""
relatorio = ia.gerar(prompt, dados=df)

for t in ["PETR4","VALE3","NVDA","MSFT","7203.T"]:
    score[t] = modelo.avaliar(t)

SELECT ticker, pl, roe, dy
FROM acoes WHERE roe > 0.15
ORDER BY dy DESC;
`;
document.getElementById("deco1").textContent=F1.repeat(6);
document.getElementById("deco2").textContent=F2.repeat(5);
(function candles(){
  const svg=document.getElementById("decoChart");let x=10,y=170,s="";let seed=7;
  const rnd=()=>{seed=(seed*9301+49297)%233280;return seed/233280;};
  const pts=[];
  for(let i=0;i<70;i++){
    const o=y, c=Math.max(40,Math.min(260,o+(rnd()-.47)*34)), hi=Math.min(o,c)-rnd()*16, lo=Math.max(o,c)+rnd()*16, up=c<o;
    s+=`<line x1="${x+5}" x2="${x+5}" y1="${hi}" y2="${lo}" stroke="currentColor" stroke-width="1.4"/>`;
    s+=`<rect x="${x}" y="${Math.min(o,c)}" width="10" height="${Math.max(2,Math.abs(c-o))}" fill="${up?"currentColor":"none"}" stroke="currentColor" stroke-width="1.4"/>`;
    pts.push(`${x+5},${(o+c)/2-18}`);y=c;x+=17;
  }
  s+=`<polyline points="${pts.join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="6 5"/>`;
  svg.innerHTML=s;
})();

const today=new Date().toLocaleDateString("pt-BR");
const MODES={
  chat:{ph:"Pergunte sobre qualquer ação, índice ou investimento…"},
  acao:{ph:"Ticker ou empresa e bolsa. Ex.: NVDA, VALE3, ASML, Toyota (7203 · Tóquio)",report:true},
  formula:{ph:"Envie a foto da fórmula ou do exercício (📎) e diga o que precisa"},
  resumo:{ph:"Livro, relatório ou texto (ou anexe um PDF). Ex.: O Investidor Inteligente"},
  ebook:{ph:"Tema, público e tom. Ex.: e-book sobre dividendos para iniciantes",report:true},
};
/* ---------- Estado ---------- */
const KEY="prof-breno-ia-v1";
let store={chats:[],current:null};
try{const s=JSON.parse(localStorage.getItem(KEY)||"null");if(s&&Array.isArray(s.chats))store=s;}catch(e){}
function save(){try{localStorage.setItem(KEY,JSON.stringify(store));}catch(e){try{store.chats=store.chats.slice(0,10);localStorage.setItem(KEY,JSON.stringify(store));}catch(_){}}}
let mode="chat",pending=[],busy=false,ctl=null,listening=false,netOn=true;
const attCache=new Map();
const $=id=>document.getElementById(id);
const col=$("col"),scroll=$("scroll"),input=$("input"),sendBtn=$("send");
const cur=()=>store.chats.find(c=>c.id===store.current)||null;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* ---------- Recursos do navegador: download, leitura em voz alta, ditado ---------- */
const downloads={async save({filename,data}){
  const blob=data instanceof Blob?data:new Blob([data],{type:/\.html$/.test(filename)?"text/html;charset=utf-8":"text/markdown;charset=utf-8"});
  const u=URL.createObjectURL(blob);const a=document.createElement("a");a.href=u;a.download=filename;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),5000);
}};
const tts=("speechSynthesis" in window)?{
  speak(text){return new Promise(ok=>{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang="pt-BR";
    const v=speechSynthesis.getVoices().find(v=>/^pt[-_]BR/i.test(v.lang));if(v)u.voice=v;u.onend=()=>ok();u.onerror=()=>ok();speechSynthesis.speak(u);});},
  stop(){speechSynthesis.cancel();}
}:null;
function makeDictation(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR)return null;
  let rec=null,onP=null,onF=null,onS=null;
  return{
    onPartial(f){onP=f;},onFinal(f){onF=f;},onState(f){onS=f;},
    start(){return new Promise((ok,no)=>{
      rec=new SR();rec.lang="pt-BR";rec.interimResults=true;rec.continuous=true;
      rec.onstart=()=>{onS&&onS({state:"listening"});ok();};
      rec.onresult=e=>{let interim="";for(let i=e.resultIndex;i<e.results.length;i++){const r=e.results[i];if(r.isFinal)onF&&onF({text:r[0].transcript});else interim+=r[0].transcript;}onP&&onP({text:interim});};
      rec.onerror=e=>{if(e.error==="not-allowed"||e.error==="service-not-allowed")no({code:"not_granted"});};
      rec.onend=()=>{onS&&onS({state:"idle"});};
      try{rec.start();}catch(e){no(e);}
    });},
    stop(){try{rec&&rec.stop();}catch(e){}return Promise.resolve();}
  };
}
const dict=makeDictation();

/* ---------- Markdown + gráficos ---------- */
marked.setOptions({gfm:true,breaks:true});
const charts=new WeakMap();
function prep(t,streaming){
  if(streaming){const i=t.lastIndexOf("```grafico");if(i>=0&&t.indexOf("```",i+10)<0)t=t.slice(0,i)+"\n\n<div class=\"chart-wait\">▮▮▮ montando gráfico…</div>";}
  return t;
}
DOMPurify.addHook("afterSanitizeAttributes",n=>{if(n.tagName==="A"){const h=n.getAttribute("href")||"";if(/^https:\/\//i.test(h)){n.setAttribute("target","_blank");n.setAttribute("rel","noopener noreferrer");}else n.removeAttribute("href");}});
function md(t,streaming){return DOMPurify.sanitize(marked.parse(prep(t||"",streaming)),{FORBID_TAGS:["style","form","input","iframe"],FORBID_ATTR:["style"]});}
function css(v){return getComputedStyle(document.documentElement).getPropertyValue(v).trim();}
const PALETTE=()=>[css("--gold"),css("--green")==="#123b33"?"#123b33":"#4fb39a","#7c8f86","#c26b3d","#5b7fb5","#9a6fb0","#d4ab4f88"];
function mountCharts(box){
  box.querySelectorAll("pre code.language-grafico").forEach(code=>{
    let spec;try{spec=JSON.parse(code.textContent);}catch(e){return;}
    if(!spec||!Array.isArray(spec.labels)||!Array.isArray(spec.series))return;
    const wrap=document.createElement("div");wrap.className="chart";
    const hd=document.createElement("div");hd.className="chart-h";const h=document.createElement("h4");h.textContent=String(spec.titulo||"Gráfico");hd.append(h);
    if(downloads){const pb=document.createElement("button");pb.type="button";pb.textContent="⬇ PNG";pb.onclick=()=>saveChartPNG(spec,pb);hd.append(pb);}
    wrap.append(hd);
    const cv=document.createElement("div");cv.className="cv";const canvas=document.createElement("canvas");cv.append(canvas);wrap.append(cv);
    code.closest("pre").replaceWith(wrap);
    const type=["line","bar","pie","doughnut","radar"].includes(spec.tipo)?spec.tipo:"line";
    const pal=PALETTE(),round=type==="pie"||type==="doughnut";
    const fg=css("--fg"),grid=css("--line");
    try{
      const ch=new Chart(canvas,{type,data:{labels:spec.labels.map(String),datasets:spec.series.slice(0,6).map((s,i)=>({
        label:String(s.nome||`Série ${i+1}`),data:(s.dados||[]).map(Number),
        backgroundColor:round?spec.labels.map((_,j)=>pal[j%pal.length]):pal[i%pal.length]+(type==="line"?"22":""),
        borderColor:round?css("--panel"):pal[i%pal.length],borderWidth:type==="line"?2.5:1,fill:type==="line"&&spec.series.length===1,tension:.3,pointRadius:type==="line"?2:0}))},
        options:{maintainAspectRatio:false,animation:{duration:500},plugins:{legend:{labels:{color:fg,font:{family:"Inter"}}}},
          scales:round||type==="radar"?{}:{x:{ticks:{color:fg},grid:{color:grid}},y:{ticks:{color:fg},grid:{color:grid}}}}});
      charts.set(canvas,ch);
    }catch(e){wrap.remove();}
  });
}

/* ---------- Render ---------- */
function renderHist(){
  const h=$("hist");h.textContent="";
  if(!store.chats.length){const d=document.createElement("div");d.className="hist-empty";d.textContent="Suas análises aparecem aqui.";h.append(d);return;}
  for(const c of store.chats){
    const it=document.createElement("div");it.className="hist-item"+(c.id===store.current?" on":"");
    const b=document.createElement("button");b.type="button";b.className="open";b.textContent=c.title||"Conversa";
    b.onclick=()=>{if(busy)return;store.current=c.id;save();renderAll();$("side").classList.remove("open");};
    const x=document.createElement("button");x.type="button";x.className="del";x.setAttribute("aria-label","Apagar conversa");x.textContent="✕";
    x.onclick=()=>{if(busy)return;store.chats=store.chats.filter(k=>k.id!==c.id);if(store.current===c.id)store.current=null;save();renderAll();};
    it.append(b,x);h.append(it);
  }
}
function welcome(){
  col.innerHTML=`<div class="hello">
    <span class="seal big" data-img="seal"></span>
    <div class="wm-t">Prof. Breno</div>
    <div class="wm-line"><i></i>●<i></i></div>
    <div class="wm-s">ACADEMIA FINANCEIRA</div>
    <h1>Vamos analisar o <em>mercado</em> juntos?</h1>
    <p>Pergunte sobre ações de qualquer bolsa do mundo, peça um relatório completo, envie a foto de uma fórmula ou um PDF de balanço. Tudo pode ser baixado em PDF, Word ou imagem.</p>
    <div class="caps"><span class="cap">📈 Gráficos</span><span class="cap">📄 PDF e Word</span><span class="cap">🖼️ Imagens</span><span class="cap">📷 Fórmulas por foto</span><span class="cap">🎙️ Voz</span><span class="cap">📎 Arquivos</span></div>
  </div>
  <div class="cards">
    <button class="card" type="button" data-mode="acao" data-q="Faça um relatório completo da Nvidia (NVDA)."><i>Relatório</i><b>Analisar uma ação</b><span>Relatório completo da Nvidia (NVDA): fundamentos, valuation, riscos e cenários.</span></button>
    <button class="card" type="button" data-mode="chat" data-q="Monte um gráfico comparando R$ 500 por mês investidos por 20 anos a 6%, 10% e 14% ao ano, com uma tabela do valor final de cada um."><i>Gráfico</i><b>Simular juros compostos</b><span>R$ 500/mês por 20 anos a 6%, 10% e 14% ao ano.</span></button>
    <button class="card" type="button" data-mode="chat" data-q="Pesquise na internet e me dê um resumo do fechamento do último pregão: Ibovespa, S&amp;P 500, Nasdaq, Dow Jones, dólar, euro, petróleo Brent, ouro e bitcoin, com variação do dia em tabela, os principais destaques e notícias, e as fontes."><i>Internet</i><b>Como fechou o mercado ontem</b><span>Índices, dólar, petróleo e destaques do último pregão, com fontes.</span></button>
    <button class="card" type="button" data-mode="formula" data-q="" data-attach="1"><i>Foto</i><b>Resolver fórmula por foto</b><span>Envie a foto do exercício e receba a resolução passo a passo.</span></button>
  </div>`;
  col.querySelectorAll(".card").forEach(c=>c.onclick=()=>{setMode(c.dataset.mode);if(c.dataset.attach){$("file").click();return;}input.value=c.dataset.q;autosize();send();});
}
function aiNode(){const w=document.createElement("div");w.className="msg";w.innerHTML=`<span class="av" data-img="seal"></span><div class="ai"><div class="md"></div></div>`;paintImgs(w);return w;}
function userNode(m){
  const w=document.createElement("div");w.className="msg user";const b=document.createElement("div");b.className="bubble-u";
  if(m.files&&m.files.length){const a=document.createElement("div");a.className="atts";
    m.files.forEach(f=>{if(f.thumb){const i=document.createElement("img");i.className="thumb";i.alt=f.name;i.src=f.thumb;a.append(i);}else{const s=document.createElement("span");s.className="att";s.textContent="📎 "+f.name;a.append(s);}});b.append(a);}
  if(m.voice){const s=document.createElement("span");s.className="att";s.textContent="🎙️ voz";b.prepend(s);}
  b.append(document.createTextNode(m.content));w.append(b);return w;
}
function addActs(node,text,isLast,isReport){
  const a=document.createElement("div");a.className="acts";
  const mk=(label,fn,prime)=>{const b=document.createElement("button");b.type="button";b.textContent=label;if(prime)b.className="prime";b.onclick=()=>fn(b);a.append(b);return b;};
  mk("Copiar",b=>copy(text,b));
  if(tts)mk("🔊 Ouvir",b=>speak(text,b));
  if(downloads){const l=document.createElement("span");l.className="lbl";l.textContent="Baixar";a.append(l);
    mk("PDF",b=>dl(text,"pdf",b),true);mk("Word",b=>dl(text,"docx",b));mk("Imagem",b=>dl(text,"png",b));mk("HTML",b=>dl(text,"html",b));mk(".md",b=>dl(text,"md",b));}
  if(isLast)mk("Gerar de novo",()=>regen());
  node.querySelector(".ai").append(a);
}
function renderChat(){
  const c=cur();$("topTitle").textContent=c?c.title:"Nova conversa";
  if(!c||!c.msgs.length){welcome();paintImgs(col);return;}
  col.textContent="";
  c.msgs.forEach((m,i)=>{
    if(m.role==="user")col.append(userNode(m));
    else{const n=aiNode(),box=n.querySelector(".md");box.innerHTML=md(m.content);mountCharts(box);addActs(n,m.content,i===c.msgs.length-1);col.append(n);}
  });
  paintImgs(col);scroll.scrollTop=scroll.scrollHeight;
}
function renderAll(){renderHist();renderChat();paintImgs();}

/* ---------- Ações ---------- */
async function copy(t,b){try{await navigator.clipboard.writeText(t);b.textContent="Copiado";}catch(e){b.textContent="Selecione e copie";}setTimeout(()=>b.textContent="Copiar",1600);}
function plain(t){return t.replace(/```grafico[\s\S]*?```/g,"").replace(/```[\s\S]*?```/g,"").replace(/[#*_>`|]/g,"").replace(/\n{2,}/g,"\n").trim();}
async function speak(t,b){
  try{b.textContent="⏹ Parar";b.onclick=()=>{tts.stop();};await tts.speak(plain(t).slice(0,2000),{language:"pt-BR"});}
  catch(e){if(e&&e.code==="not_granted"){tts=null;}}
  finally{b.textContent="🔊 Ouvir";b.onclick=()=>speak(t,b);}
}
function titleOf(t){const m=t.match(/^#\s+(.+)$/m);return (m?m[1]:(cur()?.title||BRAND)).replace(/[*_`]/g,"").trim();}
function slug(s){return s.normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^\w]+/g,"-").replace(/^-|-$/g,"").toLowerCase().slice(0,60)||"relatorio";}
/* ---------- Exportação: PDF, Word, imagem, HTML ---------- */
let SEAL_PNG=null;
function sealPNG(){if(SEAL_PNG)return Promise.resolve(SEAL_PNG);return new Promise(ok=>{const im=new Image();im.onload=()=>{const c=document.createElement("canvas");c.width=c.height=256;c.getContext("2d").drawImage(im,0,0,256,256);SEAL_PNG=c.toDataURL("image/png");ok(SEAL_PNG);};im.onerror=()=>ok(IMG.seal);im.src=IMG.seal;});}
const LIGHT={fg:"#16201d",grid:"#e4dcc8",pal:["#b8892a","#123b33","#7c8f86","#c26b3d","#5b7fb5","#9a6fb0"]};
function chartPNG(spec,w=1200,h=640){
  const cv=document.createElement("canvas");cv.width=w;cv.height=h;cv.style.cssText="position:fixed;left:-99999px;top:0";document.body.append(cv);
  const type=["line","bar","pie","doughnut","radar"].includes(spec.tipo)?spec.tipo:"line",round=type==="pie"||type==="doughnut",pal=LIGHT.pal;
  let url="";
  try{
    const ch=new Chart(cv,{type,data:{labels:(spec.labels||[]).map(String),datasets:(spec.series||[]).slice(0,6).map((s,i)=>({label:String(s.nome||`Série ${i+1}`),data:(s.dados||[]).map(Number),
      backgroundColor:round?spec.labels.map((_,j)=>pal[j%pal.length]):pal[i%pal.length]+(type==="line"?"22":""),borderColor:round?"#ffffff":pal[i%pal.length],borderWidth:type==="line"?4:1,fill:type==="line"&&spec.series.length===1,tension:.3,pointRadius:type==="line"?3:0}))},
      options:{responsive:false,animation:false,devicePixelRatio:1,layout:{padding:24},plugins:{title:{display:!!spec.titulo,text:String(spec.titulo||""),color:LIGHT.fg,font:{size:26,family:"Inter",weight:"600"}},legend:{labels:{color:LIGHT.fg,font:{size:18,family:"Inter"}}}},
        scales:round||type==="radar"?{}:{x:{ticks:{color:LIGHT.fg,font:{size:16}},grid:{color:LIGHT.grid}},y:{ticks:{color:LIGHT.fg,font:{size:16}},grid:{color:LIGHT.grid}}}},
      plugins:[{id:"bg",beforeDraw:c=>{const g=c.ctx;g.save();g.fillStyle="#ffffff";g.fillRect(0,0,c.width,c.height);g.restore();}}]});
    url=cv.toDataURL("image/png");ch.destroy();
  }catch(e){}
  cv.remove();return url;
}
function reportParts(t){
  const title=titleOf(t);const tmp=document.createElement("div");tmp.innerHTML=md(t.replace(/^#\s+.+$/m,""));
  tmp.querySelectorAll("pre code.language-grafico").forEach(code=>{
    const pre=code.closest("pre");let spec=null;try{spec=JSON.parse(code.textContent);}catch(e){}
    const url=spec&&Array.isArray(spec.labels)&&Array.isArray(spec.series)?chartPNG(spec):"";
    if(!url){pre.remove();return;}
    const fig=document.createElement("figure");const img=document.createElement("img");img.src=url;img.alt=String(spec.titulo||"Gráfico");img.width=600;fig.append(img);pre.replaceWith(fig);
  });
  return {title,body:tmp.innerHTML};
}
const RP_CSS=`.rp{background:#fff;color:#16201d;font:15px/1.65 Inter,system-ui,sans-serif}
.rp .cover{background:#113a31;color:#efe4c6;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:60px 48px;min-height:94vh;page-break-after:always;break-after:page}
.rp .cover img{width:230px;height:230px;border-radius:50%}
.rp .wm{font:400 46px/1 "DM Serif Display",Georgia,serif;margin-top:22px}.rp .k{font:700 12px Archivo,sans-serif;letter-spacing:4px;color:#d4ab4f}
.rp .rule{width:220px;height:2px;background:#d4ab4f;margin:22px auto}
.rp .cover h1{font:400 40px/1.1 "DM Serif Display",Georgia,serif;margin:10px auto 14px;max-width:20ch;color:#fff}
.rp main{max-width:760px;margin:0 auto;padding:44px 28px 40px}
.rp h2{font:400 26px/1.2 "DM Serif Display",Georgia,serif;margin:1.8em 0 .6em;padding-top:.7em;border-top:2px solid #d4ab4f;break-after:avoid}
.rp h3{font-weight:600;font-size:17px;break-after:avoid}.rp p,.rp li{orphans:3;widows:3}
.rp blockquote{margin:1.2em 0;background:#f7f2e4;border-left:4px solid #b8892a;padding:10px 18px;border-radius:0 10px 10px 0}
.rp table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;margin:1em 0}.rp td,.rp th{border:1px solid #ded4bc;padding:6px 9px;text-align:left;font-size:13.5px}.rp th{background:#efe8d6}
.rp tr,.rp figure,.rp blockquote{break-inside:avoid}
.rp figure{margin:1.4em 0;border:1px solid #ded4bc;border-radius:12px;padding:10px;text-align:center}.rp figure img{width:100%;height:auto}
.rp code{font:13px "JetBrains Mono",monospace;background:#f1ece0;padding:1px 4px;border-radius:4px}.rp pre{background:#f1ece0;padding:12px;border-radius:8px;white-space:pre-wrap}
.rp footer{text-align:center;color:#5c6762;font-size:12px;padding:22px 28px 30px;border-top:1px solid #ded4bc}`;
function coverHTML(title,seal){return `<section class="cover"><img src="${seal}" alt="Prof. Breno"><div class="wm">Prof. Breno</div><div class="k" style="margin-top:10px">ACADEMIA FINANCEIRA</div><div class="rule"></div><div class="k">RELATÓRIO · ${esc(today)}</div><h1>${esc(title)}</h1></section>`;}
const FOOT=()=>`<footer>© ${new Date().getFullYear()} ${esc(OWNER)} · ${esc(SUB)}<br>Conteúdo educativo, gerado com auxílio de IA. Não constitui recomendação de investimento. Confira cotações e dados atuais nas fontes oficiais.</footer>`;
const FONTS=`<link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Archivo:wght@600;700&family=Inter:wght@400;600&display=swap" rel="stylesheet">`;
async function buildHTML(t){const {title,body}=reportParts(t);const seal=await sealPNG();
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${FONTS}<style>body{margin:0;background:#fff}${RP_CSS}</style></head><body><div class="rp">${coverHTML(title,seal)}<main>${body}</main>${FOOT()}</div></body></html>`;}
async function buildPDF(t){
  if(!window.html2pdf)await loadScript("https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js");
  const {title,body}=reportParts(t);const seal=await sealPNG();
  const src=`<div class="rp" style="width:794px"><style>${RP_CSS}.rp .cover{min-height:0;height:1000px}</style>${coverHTML(title,seal)}<main>${body}</main>${FOOT()}</div>`;
  await document.fonts.ready;
  return await html2pdf().set({margin:[10,0,12,0],image:{type:"jpeg",quality:.95},html2canvas:{scale:2,useCORS:true,backgroundColor:"#ffffff",scrollX:0,scrollY:0},
    jsPDF:{unit:"mm",format:"a4",orientation:"portrait"},pagebreak:{mode:["css","legacy"],avoid:["tr","figure","blockquote","h2","h3","li"]}}).from(src,"string").outputPdf("blob");
}
async function buildDOCX(t){
  if(!window.htmlDocx)await loadScript("https://cdn.jsdelivr.net/npm/html-docx-js@0.3.1/dist/html-docx.js");
  const {title,body}=reportParts(t);const seal=await sealPNG();
  const html=`<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#16201d}h1,h2{font-family:Georgia,serif;color:#113a31}h2{border-bottom:2px solid #d4ab4f;padding-bottom:4px}
  table{border-collapse:collapse;width:100%}td,th{border:1px solid #bfb49a;padding:4px 6px}th{background:#efe8d6}blockquote{border-left:4px solid #b8892a;padding-left:10px;color:#3b4541}.k{color:#b8892a;font-weight:bold;letter-spacing:3px;font-size:9pt}</style></head><body>
  <p style="text-align:center"><img src="${seal}" width="180" height="180"></p><p style="text-align:center;font-family:Georgia,serif;font-size:30pt;color:#113a31;margin:0">Prof. Breno</p>
  <p class="k" style="text-align:center">ACADEMIA FINANCEIRA</p><p style="text-align:center;margin-top:40pt" class="k">RELATÓRIO · ${esc(today)}</p><h1 style="text-align:center;font-size:24pt">${esc(title)}</h1>
  <br style="page-break-before:always" clear="all">${body}<hr><p style="font-size:9pt;color:#5c6762">© ${new Date().getFullYear()} ${esc(OWNER)} · ${esc(SUB)}. Conteúdo educativo, gerado com auxílio de IA. Não constitui recomendação de investimento.</p></body></html>`;
  return htmlDocx.asBlob(html);
}
async function buildPNG(t){
  if(!window.html2canvas)await loadScript("https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js");
  const {title,body}=reportParts(t);const seal=await sealPNG();const hasH=/^#\s/m.test(t);
  const host=document.createElement("div");host.style.cssText="position:fixed;left:-99999px;top:0;width:1080px";
  host.innerHTML=`<style>${RP_CSS}.card1{width:1080px;background:#fff;font-size:22px}.card1 .hd{display:flex;align-items:center;gap:20px;background:#113a31;color:#efe4c6;padding:30px 48px}
  .card1 .hd img{width:96px;height:96px;border-radius:50%}.card1 .hd .wm{font:400 40px/1 "DM Serif Display",serif;margin:0}.card1 main{max-width:none;padding:36px 56px}.card1 h1.t{font:400 44px/1.1 "DM Serif Display",serif;margin:0 0 10px}
  .card1 td,.card1 th{font-size:19px}.card1 footer{font-size:16px}</style>
  <div class="rp card1"><div class="hd"><img src="${seal}" alt=""><div><div class="wm">Prof. Breno</div><div class="k" style="margin-top:8px">ACADEMIA FINANCEIRA</div></div></div>
  <main>${hasH?`<h1 class="t">${esc(title)}</h1>`:""}${body}</main>${FOOT()}</div>`;
  document.body.append(host);await document.fonts.ready;
  try{const c=await html2canvas(host.querySelector(".card1"),{scale:1.5,backgroundColor:"#ffffff",useCORS:true});return await new Promise(ok=>c.toBlob(ok,"image/png"));}
  finally{host.remove();}
}
const EXT={pdf:"pdf",docx:"docx",png:"png",html:"html",md:"md"};
async function dl(t,kind,b){
  if(!downloads)return;const lbl=b?.textContent;if(b){b.disabled=true;b.textContent="Gerando…";}
  try{
    let data;
    if(kind==="md")data=t;else if(kind==="html")data=await buildHTML(t);else if(kind==="pdf")data=await buildPDF(t);else if(kind==="docx")data=await buildDOCX(t);else data=await buildPNG(t);
    await downloads.save({filename:slug(titleOf(t))+"."+EXT[kind],data});
  }catch(e){if(!(e&&["cancelled","declined","dismissed"].includes(e.code)))showBanner("Não foi possível gerar o arquivo agora. Tente de novo ou use outro formato.");}
  finally{if(b){b.disabled=false;b.textContent=lbl;}}
}
async function saveChartPNG(spec,b){
  const url=chartPNG(spec,1600,900);if(!url){showBanner("Não consegui gerar a imagem desse gráfico.");return;}
  const bin=atob(url.split(",")[1]),u8=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);const blob=new Blob([u8],{type:"image/png"});
  try{await downloads.save({filename:slug(String(spec.titulo||"grafico"))+".png",data:blob||url});}catch(e){}
}
function showBanner(t){const b=$("banner");b.textContent=t||"";b.hidden=!t;}


/* ---------- Arquivos ---------- */
function loadScript(src){return new Promise((ok,no)=>{const s=document.createElement("script");s.src=src;s.onload=ok;s.onerror=no;document.head.append(s);});}
async function xlsxText(file){
  if(!window.XLSX)await loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
  const wb=XLSX.read(await file.arrayBuffer());return wb.SheetNames.slice(0,5).map(n=>`[planilha ${n}]\n`+XLSX.utils.sheet_to_csv(wb.Sheets[n])).join("\n");
}
function fileB64(file){return new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(",")[1]);r.onerror=no;r.readAsDataURL(file);});}
function loadImg(file){return new Promise((ok,no)=>{const u=URL.createObjectURL(file);const im=new Image();im.onload=()=>{ok(im);setTimeout(()=>URL.revokeObjectURL(u),1000);};im.onerror=no;im.src=u;});}
async function prepImage(file){
  const im=await loadImg(file);const max=1568,r=Math.min(1,max/Math.max(im.width,im.height));
  const c=document.createElement("canvas");c.width=Math.round(im.width*r);c.height=Math.round(im.height*r);
  const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);
  const data=c.toDataURL("image/jpeg",.88).split(",")[1];
  const t=document.createElement("canvas"),s=96,k=Math.max(s/im.width,s/im.height);t.width=t.height=s;t.getContext("2d").drawImage(im,(s-im.width*k)/2,(s-im.height*k)/2,im.width*k,im.height*k);
  return{data,thumb:t.toDataURL("image/jpeg",.7)};
}
async function addFiles(list){
  for(const f of list){
    const n=f.name.toLowerCase();
    try{
      if(pending.length>=6){showBanner("Máximo de 6 anexos por mensagem.");break;}
      if(f.type.startsWith("image/")){
        if(f.size>25e6){showBanner(`A imagem ${f.name} é grande demais.`);continue;}
        const p=await prepImage(f);pending.push({name:f.name,kind:"image",mediaType:"image/jpeg",data:p.data,thumb:p.thumb});
      }else if(f.type.startsWith("audio/")||/\.(mp3|m4a|ogg|opus|wav)$/.test(n)){
        showBanner("Arquivos de áudio ainda não são transcritos. Use o microfone 🎙️ para falar sua pergunta.");
      }else if(n.endsWith(".pdf")){
        if(f.size>20e6){showBanner(`O PDF ${f.name} passa de 20 MB.`);continue;}
        pending.push({name:f.name,kind:"pdf",data:await fileB64(f)});
      }else if(/\.xlsx?$/.test(n)){pending.push({name:f.name,kind:"text",text:(await xlsxText(f)).slice(0,150000)});}
      else{if(f.size>3e6){showBanner(`${f.name} é grande demais.`);continue;}pending.push({name:f.name,kind:"text",text:(await f.text()).slice(0,150000)});}
    }catch(e){showBanner(`Não consegui ler ${f.name}. Tente PDF, planilha, CSV, TXT ou imagem.`);}
  }
  renderChips();autosize();
}
function renderChips(){
  const c=$("chips");c.textContent="";
  pending.forEach((p,i)=>{const s=document.createElement("span");s.className="fchip";
    if(p.thumb){const im=document.createElement("img");im.src=p.thumb;im.alt="";s.append(im);}
    const t=document.createElement("span");t.textContent=(p.kind==="pdf"?"📄 ":"")+p.name;const x=document.createElement("button");x.type="button";x.textContent="✕";x.setAttribute("aria-label","Remover "+p.name);
    x.onclick=()=>{pending.splice(i,1);renderChips();autosize();};s.append(t,x);c.append(s);});
}
$("attach").onclick=()=>$("file").click();
$("file").onchange=e=>{const fs=[...e.target.files];e.target.value="";addFiles(fs);};
$("form").addEventListener("paste",e=>{const fs=[...(e.clipboardData?.files||[])];if(fs.length){e.preventDefault();addFiles(fs);}});
$("form").addEventListener("dragover",e=>e.preventDefault());
$("form").addEventListener("drop",e=>{e.preventDefault();addFiles([...e.dataTransfer.files]);});

/* ---------- Voz ---------- */
let voiceUsed=false,baseText="";
$("mic").onclick=()=>{
  if(!dict)return;
  if(listening){dict.stop().catch(()=>{});return;}
  baseText=input.value?input.value.trimEnd()+" ":"";
  dict.start().catch(e=>{if(e&&e.code==="not_granted"){$("mic").hidden=true;showBanner("Microfone não autorizado. Você pode digitar normalmente.");}});
};


/* ---------- Envio ---------- */
function setMode(m){mode=m;document.querySelectorAll(".mode").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mode===m)));input.placeholder=MODES[m].ph;}
document.querySelectorAll(".mode").forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
function autosize(){input.style.height="auto";input.style.height=Math.min(input.scrollHeight,220)+"px";sendBtn.disabled=!busy&&!input.value.trim()&&!pending.length;}
input.addEventListener("input",autosize);
input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!busy)send();}});
$("form").addEventListener("submit",e=>{e.preventDefault();busy?ctl?.abort():send();});
$("newBtn").onclick=()=>{if(busy)return;store.current=null;save();renderAll();setMode("chat");input.focus();$("side").classList.remove("open");};
$("menuBtn").onclick=()=>$("side").classList.toggle("open");
document.addEventListener("click",e=>{const s=$("side");if(s.classList.contains("open")&&!s.contains(e.target)&&!$("menuBtn").contains(e.target))s.classList.remove("open");});
function setBusy(b){busy=b;$("sendIco").innerHTML=b?'<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>':'<path d="M12 19V5M5 12l7-7 7 7"/>';sendBtn.setAttribute("aria-label",b?"Parar":"Enviar");autosize();}
function netLabel(){$("netLbl").textContent=netOn?"Internet ligada":"Internet desligada";$("netBtn").setAttribute("aria-pressed",String(netOn));}
$("netBtn").onclick=()=>{netOn=!netOn;try{localStorage.setItem("pb-net",netOn?"1":"0");}catch(e){}netLabel();};
function userText(m){
  let t=m.content||"(veja os anexos)";
  (m.files||[]).forEach(f=>{if(f.text)t+=`\n\nARQUIVO ANEXADO (${f.name}):\n"""\n${f.text.slice(0,20000)}\n"""`;else t+=`\n\n[anexo enviado antes: ${f.name}]`;});
  return t;
}
function historyFor(c){
  const prior=c.msgs.slice(0,-1).slice(-20);let budget=180000;const out=[];
  for(let i=prior.length-1;i>=0;i--){const m=prior[i];const content=m.role==="user"?userText(m):m.content;budget-=content.length;if(budget<0)break;out.unshift({role:m.role,content});}
  return out;
}
async function send(){
  const text=input.value.trim();
  if((!text&&!pending.length)||busy)return;
  if(listening)dict?.stop();
  let c=cur();
  if(!c){c={id:Date.now().toString(36),title:(text||pending[0]?.name||"Análise").slice(0,48),msgs:[]};store.chats.unshift(c);store.current=c.id;}
  const id=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  const atts=pending.map(p=>p.kind==="text"?{kind:"text",name:p.name,text:p.text}:p.kind==="pdf"?{kind:"pdf",name:p.name,data:p.data}:{kind:"image",name:p.name,mediaType:p.mediaType,data:p.data});
  attCache.set(id,atts);
  const m={id,role:"user",content:text,mode,voice:voiceUsed,files:pending.map(p=>p.kind==="text"?{name:p.name,text:p.text}:{name:p.name,image:p.kind==="image",thumb:p.thumb})};
  pending=[];voiceUsed=false;renderChips();
  c.msgs.push(m);save();input.value="";autosize();renderHist();renderChat();
  await run(c);
}
async function regen(){const c=cur();if(!c||busy)return;if(c.msgs.at(-1)?.role==="assistant")c.msgs.pop();save();renderChat();await run(c);}
function errBox(t){const d=document.createElement("div");d.className="err";d.textContent=t;col.append(d);scroll.scrollTop=scroll.scrollHeight;}
async function run(c){
  showBanner("");
  const last=c.msgs.at(-1);if(!last||last.role!=="user")return;
  const atts=attCache.get(last.id)||(last.files||[]).filter(f=>f.text).map(f=>({kind:"text",name:f.name,text:f.text}));
  const n=aiNode(),box=n.querySelector(".md"),ai=n.querySelector(".ai");
  const st=document.createElement("div");st.className="steps";ai.prepend(st);
  box.innerHTML='<span class="thinking"><span class="bars"><i></i><i></i><i></i></span>Analisando…</span>';
  col.append(n);scroll.scrollTop=scroll.scrollHeight;
  ctl=new AbortController();setBusy(true);
  const report=!!MODES[last.mode||"chat"].report;
  let shown="",raf=0,sources=[],truncated=false,failed=null;
  const paint=()=>{raf=0;const near=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<140;box.innerHTML=md(shown,true);if(near)scroll.scrollTop=scroll.scrollHeight;};
  const step=t=>{const d=document.createElement("div");d.textContent=t;st.append(d);while(st.children.length>4)st.firstChild.remove();};
  try{
    const res=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},signal:ctl.signal,
      body:JSON.stringify({mode:last.mode||"chat",internet:netOn,history:historyFor(c),text:last.content,attachments:atts})});
    if(res.status===401){location.href="/login";return;}
    if(!res.ok){let j={};try{j=await res.json();}catch(e){}throw new Error(j.error||"Erro "+res.status);}
    const reader=res.body.getReader(),dec=new TextDecoder();let buf="";
    while(true){
      const {value,done}=await reader.read();if(done)break;
      buf+=dec.decode(value,{stream:true});let i;
      while((i=buf.indexOf("\n\n"))>=0){
        const raw=buf.slice(0,i);buf=buf.slice(i+2);
        let ev="message",data="";raw.split("\n").forEach(l=>{if(l.startsWith("event: "))ev=l.slice(7);else if(l.startsWith("data: "))data+=l.slice(6);});
        if(!data)continue;let d;try{d=JSON.parse(data);}catch(e){continue;}
        if(ev==="delta"){shown+=d.text;if(!raf)raf=requestAnimationFrame(paint);}
        else if(ev==="status")step(d.text);
        else if(ev==="sources")sources=d.items||[];
        else if(ev==="notice")failed=d.text;
        else if(ev==="error")failed=d.message;
        else if(ev==="done"){truncated=!!d.truncated;showQuota(d.restantes);}
      }
    }
  }catch(e){if(e.name!=="AbortError")failed=e.message||"Falha de conexão. Tente de novo.";}
  finally{
    st.remove();
    if(sources.length&&!/(^|\n)#+\s*Fontes/i.test(shown))shown+="\n\n### Fontes\n"+sources.map(s=>`- [${s.title.replace(/[\[\]]/g,"")}](${s.url})`).join("\n");
    if(shown.trim()){c.msgs.push({role:"assistant",content:shown,report});save();renderChat();}else n.remove();
    if(truncated)col.lastElementChild?.querySelector(".ai")?.insertAdjacentHTML("beforeend",'<div class="note">A resposta foi cortada por ser longa. Escreva "continue" para seguir.</div>');
    if(failed)errBox(failed);
    setBusy(false);input.focus();
  }
}
function showQuota(r){$("quota").textContent=(r===null||r===undefined)?"":`${r} mensagem(ns) restante(s) hoje`;}


/* ---------- Início ---------- */
try{netOn=(localStorage.getItem("pb-net")??"1")!=="0";}catch(e){}
netLabel();renderAll();setMode("chat");autosize();
if(dict){
  $("mic").hidden=false;
  dict.onPartial(({text})=>{input.value=baseText+text;autosize();});
  dict.onFinal(({text})=>{baseText=(baseText+text).trimEnd()+" ";input.value=baseText;voiceUsed=true;autosize();});
  dict.onState(({state})=>{listening=state==="listening";$("mic").classList.toggle("rec",listening);$("mic").setAttribute("aria-label",listening?"Parar ditado":"Falar (ditado por voz)");});
}
$("logoutBtn").onclick=async()=>{try{await fetch("/api/logout",{method:"POST"});}catch(e){}location.href="/login";};
fetch("/api/me").then(r=>{if(r.status===401){location.href="/login";return null;}return r.json();}).then(me=>{if(!me)return;$("who").textContent=me.nome;showQuota(me.restantes);}).catch(()=>{});
