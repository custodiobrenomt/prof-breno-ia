// Ferramenta "cotacao": busca preço e histórico em APIs de mercado.
// - B3 (ações, FIIs, BDRs): brapi.dev  -> variável BRAPI_TOKEN
// - Resto do mundo: Twelve Data      -> variável TWELVEDATA_API_KEY
// As duas são opcionais. Sem chave, a ferramenta avisa o modelo para usar a pesquisa web.

export const cotacaoTool = {
  name: "cotacao",
  description:
    "Busca a cotação mais recente (último fechamento/preço, variação, máxima/mínima, volume) e, opcionalmente, o histórico diário de um ativo. " +
    "Use para ações da B3 (ex.: PETR4, VALE3, ITUB4, HGLG11, AAPL34) e de bolsas do mundo (ex.: AAPL, NVDA, MSFT; para outras bolsas informe também 'bolsa', ex.: 7203 com bolsa TSE, SHEL com bolsa LSE). " +
    "Retorna o JSON bruto da API de mercado.",
  eager_input_streaming: true,
  input_schema: {
    type: "object",
    properties: {
      ticker: { type: "string", description: "Código do ativo, ex.: PETR4, AAPL, 7203" },
      bolsa: { type: "string", description: "Opcional. Bolsa fora dos EUA/Brasil, ex.: TSE, LSE, XETR, Euronext" },
      historico: {
        type: "string",
        enum: ["nenhum", "1mes", "3meses", "1ano", "5anos"],
        description: "Opcional. Período de histórico diário. Padrão: nenhum.",
      },
    },
    required: ["ticker"],
  },
};

const B3_RE = /^[A-Z]{4}\d{1,2}F?$/;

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

// Valida a entrada (vinda do modelo) antes de usar.
export function parseCotacaoInput(input) {
  if (!input || typeof input !== "object") return null;
  const ticker = typeof input.ticker === "string" ? input.ticker.trim() : "";
  if (!/^[A-Za-z0-9.\-^=:]{1,20}$/.test(ticker)) return null;
  const bolsa = typeof input.bolsa === "string" && /^[A-Za-z0-9 ._-]{1,20}$/.test(input.bolsa) ? input.bolsa.trim() : "";
  const historico = ["1mes", "3meses", "1ano", "5anos"].includes(input.historico) ? input.historico : "nenhum";
  return { ticker, bolsa, historico };
}

export async function runCotacao({ ticker, bolsa, historico }) {
  if (isB3(ticker, bolsa)) {
    const token = process.env.BRAPI_TOKEN;
    const sym = ticker.toUpperCase().replace(/\.SA$/, "");
    const range = { "1mes": "1mo", "3meses": "3mo", "1ano": "1y", "5anos": "5y" }[historico];
    const qs = range ? `?range=${range}&interval=1d` : "";
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    try {
      return await getJSON(`https://brapi.dev/api/quote/${encodeURIComponent(sym)}${qs}`, headers);
    } catch (e) {
      // Plano gratuito tem histórico limitado: tenta só a cotação.
      if (range) {
        const only = await getJSON(`https://brapi.dev/api/quote/${encodeURIComponent(sym)}`, headers);
        return `Aviso: histórico "${historico}" indisponível no plano atual da brapi (${String(e.message).slice(0, 120)}). Cotação:\n${only}`;
      }
      throw e;
    }
  }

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
