import express from "express";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM, MODES } from "./prompts.js";
import { cotacaoTool, parseCotacaoInput, runCotacao } from "./quotes.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "public");

// ---------- Configuração ----------
const PORT = Number(process.env.PORT) || 3000;
const MODEL = process.env.MODEL || "claude-opus-5-5";
const AUTH_SECRET = process.env.AUTH_SECRET || "";
const DAILY_LIMIT = Number(process.env.LIMITE_DIARIO) || 40;
const IS_PROD = process.env.NODE_ENV === "production";
const TZ = "America/Sao_Paulo";

if (AUTH_SECRET.length < 32) {
  console.error("ERRO: defina AUTH_SECRET com pelo menos 32 caracteres aleatórios.");
  process.exit(1);
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.error("ERRO: defina ANTHROPIC_API_KEY.");
  process.exit(1);
}

// USUARIOS="breno:SenhaForte:admin,ana:senha-da-ana,joao:senha-do-joao"
function loadUsers() {
  const users = new Map();
  for (const entry of (process.env.USUARIOS || "").split(",")) {
    const [name, pass, role] = entry.split(":").map((s) => (s || "").trim());
    if (!name || !pass) continue;
    users.set(name.toLowerCase(), { name, hash: sha256(pass), admin: role === "admin" });
  }
  return users;
}
function sha256(s) {
  return crypto.createHash("sha256").update(s).digest();
}
const USERS = loadUsers();
if (!USERS.size) {
  console.error("ERRO: defina USUARIOS, ex.: breno:SuaSenha:admin,ana:senhaDaAna");
  process.exit(1);
}

const client = new Anthropic(); // lê ANTHROPIC_API_KEY do ambiente
// Fallback automático em caso de recusa: disponível nos modelos Opus 5.5, Fable 5.2/5.1, Sonnet 5.5
const USE_FALLBACK = /^claude-(opus-5-5|fable-5-[12]|sonnet-5-5)$/.test(MODEL);

// ---------- Sessão (cookie assinado) ----------
const COOKIE = "pb_sess";
const SESSION_DAYS = 30;

function sign(data) {
  return crypto.createHmac("sha256", AUTH_SECRET).update(data).digest("base64url");
}
function makeSession(user) {
  const payload = Buffer.from(JSON.stringify({ u: user.name.toLowerCase(), exp: Date.now() + SESSION_DAYS * 864e5 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}
function readSession(req) {
  const raw = (req.headers.cookie || "").split(";").map((c) => c.trim()).find((c) => c.startsWith(COOKIE + "="));
  if (!raw) return null;
  const [payload, sig] = raw.slice(COOKIE.length + 1).split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (data.exp < Date.now()) return null;
    return USERS.get(data.u) || null; // usuário removido de USUARIOS perde o acesso
  } catch {
    return null;
  }
}
function setCookie(res, value, maxAgeSec) {
  res.setHeader("Set-Cookie", `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${IS_PROD ? "; Secure" : ""}`);
}

// ---------- Limites ----------
const loginAttempts = new Map(); // ip -> {n, until}
const usage = new Map(); // "usuario|AAAA-MM-DD" -> n
const busy = new Set(); // usuários com resposta em andamento

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}
function remaining(user) {
  if (user.admin) return null;
  return Math.max(0, DAILY_LIMIT - (usage.get(`${user.name}|${todayKey()}`) || 0));
}

// ---------- App ----------
const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  );
  next();
});

function requireAuth(req, res, next) {
  const user = readSession(req);
  if (!user) return res.status(401).json({ error: "Faça login novamente." });
  req.user = user;
  next();
}

// Página pública da Academia (raiz do domínio)
app.get(["/", "/academia.html"], (req, res) => res.sendFile(path.join(PUBLIC, "academia.html")));
// Calculadora financeira (pública)
app.get(["/hp12c", "/hp12c/"], (req, res) => res.sendFile(path.join(PUBLIC, "hp12c.html")));
// Chat de IA (só com login)
app.get(["/ia", "/ia/", "/index.html"], (req, res) => {
  if (!readSession(req)) return res.redirect("/login");
  res.sendFile(path.join(PUBLIC, "index.html"));
});
app.get("/login", (req, res) => {
  if (readSession(req)) return res.redirect("/ia");
  res.sendFile(path.join(PUBLIC, "login.html"));
});
app.use(express.static(PUBLIC, { index: false, maxAge: IS_PROD ? "1h" : 0 }));

app.post("/api/login", express.json({ limit: "10kb" }), (req, res) => {
  const ip = req.ip;
  const att = loginAttempts.get(ip);
  if (att && att.until > Date.now() && att.n >= 8) {
    return res.status(429).json({ error: "Muitas tentativas. Espere 15 minutos." });
  }
  const name = String(req.body?.usuario || "").trim().toLowerCase();
  const pass = String(req.body?.senha || "");
  const user = USERS.get(name);
  const ok = user && crypto.timingSafeEqual(user.hash, sha256(pass));
  if (!ok) {
    const cur = att && att.until > Date.now() ? att : { n: 0, until: Date.now() + 15 * 60e3 };
    cur.n++;
    loginAttempts.set(ip, cur);
    return res.status(401).json({ error: "Usuário ou senha incorretos." });
  }
  loginAttempts.delete(ip);
  setCookie(res, makeSession(user), SESSION_DAYS * 86400);
  res.json({ ok: true });
});

