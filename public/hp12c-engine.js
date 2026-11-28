"use strict";
// Motor de uma calculadora financeira RPN com as funções da HP 12C.
// Sem DOM: recebe teclas (press) e expõe o visor (display) e o estado.
function CalcEngine(saved) {
  const S = this;
  S.reset = function () {
    S.x = 0; S.y = 0; S.z = 0; S.t = 0; S.lastx = 0;
    S.reg = new Array(20).fill(0);          // R0..R9 e R.0..R.9
    S.fin = { n: 0, i: 0, pv: 0, pmt: 0, fv: 0 };
    S.cf = [0];                             // CF0, CF1...
    S.nj = [1];
    S.cfn = 0;                              // quantidade de CFj
    S.fix = 2; S.sci = false;
    S.begin = false; S.dmy = false;
  };
  S.reset();
  if (saved) try { Object.assign(S, JSON.parse(saved)); } catch (e) {}
  S.save = () => JSON.stringify({ x: S.x, y: S.y, z: S.z, t: S.t, lastx: S.lastx, reg: S.reg, fin: S.fin, cf: S.cf, nj: S.nj, cfn: S.cfn, fix: S.fix, sci: S.sci, begin: S.begin, dmy: S.dmy });

  // estado transitório
  let entry = null;      // texto sendo digitado {m:"123.4", e:null|"-05", eMode:false}
  let lift = true;       // stack lift habilitado
  let prefix = null;     // 'f' | 'g' | 'STO' | 'RCL' | 'STO+' ... | 'GTO'
  let stoOp = null;      // operação de STO aritmético
  let stoDot = false;
  let lastFin = false;   // última tecla foi financeira (para calcular em vez de armazenar)
  S.error = null;        // "Error 0"
  S.message = null;      // mensagem temporária
  S.dateDow = null;      // dia da semana após DATE
  S.prefix = () => prefix;

  const finish = () => { if (entry) { S.x = entryValue(); entry = null; } };
  const entryValue = () => { let s = entry.m; if (s === "" || s === ".") s = "0"; let v = parseFloat(s); if (entry.e !== null && entry.e !== "" && entry.e !== "-") v *= Math.pow(10, parseInt(entry.e, 10)); return entry.neg ? -v : v; };
  const push = (v) => { S.t = S.z; S.z = S.y; S.y = S.x; S.x = v; };
  const drop = () => { S.y = S.z; S.z = S.t; };
  const err = (code) => { throw { calcError: code }; };
  const chk = (v) => { if (!isFinite(v) || isNaN(v)) err(0); if (Math.abs(v) >= 1e100) return v > 0 ? 9.999999999e99 : -9.999999999e99; if (Math.abs(v) < 1e-99) return 0; return v; };
  const setX = (v) => { S.x = chk(v); lift = true; };
  const binary = (fn) => { finish(); S.lastx = S.x; const r = fn(S.y, S.x); drop(); S.x = chk(r); lift = true; };
  const unary = (fn) => { finish(); S.lastx = S.x; S.x = chk(fn(S.x)); lift = true; };
  const round = (v, d) => { const f = Math.pow(10, d); return Math.round((v + Math.sign(v) * 1e-12) * f) / f; };

  // ---------- datas ----------
  function parseDate(v) {
    const s = Math.abs(v).toFixed(6); const [a, b] = s.split(".");
    let p1 = parseInt(a, 10), p2 = parseInt(b.slice(0, 2), 10), yy = parseInt(b.slice(2), 10);
    const m = S.dmy ? p2 : p1, d = S.dmy ? p1 : p2;
    const dt = new Date(Date.UTC(yy, m - 1, d));
    if (yy < 1582 || yy > 4046 || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) err(8);
    return { y: yy, m, d, t: dt.getTime() };
  }
  function fmtDate(t) {
    const dt = new Date(t); const d = dt.getUTCDate(), m = dt.getUTCMonth() + 1, y = dt.getUTCFullYear();
    const a = S.dmy ? d : m, b = S.dmy ? m : d;
    return parseFloat(a + "." + String(b).padStart(2, "0") + String(y));
  }
  const days = (d1, d2) => Math.round((d2.t - d1.t) / 864e5);
  function days360(d1, d2) {
    let D1 = d1.d, D2 = d2.d;
    if (D1 === 31) D1 = 30;
    if (D2 === 31 && D1 >= 30) D2 = 30;
    return (d2.y - d1.y) * 360 + (d2.m - d1.m) * 30 + (D2 - D1);
  }
  function addMonths(dt, k) { // dt = {y,m,d}
    let y = dt.y, m = dt.m + k; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; }
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const d = Math.min(dt.d, last);
    return { y, m, d, t: Date.UTC(y, m - 1, d) };
  }

  // ---------- TVM ----------
  function tvmEq(n, i, pv, pmt, fv) {
    const s = S.begin ? 1 : 0;
    if (Math.abs(i) < 1e-12) return pv + pmt * n + fv;
    const r = i / 100, v = Math.pow(1 + r, -n);
    return pv + (1 + r * s) * pmt * (1 - v) / r + fv * v;
  }
  function solveTVM(which) {
    const f = S.fin; const s = S.begin ? 1 : 0; const r = f.i / 100;
    if (which === "pv" || which === "pmt" || which === "fv") {
      if (which === "pmt" && f.n === 0) err(5);
      if (Math.abs(r) < 1e-12) {
        if (which === "pv") return -(f.pmt * f.n + f.fv);
        if (which === "pmt") return -(f.pv + f.fv) / f.n;
        return -(f.pv + f.pmt * f.n);
      }
      if (r <= -1) err(5);
      const v = Math.pow(1 + r, -f.n), a = (1 + r * s) * (1 - v) / r;
      if (which === "pv") return -(f.pmt * a + f.fv * v);
      if (which === "pmt") return -(f.pv + f.fv * v) / a;
      return -(f.pv + f.pmt * a) / v;
    }
    if (which === "n") {
      let n;
      if (Math.abs(r) < 1e-12) { if (f.pmt === 0) err(5); n = -(f.pv + f.fv) / f.pmt; }
      else {
        const A = f.pmt * (1 + r * s) / r; const num = -(f.pv + A), den = f.fv - A;
        if (den === 0 || num / den <= 0) err(5);
        n = -Math.log(num / den) / Math.log(1 + r);
      }
      if (!isFinite(n) || n <= 0) err(5);
      return Math.ceil(n - 1e-9 * Math.max(1, n));   // a HP arredonda n para o inteiro seguinte
    }
    if (which === "i") {
      const g = (i) => tvmEq(f.n, i, f.pv, f.pmt, f.fv);
      // procura um intervalo com troca de sinal e refina por bisseção + secante
      const grid = [-99.9, -90, -50, -20, -10, -5, -1, -0.1, 1e-6, 0.1, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 1e4];
      let lo = null, hi = null;
      for (let k = 0; k < grid.length - 1; k++) { const a = g(grid[k]), b = g(grid[k + 1]); if (isFinite(a) && isFinite(b) && a * b <= 0) { lo = grid[k]; hi = grid[k + 1]; break; } }
      if (lo === null) err(5);
      let flo = g(lo);
      for (let it = 0; it < 200; it++) { const mid = (lo + hi) / 2, fm = g(mid); if (Math.abs(fm) < 1e-12 || (hi - lo) < 1e-13) return mid; if (flo * fm <= 0) hi = mid; else { lo = mid; flo = fm; } }
      return (lo + hi) / 2;
    }
  }

  // ---------- fluxo de caixa ----------
  function npvAt(i) {
    const r = i / 100; let v = S.cf[0], t = 0;
    for (let j = 1; j <= S.cfn; j++) for (let k = 0; k < (S.nj[j] || 1); k++) { t++; v += S.cf[j] / Math.pow(1 + r, t); }
    return v;
  }
  function irr() {
    if (S.cfn < 1) err(3);
    const grid = [-99, -90, -50, -20, -5, -1, 0, 0.5, 1, 2, 5, 10, 20, 50, 100, 300, 1000];
    let lo = null, hi = null;
    // começa perto de zero, onde a TIR costuma estar
    const order = [[6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [5, 6], [11, 12], [4, 5], [12, 13], [3, 4], [13, 14], [2, 3], [14, 15], [1, 2], [15, 16], [0, 1]];
    for (const [a, b] of order) { const fa = npvAt(grid[a]), fb = npvAt(grid[b]); if (fa * fb <= 0) { lo = grid[a]; hi = grid[b]; break; } }
    if (lo === null) err(3);
    let flo = npvAt(lo);
    for (let it = 0; it < 300; it++) { const mid = (lo + hi) / 2, fm = npvAt(mid); if (Math.abs(fm) < 1e-10 || hi - lo < 1e-13) return mid; if (flo * fm <= 0) hi = mid; else { lo = mid; flo = fm; } }
    return (lo + hi) / 2;
  }

  // ---------- títulos (PRICE / YTM), base semestral real/real ----------
  function bond(settle, mat, cpn, yld) {
    if (mat.t <= settle.t) err(8);
    let next = { y: mat.y, m: mat.m, d: mat.d, t: mat.t }, k = 0, prev;
    while (true) { prev = addMonths(mat, -6 * (k + 1)); if (prev.t <= settle.t) break; next = prev; k++; }
    const N = k + 1;                       // cupons restantes
    const E = days(prev, next), A = days(prev, settle), DSC = E - A;
    const c = cpn / 2, y = yld / 200;
    let price;
    if (N === 1) price = (100 + c) / (1 + (DSC / E) * y) - (A / E) * c;
    else {
      price = 100 / Math.pow(1 + y, N - 1 + DSC / E);
      for (let j = 1; j <= N; j++) price += c / Math.pow(1 + y, j - 1 + DSC / E);
      price -= (A / E) * c;
    }
    return { price, accrued: (A / E) * c };
  }

  // ---------- depreciação ----------
  function deprec(kind, j) {
    const { n, i, pv, fv } = S.fin; j = Math.floor(j);
    if (n <= 0 || j <= 0 || j > n) err(5);
    const base = pv - fv;
    if (kind === "SL") { const d = base / n; return [d, base - d * j]; }
    if (kind === "SOYD") { const sum = n * (n + 1) / 2; let acc = 0, d = 0; for (let k = 1; k <= j; k++) { d = base * (n - k + 1) / sum; acc += d; } return [d, base - acc]; }
    let book = pv, d = 0;
    for (let k = 1; k <= j; k++) { d = book * (i / 100) / n; if (book - d < fv) d = Math.max(0, book - fv); book -= d; }
    return [d, book - fv];
  }

  // ---------- estatística (R1..R6) ----------
  const R = S.reg;
  function stat(add) {
    finish(); const x = S.x, y = S.y, k = add ? 1 : -1;
    S.reg[1] += k; S.reg[2] += k * x; S.reg[3] += k * x * x; S.reg[4] += k * y; S.reg[5] += k * y * y; S.reg[6] += k * x * y;
    S.lastx = S.x; S.x = S.reg[1]; lift = false;
  }
  function linreg() {
    const n = S.reg[1], sx = S.reg[2], sx2 = S.reg[3], sy = S.reg[4], sy2 = S.reg[5], sxy = S.reg[6];
    const M = n * sx2 - sx * sx, N = n * sy2 - sy * sy, P = n * sxy - sx * sy;
    if (n < 2 || M === 0 || N <= 0 && M <= 0) err(2);
    return { B: P / M, A: (sy * sx2 - sx * sxy) / M, r: P / Math.sqrt(M * N), M, N, P };
  }

  const factorial = (n) => { if (n < 0 || n !== Math.floor(n) || n > 69) err(0); let r = 1; for (let k = 2; k <= n; k++) r *= k; return r; };

  // ---------- registradores ----------
  function regIndex(d, dot) { return dot ? 10 + d : d; }

  // ---------- teclas ----------
  const FIN = ["n", "i", "PV", "PMT", "FV"];
  const finKey = { n: "n", i: "i", PV: "pv", PMT: "pmt", FV: "fv" };

  function digit(dch) {
    if (!entry) { if (lift) push(0); entry = { m: "", e: null, neg: false }; S.x = 0; }
    if (entry.e !== null) { let e = entry.e.replace("-", ""); e = (e + dch).slice(-2); entry.e = (entry.e.startsWith("-") ? "-" : "") + e; }
    else {
      if (dch === "." && entry.m.includes(".")) return;
      const digits = entry.m.replace(".", "").length;
      if (dch !== "." && digits >= 10) return;
      entry.m += dch;
    }
    S.x = entryValue();
  }

  S.press = function (key) {
    S.message = null;
    if (S.error) { S.error = null; return; }
    if (key !== "g" && key !== "f") S.dateDow = null;
    try { handle(key); } catch (e) {
      if (e && e.calcError !== undefined) { S.error = "Error " + e.calcError; entry = null; prefix = null; lift = true; }
      else throw e;
    }
  };

  function handle(key) {
    // ----- STO / RCL aguardando registrador -----
    if (prefix === "STO" || prefix === "RCL") {
      if (key === "+" || key === "-" || key === "×" || key === "÷") { if (prefix === "STO") { stoOp = key; return; } }
      if (key === ".") { stoDot = true; return; }
      if (/^[0-9]$/.test(key)) {
        const idx = regIndex(+key, stoDot); const p = prefix; prefix = null; stoDot = false;
        finish();
        if (p === "STO") {
          if (stoOp) { if (idx > 4 && !stoDot && false) err(6); const a = S.reg[idx], b = S.x; S.reg[idx] = chk(stoOp === "+" ? a + b : stoOp === "-" ? a - b : stoOp === "×" ? a * b : (b === 0 ? err(0) : a / b)); }
          else S.reg[idx] = S.x;
          stoOp = null; lift = true;
        } else { if (lift) push(S.reg[idx]); else S.x = S.reg[idx]; lift = true; }
        lastFin = false; return;
      }
      if (FIN.includes(key)) {
        const p = prefix; prefix = null; stoOp = null; stoDot = false; finish();
        if (p === "STO") S.fin[finKey[key]] = S.x; else { if (lift) push(S.fin[finKey[key]]); else S.x = S.fin[finKey[key]]; }
        lift = true; lastFin = false; return;
      }
      if (key === "g" && prefix === "RCL") { prefix = "RCLg"; return; }
      prefix = null; stoOp = null; stoDot = false;
    }
    if (prefix === "RCLg") {
      prefix = null; finish();
      const v = key === "PV" ? S.cf[0] : key === "PMT" ? S.cf[S.cfn] : key === "FV" ? S.nj[S.cfn] : key === "n" ? S.fin.n * 12 : key === "i" ? S.fin.i * 12 : null;
      if (v === null) return;
      if (lift) push(v); else S.x = v; lift = true; return;
    }

    // ----- prefixo f -----
    if (prefix === "f") {
      prefix = null;
      if (/^[0-9]$/.test(key)) { finish(); S.fix = +key; S.sci = false; lift = true; return; }
      if (key === ".") { finish(); S.sci = true; lift = true; return; }
      finish(); lastFin = false;
      switch (key) {
        case "n": { // AMORT
          const k = Math.floor(S.x); const r = S.fin.i / 100; let intT = 0, prinT = 0;
          for (let j = 0; j < k; j++) {
            const it = round(-S.fin.pv * r, S.fix);  // juros (sinal oposto ao PV)
            const pr = S.fin.pmt - it;
            intT += it; prinT += pr; S.fin.pv = round(S.fin.pv + pr, 10);
          }
          S.fin.n += k; S.lastx = S.x; S.t = S.y; S.z = S.x; S.y = prinT; S.x = chk(intT); lift = true; return;
        }
        case "i": { // INT (juros simples)
          const nd = S.fin.n, ir = S.fin.i / 100, pv = S.fin.pv;
          const i360 = -pv * ir * nd / 360, i365 = -pv * ir * nd / 365;
          S.z = i365; S.y = -pv; S.x = chk(i360); lift = true; return;
        }
        case "PV": { const v = npvAt(S.fin.i); S.fin.pv = v; setX(v); return; } // NPV
        case "PMT": S.x = round(S.x, S.sci ? 9 : S.fix); lift = true; return;     // RND
        case "FV": { const v = irr(); S.fin.i = v; setX(v); return; }             // IRR
        case "yx": { // PRICE
          const st = parseDate(S.y), mt = parseDate(S.x); const b = bond(st, mt, S.fin.pmt, S.fin.i);
          S.lastx = S.x; S.y = b.accrued; S.x = chk(b.price); lift = true; return;
        }
        case "1/x": { // YTM
          const st = parseDate(S.y), mt = parseDate(S.x), target = S.fin.pv; let lo = -50, hi = 500;
          const fp = (yy) => bond(st, mt, S.fin.pmt, yy).price - target;
          if (fp(lo) * fp(hi) > 0) err(5);
          for (let it = 0; it < 200; it++) { const m = (lo + hi) / 2; if (fp(lo) * fp(m) <= 0) hi = m; else lo = m; }
          S.lastx = S.x; S.y = bond(st, mt, S.fin.pmt, (lo + hi) / 2).accrued; S.x = chk((lo + hi) / 2); lift = true; return;
        }
        case "%T": { const [d, r] = deprec("SL", S.x); S.lastx = S.x; S.y = r; S.x = chk(d); lift = true; return; }
        case "Δ%": { const [d, r] = deprec("SOYD", S.x); S.lastx = S.x; S.y = r; S.x = chk(d); lift = true; return; }
        case "%": { const [d, r] = deprec("DB", S.x); S.lastx = S.x; S.y = r; S.x = chk(d); lift = true; return; }
        case "SST": S.reg[1] = S.reg[2] = S.reg[3] = S.reg[4] = S.reg[5] = S.reg[6] = 0; S.x = S.y = S.z = S.t = 0; lift = true; return; // CLEAR Σ
        case "x≷y": S.fin = { n: 0, i: 0, pv: 0, pmt: 0, fv: 0 }; return;                 // CLEAR FIN
        case "CLx": { const keep = { fix: S.fix, sci: S.sci, begin: S.begin, dmy: S.dmy }; S.reset(); Object.assign(S, keep); lift = true; return; } // CLEAR REG
        case "ENTER": return;                                                                    // CLEAR PREFIX
        case "R/S": case "R↓": S.message = "Programação não disponível"; return;               // P/R, PRGM
        default: return;
      }
    }

    // ----- prefixo g -----
    if (prefix === "g") {
      prefix = null; lastFin = false;
      if (key === "7") { finish(); S.begin = true; lift = true; return; }
      if (key === "8") { finish(); S.begin = false; lift = true; return; }
      if (key === "4") { finish(); S.dmy = true; lift = true; return; }
      if (key === "5") { finish(); S.dmy = false; lift = true; return; }
      if (key === "CLx" ) { // ← (apagar dígito, como nos modelos novos)
        if (entry) { if (entry.e !== null) entry.e = entry.e.length > 1 ? entry.e.slice(0, -1) : null; else entry.m = entry.m.slice(0, -1); if (!entry.m && entry.e === null) { entry = null; S.x = 0; lift = false; } else S.x = entryValue(); }
        else { S.x = 0; lift = false; }
        return;
      }
      finish();
      switch (key) {
        case "n": S.fin.n = chk(S.x * 12); lift = true; lastFin = true; return;     // 12×
        case "i": S.fin.i = chk(S.x / 12); lift = true; lastFin = true; return;     // 12÷
        case "PV": S.cf = [S.x]; S.nj = [1]; S.cfn = 0; S.fin.n = 0; lift = true; return; // CFo
        case "PMT": S.cfn++; S.cf[S.cfn] = S.x; S.nj[S.cfn] = 1; S.fin.n = S.cfn; lift = true; return; // CFj
        case "FV": { const k = Math.floor(S.x); if (k < 1 || k > 99 || S.cfn < 1) err(6); S.nj[S.cfn] = k; lift = true; return; } // Nj
        case "CHS": { // DATE
          const d0 = parseDate(S.y), add = Math.round(S.x); const t = d0.t + add * 864e5;
          S.lastx = S.x; drop(); S.x = chk(fmtDate(t)); const dw = new Date(t).getUTCDay(); S.dateDow = dw === 0 ? 7 : dw; lift = true; return;
        }
        case "EEX": { // ΔDYS
          const d1 = parseDate(S.y), d2 = parseDate(S.x);
          S.lastx = S.x; S.y = days360(d1, d2); S.x = chk(days(d1, d2)); lift = true; return;
        }
        case "yx": unary((v) => { if (v < 0) err(0); return Math.sqrt(v); }); return;
        case "1/x": unary((v) => Math.exp(v)); return;
        case "%T": unary((v) => { if (v <= 0) err(0); return Math.log(v); }); return;
        case "Δ%": unary((v) => v - Math.trunc(v)); return;
        case "%": unary((v) => Math.trunc(v)); return;
        case "6": { if (S.reg[2] === 0) err(2); S.lastx = S.x; if (lift) push(0); S.x = chk(S.reg[6] / S.reg[2]); lift = true; return; } // x̄w
        case "×": unary((v) => v * v); return;
        case "ENTER": if (lift) push(S.lastx); else S.x = S.lastx; lift = true; return; // LSTx
        case "1": { const L = linreg(); S.lastx = S.x; const yv = S.x; S.y = L.r; S.x = chk((yv - L.A) / L.B); lift = true; return; } // x̂,r
        case "2": { const L = linreg(); S.lastx = S.x; const xv = S.x; S.y = L.r; S.x = chk(L.A + L.B * xv); lift = true; return; } // ŷ,r
        case "3": unary(factorial); return;
        case "0": { const n = S.reg[1]; if (n === 0) err(2); if (lift) push(0); S.y = S.reg[4] / n; S.x = chk(S.reg[2] / n); if (lift) {} lift = true; return; } // x̄
        case ".": { const n = S.reg[1]; if (n < 2) err(2); const sx = Math.sqrt((n * S.reg[3] - S.reg[2] ** 2) / (n * (n - 1))), sy = Math.sqrt((n * S.reg[5] - S.reg[4] ** 2) / (n * (n - 1))); if (lift) push(0); S.y = sy; S.x = chk(sx); lift = true; return; } // s
        case "Σ+": stat(false); return;                    // Σ-
        case "R/S": case "SST": case "R↓": case "x≷y": case "9":
          S.message = "Programação não disponível"; return;
        default: return;
      }
    }

    // ----- teclas normais -----
    if (/^[0-9.]$/.test(key)) { lastFin = false; digit(key); return; }
    switch (key) {
      case "f": prefix = "f"; return;
      case "g": prefix = "g"; return;
      case "STO": finish(); prefix = "STO"; stoOp = null; stoDot = false; return;
      case "RCL": finish(); prefix = "RCL"; stoDot = false; return;
      case "ENTER": finish(); push(S.x); lift = false; lastFin = false; return;
      case "CHS":
        if (entry) { if (entry.e !== null) entry.e = entry.e.startsWith("-") ? entry.e.slice(1) : "-" + entry.e; else entry.neg = !entry.neg; S.x = entryValue(); }
        else { S.x = -S.x; lift = true; }
        return;
      case "EEX":
        if (!entry) { if (lift) push(0); entry = { m: "1", e: "", neg: false }; }
        else if (entry.e === null) { if (!entry.m) entry.m = "1"; entry.e = ""; }
        S.x = entryValue(); return;
      case "CLx": entry = null; S.x = 0; lift = false; lastFin = false; return;
      case "x≷y": finish(); [S.x, S.y] = [S.y, S.x]; lift = true; lastFin = false; return;
      case "R↓": finish(); { const x = S.x; S.x = S.y; S.y = S.z; S.z = S.t; S.t = x; } lift = true; lastFin = false; return;
      case "+": lastFin = false; binary((y, x) => y + x); return;
      case "-": lastFin = false; binary((y, x) => y - x); return;
      case "×": lastFin = false; binary((y, x) => y * x); return;
      case "÷": lastFin = false; binary((y, x) => { if (x === 0) err(0); return y / x; }); return;
      case "yx": lastFin = false; binary((y, x) => { const r = Math.pow(y, x); if (isNaN(r)) err(0); return r; }); return;
      case "1/x": lastFin = false; unary((v) => { if (v === 0) err(0); return 1 / v; }); return;
      case "%T": lastFin = false; finish(); S.lastx = S.x; if (S.y === 0) err(0); S.x = chk(S.x / S.y * 100); lift = true; return;
      case "Δ%": lastFin = false; finish(); S.lastx = S.x; if (S.y === 0) err(0); S.x = chk((S.x - S.y) / S.y * 100); lift = true; return;
      case "%": lastFin = false; finish(); S.lastx = S.x; S.x = chk(S.y * S.x / 100); lift = true; return;
      case "Σ+": lastFin = false; stat(true); return;
      case "R/S": case "SST": S.message = "Programação não disponível"; return;
      case "ON": return;
    }
    if (FIN.includes(key)) {
      const k = finKey[key];
      if (entry || !lastFin) { finish(); S.fin[k] = S.x; lift = true; lastFin = true; return; } // armazena
      // calcula
      const v = solveTVM(k); S.fin[k] = v; S.lastx = S.x; if (lift) push(v); else S.x = v; S.x = chk(v); lift = true; lastFin = true; return;
    }
  }

  // ---------- visor ----------
  S.display = function (dec) {
    dec = dec || ",";
    const th = dec === "," ? "." : ",";
    if (S.error) return { main: S.error.toUpperCase(), neg: false };
    if (entry) {
      let m = entry.m || "0"; let [ip, fp] = m.split(".");
      ip = (ip || "0").replace(/^0+(?=\d)/, "");
      const ipF = ip.replace(/\B(?=(\d{3})+(?!\d))/g, th);
      let s = ipF + (m.includes(".") ? dec + (fp || "") : "");
      if (entry.e !== null) { const e = entry.e.replace("-", ""); s += "  " + (entry.e.startsWith("-") ? "-" : " ") + e.padStart(2, "0"); }
      return { main: (entry.neg ? "-" : "") + s, neg: entry.neg };
    }
    if (S.dateDow) return { main: S.x.toFixed(6).replace(".", dec), neg: false }; // datas aparecem completas
    return { main: fmt(S.x, dec, th), neg: S.x < 0 };
  };
  function fmt(v, dec, th) {
    if (v === 0) return (S.sci ? "0" + dec + "000000  00" : "0" + (S.fix ? dec + "0".repeat(S.fix) : (dec)));
    const a = Math.abs(v);
    const useSci = S.sci || a >= 1e10 || (a < Math.pow(10, -S.fix) * 0.5 && a !== 0);
    if (useSci) {
      let e = Math.floor(Math.log10(a)); let m = a / Math.pow(10, e);
      m = Math.round(m * 1e6) / 1e6; if (m >= 10) { m /= 10; e++; }
      const ms = m.toFixed(6).replace(".", dec);
      return (v < 0 ? "-" : "") + ms + " " + (e < 0 ? "-" : " ") + String(Math.abs(e)).padStart(2, "0");
    }
    const intDigits = Math.max(1, Math.floor(Math.log10(a)) + 1);
    const d = Math.max(0, Math.min(S.fix, 10 - intDigits));
    let s = round(a, d).toFixed(d);
    let [ip, fp] = s.split(".");
    ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, th);
    return (v < 0 ? "-" : "") + ip + (d > 0 ? dec + fp : "");
  }
}

