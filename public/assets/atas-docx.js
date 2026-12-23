/* =====================================================================
   Atas em Word (.docx)
   Monta o MESMO documento do PDF numa moldura escondida, lê o que o navegador
   desenhou (fontes, tamanhos, alinhamento, espaços, tabelas, bordas, imagens)
   e escreve o .docx. Tudo neste aparelho: não usa servidor nem biblioteca externa.
   Cada folha do PDF vira uma seção do Word (com o mesmo cabeçalho, rodapé e margens).
   ===================================================================== */
(function () {
  'use strict';
  const TW = 15;                     // 1 px (96 dpi) = 15 twips
  const EMU = 9525;                  // 1 px = 9525 EMU
  const X = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const tw = px => Math.max(0, Math.round(px * TW));
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

  /* ---------- zip sem compressão (o .docx é um zip de XMLs) ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(arqs) {
    const enc = new TextEncoder(), partes = [], central = []; let off = 0;
    const d = new Date(), hora = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, dia = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
    for (const f of arqs) {
      const nm = enc.encode(f.nome), dados = typeof f.dados === 'string' ? enc.encode(f.dados) : f.dados, crc = crc32(dados);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(10, hora, true); h.setUint16(12, dia, true);
      h.setUint32(14, crc, true); h.setUint32(18, dados.length, true); h.setUint32(22, dados.length, true); h.setUint16(26, nm.length, true);
      partes.push(new Uint8Array(h.buffer), nm, dados);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(12, hora, true); c.setUint16(14, dia, true);
      c.setUint32(16, crc, true); c.setUint32(20, dados.length, true); c.setUint32(24, dados.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nm);
      off += 30 + nm.length + dados.length;
    }
    const tam = central.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, arqs.length, true); e.setUint16(10, arqs.length, true); e.setUint32(12, tam, true); e.setUint32(16, off, true);
    return new Blob([...partes, ...central, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  /* ---------- leitura de estilos ---------- */
  let W = window, CS = null;
  const cs = (el, ps) => (ps ? W.getComputedStyle(el, ps) : (CS.get(el) || (CS.set(el, W.getComputedStyle(el)), CS.get(el))));
  const cor = v => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(v || ''); if (!m || (m[4] !== undefined && +m[4] < .05)) return null; return [m[1], m[2], m[3]].map(n => Math.round(+n).toString(16).padStart(2, '0')).join('').toUpperCase(); };
  const fonte = f => /^\W*(times|tinos|liberation serif|georgia|fraunces|serif)/i.test(String(f)) ? 'Times New Roman' : /^\W*verdana/i.test(String(f)) ? 'Verdana' : 'Arial';
  const visivel = el => { const c = cs(el); return c.display !== 'none' && c.visibility !== 'hidden'; };
  const solto = el => /absolute|fixed/.test(cs(el).position);
  const INLINE = /^(inline|inline-block|inline-flex|inline-grid|contents)$/;
  const ehInline = el => INLINE.test(cs(el).display) && !(el.tagName === 'TABLE');
  // zoom acumulado (o roteiro encolhe para caber em 1 folha)
  const ZC = new Map();
  function zoomDe(el) {
    if (!el || el.nodeType !== 1) return 1;
    if (ZC.has(el)) return ZC.get(el);
    const z = (parseFloat(cs(el).zoom) || 1) * zoomDe(el.parentElement); ZC.set(el, z); return z;
  }
  // em alguns navegadores o tamanho da letra já vem com o zoom aplicado: mede uma vez
  let ZOOM_NA_FONTE = false;
  function bordas(c) {
    const o = {};
    [['top', 'Top'], ['left', 'Left'], ['bottom', 'Bottom'], ['right', 'Right']].forEach(([l, L]) => {
      const w = parseFloat(c['border' + L + 'Width']), st = c['border' + L + 'Style'];
      if (w > 0 && st !== 'none' && st !== 'hidden') o[l] = { sz: Math.max(2, Math.min(96, Math.round(w * .75 * 8))), cor: cor(c['border' + L + 'Color']) || '000000', val: st === 'dashed' ? 'dashed' : st === 'dotted' ? 'dotted' : st === 'double' ? 'double' : 'single' };
      if (o[l] && o[l].val === 'double') { o[l].sz = Math.max(4, Math.round(o[l].sz / 3)); o[l].esp = Math.min(31, Math.round((parseFloat(c['padding' + L]) || 0) * .75)); }   // no Word a medida é de cada fio
    });
    return o;
  }
  const bordaXML = (tag, b, lados, esp) => { const s = lados.filter(l => b[l]).map(l => `<w:${l} w:val="${b[l].val}" w:sz="${b[l].sz}" w:space="${b[l].esp || esp || 0}" w:color="${b[l].cor}"/>`).join(''); return s ? `<${tag}>${s}</${tag}>` : ''; };
  const caixa = el => { const r = el.getBoundingClientRect(), c = cs(el), p = k => parseFloat(c[k]) || 0;
    return { r, t: r.top + p('borderTopWidth') + p('paddingTop'), b: r.bottom - p('borderBottomWidth') - p('paddingBottom'), l: r.left + p('borderLeftWidth') + p('paddingLeft'), d: r.right - p('borderRightWidth') - p('paddingRight'), pad: { top: p('paddingTop'), bottom: p('paddingBottom'), left: p('paddingLeft'), right: p('paddingRight') } }; };

  /* ---------- texto (runs) ---------- */
  function rp(c, el) {
    let px = parseFloat(c.fontSize) || 16; if (!ZOOM_NA_FONTE) px *= zoomDe(el);
    return { f: fonte(c.fontFamily), sz: Math.max(2, Math.round(px * .75 * 2)), b: (parseInt(c.fontWeight) || 400) >= 600, i: c.fontStyle === 'italic', u: /underline/.test(c.textDecorationLine || c.textDecoration), s: /line-through/.test(c.textDecorationLine || ''), cor: cor(c.color), va: c.verticalAlign === 'super' ? 'superscript' : c.verticalAlign === 'sub' ? 'subscript' : '' };
  }
  const pseudo = (el, ps) => { const v = cs(el, ps).content; if (!v || v === 'none' || v === 'normal') return ''; const m = /^"(.*)"$/s.exec(v); return m ? m[1].replace(/\\([0-9a-f]{1,6}) ?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, '$1') : ''; };
  function textoDe(no, runs) {
    if (no.nodeType === 3) {
      const p = no.parentElement, c = cs(p); let s = no.data;
      if (!/pre/.test(c.whiteSpace)) s = s.replace(/[\t\n\r ]+/g, ' ');
      if (c.textTransform === 'uppercase') s = s.toUpperCase();
      if (s) runs.push({ tx: s, rp: rp(c, p) });
      return;
    }
    if (no.nodeType !== 1 || !visivel(no) || solto(no)) return;
    const el = no, tg = el.tagName;
    if (el.dataset.campo) { runs.push({ campo: el.dataset.campo, rp: rp(cs(el), el) }); return; }   // número da página
    if (tg === 'BR') { runs.push({ br: 1 }); return; }
    if (tg === 'IMG') { const r = el.getBoundingClientRect(); runs.push({ img: el.currentSrc || el.src, cx: Math.round(r.width * EMU), cy: Math.round(r.height * EMU) }); return; }
    if (tg === 'SCRIPT' || tg === 'STYLE') return;
    if (el.classList.contains('inut')) { runs.push({ tab: 1, rp: rp(cs(el), el) }); return; }   // traços até o fim da linha
    const c = cs(el), antes = pseudo(el, '::before'), depois = pseudo(el, '::after');
    if (antes) runs.push({ tx: c.textTransform === 'uppercase' ? antes.toUpperCase() : antes, rp: rp(c, el) });
    el.childNodes.forEach(n => textoDe(n, runs));
    if (depois) runs.push({ tx: depois, rp: rp(c, el) });
  }
  function limparEspacos(runs) {
    // como no HTML: espaço só um, nada no começo da linha nem antes de quebra
    let ant = true;
    runs.forEach(r => { if (r.tx == null) { ant = !!r.br; return; } if (ant) r.tx = r.tx.replace(/^ +/, ''); r.tx = r.tx.replace(/ {2,}/g, ' '); if (r.tx) ant = / $/.test(r.tx); });
    for (let i = runs.length - 1; i >= 0; i--) { const r = runs[i]; if (r.tx == null) { if (r.br || r.tab) continue; break; } r.tx = r.tx.replace(/ +$/, ''); if (r.tx) break; }
    runs.forEach((r, i) => { if (r.br && i > 0 && runs[i - 1].tx) runs[i - 1].tx = runs[i - 1].tx.replace(/ +$/, ''); });
    return runs.filter(r => r.tx == null || r.tx !== '');
  }

  /* ---------- montagem dos blocos (parágrafos e tabelas) ---------- */
  const ALIN = { left: 'left', start: 'left', center: 'center', right: 'right', end: 'right', justify: 'both', '-webkit-center': 'center' };
  function evitarQuebra(el) { for (let e = el; e && e.nodeType === 1 && !e.classList.contains('folha'); e = e.parentElement) if (e.tagName === 'TR') return false; else if (/avoid/.test(cs(e).breakInside || '')) return true; return false; }
  function paragrafo(dono, nos, ctx, geo) {
    const c = cs(dono);
    let runs = []; nos.forEach(n => textoDe(n, runs)); runs = limparEspacos(runs);
    const temAlgo = runs.some(r => (r.tx && r.tx.trim()) || r.br || r.img || r.tab);
    const b = geo.bordas || {};
    if (!temAlgo && !Object.keys(b).length) return null;
    const z = ZOOM_NA_FONTE ? 1 : zoomDe(dono);
    const lh = parseFloat(c.lineHeight) * z, maiorLetra = Math.max(0, ...runs.filter(r => r.rp).map(r => r.rp.sz / 2 / .75));
    // marcador de lista (•, 1., a)…)
    if (c.display === 'list-item' && c.listStyleType && c.listStyleType !== 'none' && temAlgo) {
      const irmaos = [...dono.parentElement.children].filter(e => cs(e).display === 'list-item'), i = irmaos.indexOf(dono);
      const mk = { disc: '•', circle: '◦', square: '▪', decimal: (i + 1) + '.', 'lower-alpha': String.fromCharCode(97 + i) + ')', 'upper-alpha': String.fromCharCode(65 + i) + ')', 'lower-roman': ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'][i] + ')' }[c.listStyleType] || '•';
      runs.unshift({ tx: mk + '\u00a0\u00a0', rp: rp(c, dono) });
    }
    const p = {
      t: 'p', runs, al: ALIN[c.textAlign] || 'left',
      antes: Math.max(0, geo.top - ctx.ultimo), esq: Math.max(0, geo.l - ctx.l), dir: Math.max(0, ctx.d - geo.d),
      exataLinha: lh > 0 ? Math.max(lh, maiorLetra * 1.12) : 0, recuo: parseFloat(c.textIndent) || 0,
      bordas: b, fundo: geo.fundo || null, junto: evitarQuebra(dono) || /avoid/.test(c.breakAfter || ''),
      rpVazio: rp(c, dono)
    };
    // recuos: o Word mede a letra um pouco diferente; só mantém o recuo que muda o lugar do texto
    const soBorda = !temAlgo;
    if (soBorda) {}
    else if (p.al === 'center') { const m = Math.min(p.esq, p.dir); p.esq -= m; p.dir -= m; }
    else if (p.al === 'right') p.esq = 0;
    else if (p.al === 'left' && !runs.some(r => r.tab)) p.dir = 0;
    if (runs.some(r => r.tab)) p.tabDir = Math.max(0, ctx.d - ctx.l - p.esq - p.dir);
    if (!temAlgo) { p.exata = Math.max(1, geo.bottom - geo.top); p.runs = []; }
    ctx.ultimo = Math.max(ctx.ultimo, geo.bottom);
    return p;
  }
  function geoNos(nos) {
    const rg = W.document.createRange(); rg.setStartBefore(nos[0]); rg.setEndAfter(nos[nos.length - 1]);
    const rs = [...rg.getClientRects()].filter(r => r.width || r.height);
    if (!rs.length) { const r = rg.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }
    return { top: Math.min(...rs.map(r => r.top)), bottom: Math.max(...rs.map(r => r.bottom)) };
  }
  function espacador(ctx, top) {
    const g = top - ctx.ultimo; ctx.ultimo = Math.max(ctx.ultimo, top);
    return g > 1.5 ? { t: 'p', runs: [], antes: 0, esq: 0, dir: 0, exata: g, bordas: {}, rpVazio: { f: 'Arial', sz: 2 } } : null;
  }
  // conteúdo de um contêiner: blocos em ordem; textos soltos viram parágrafos
  function conteudo(dono, ctx, nos) {
    const out = []; let pend = [];
    const fecha = () => {
      if (pend.length && pend.some(n => n.nodeType === 1 || /\S/.test(n.data))) {
        const g = geoNos(pend), p = paragrafo(dono, pend, ctx, { top: g.top, bottom: g.bottom, l: ctx.l, d: ctx.d });
        if (p) out.push(p);
      }
      pend = [];
    };
    (nos || [...dono.childNodes]).forEach(n => {
      if (n.nodeType === 3) { pend.push(n); return; }
      if (n.nodeType !== 1 || !visivel(n) || solto(n) || /^(SCRIPT|STYLE)$/.test(n.tagName)) return;
      if (ehInline(n)) { pend.push(n); return; }
      fecha(); out.push(...bloco(n, ctx));
    });
    fecha();
    return out;
  }
  function filhosVisiveis(el) { return [...el.children].filter(e => visivel(e) && !solto(e) && !/^(SCRIPT|STYLE)$/.test(e.tagName)); }
  function temBlocos(el) { return filhosVisiveis(el).some(e => !ehInline(e)); }
  function bloco(el, ctx) {
    const c = cs(el), tg = el.tagName;
    if (tg === 'TABLE' && el.classList.contains('pg')) {   // moldura de página: o cabeçalho vai para o cabeçalho do Word
      const td = el.tBodies[0] && el.tBodies[0].rows[0] && el.tBodies[0].rows[0].cells[0];
      if (!td) return [];
      ctx.ultimo = Math.max(ctx.ultimo, caixa(td).t);
      return conteudo(td, ctx);
    }
    if (tg === 'TABLE' || c.display === 'table') return tabela(el, ctx);
    if (tg === 'IMG') { const r = el.getBoundingClientRect(), p = paragrafo(el, [el], ctx, { top: r.top, bottom: r.bottom, l: r.left, d: r.right }); return p ? [p] : []; }
    const cols = parseInt(c.columnCount);
    if (cols > 1 && filhosVisiveis(el).length > 1) return colunas(el, ctx);
    if (/flex|grid/.test(c.display)) { const lin = linhas(el); if (lin) return layout(el, lin, ctx); }
    const b = bordas(c), fundo = cor(c.backgroundColor);
    if (temBlocos(el)) {
      if (Object.keys(b).length >= 3 || fundo) return moldura(el, ctx);
      return conteudo(el, ctx);
    }
    const k = caixa(el);
    const p = paragrafo(el, [...el.childNodes], ctx, { top: k.r.top, bottom: k.r.bottom, l: Object.keys(b).length ? k.r.left : k.l, d: Object.keys(b).length ? k.r.right : k.d, bordas: b, fundo });
    return p ? [p] : [];
  }
  // flex e grid lado a lado: tabela sem bordas, com as colunas onde o navegador pôs cada item
  function linhas(el) {
    const its = filhosVisiveis(el); if (its.length < 2) return null;
    const g = [];
    its.map(e => ({ e, r: e.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left).forEach(x => {
      const l = g.find(l => Math.abs(l.top - x.r.top) < 3 || (x.r.top < l.bottom - 2 && x.r.bottom > l.top + 2 && cs(el).flexDirection !== 'column'));
      if (l) { l.its.push(x); l.bottom = Math.max(l.bottom, x.r.bottom); } else g.push({ top: x.r.top, bottom: x.r.bottom, its: [x] });
    });
    if (g.every(l => l.its.length === 1)) return null;
    g.forEach(l => l.its.sort((a, b) => a.r.left - b.r.left));
    return g;
  }
  function grade(bordasX) { const xs = []; bordasX.sort((a, b) => a - b).forEach(x => { if (!xs.length || x - xs[xs.length - 1] > 1.5) xs.push(x); }); return xs; }
  const achaX = (xs, v) => { let m = 0; xs.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(xs[m] - v)) m = i; }); return m; };
  function layout(el, lin, ctx) {
    const k = caixa(el), out = [];
    const xs = grade([k.l, k.d, ...lin.flatMap(l => l.its.flatMap(x => [x.r.left, x.r.right]))]);
    const s = espacador(ctx, k.r.top); if (s) out.push(s);
    const va = { 'flex-end': 'bottom', end: 'bottom', center: 'center' }[cs(el).alignItems] || 'top';
    const rows = lin.map(l => {
      const cel = []; let col = 0;
      l.its.forEach((x, j) => {
        const a = Math.max(col, achaX(xs, x.r.left)), prox = l.its[j + 1];
        let z = prox ? achaX(xs, prox.r.left) : xs.length - 1;
        if (cs(x.e).textAlign === 'right' || cs(x.e).textAlign === 'end' || cs(x.e).textAlign === 'center') z = Math.max(achaX(xs, x.r.right), a + 1);
        z = Math.max(z, a + 1);
        if (a > col) cel.push({ span: a - col, w: xs[a] - xs[col], vazia: 1 });
        cel.push(celula(x.e, xs[a], xs[z], va, z - a, l.top, true)); col = z;
      });
      if (col < xs.length - 1) cel.push({ span: xs.length - 1 - col, w: xs[xs.length - 1] - xs[col], vazia: 1 });
      return { h: 0, cel };
    });
    out.push({ t: 'tbl', ind: Math.max(0, xs[0] - ctx.l), grid: xs.slice(1).map((x, i) => x - xs[i]), rows, bordas: bordas(cs(el)), junto: evitarQuebra(el) });
    ctx.ultimo = Math.max(ctx.ultimo, k.r.bottom);
    return out;
  }
  // célula a partir de um elemento: o elemento é a "página" do que tem dentro
  function celula(e, l, d, va, span, top, semBorda) {
    const c = cs(e), k = caixa(e);
    const sub = { l: k.l, d: k.d, ultimo: k.t };
    let blocos;
    if (ehInline(e) || !temBlocos(e)) { const g = { top: k.r.top, bottom: k.r.bottom, l: k.l, d: k.d }; if (!semBorda) { g.top = k.t; g.bottom = k.b; } const p = paragrafo(e, e.tagName === 'IMG' ? [e] : [...e.childNodes], sub, Object.assign(g, semBorda ? { bordas: bordas(c) } : {})); blocos = p ? [p] : []; }
    else blocos = conteudo(e, sub);
    return { span, w: d - l, va: { middle: 'center', bottom: 'bottom' }[c.verticalAlign] || va, blocos, bordas: semBorda ? {} : bordas(c), fundo: cor(c.backgroundColor), mar: semBorda ? null : k.pad };
  }
  function moldura(el, ctx) {
    const out = [], r = el.getBoundingClientRect(), s = espacador(ctx, r.top); if (s) out.push(s);
    const cel = celula(el, r.left, r.right, { center: 'center' }[cs(el).justifyContent] || 'top', 1, r.top, false);
    if (r.height > 300) cel.blocos.forEach(b => { if (b.t === 'p' && b.antes > 30) b.antes *= .85; });
    out.push({ t: 'tbl', ind: Math.max(0, r.left - ctx.l), grid: [r.width], rows: [{ h: r.height, cel: [cel] }], bordas: {}, junto: evitarQuebra(el) });
    ctx.ultimo = Math.max(ctx.ultimo, r.bottom);
    return out;
  }
  function colunas(el, ctx) {
    const k = caixa(el), its = filhosVisiveis(el).map(e => ({ e, r: e.getBoundingClientRect() }));
    const xs = grade(its.map(x => x.r.left)), grupos = xs.map(() => []);
    its.forEach(x => grupos[achaX(xs, x.r.left)].push(x.e));
    const lim = xs.map((x, i) => [i ? x : k.l, xs[i + 1] || k.d]);
    const out = [], s = espacador(ctx, k.r.top); if (s) out.push(s);
    const cel = grupos.map((g, i) => { const sub = { l: lim[i][0], d: Math.min(lim[i][1], Math.max(...g.map(e => e.getBoundingClientRect().right))), ultimo: k.t }; return { span: 1, w: lim[i][1] - lim[i][0], va: 'top', blocos: conteudo(el, sub, g), bordas: {} }; });
    out.push({ t: 'tbl', ind: Math.max(0, k.l - ctx.l), grid: lim.map(([a, b]) => b - a), rows: [{ h: 0, cel }], bordas: {}, junto: evitarQuebra(el) });
    ctx.ultimo = Math.max(ctx.ultimo, k.r.bottom);
    return out;
  }
  function tabela(tb, ctx) {
    const c = cs(tb), out = [], R = tb.getBoundingClientRect();
    const s = espacador(ctx, R.top); if (s) out.push(s);
    const linhasT = [...tb.rows].filter(r => visivel(r) && visivel(r.parentElement));
    const celsDe = r => [...r.cells].filter(visivel);
    const xs = grade(linhasT.flatMap(r => celsDe(r).flatMap(td => { const q = td.getBoundingClientRect(); return [q.left, q.right]; })));
    if (xs.length < 2) return out;
    const sep = c.borderCollapse === 'separate' ? (parseFloat(c.borderSpacing) || 0) : 0;
    const sob = [];   // células que descem por mais de uma linha (rowspan)
    const rows = linhasT.map((tr, iTr) => {
      const q = tr.getBoundingClientRect(), cel = []; let col = 0;
      const vao = (de, ate) => { while (de < ate) {
        const m = sob.find(x => x.ate >= iTr && x.a <= de && x.z > de), z = m ? Math.min(m.z, ate) : Math.min(ate, ...sob.filter(x => x.ate >= iTr && x.a > de).map(x => x.a));
        cel.push({ span: z - de, w: xs[z] - xs[de], vazia: 1, ...(m ? { vm: 'continue', bordas: m.b } : {}) }); de = z; } };
      celsDe(tr).forEach(td => {
        const r = td.getBoundingClientRect(), a = achaX(xs, r.left), z = Math.max(achaX(xs, r.right), a + 1);
        vao(col, a);
        const c = celula(td, xs[a], xs[z], 'top', z - a, r.top, false); if (td.rowSpan > 1) { c.vm = 'restart'; sob.push({ a, z, ate: iTr + td.rowSpan - 1, b: c.bordas }); }
        cel.push(c); col = z;
      });
      vao(col, xs.length - 1);
      // altura fixa só onde há célula em branco (assinatura, lista de presença); no resto, o texto manda
      const vazia = cel.some(x => x.vazia || !(x.blocos || []).some(b => b.t === 'tbl' || (b.runs || []).some(r => (r.tx && r.tx.trim()) || r.img)));
      return { h: vazia ? q.height : 0, cel, cab: tr.parentElement.tagName === 'THEAD', inteira: /avoid/.test(cs(tr).breakInside || '') };
    });
    const semBordas = rows.every(r => r.cel.every(x => !x.bordas || !Object.keys(x.bordas).length));
    if (semBordas && ctx.d > xs[xs.length - 1] + 2) { const extra = ctx.d - xs[xs.length - 1]; xs.push(ctx.d); xs.splice(xs.length - 2, 1); rows.forEach(r => { const u = r.cel[r.cel.length - 1]; if (u) u.w += extra; }); }
    out.push({ t: 'tbl', ind: Math.max(0, xs[0] - ctx.l), grid: xs.slice(1).map((x, i) => x - xs[i]), rows, bordas: {}, esp: sep, junto: evitarQuebra(tb) });
    ctx.ultimo = Math.max(ctx.ultimo, R.bottom);
    return out;
  }

  /* ---------- XML ---------- */
  let MID = null, IDIMG = 1;
  class Parte {
    constructor(nome) { this.nome = nome; this.rels = []; }
    img(src) { const m = MID.get(src); if (!m) return null; let r = this.rels.find(x => x.alvo === 'media/' + m.nome); if (!r) { r = { id: 'rIdI' + (this.rels.length + 1), tipo: 'image', alvo: 'media/' + m.nome }; this.rels.push(r); } return r.id; }
  }
  function rPrXML(p) {
    if (!p) return '';
    return `<w:rPr><w:rFonts w:ascii="${p.f}" w:hAnsi="${p.f}" w:cs="${p.f}"/>${p.b ? '<w:b/><w:bCs/>' : ''}${p.i ? '<w:i/><w:iCs/>' : ''}${p.s ? '<w:strike/>' : ''}${p.cor && p.cor !== '000000' ? `<w:color w:val="${p.cor}"/>` : ''}<w:sz w:val="${p.sz}"/><w:szCs w:val="${p.sz}"/>${p.u ? '<w:u w:val="single"/>' : ''}${p.va ? `<w:vertAlign w:val="${p.va}"/>` : ''}</w:rPr>`;
  }
  function runXML(r, parte) {
    if (r.br) return '<w:r><w:br/></w:r>';
    if (r.campo) return `<w:fldSimple w:instr=" ${r.campo} "><w:r>${rPrXML(r.rp)}<w:t>1</w:t></w:r></w:fldSimple>`;
    if (r.tab) return `<w:r>${rPrXML(r.rp)}<w:tab/></w:r>`;
    if (r.img) {
      const id = parte.img(r.img); if (!id) return ''; const n = IDIMG++;
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${r.cx}" cy="${r.cy}"/><wp:docPr id="${n}" name="Imagem ${n}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="imagem${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${r.cx}" cy="${r.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    }
    return `<w:r>${rPrXML(r.rp)}<w:t xml:space="preserve">${X(r.tx)}</w:t></w:r>`;
  }
  function pXML(p, parte, sect) {
    const ppr = [];
    if (p.junto) ppr.push('<w:keepNext/><w:keepLines/>');
    const bd = bordaXML('w:pBdr', p.bordas || {}, ['top', 'left', 'bottom', 'right'], 1); if (bd) ppr.push(bd);
    if (p.fundo) ppr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${p.fundo}"/>`);
    if (p.tabDir) ppr.push(`<w:tabs><w:tab w:val="right" w:leader="hyphen" w:pos="${tw(p.tabDir)}"/></w:tabs>`);
    ppr.push(p.exata ? `<w:spacing w:before="${tw(p.antes)}" w:after="0" w:line="${Math.max(20, tw(p.exata))}" w:lineRule="exact"/>` : p.exataLinha && !(p.runs || []).some(r => r.img) ? `<w:spacing w:before="${tw(p.antes)}" w:after="0" w:line="${tw(p.exataLinha)}" w:lineRule="exact"/>` : `<w:spacing w:before="${tw(p.antes)}" w:after="0" w:line="240" w:lineRule="auto"/>`);
    if (p.esq || p.dir || p.recuo) ppr.push(`<w:ind w:left="${tw(p.esq)}" w:right="${tw(p.dir)}"${p.recuo > 0 ? ` w:firstLine="${tw(p.recuo)}"` : p.recuo < 0 ? ` w:hanging="${tw(-p.recuo)}"` : ''}/>`);
    if (p.al && p.al !== 'left') ppr.push(`<w:jc w:val="${p.al}"/>`);
    ppr.push(rPrXML(p.rpVazio));
    if (sect) ppr.push(sect);
    return `<w:p><w:pPr>${ppr.join('')}</w:pPr>${(p.runs || []).map(r => runXML(r, parte)).join('')}</w:p>`;
  }
  function tblXML(t, parte) {
    const tot = t.grid.reduce((s, x) => s + x, 0);
    const tb = bordaXML('w:tblBorders', t.bordas || {}, ['top', 'left', 'bottom', 'right']);
    let x = `<w:tbl><w:tblPr><w:tblW w:w="${tw(tot)}" w:type="dxa"/>${t.esp ? `<w:tblCellSpacing w:w="${tw(t.esp / 2)}" w:type="dxa"/>` : ''}<w:tblInd w:w="${tw(t.ind)}" w:type="dxa"/>${tb}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="0000"/></w:tblPr><w:tblGrid>${t.grid.map(g => `<w:gridCol w:w="${tw(g)}"/>`).join('')}</w:tblGrid>`;
    t.rows.forEach(r => {
      const trp = [];
      if (r.h > 1) trp.push(`<w:trHeight w:val="${tw(r.h)}" w:hRule="atLeast"/>`);
      if (r.cab) trp.push('<w:tblHeader/>');
      if (r.inteira || t.junto) trp.push('<w:cantSplit/>');
      x += `<w:tr>${trp.length ? `<w:trPr>${trp.join('')}</w:trPr>` : ''}`;
      r.cel.forEach(c => {
        const tcp = [`<w:tcW w:w="${tw(c.w)}" w:type="dxa"/>`];
        if (c.span > 1) tcp.push(`<w:gridSpan w:val="${c.span}"/>`);
        if (c.vm) tcp.push(c.vm === 'restart' ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>');
        const cb = bordaXML('w:tcBorders', c.bordas || {}, ['top', 'left', 'bottom', 'right']); if (cb) tcp.push(cb);
        if (c.fundo) tcp.push(`<w:shd w:val="clear" w:color="auto" w:fill="${c.fundo}"/>`);
        if (c.mar) tcp.push(`<w:tcMar><w:top w:w="${tw(c.mar.top)}" w:type="dxa"/><w:left w:w="${tw(c.mar.left)}" w:type="dxa"/><w:bottom w:w="${tw(c.mar.bottom)}" w:type="dxa"/><w:right w:w="${tw(c.mar.right)}" w:type="dxa"/></w:tcMar>`);
        if (c.va && c.va !== 'top') tcp.push(`<w:vAlign w:val="${c.va}"/>`);
        const corpo = (c.blocos || []).map(b => (t.junto && b.t === 'p' ? (b.junto = true, b) : b)).map(b => bXML(b, parte)).join('');
        // a célula precisa terminar num parágrafo
        const fim = !c.blocos || !c.blocos.length || c.blocos[c.blocos.length - 1].t !== 'p' ? '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>' : '';
        x += `<w:tc><w:tcPr>${tcp.join('')}</w:tcPr>${corpo}${fim}</w:tc>`;
      });
      x += '</w:tr>';
    });
    return x + '</w:tbl>';
  }
  const bXML = (b, parte, sect) => b.t === 'tbl' ? tblXML(b, parte) : pXML(b, parte, sect);

  /* ---------- folhas → seções ---------- */
  const PG_W = 11906, PG_H = 16838;      // A4 em twips
  function secao(folha, partes) {
    CS = new Map();
    const fr = folha.getBoundingClientRect(), fc = cs(folha), pad = k => parseFloat(fc[k]) || 0;
    const ctx = { l: fr.left + pad('paddingLeft'), d: fr.right - pad('paddingRight'), ultimo: fr.top + pad('paddingTop') };
    let topo = pad('paddingTop'), cab = null, rod = null, rodDist = 0;
    const pg = [...folha.children].find(e => e.tagName === 'TABLE' && e.classList.contains('pg'));
    if (pg && pg.tHead && visivel(pg.tHead)) {
      const th = pg.tHead, hr = th.getBoundingClientRect(), td = th.rows[0] && th.rows[0].cells[0];
      if (td) { const sub = { l: ctx.l, d: ctx.d, ultimo: hr.top }; cab = conteudo(td, sub); topo = hr.bottom - fr.top; }
    }
    const rt = [...folha.children].find(e => e.classList.contains('rod-tela') && visivel(e));
    if (rt) { const r = rt.getBoundingClientRect(); rod = conteudo(rt, { l: ctx.l, d: ctx.d, ultimo: r.top }); rodDist = fr.bottom - r.bottom; }
    const blocos = conteudo(folha, ctx);
    return {
      blocos, cab, rod,
      mar: { top: tw(topo), bottom: tw(Math.max(pad('paddingBottom'), rod ? fr.bottom - rt.getBoundingClientRect().top + 4 : 0)), left: tw(pad('paddingLeft')), right: tw(pad('paddingRight')), header: tw(pad('paddingTop')), footer: tw(rodDist) }
    };
  }

  /* ---------- gerar ---------- */
  async function gerarDocx(html, nomeArq) {
    const fr = document.createElement('iframe');
    fr.setAttribute('aria-hidden', 'true');
    fr.style.cssText = 'position:fixed;left:-12000px;top:0;width:900px;height:1200px;border:0;visibility:hidden';
    document.body.appendChild(fr);
    try {
      await new Promise(ok => { fr.onload = ok; fr.srcdoc = html.replace('</head>', '<style>.pv-bar{display:none!important}body{padding:0!important}</style></head>'); });
      W = fr.contentWindow; const D = W.document;
      try { await Promise.race([D.fonts.ready, new Promise(r => setTimeout(r, 4000))]); } catch (e) {}
      await Promise.all([...D.images].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
      try { W.dispatchEvent(new W.Event('beforeprint')); } catch (e) {}
      await new Promise(r => setTimeout(r, 120));
      // o tamanho da letra já vem com o zoom? (muda conforme a versão do navegador)
      CS = new Map(); ZC.clear();
      const zt = [...D.querySelectorAll('*')].find(e => (parseFloat(W.getComputedStyle(e).zoom) || 1) !== 1);
      if (zt) { const t = D.createElement('span'); t.textContent = 'x'; t.style.cssText = 'font-size:20px;line-height:1'; zt.appendChild(t); const k = zoomDe(zt); ZOOM_NA_FONTE = Math.abs(parseFloat(W.getComputedStyle(t).fontSize) - 20 * k) < .5 && k !== 1; t.remove(); CS = new Map(); }
      // imagens
      MID = new Map(); IDIMG = 1; let ni = 0;
      for (const im of D.images) {
        const src = im.currentSrc || im.src; if (MID.has(src)) continue;
        try { const r = await fetch(src); const b = new Uint8Array(await r.arrayBuffer()); const ext = /jpe?g/i.test(r.headers.get('content-type') || src) ? 'jpeg' : 'png'; MID.set(src, { nome: `imagem${++ni}.${ext}`, dados: b }); } catch (e) {}
      }
      const folhas = [...D.querySelectorAll('section.folha')].filter(visivel);
      const doc = new Parte('document.xml'), hdrs = [], ftrs = [];
      const vazio = (tipo) => { const lista = tipo === 'h' ? hdrs : ftrs; if (!lista.vazio) { const p = new Parte(tipo === 'h' ? `header${hdrs.length + 1}.xml` : `footer${ftrs.length + 1}.xml`); p.xml = '<w:p/>'; lista.push(p); lista.vazio = p; } return lista.vazio; };
      let corpo = '';
      folhas.forEach((f, i) => {
        ZC.clear();
        const s = secao(f, null);
        let h, ft;
        if (s.cab && s.cab.length) { h = new Parte(`header${hdrs.length + 1}.xml`); h.xml = s.cab.map(b => bXML(b, h)).join(''); hdrs.push(h); } else h = vazio('h');
        if (s.rod && s.rod.length) { ft = new Parte(`footer${ftrs.length + 1}.xml`); ft.xml = s.rod.map(b => bXML(b, ft)).join(''); ftrs.push(ft); } else ft = vazio('f');
        const idH = 'rIdH' + (hdrs.indexOf(h) + 1), idF = 'rIdF' + (ftrs.indexOf(ft) + 1);
        const m = s.mar;
        const sect = `<w:sectPr><w:headerReference w:type="default" r:id="${idH}"/><w:footerReference w:type="default" r:id="${idF}"/><w:type w:val="nextPage"/><w:pgSz w:w="${PG_W}" w:h="${PG_H}"/><w:pgMar w:top="${m.top}" w:right="${m.right}" w:bottom="${m.bottom}" w:left="${m.left}" w:header="${m.header}" w:footer="${m.footer}" w:gutter="0"/></w:sectPr>`;
        corpo += s.blocos.map(b => bXML(b, doc)).join('');
        // fim da seção num parágrafo mínimo (não empurra nada para outra página)
        const fimP = `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr>${i < folhas.length - 1 ? sect : ''}</w:pPr></w:p>`;
        corpo += fimP + (i === folhas.length - 1 ? sect : '');
      });
      const rel = (id, tipo, alvo) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${tipo}" Target="${alvo}"/>`;
      const rels = p => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${p.rels.map(r => rel(r.id, r.tipo, r.alvo)).join('')}${p === doc ? rel('rIdS', 'styles', 'styles.xml') + rel('rIdT', 'settings', 'settings.xml') + hdrs.map((h, i) => rel('rIdH' + (i + 1), 'header', h.nome)).join('') + ftrs.map((f, i) => rel('rIdF' + (i + 1), 'footer', f.nome)).join('') : ''}</Relationships>`;
      const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
      const arqs = [
        { nome: '[Content_Types].xml', dados: `${cab}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>${hdrs.map(h => `<Override PartName="/word/${h.nome}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>`).join('')}${ftrs.map(f => `<Override PartName="/word/${f.nome}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
        { nome: '_rels/.rels', dados: `${cab}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
        { nome: 'docProps/core.xml', dados: `${cab}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${X(nomeArq.replace(/\.docx$/, ''))}</dc:title><dc:creator>Atas</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</dcterms:created></cp:coreProperties>` },
        { nome: 'word/document.xml', dados: `${cab}<w:document ${NS}><w:body>${corpo}</w:body></w:document>` },
        { nome: 'word/_rels/document.xml.rels', dados: rels(doc) },
        { nome: 'word/styles.xml', dados: `${cab}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>` },
        { nome: 'word/settings.xml', dados: `${cab}<w:settings ${NS}><w:defaultTabStop w:val="708"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>` }
      ];
      [...hdrs, ...ftrs].forEach(p => {
        const tag = p.nome.startsWith('header') ? 'hdr' : 'ftr';
        arqs.push({ nome: 'word/' + p.nome, dados: `${cab}<w:${tag} ${NS}>${p.xml || '<w:p/>'}</w:${tag}>` });
        if (p.rels.length) arqs.push({ nome: `word/_rels/${p.nome}.rels`, dados: rels(p) });
      });
      MID.forEach(m => arqs.push({ nome: 'word/media/' + m.nome, dados: m.dados }));
      return zip(arqs);
    } finally {
      fr.remove(); W = window; CS = null; ZC.clear();
    }
  }
  window.gerarDocxDeHTML = gerarDocx;
})();
