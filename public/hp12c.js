"use strict";
// [tecla, rótulo principal, rótulo f (dourado), rótulo g (verde)]
const ROWS=[
 [["n","n","AMORT","12×"],["i","i","INT","12÷"],["PV","PV","NPV","CF<sub>0</sub>"],["PMT","PMT","RND","CF<sub>j</sub>"],["FV","FV","IRR","N<sub>j</sub>"],["CHS","CHS","","DATE"],["7","7","","BEG"],["8","8","","END"],["9","9","","MEM"],["÷","÷","",""]],
 [["yx","y<span class='sup'>x</span>","PRICE","√x"],["1/x","1/x","YTM","e<span class='sup'>x</span>"],["%T","%T","SL","LN"],["Δ%","Δ%","SOYD","FRAC"],["%","%","DB","INTG"],["EEX","EEX","","ΔDYS"],["4","4","","D.MY"],["5","5","","M.DY"],["6","6","","x̄w"],["×","×","","x²"]],
 [["R/S","R/S","P/R","PSE"],["SST","SST","Σ","BST"],["R↓","R↓","PRGM","GTO"],["x≷y","x≷y","FIN","x≤y"],["CLx","CLx","REG","←"],["ENTER","ENTER","PREFIX","LSTx"],["1","1","","x̂,r"],["2","2","","ŷ,r"],["3","3","","n!"],["-","−","",""]],
 [["ON","ON","",""],["f","f","",""],["g","g","",""],["STO","STO","",""],["RCL","RCL","",""],null,["0","0","","x̄"],[".","·","","s"],["Σ+","Σ+","","Σ−"],["+","+","",""]],
];
const keysEl=document.getElementById("keys");
ROWS.forEach((row,r)=>{
  row.forEach((k,c)=>{
    if(!k)return;
    const [id,main,fl,gl]=k;
    const lab=document.createElement("div");lab.className="fl";lab.innerHTML=fl;lab.style.gridRow=String(r*2+1);lab.style.gridColumn=String(c+1);keysEl.append(lab);
    const b=document.createElement("button");b.type="button";b.className="k"+(/^[0-9.]$/.test(id)?" num":"")+(id==="f"?" f":id==="g"?" g":id==="ENTER"?" enter":id==="ON"?" on":"");
    b.dataset.key=id;b.setAttribute("aria-label",id==="yx"?"y elevado a x":id);
    b.style.gridColumn=String(c+1);if(id!=="ENTER")b.style.gridRow=String(r*2+2);
    const mn=id==="ENTER"?"E<br>N<br>T<br>E<br>R":main;
    b.innerHTML=`<span class="mn">${mn}</span><span class="gl">${gl}</span>`;
    keysEl.append(b);
  });
});
// colchetes dourados: BOND, DEPRECIATION, CLEAR
[["BOND",3,1,3],["DEPRECIATION",3,3,6],["CLEAR",5,2,6]].forEach(([t,row,c1,c2])=>{const d=document.createElement("div");d.className="bracket";d.style.gridRow=String(row);d.style.gridColumn=c1+" / "+c2;d.innerHTML=`<b>${t}</b>`;keysEl.append(d);});

let saved=null;try{saved=localStorage.getItem("pb-calc");}catch(e){}
const calc=new CalcEngine(saved);
let dec=",";try{if(localStorage.getItem("pb-calc-sep")===".")dec=".";}catch(e){}
const $=id=>document.getElementById(id);
let toastT=0;
function toast(t){const el=$("toast");el.textContent=t;el.classList.add("show");clearTimeout(toastT);toastT=setTimeout(()=>el.classList.remove("show"),1800);}
function fmtReg(v){if(v===0)return "0";const a=Math.abs(v);if(a>=1e10||a<1e-6)return v.toExponential(6).replace(".",dec);
  return v.toLocaleString(dec===","?"pt-BR":"en-US",{maximumFractionDigits:6});}
