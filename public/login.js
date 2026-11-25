"use strict";
const f = document.getElementById("f"), b = document.getElementById("b"), e = document.getElementById("e");
f.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  e.textContent = "";
  b.disabled = true;
  b.textContent = "Entrando…";
  try {
    const r = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario: f.usuario.value, senha: f.senha.value }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { location.href = "/ia"; return; }
    e.textContent = j.error || "Não foi possível entrar.";
  } catch {
    e.textContent = "Sem conexão. Tente de novo.";
  }
  b.disabled = false;
  b.textContent = "Entrar";
});
