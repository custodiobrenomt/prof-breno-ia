# Prof. Breno IA · Academia Financeira

Chat de inteligência artificial do Prof. Breno para ele e os alunos:

- conversa sobre mercado financeiro do mundo inteiro;
- **relatórios de análise de ações** com dados atualizados;
- **pesquisa na internet** (notícias, resultados, sites de RI, CVM, SEC…) com fontes citadas;
- **cotações** do último fechamento e histórico (B3 e bolsas do exterior);
- gráficos dentro da resposta;
- fórmulas resolvidas a partir de **foto**;
- leitura de **PDF**, planilhas Excel/CSV e textos;
- **voz**: ditado pelo microfone e leitura da resposta em voz alta;
- download das respostas em **PDF, Word, imagem PNG, HTML** e gráficos em PNG;
- **login** com usuário e senha para cada aluno, com limite diário de mensagens.

---

## Como funciona

```
Navegador (public/)  ──►  Servidor Node (server.js)  ──►  API do Claude (IA + pesquisa web)
                                         └────────────►  brapi.dev (B3) / Twelve Data (mundo)
```

As chaves das APIs ficam **só no servidor**, nunca no navegador.

| Arquivo | O que faz |
|---|---|
| `server.js` | Login, limites de uso, chamada da IA com pesquisa web e cotações (resposta em tempo real) |
| `prompts.js` | Instruções do assistente e de cada modo (Análise de ação, Fórmula, Resumo, E-book) |
| `quotes.js` | Ferramenta de cotação: B3 pela brapi.dev e exterior pela Twelve Data |
| `brapi.js` | Cliente da brapi (`GET /api/v2/stocks/quote`): vários tickers por chamada, trata 401/403/404/429 e campos vazios |
| `public/academia.html` + `academia.js` + `img/` | Página pública da Academia (endereço `/`) |
| `public/index.html` + `app.js` | Chat de IA (endereço `/ia`, só com login) |
| `public/login.html` | Tela de login (endereço `/login`) |
| `public/hp12c.html` + `hp12c.js` + `hp12c-engine.js` | Calculadora financeira RPN com as funções da HP 12C (endereço `/hp12c`, pública) |

---

## 1. Contas e chaves necessárias

| Serviço | Para quê | Obrigatório? |
|---|---|---|
| **Anthropic** – console.anthropic.com | A IA e a pesquisa na internet | Sim |
| **brapi.dev** | Cotações da B3 | Recomendado (sem token só algumas ações funcionam) |
| **Twelve Data** – twelvedata.com | Cotações do exterior | Opcional (sem ela, a IA busca o preço na internet) |
| **Render** – render.com | Hospedar o site | Sim (ou outra hospedagem Node) |

Na Anthropic:
1. Crie a conta em console.anthropic.com.
2. Em **Billing**, adicione créditos.
3. Em **Limits**, defina um **limite de gasto mensal**, para nunca gastar mais do que você quer.
4. Em **API Keys**, crie uma chave e guarde-a.

---

## 2. Variáveis de ambiente

| Variável | Exemplo | Descrição |
|---|---|---|
| `ANTHROPIC_API_KEY` | `sk-ant-...` | Chave da API do Claude |
| `AUTH_SECRET` | 64+ caracteres aleatórios | Assina o login. Gere com `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `USUARIOS` | `breno:SenhaForte:admin,ana:senha-ana` | Usuários no formato `usuario:senha[:admin]`, separados por vírgula |
| `LIMITE_DIARIO` | `40` | Mensagens por aluno por dia (o admin não tem limite) |
| `MODEL` | `claude-opus-5-5` | Modelo da IA. Mais barato: `claude-sonnet-5-5` |
| `BRAPI_TOKEN` | | Chave da brapi.dev (brapi.dev/dashboard). Sem ela, só PETR4, VALE3, MGLU3 e ITUB4 funcionam |
| `TWELVEDATA_API_KEY` | | Chave da Twelve Data (opcional) |

---

## 3. Publicar no Render

1. Envie este projeto para um repositório no GitHub.
2. No Render: **New → Blueprint**, escolha o repositório. O arquivo `render.yaml` já configura tudo.
3. Preencha as variáveis pedidas (`ANTHROPIC_API_KEY`, `USUARIOS` e, se tiver, `BRAPI_TOKEN` e `TWELVEDATA_API_KEY`). O `AUTH_SECRET` é gerado automaticamente.
4. Aguarde o deploy e abra o endereço `https://prof-breno-ia.onrender.com` (ou o que o Render mostrar).
   - `/` → página da Academia (pública)
   - `/ia` → chat de IA (pede login)
   - `/hp12c` → calculadora financeira (pública)