app.post("/api/logout", (req, res) => {
  setCookie(res, "", 0);
  res.json({ ok: true });
});

app.get("/api/me", requireAuth, (req, res) => {
  res.json({ nome: req.user.name, admin: req.user.admin, restantes: remaining(req.user), limite: req.user.admin ? null : DAILY_LIMIT });
});

// ---------- Chat ----------
const MAX_HISTORY = 30;
const MAX_TURN_CHARS = 60_000;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function buildMessages(body) {
  const history = Array.isArray(body.history) ? body.history.slice(-MAX_HISTORY) : [];
  const messages = [];
  for (const m of history) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string" || !m.content.trim()) continue;
    messages.push({ role: m.role, content: m.content.slice(0, MAX_TURN_CHARS) });
  }
  while (messages.length && messages[0].role !== "user") messages.shift();

  const mode = MODES[body.mode] ? body.mode : "chat";
  const now = new Date();
  const hoje = now.toLocaleDateString("pt-BR", { timeZone: TZ, weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
  const hora = now.toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

  const content = [];
  const atts = Array.isArray(body.attachments) ? body.attachments.slice(0, 6) : [];
  for (const a of atts) {
    if (!a || typeof a !== "object") continue;
    const name = String(a.name || "arquivo").slice(0, 120);
    if (a.kind === "image" && IMAGE_TYPES.has(a.mediaType) && typeof a.data === "string" && a.data.length < 7_000_000) {
      content.push({ type: "image", source: { type: "base64", media_type: a.mediaType, data: a.data } });
    } else if (a.kind === "pdf" && typeof a.data === "string" && a.data.length < 30_000_000) {
      content.push({ type: "document", title: name, source: { type: "base64", media_type: "application/pdf", data: a.data } });
    } else if (a.kind === "text" && typeof a.text === "string") {
      content.push({ type: "text", text: `ARQUIVO ANEXADO (${name}):\n"""\n${a.text.slice(0, 150_000)}\n"""` });
    }
  }
  const userText = String(body.text || "").slice(0, MAX_TURN_CHARS) || "(veja os anexos)";
  const modeAdd = MODES[mode].add ? MODES[mode].add + "\n\n" : "";
  content.push({ type: "text", text: `[Hoje é ${hoje}, ${hora} (horário de Brasília).]\n\n${modeAdd}PEDIDO DO USUÁRIO:\n${userText}` });

  // Se o histórico terminar com o usuário (resposta anterior falhou), junta as mensagens.
  messages.push({ role: "user", content });
  return { messages, mode };
}

const STATUS = {
  web_search: "🔎 Pesquisando na internet",
  web_fetch: "📖 Lendo página",
  code_execution: "⚙️ Filtrando resultados",
  bash_code_execution: "⚙️ Filtrando resultados",
};

function friendlyError(err) {
  if (err instanceof Anthropic.AuthenticationError) return "Chave da API da IA inválida. Avise o administrador.";
  if (err instanceof Anthropic.PermissionDeniedError) return "A conta da IA não tem permissão para isso. Avise o administrador.";
  if (err instanceof Anthropic.RateLimitError) return "Muitas solicitações agora. Espere um minuto e tente de novo.";
  if (err instanceof Anthropic.BadRequestError) {
    if (/credit|balance/i.test(err.message)) return "Créditos da IA esgotados. Avise o administrador.";
    if (/too long|too large|token/i.test(err.message)) return "A conversa ou o arquivo ficou grande demais. Comece uma nova conversa ou envie um arquivo menor.";
    return "Não consegui processar esse pedido (" + err.message.slice(0, 160) + ").";
  }
  if (err instanceof Anthropic.InternalServerError) return "A IA está instável no momento. Tente de novo em instantes.";
  if (err instanceof Anthropic.APIConnectionError) return "Falha de conexão com a IA. Tente de novo.";
  return "Algo deu errado ao gerar a resposta. Tente de novo.";
}

app.post("/api/chat", requireAuth, express.json({ limit: "45mb" }), async (req, res) => {
  const user = req.user;
  const left = remaining(user);
  if (left !== null && left <= 0) return res.status(429).json({ error: `Você atingiu o limite de ${DAILY_LIMIT} mensagens de hoje. Volte amanhã!` });
  if (busy.has(user.name)) return res.status(409).json({ error: "Espere a resposta anterior terminar." });

  let built;
  try {
    built = buildMessages(req.body || {});
  } catch {
    return res.status(400).json({ error: "Mensagem inválida." });
  }
  const { messages, mode } = built;
  const internet = req.body?.internet !== false;

  busy.add(user.name);
  usage.set(`${user.name}|${todayKey()}`, (usage.get(`${user.name}|${todayKey()}`) || 0) + 1);

  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const ping = setInterval(() => res.write(": ping\n\n"), 15000);

  let current = null;
  let closed = false;
  res.on("close", () => {
    closed = true;
    current?.abort();
  });

  const tools = internet
    ? [
        { type: "web_search_20260209", name: "web_search", max_uses: 8, user_location: { type: "approximate", country: "BR", timezone: TZ } },
        { type: "web_fetch_20260209", name: "web_fetch", max_uses: 6 },
        cotacaoTool,
      ]
    : [];

  const sources = new Map();
  let truncated = false;
  let retries = 0;

  try {
    for (let turn = 0; turn < 10 && !closed; turn++) {
      const params = {
        model: MODEL,
        max_tokens: 32000,
        system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
        output_config: { effort: MODES[mode].effort },
        messages,
        ...(tools.length ? { tools } : {}),
      };
      if (USE_FALLBACK) {
        params.betas = ["server-side-fallback-2026-07-01"];
        params.fallbacks = "default";
      }
      const stream = USE_FALLBACK ? client.beta.messages.stream(params) : client.messages.stream(params);
      current = stream;

      const serverInputs = new Map(); // index -> {name, json}
      let message;
      try {
        for await (const ev of stream) {
          if (ev.type === "content_block_start") {
            const b = ev.content_block;
            if (b.type === "server_tool_use") {
              serverInputs.set(ev.index, { name: b.name, json: "" });
              send("status", { text: (STATUS[b.name] || "⚙️ Trabalhando") + "…" });
            } else if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
              for (const r of b.content) if (r?.url) sources.set(r.url, String(r.title || r.url));
            } else if (b.type === "tool_use" && b.name === "cotacao") {
              send("status", { text: "📈 Buscando cotação…" });
            }
          } else if (ev.type === "content_block_delta") {
            if (ev.delta.type === "text_delta") send("delta", { text: ev.delta.text });
            else if (ev.delta.type === "input_json_delta" && serverInputs.has(ev.index)) serverInputs.get(ev.index).json += ev.delta.partial_json;
          } else if (ev.type === "content_block_stop" && serverInputs.has(ev.index)) {
            const s = serverInputs.get(ev.index);
            try {
              const inp = JSON.parse(s.json || "{}");
              if (s.name === "web_search" && inp.query) send("status", { text: `🔎 Pesquisando: ${String(inp.query).slice(0, 90)}` });
              if (s.name === "web_fetch" && inp.url) send("status", { text: `📖 Lendo ${String(inp.url).replace(/^https?:\/\//, "").slice(0, 80)}` });
            } catch {}
          }
        }
        message = await stream.finalMessage();
        retries = 0;
      } catch (err) {
        if (closed) break;
        if (err instanceof Anthropic.APIError || retries++ >= 2) throw err;
        send("status", { text: "↻ Conexão instável, tentando de novo…" });
        continue; // re-envia o mesmo turno
      }

      if (message.stop_reason === "refusal") {
        send("notice", { text: "Não posso ajudar com esse pedido." });
        break;
      }
      if (message.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: message.content });
        continue;
      }
      const toolUses = message.content.filter((b) => b.type === "tool_use");
      if (!toolUses.length) {
        if (message.stop_reason === "max_tokens") truncated = true;
        break;
      }
      if (message.stop_reason === "max_tokens") {
        truncated = true;
        break;
      }

      messages.push({ role: "assistant", content: message.content });
      const results = await Promise.all(
        toolUses.map(async (t) => {
          if (t.name !== "cotacao") return { type: "tool_result", tool_use_id: t.id, is_error: true, content: "Ferramenta desconhecida." };
          const input = parseCotacaoInput(t.input);
          if (!input) return { type: "tool_result", tool_use_id: t.id, is_error: true, content: "Entrada inválida: informe ao menos um ticker válido em tickers." };
          send("status", { text: `📈 Cotação de ${input.tickers.map((x) => x.toUpperCase()).join(", ")}${input.historico !== "nenhum" ? ` (histórico ${input.historico})` : ""}` });
          try {
            const out = await runCotacao(input);
            return { type: "tool_result", tool_use_id: t.id, content: String(out).slice(0, 40_000) };
          } catch (e) {
            return { type: "tool_result", tool_use_id: t.id, is_error: true, content: `Falha na API de cotação: ${String(e.message).slice(0, 300)}. Tente web_search.` };
          }
        }),
      );
      messages.push({ role: "user", content: results });
    }
    if (!closed) {
      if (sources.size) send("sources", { items: [...sources].slice(0, 12).map(([url, title]) => ({ url, title })) });
      send("done", { truncated, restantes: remaining(user) });
    }
  } catch (err) {
    console.error("chat error:", err?.status || "", err?.message || err);
    if (!closed) send("error", { message: friendlyError(err) });
  } finally {
    clearInterval(ping);
    busy.delete(user.name);
    if (!closed) res.end();
  }
});

app.listen(PORT, () => {
  console.log(`Prof. Breno IA rodando na porta ${PORT} · modelo ${MODEL} · ${USERS.size} usuário(s)`);
});
