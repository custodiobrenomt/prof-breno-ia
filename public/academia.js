"use strict";
/* ============================================================
   LINKS DE PAGAMENTO
   Cole aqui o link de checkout de cada produto (Mercado Pago,
   Hotmart, Kiwify, Stripe...). Com o link preenchido, o botão
   leva direto ao pagamento. Vazio = contato.
   Para ebooks, use as chaves ebook-01 ... ebook-11.
   ============================================================ */
var CHECKOUT = {
  aula: "",
  imersao: "",
  simulado: ""
};

var INSTAGRAM = "https://www.instagram.com/profbrenocertificacoes";
var EMAIL = "custodiobrenomt@gmail.com";

var PRODUCTS = {
  aula:      { kind: "Curso",      name: "Aula individual",                     price: "R$ 75,00" },
  pacote:    { kind: "Curso",      name: "Pacote de aulas",                     price: "Sob cotação" },
  imersao:   { kind: "Imersão",    name: "Imersão CPA PRO - I · 12 e 13/12",    price: "R$ 450,00" },
  simulado:  { kind: "Simulado",   name: "Simulado Nacional CPA PRO - I · 20/12", price: "A consultar" },
  app:       { kind: "Aplicativo", name: "Aplicativo de questões",              price: "A consultar" },
  livro:     { kind: "Livro",      name: "O Brasil tem jeito (livro físico)",   price: "Em breve" },
  contabil:  { kind: "Serviço",    name: "Assessoria contábil",                 price: "A consultar" },
  pesquisa:  { kind: "Serviço",    name: "Pesquisa de mercado",                 price: "A consultar" },
  valuation: { kind: "Serviço",    name: "Avaliação do valor da sua empresa",   price: "A consultar" },
  tributos:  { kind: "Serviço",    name: "Recuperação de créditos tributários", price: "A consultar" },
  dolar:     { kind: "Serviço",    name: "Proteção da oscilação do dólar",      price: "A consultar" }
};

var EBOOKS = [
  "ChatGPT para o seu dinheiro",
  "13º inteligente",
  "Renda extra com finanças",
  "Planilhas inteligentes",
  "Janeiro no azul",
  "Saia das dívidas em 90 dias",
  "Mapa das certificações ANBIMA 2026",
  "Como fazer uma pesquisa eleitoral",
  "Recuperação de créditos tributários",
  "Agentes de IA no Claude",
  "Python do zero"
];
var FREE = { 7: true };

var shelf = document.getElementById("books");
EBOOKS.forEach(function (title, i) {
  var n = i + 1, id = "ebook-" + (n < 10 ? "0" + n : n);
  PRODUCTS[id] = { kind: "Ebook", name: title, price: FREE[n] ? "Edição gratuita" : "A consultar" };
  var card = document.createElement("article");
  card.className = "book";
  var img = document.createElement("img");
  img.src = "img/" + id + ".jpg"; img.alt = "Capa do ebook " + title; img.loading = "lazy"; img.width = 560; img.height = 794;
  card.appendChild(img);
  if (FREE[n]) { var f = document.createElement("span"); f.className = "free"; f.textContent = "Edição gratuita"; card.appendChild(f); }
  var h = document.createElement("h3"); h.textContent = title; card.appendChild(h);
  var b = document.createElement("button"); b.type = "button"; b.setAttribute("data-buy", id);
  b.textContent = FREE[n] ? "Quero receber →" : "Quero este ebook →"; card.appendChild(b);
  shelf.appendChild(card);
});

var topbar = document.querySelector("header.top"), menuBtn = document.getElementById("menu-btn");
menuBtn.addEventListener("click", function () {
  var open = topbar.classList.toggle("open");
  menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
  menuBtn.textContent = open ? "Fechar" : "Menu";
});
document.getElementById("menu").addEventListener("click", function (e) {
  if (e.target.closest("a")) { topbar.classList.remove("open"); menuBtn.setAttribute("aria-expanded", "false"); menuBtn.textContent = "Menu"; }
});

var dialog = document.getElementById("buy");
function link(href, label, primary) {
  var a = document.createElement("a");
  a.className = "btn " + (primary ? "btn-primary" : "btn-ghost");
  a.href = href; a.textContent = label;
  if (href.indexOf("http") === 0) { a.target = "_blank"; a.rel = "noopener"; }
  return a;
}
function openBuy(id) {
  var p = PRODUCTS[id]; if (!p) return;
  var pay = CHECKOUT[id];
  document.getElementById("buy-kind").textContent = p.kind;
  document.getElementById("buy-title").textContent = pay ? "Finalizar compra" : "Fale com o Prof. Breno";
  document.getElementById("buy-name").textContent = p.name;
  document.getElementById("buy-price").textContent = p.price;
  var actions = document.getElementById("buy-actions"); actions.textContent = "";
  if (pay) {
    document.getElementById("buy-text").textContent = "Você será levado ao ambiente seguro de pagamento para concluir a compra.";
    actions.appendChild(link(pay, "Ir para o pagamento", true));
    actions.appendChild(link(INSTAGRAM, "Tirar dúvida no Instagram", false));
  } else {
    document.getElementById("buy-text").textContent = "Envie uma mensagem dizendo o que você quer. O Prof. Breno responde com os próximos passos e a forma de pagamento.";
    actions.appendChild(link(INSTAGRAM, "Chamar no Instagram", true));
    actions.appendChild(link("mailto:" + EMAIL + "?subject=" + encodeURIComponent("Interesse: " + p.name), "Enviar e-mail", false));
  }
  if (typeof dialog.showModal === "function") dialog.showModal(); else location.hash = "contato";
}
document.addEventListener("click", function (e) {
  var b = e.target.closest("[data-buy]");
  if (b) openBuy(b.getAttribute("data-buy"));
  if (e.target === dialog) dialog.close();
});
document.querySelectorAll("[data-copy]").forEach(function (b) {
  b.addEventListener("click", function () {
    var original = b.textContent;
    try {
      navigator.clipboard.writeText(b.getAttribute("data-copy")).then(
        function () { b.textContent = "Copiado"; setTimeout(function () { b.textContent = original; }, 1800); },
        function () { b.textContent = "Selecione o endereço"; });
    } catch (err) { b.textContent = "Selecione o endereço"; }
  });
});