## 3.1 Domínio próprio: profbrenofinancas.com.br

1. No Render, abra o serviço → **Settings → Custom Domains** → **Add Custom Domain**:
   - `profbrenofinancas.com.br`
   - `www.profbrenofinancas.com.br`
2. O Render mostra os registros DNS de cada um. No **registro.br**, entre em **Meus domínios → profbrenofinancas.com.br → DNS → Editar zona** e crie exatamente o que o Render pedir. Normalmente:
   - Tipo **A**, nome em branco, valor `216.24.57.1`
   - Tipo **CNAME**, nome `www`, valor `prof-breno-ia.onrender.com`
3. Salve. Em alguns minutos (às vezes até algumas horas), o Render confirma o domínio e ativa o HTTPS sozinho.
4. Depois disso, use `https://profbrenofinancas.com.br` na bio do Instagram. A IA fica em `https://profbrenofinancas.com.br/ia`.

O `render.yaml` usa o plano **Free**. Ele "dorme" após 15 minutos sem uso, e o primeiro acesso depois disso leva cerca de 1 minuto para acordar. Quando a turma crescer, troque para o **Starter** em Settings → Instance Type: ele fica sempre ligado e mantém a contagem do limite diário.

---

## 4. Adicionar ou remover alunos

No Render, abra **Environment** e edite `USUARIOS`. Por exemplo:

```
breno:MinhaSenha2026:admin,ana:Ana#2026,joao:Joao#2026,maria:Maria#2026
```

Salve. O Render reinicia o site sozinho. Quem for removido perde o acesso na hora.

Regras das senhas:
- não use `:` nem `,` dentro delas;
- o nome de usuário não diferencia maiúsculas de minúsculas.

---

## 5. Rodar no seu computador (opcional)

Precisa do Node.js 20 ou mais novo.

```bash
npm install
cp .env.example .env   # e preencha as chaves
npm run dev
```

Depois, abra http://localhost:3000.

---

## Cotações da B3 (brapi.dev)

O site usa a rota `GET /api/v2/stocks/quote` da brapi. A chave é lida da variável `BRAPI_TOKEN` e enviada no header `Authorization: Bearer`. Ela nunca vai para o navegador nem para o repositório.

- Vários ativos são pedidos numa chamada só. No plano **Gratuito**, a brapi aceita **1 ativo por chamada**: o site percebe isso sozinho e faz uma chamada por ativo.
- Ticker que não existe aparece em `naoEncontrados`. A IA avisa e busca na internet.
- Limite atingido (erro 429): o site espera o tempo do `Retry-After` quando ele for de até 10 segundos e tenta de novo uma vez. Se for maior, a IA usa a pesquisa web.
- Campos que a brapi não informa ficam vazios (`null`) e a IA é instruída a não inventá-los.
- O plano Gratuito tem 15.000 requisições por mês. Acompanhe em brapi.dev/dashboard.

## Custos e cuidados

- **IA:** cobrança por uso na Anthropic, por tokens e por pesquisa web. Acompanhe em console.anthropic.com → Usage e mantenha o limite mensal ligado.
- **Limite diário:** cada aluno tem `LIMITE_DIARIO` mensagens por dia. O contador zera à meia-noite (horário de Brasília) e também quando o servidor reinicia.
- **Histórico:** as conversas ficam salvas no navegador de cada pessoa, não no servidor.
- **Conteúdo:** o assistente é instruído a ser educativo, sem promessa de rentabilidade e com aviso legal. Relatórios de análise distribuídos ao público podem exigir analista CNPI (Resolução CVM 20). Confirme com seu compliance antes de abrir para fora da turma.
