// Cliente da brapi.dev para cotações da B3.
// Operação usada: GET /api/v2/stocks/quote?symbols=PETR4,VALE3
// Documentação: https://brapi.dev/docs/acoes/cotacao  ·  campos: https://brapi.dev/api/v2/dictionary
//
// A chave vem SOMENTE da variável de ambiente BRAPI_TOKEN e vai no header
// "Authorization: Bearer <BRAPI_TOKEN>". Sem chave, a brapi só responde PETR4, MGLU3,
// VALE3 e ITUB4 (limite de 20 requisições por minuto por IP).

const BASE_URL = process.env.BRAPI_BASE_URL || "https://brapi.dev"; // trocável só para testes
const TIMEOUT_MS = 15_000;
const MAX_RETRY_WAIT_S = 10; // espera no máximo isso por um 429 antes de desistir

export class BrapiError extends Error {
  constructor(status, message, retryAfter = null) {
    super(message);
    this.name = "BrapiError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Retry-After pode vir em segundos ("12") ou como data HTTP.
function parseRetryAfter(value) {
  if (!value) return null;
  const secs = Number(value);
  if (Number.isFinite(secs)) return Math.max(0, Math.ceil(secs));
  const when = Date.parse(value);
  return Number.isFinite(when) ? Math.max(0, Math.ceil((when - Date.now()) / 1000)) : null;
}

async function request(url, headers) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers, signal: ctl.signal });
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null; // resposta sem JSON (ex.: erro de proxy)
    }
    return { res, body };
  } catch (e) {
    if (e.name === "AbortError") throw new BrapiError(0, "A brapi não respondeu a tempo.");
    throw new BrapiError(0, "Falha de conexão com a brapi.");
  } finally {
    clearTimeout(timer);
  }
}

// Limite de ativos por chamada do plano. Começa sem limite (planos pagos aceitam vários);
// se a brapi responder QUOTES_PER_REQUEST_EXCEEDED, guarda o limite informado e divide os pedidos.
let symbolsPerRequest = Infinity;

/**
 * Busca a cotação de vários tickers da B3, numa chamada só quando o plano permite.
 * @param {string[]} symbols ex.: ["PETR4", "VALE3"]
 * @returns {Promise<{quotes: object[], notFound: string[], requestedAt: string|null}>}
 */
export async function fetchQuotes(symbols) {
  const list = [...new Set(symbols.map((s) => String(s).trim().toUpperCase()).filter(Boolean))];
  if (!list.length) throw new BrapiError(400, "Nenhum ticker informado.");

  const out = { quotes: [], notFound: [], requestedAt: null };
  for (let i = 0; i < list.length; ) {
    const chunk = list.slice(i, i + symbolsPerRequest);
    try {
      const r = await fetchChunk(chunk);
      out.quotes.push(...r.quotes);
      out.notFound.push(...r.notFound);
      out.requestedAt ??= r.requestedAt;
      i += chunk.length;
    } catch (e) {
      // Plano não aceita tantos ativos juntos: ajusta o tamanho e repete o mesmo trecho.
      if (e instanceof BrapiError && e.perRequestLimit && e.perRequestLimit < chunk.length) {
        symbolsPerRequest = e.perRequestLimit;
        continue;
      }
      throw e;
    }
  }
  return out;
}

async function fetchChunk(list) {
  const token = process.env.BRAPI_TOKEN;
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const url = `${BASE_URL}/api/v2/stocks/quote?symbols=${encodeURIComponent(list.join(","))}`;

  for (let attempt = 0; ; attempt++) {
    const { res, body } = await request(url, headers);
    const apiMsg = body && typeof body.message === "string" ? body.message.replace(/\.+$/, "") : "";

    if (res.ok) {
      const results = Array.isArray(body?.results) ? body.results : [];
      const quotes = results.map(normalize).filter(Boolean);
      const returned = new Set(results.map((r) => String(r?.requestedSymbol || r?.symbol || "").toUpperCase()));
      return { quotes, notFound: list.filter((s) => !returned.has(s)), requestedAt: body?.requestedAt ?? null };
    }

    switch (res.status) {
      case 400: {
        const limit = Number(body?.details?.limit?.current);
        const err = new BrapiError(400, `Pedido recusado pela brapi${apiMsg ? `: ${apiMsg}` : ""}.`);
        if (body?.code === "QUOTES_PER_REQUEST_EXCEEDED" && Number.isInteger(limit) && limit >= 1) err.perRequestLimit = limit;
        throw err;
      }
      case 401:
        throw new BrapiError(401, token
          ? "Chave da brapi inválida ou expirada. Confira BRAPI_TOKEN em https://brapi.dev/dashboard."
          : "Esta consulta exige chave da brapi. Defina BRAPI_TOKEN (crie em https://brapi.dev/dashboard).");
      case 403:
        throw new BrapiError(403, `O plano atual da brapi não inclui esses dados${apiMsg ? ` (${apiMsg})` : ""}. Veja https://brapi.dev/pricing.`);
      case 404:
        // A brapi devolve 404 quando nenhum dos tickers tem cotação.
        return { quotes: [], notFound: list, requestedAt: null };
      case 429: {
        const wait = parseRetryAfter(res.headers.get("retry-after"));
        if (attempt === 0 && wait !== null && wait <= MAX_RETRY_WAIT_S) {
          await sleep(wait * 1000);
          continue; // tenta de novo uma única vez, respeitando o Retry-After
        }
        throw new BrapiError(429, `Limite de requisições da brapi atingido${wait !== null ? `; tente de novo em ${wait} s` : ""}.`, wait);
      }
      default:
        throw new BrapiError(res.status, `Erro ${res.status} na brapi${apiMsg ? `: ${apiMsg}` : ""}.`);
    }
  }
}

// Converte um item de "results" para um formato curto em português.
// Campos que a brapi manda como null (ex.: marketCap em alguns ativos) continuam null.
function normalize(item) {
  if (!item || typeof item !== "object") return null;
  const d = item.data && typeof item.data === "object" ? item.data : {};
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    ticker: str(item.symbol) ?? str(item.requestedSymbol),
    tickerSolicitado: str(item.requestedSymbol),
    tickerMudou: item.changed === true,
    nome: str(d.longName) ?? str(d.shortName),
    moeda: str(d.currency) ?? "BRL",
    preco: num(d.regularMarketPrice),
    variacao: num(d.regularMarketChange),
    variacaoPercentual: num(d.regularMarketChangePercent),
    abertura: num(d.regularMarketOpen),
    fechamentoAnterior: num(d.regularMarketPreviousClose),
    maximaDia: num(d.regularMarketDayHigh),
    minimaDia: num(d.regularMarketDayLow),
    volume: num(d.regularMarketVolume),
    valorDeMercado: num(d.marketCap),
    maxima52Semanas: num(d.fiftyTwoWeekHigh),
    minima52Semanas: num(d.fiftyTwoWeekLow),
    horarioCotacao: str(d.regularMarketTime),
  };
}