function render(){
  const d=calc.display(dec);let s=d.main;
  if(calc.dateDow)s+="  "+calc.dateDow;
  $("digits").textContent=s;
  const p=calc.prefix();
  $("aF").classList.toggle("on",p==="f");$("aG").classList.toggle("on",p==="g"||p==="RCLg");
  $("aPre").textContent=p&&p.startsWith("STO")?"STO":p&&p.startsWith("RCL")?"RCL":"";$("aPre").classList.toggle("on",!!$("aPre").textContent);
  $("aBeg").classList.toggle("on",calc.begin);$("aDmy").classList.toggle("on",calc.dmy);
  $("aSci").textContent=calc.sci?"SCI":"FIX "+calc.fix;$("aSci").classList.add("on");
  document.querySelectorAll(".k.f,.k.g").forEach(b=>b.classList.toggle("active-prefix",(b.dataset.key==="f"&&p==="f")||(b.dataset.key==="g"&&p==="g")));
  const rows=[["T",calc.t],["n",calc.fin.n],["Z",calc.z],["i",calc.fin.i],["Y",calc.y],["PV",calc.fin.pv],["X",calc.x],["PMT",calc.fin.pmt],["LSTx",calc.lastx],["FV",calc.fin.fv]];
  let h="";rows.forEach(([k,v])=>{h+=`<dt>${k}</dt><dd>${fmtReg(v)}</dd>`;});
  h+=`<div class="sep"></div><dt>CF₀</dt><dd>${fmtReg(calc.cf[0]||0)}</dd><dt>CFⱼ</dt><dd>${calc.cfn} fluxo(s)</dd><dt>Σ n</dt><dd>${fmtReg(calc.reg[1])}</dd><dt>Modo</dt><dd>${calc.begin?"BEG":"END"} · ${calc.dmy?"D.MY":"M.DY"}</dd>`;
  $("regs").innerHTML=h;
  if(calc.message)toast(calc.message);
  try{localStorage.setItem("pb-calc",calc.save());}catch(e){}
}
function press(k){calc.press(k);render();}
keysEl.addEventListener("click",e=>{const b=e.target.closest(".k");if(!b)return;
  if(b.dataset.key==="ON"){toast("A calculadora já está ligada");return;}
  press(b.dataset.key);});
function flash(k){const b=keysEl.querySelector(`.k[data-key="${CSS.escape(k)}"]`);if(!b)return;b.classList.add("pressed");setTimeout(()=>b.classList.remove("pressed"),110);}
document.addEventListener("keydown",e=>{
  if(e.target.closest("input,textarea,summary")||e.ctrlKey||e.metaKey||e.altKey)return;
  let k=null;
  if(/^[0-9]$/.test(e.key))k=e.key;else if(e.key==="."||e.key===",")k=".";
  else if(e.key==="Enter")k="ENTER";else if(e.key==="+")k="+";else if(e.key==="-")k="-";else if(e.key==="*")k="×";else if(e.key==="/")k="÷";
  else if(e.key==="Escape")k="CLx";
  else if(e.key==="Backspace"){e.preventDefault();calc.press("g");calc.press("CLx");render();flash("CLx");return;}
  if(!k)return;e.preventDefault();press(k);flash(k);
});
function setSep(s){dec=s;$("sepComma").setAttribute("aria-pressed",String(s===","));$("sepDot").setAttribute("aria-pressed",String(s==="."));try{localStorage.setItem("pb-calc-sep",s);}catch(e){}render();}
$("sepComma").onclick=()=>setSep(",");$("sepDot").onclick=()=>setSep(".");
$("resetAll").onclick=()=>{calc.press("f");calc.press("CLx");calc.begin=false;calc.dmy=false;calc.fix=2;calc.sci=false;render();toast("Pilha e registradores zerados");};

