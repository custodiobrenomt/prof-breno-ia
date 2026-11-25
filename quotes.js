// Ferramenta "cotacao": busca preço e histórico em APIs de mercado.
// - B3 (ações, FIIs, BDRs, ETFs): brapi.dev, rota /api/v2/stocks/quote (ver brapi.js) -> variável BRAPI_TOKEN
// - Resto do mundo: Twelve Data -> variável TWELVEDATA_API_KEY
// As duas são opcionais. Sem chave, a ferramenta avisa o modelo para usar a pesquisa web.
import { fetchQuotes, BrapiError } from "./brapi.js";

export const cotacaoTool = {
  name: "cotacao",
  description:
    "Busca a cotação mais recente (preço, variação do dia, abertura, fechamento anterior, máxima/mínima, volume, faixa de 52 semanas) de um ou vários ativos. " +
    "Para comparar ativos, envie todos de uma vez em 'tickers'. " +
    "Use para ações da B3 (ex.: PETR4, VALE3, ITUB4, HGLG11, AAPL34, BOVA11) e de bolsas do mundo (ex.: AAPL, NVDA, MSFT; para outras bolsas informe também 'bolsa', ex.: 7203 com bolsa TSE, SHEL com bolsa LSE). " +
    "Histórico diário está disponível só para ativos do exterior; para histórico da B3 use web_search. " +
    "Campos null significam que a fonte não informou o dado.",
  eager_input_streaming: true,
  input_schema: {
    type: "object",
    properties: {
      tickers: {
        type: "array",
        items: { type: "string" },
        description: "Códigos dos ativos, ex.: [\"PETR4\", \"VALE3\"] ou [\"AAPL\"]. Até 10.",
      },
      bolsa: { type: "string", description: "Opcional. Bolsa fora dos EUA/Brasil para os ativos do exterior, ex.: TSE, LSE, XETR" },
      historico: {
        type: "string",
        enum: ["nenhum", "1mes", "3meses", "1ano", "5anos"],
        description: "Opcional, só para ativos do exterior. Período de histórico diário. Padrão: nenhum.",
      },
    },
    required: ["tickers"],
  },
};

const B3_RE = /^[A-Z]{4}\d{1,2}F?$/;
const TICKER_RE = /^[A-Za-z0-9.\-^=:]{1,20}$/;

function isB3(ticker, bolsa) {
  const t = ticker.toUpperCase().replace(/\.SA$/, "");
  return B3_RE.test(t) || /^(B3|BOVESPA|BVMF|SA)$/i.test(bolsa || "");
}

async function getJSON(url, headers) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url, { headers, signal: ctl.signal });
    const text = await r.text();
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${text.slice(0, 300)}`);
    return text;
  } finally {
    clearTimeout(timer);
  }
}

// Valida a entrada (vinda do modelo) antes de usar. Aceita "tickers" (lista) ou "ticker" (texto).
export function parseCotacaoInput(input) {
  if (!input || typeof input !== "object") return null;
  const raw = Array.isArray(input.tickers) ? input.tickers : typeof input.ticker === "string" ? [input.ticker] : [];
  const tickers = [...new Set(raw.filter((t) => typeof t === "string").map((t) => t.trim()).filter((t) => TICKER_RE.test(t)))].slice(0, 10);
  if (!tickers.length) return null;
  const bolsa = typeof input.bolsa === "string" && /^[A-Za-z0-9 ._-]{1,20}$/.test(input.bolsa) ? input.bolsa.trim() : "";
  const historico = ["1mes", "3meses", "1ano", "5anos"].includes(input.historico) ? input.historico : "nenhum";
  return { tickers, bolsa, historico };
}

export async function runCotacao({ tickers, bolsa, historico }) {
  const b3 = tickers.filter((t) => isB3(t, bolsa)).map((t) => t.toUpperCase().replace(/\.SA$/, ""));
  const world = tickers.filter((t) => !isB3(t, bolsa));
  const parts = [];

  if (b3.length) {
    try {
      const { quotes, notFound, requestedAt } = await fetchQuotes(b3);
      parts.push(`B3 (brapi.dev, consultado em ${requestedAt ?? "agora"}):\n${JSON.stringify({ cotacoes: quotes, naoEncontrados: notFound })}`);
      if (historico !== "nenhum") parts.push("Aviso: histórico da B3 não está disponível nesta ferramenta; use web_search se precisar.");
    } catch (e) {
      const msg = e instanceof BrapiError ? e.message : "Falha inesperada na brapi.";
      parts.push(`B3: erro ao consultar ${b3.join(", ")} – ${msg} Use web_search para buscar a cotação.`);
    }
  }

  for (const ticker of world) {
    try {
      parts.push(`${ticker.toUpperCase()} (Twelve Data):\n${await twelveData(ticker, bolsa, historico)}`);
    } catch (e) {
      parts.push(`${ticker.toUpperCase()}: erro na Twelve Data – ${String(e.message).slice(0, 200)}. Use web_search.`);
    }
  }
  return parts.join("\n\n");
}

async function twelveData(ticker, bolsa, historico) {
  const key = process.env.TWELVEDATA_API_KEY;
  if (!key) {
    return "Ferramenta de cotação internacional não configurada (falta TWELVEDATA_API_KEY). Use web_search para buscar a cotação.";
  }
  const headers = { Authorization: `apikey ${key}` };
  const base = new URLSearchParams({ symbol: ticker.toUpperCase() });
  if (bolsa) base.set("exchange", bolsa);
  const quote = await getJSON(`https://api.twelvedata.com/quote?${base}`, headers);
  if (historico === "nenhum") return quote;
  const size = { "1mes": 23, "3meses": 66, "1ano": 252, "5anos": 1260 }[historico];
  const ts = new URLSearchParams(base);
  ts.set("interval", historico === "5anos" ? "1week" : "1day");
  ts.set("outputsize", String(historico === "5anos" ? 260 : size));
  const series = await getJSON(`https://api.twelvedata.com/time_series?${ts}`, headers);
  return `COTAÇÃO:\n${quote}\n\nHISTÓRICO:\n${series}`;
}