// ---------- Guia com exemplos executáveis ----------
const G=[
 {t:"Financiamento: valor da prestação",d:"R$ 100.000 em 360 meses a 0,5% ao mês. O PMT sai negativo: é saída de caixa.",
  k:"f x≷y | 360 n | 0.5 i | 100000 PV | 0 FV | PMT",r:"−599,55"},
 {t:"Taxa anual → mensal e prazo em anos",d:"30 anos (g 12×) a 12% ao ano (g 12÷), R$ 50.000 financiados.",
  k:"f x≷y | 30 g n | 12 g i | 50000 PV | 0 FV | PMT",r:"−514,31"},
 {t:"Descobrir a taxa (i)",d:"Compra de R$ 1.000 em 12 parcelas de R$ 90.",
  k:"f x≷y | 12 n | 1000 PV | 90 CHS PMT | 0 FV | i",r:"1,20 (% ao mês)"},
 {t:"VPL e TIR (fluxo de caixa)",d:"Investe R$ 1.000 e recebe R$ 300 por 4 anos. VPL a 10% e TIR.",
  k:"f CLx | 1000 CHS g PV | 300 g PMT | 4 g FV | 10 i | f PV | f FV",r:"VPL −49,04 · TIR 7,71%"},
 {t:"Amortização das 12 primeiras parcelas",d:"Juros pagos no 1º ano de um financiamento de R$ 50.000 a 13,25% a.a. em 30 anos. x≷y mostra a amortização.",
  k:"f x≷y | 360 n | 13.25 g i | 50000 PV | 0 FV | PMT | 12 f n",r:"juros −6.616,82"},
 {t:"Juros simples (INT)",d:"R$ 450.000 por 60 dias a 7% ao ano. Base 360 dias; R↓ x≷y mostra base 365.",
  k:"f x≷y | 60 n | 7 i | 450000 CHS PV | f i",r:"5.250,00"},
 {t:"Dias entre datas (ΔDYS)",d:"Formato D.MY (dia.mêsano): de 03/06/2026 a 14/07/2026.",
  k:"g 4 | 3.062026 ENTER | 14.072026 g EEX",r:"41 dias (x≷y: 41 na base 30/360)"},
 {t:"Data futura (DATE)",d:"30 dias depois de 14/02/2026. O último dígito no visor é o dia da semana (1 = segunda).",
  k:"g 4 | 14.022026 ENTER | 30 g CHS",r:"16,032026 · 1"},
 {t:"Variação percentual (Δ%)",d:"Ação foi de R$ 50 para R$ 60.",k:"50 ENTER 60 Δ%",r:"20,00"},
 {t:"Média e desvio-padrão",d:"Retornos de 2%, 4% e 6%: Σ+ em cada um, depois g 0 (média) e g · (desvio).",
  k:"f SST | 2 Σ+ | 4 Σ+ | 6 Σ+ | g 0 | g .",r:"média 4,00 · desvio 2,00"},
];
const KEYCLASS={f:"f",g:"g"};
function seqTokens(s){return s.replace(/\|/g," ").split(/\s+/).filter(Boolean);}
const LABEL={"yx":"yˣ","x≷y":"x≷y","-":"−",".":"·","×":"×","÷":"÷"};
const guide=$("guide");
G.forEach((ex,i)=>{
  const d=document.createElement("details");if(i===0)d.open=true;
  const s=document.createElement("summary");s.textContent=ex.t;d.append(s);
  const p=document.createElement("div");p.className="res";p.textContent=ex.d;d.append(p);
  const q=document.createElement("div");q.className="seq";
  seqTokens(ex.k).forEach(tok=>{const kb=document.createElement("kbd");
    if(/^[0-9.]+$/.test(tok)&&tok.length>1){kb.className="n";kb.textContent=tok.replace(".",dec);}
    else{kb.className=KEYCLASS[tok]||"";kb.textContent=LABEL[tok]||tok;}
    q.append(kb);});
  const run=document.createElement("button");run.type="button";run.className="run";run.textContent="▶ Executar";
  run.onclick=()=>{for(const tok of seqTokens(ex.k)){if(/^[0-9.]+$/.test(tok)&&tok.length>1){for(const ch of tok)calc.press(ch);}else calc.press(tok);}render();document.getElementById("calc").scrollIntoView({behavior:"smooth",block:"nearest"});};
  q.append(run);d.append(q);
  const r=document.createElement("div");r.className="res";r.innerHTML="Resultado: <b></b>";r.querySelector("b").textContent=ex.r;d.append(r);
  guide.append(d);
});
setSep(dec);
