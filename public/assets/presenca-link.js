/* ============================================================
   Lista de presença pelo LINK da chamada (sem login).
   Só dá para: marcar presença do ministério (e desmarcar o que este aparelho marcou),
   acrescentar alguém do ministério que não está na lista (sem mudar quem já está)
   e contar os músicos por localidade. O servidor confere tudo (src/sala-presenca.js).
   Cada toque manda só aquela mudança; o que os outros fazem chega na hora.
   ============================================================ */
(function () {
  'use strict';
  const CODIGO = (location.hash || '').replace(/^#/, '').trim();
  const ICO = n => `<svg class="ic" aria-hidden="true"><use href="/assets/icons.svg#i-${n}"></use></svg>`;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const novoId = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const PART = new Set(['da', 'de', 'do', 'das', 'dos', 'e', "d'"]);
  const bonito = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase().split(' ').map((p, k) => (k && PART.has(p)) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const CARGOS = [['Ancião', 'Anciães'], ['Diácono', 'Diáconos'], ['Cooperador do Ofício Ministerial', 'Cooperadores do Ofício Ministerial'], ['Cooperador de Jovens e Menores', 'Cooperadores de Jovens e Menores'], ['Encarregado Regional', 'Encarregados Regionais'], ['Encarregado Local', 'Encarregados Locais'], ['Examinadora', 'Examinadoras']];
  const INSTRUMENTOS = ['Violino', 'Viola', 'Violoncelo', 'Flauta', 'Clarinete', 'Clarinete Alto', 'Clarinete Baixo', 'Oboé', "Oboé d'Amore", 'Corne Inglês', 'Fagote', 'Saxofone Soprano', 'Saxofone Alto', 'Saxofone Tenor', 'Saxofone Barítono', 'Saxofone Baixo', 'Trompete', 'Cornet', 'Flugelhorn', 'Trompa', 'Trombone', 'Trombonito', 'Euphonium', 'Tuba', 'Acordeon'];   // Órgão só no link das organistas
  const ordCargo = c => { const k = CARGOS.findIndex(([s]) => norm(s) === norm(c)); return k < 0 ? 50 : k; };
  const plural = c => { const x = CARGOS.find(([s]) => norm(s) === norm(c)); return x ? x[1] : (c || 'Outros'); };
  const ordInst = (a, b) => { const ia = INSTRUMENTOS.indexOf(a), ib = INSTRUMENTOS.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'pt-BR'); };
  const soma = l => Object.values(l.inst || {}).reduce((a, b) => a + (+b || 0), 0);
  const total = l => String(l.total || '').trim() !== '' && !isNaN(+l.total) ? +l.total : soma(l);
  const dataLonga = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${+m[3]} de ${MESES[+m[2] - 1]} de ${m[1]}` : ''; };
  const diaSem = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? DIAS[new Date(+m[1], +m[2] - 1, +m[3]).getDay()] : ''; };
  const app = () => document.getElementById('app');
  const toast = (m, t) => { if (window.UI && UI.toast) UI.toast(m, t || 'ok'); };

  // este aparelho (para poder desmarcar só o que ele mesmo marcou, mesmo depois de recarregar)
  const CLIENTE = (() => { try { let c = localStorage.getItem('pm_link_cliente'); if (!c) { c = novoId() + novoId(); localStorage.setItem('pm_link_cliente', c); } return c.slice(0, 40); } catch (e) { return novoId(); } })();
  const FILA_KEY = 'pm_link_fila_' + CODIGO;

  let PAUSA = false, tPausa = null;
  let S = null, ABA = 'min', BUSCA = '', LOC = '', BUSCA_L = '', ws = null, aberto = false, tent = 0, tRec = null, tPing = null, fim = false, gente = 0;
  let fila = []; try { fila = JSON.parse(localStorage.getItem(FILA_KEY) || '[]') || []; } catch (e) { fila = []; }
  try { const a = localStorage.getItem('pm_link_aba'); if (a === 'mus') ABA = a; } catch (e) {}
  const gravarFila = () => { try { localStorage.setItem(FILA_KEY, JSON.stringify(fila)); } catch (e) {} };

  /* ---------- aplica uma mudança no estado ---------- */
  const APELIDO = {};   // localidade que a sala juntou com outra de mesmo nome
  function aplicar(op) {
    if (!S) return;
    const ir = id => S.irmaos.find(i => i.id === id);
    switch (op.t) {
      case 'm':
        if (op.c !== S.chamada.id) return;
        // meu = marcado por este aparelho (pode desmarcar); corr = a sala não deixou desmarcar
        // o que vem da sala diz de quem é (meu = 0/1); o que é deste aparelho e ainda não voltou fica "meu"
        if (op.v) S.marcas[op.i] = ('meu' in op) ? (op.meu ? 'meu' : 'v') : 'meu';
        else delete S.marcas[op.i];
        return;
      case 'mc': if (op.c !== S.chamada.id) return; { const ant = S.marcas, meus = op.meus ? new Set(op.meus) : null; S.marcas = {}; (op.lista || []).forEach(i => { S.marcas[i] = (meus ? meus.has(i) : ant[i] === 'meu') ? 'meu' : 'v'; }); } return;
      case 'i': { if (!(S.modo === 'org' ? ['Examinadoras'] : ['Ministério', 'Encarregados']).includes((op.campos || {}).grupo)) { S.irmaos = S.irmaos.filter(i => i.id !== op.id); return; } let i = ir(op.id); if (!i) { i = { id: op.id }; S.irmaos.push(i); } Object.assign(i, op.campos); return; }
      case 'i-': S.irmaos = S.irmaos.filter(i => i.id !== op.id); delete S.marcas[op.id]; return;
      case 'c': Object.assign(S.chamada, op.campos || {}); return;
      case 'l': {
        if (op.c !== S.chamada.id) return;
        // a sala juntou com uma localidade de mesmo nome: some a que este aparelho tinha criado
        if (op.pedido && op.pedido !== op.id) { APELIDO[op.pedido] = op.id; S.locais = S.locais.filter(x => x.id !== op.pedido); if (CT === op.pedido) CT = op.id; }
        if (APELIDO[op.id]) op = Object.assign({}, op, { id: APELIDO[op.id] });
        let l = S.locais.find(x => x.id === op.id);
        if (!l) { if (!op.campos || !('nome' in op.campos)) return; l = { id: op.id, nome: '', total: '', inst: {}, ord: op.ord || Date.now() }; S.locais.push(l); S.locais.sort((a, b) => (a.ord || 0) - (b.ord || 0)); }
        Object.keys(op.campos || {}).forEach(k => { l[k] = String(op.campos[k] == null ? '' : op.campos[k]); });
        Object.keys(op.inst || {}).forEach(k => { const n = parseInt(op.inst[k], 10) || 0; if (n > 0) l.inst[k] = n; else delete l.inst[k]; });
        return;
      }
      case 'l+': {   // o que este aparelho lançou e ainda não voltou da sala
        if (op.c !== S.chamada.id) return;
        const lid = APELIDO[op.id] || op.id;
        let l = S.locais.find(x => x.id === lid) || S.locais.find(x => norm(x.nome) === norm(op.nome));
        if (!l) { if (op.d < 0 || !String(op.nome || '').trim()) return; l = { id: lid, nome: op.nome, total: '', inst: {}, ord: Date.now() }; S.locais.push(l); }
        const n = Math.max(0, (l.inst[op.k] || 0) + op.d); if (n) l.inst[op.k] = n; else delete l.inst[op.k]; l.total = '';
        return;
      }
      case 'lc': { if (!S.cadloc) S.cadloc = []; const x = S.cadloc.find(y => y.id === op.id); if (x) x.nome = op.nome; else S.cadloc.push({ id: op.id, nome: op.nome }); return; }
      case 'lc-': { if (S.cadloc) S.cadloc = S.cadloc.filter(y => y.id !== op.id); return; }
      case 'l-': { if (op.para) { APELIDO[op.id] = op.para; if (CT === op.id) CT = op.para; } const lid = op.para ? op.id : (APELIDO[op.id] || op.id); S.locais = S.locais.filter(x => x.id !== lid); } return;
      case 'x': if (op.c !== S.chamada.id) return; if (op.inst || op.loc) S.toca[op.i] = { inst: op.inst || '', loc: op.loc || '' }; else delete S.toca[op.i]; return;
    }
  }

  /* ---------- ligação com a sala ---------- */
  function enviar(ops) {
    const lote = { lote: novoId(), ops, off: !(ws && ws.readyState === 1 && aberto) };
    fila.push(lote); gravarFila();
    if (ws && ws.readyState === 1 && aberto) ws.send(JSON.stringify(Object.assign({ t: 'ops' }, lote)));
    mostrarVivo();
  }
  function ligar() {
    if (fim || !CODIGO || PAUSA) return;
    if (ws && ws.readyState < 2) return;
    clearTimeout(tRec);
    const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/presenca-musical/ws?link=' + encodeURIComponent(CODIGO) + '&cliente=' + encodeURIComponent(CLIENTE);
    let w; try { w = new WebSocket(url); } catch (e) { return religar(false); }
    ws = w; aberto = false;
    w.onopen = () => {
      aberto = true; tent = 0;
      w.send(JSON.stringify({ t: 'ola' }));
      fila.forEach(l => w.send(JSON.stringify(Object.assign({ t: 'ops' }, l))));
      clearInterval(tPing); tPing = setInterval(() => { if (w.readyState === 1) w.send('ping'); }, 30000);
      mostrarVivo();
    };
    w.onmessage = e => { if (e.data === 'pong') return; let m; try { m = JSON.parse(e.data); } catch (er) { return; } receber(m); };
    w.onclose = ev => {
      clearInterval(tPing);
      if (ws !== w) return;
      const abriu = aberto; ws = null; aberto = false;
      if (ev.code === 4410) return acabou();
      if (ev.code === 4409) return pausado();
      religar(abriu);
    };
    w.onerror = () => {};
  }
  async function religar(jaAbriu) {
    if (!jaAbriu) {
      // nunca abriu: o link ainda vale?
      try { const r = await fetch('/api/presenca-musical/ws?link=' + encodeURIComponent(CODIGO)); if (r.status === 410 || r.status === 404) return acabou(); if (r.status === 423) return pausado(); } catch (e) {}
    }
    mostrarVivo();
    clearTimeout(tRec); tRec = setTimeout(ligar, Math.min(30000, 1000 * Math.pow(2, tent++)));
  }
  // o responsável desligou o tempo real: não fica tentando ligar (não gasta o servidor);
  // confere a cada 5 minutos se já ligaram de novo. O que for marcado fica guardado aqui.
  function pausado() {
    const novo = !PAUSA; PAUSA = true; clearTimeout(tRec); clearInterval(tPing);
    if (!S) app().innerHTML = `<div class="fim"><h1>Tempo real desligado</h1><p>O responsável pela lista desligou o tempo real por enquanto. Esta página liga sozinha quando ele ligar de novo.</p></div>`;
    else if (novo) toast('O responsável desligou o tempo real. Pode continuar marcando: fica guardado neste celular e vai quando ligar de novo.', 'info');
    mostrarVivo();
    clearInterval(tPausa); tPausa = setInterval(conferir, 5 * 60 * 1000);
  }
  async function conferir() {
    if (!PAUSA || document.visibilityState !== 'visible') return;
    try {
      const r = await fetch('/api/presenca-musical/ws?link=' + encodeURIComponent(CODIGO));
      if (r.status === 410 || r.status === 404) return acabou();
      if (r.status === 423) return;
      PAUSA = false; clearInterval(tPausa); tent = 0;
      if (!S) app().innerHTML = '<div class="fim"><p>Carregando…</p></div>';
      ligar();
    } catch (e) {}
  }
  function acabou() {
    fim = true; clearTimeout(tRec); clearInterval(tPing);
    try { localStorage.removeItem(FILA_KEY); } catch (e) {}
    app().innerHTML = `<div class="fim"><h1>Este link não está mais ativo</h1><p>Quem está cuidando da lista desativou o link ou apagou a chamada. Peça um link novo, se for preciso.</p></div>`;
  }
  window.addEventListener('online', () => { if (!ws && !PAUSA) { tent = 0; ligar(); } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !ws) { if (PAUSA) conferir(); else { tent = 0; ligar(); } } });

  function receber(m) {
    if (m.t === 'fim') return acabou();
    if (m.t === 'pausa') return;   // a sala vai fechar a ligação (4409) logo em seguida
    if (m.t === 'gente') { gente = Math.max(0, (m.n || 1) - 1); mostrarVivo(); return; }
    if (m.t === 'tudo') {
      const primeira = !S;
      S = { modo: m.modo || '', todasLocs: m.todasLocs || [], cadloc: Array.isArray(m.cadloc) ? m.cadloc : null, chamada: m.chamada, irmaos: m.irmaos || [], marcas: m.marcas || {}, toca: m.toca || {}, antes: m.antes || {}, antesLocs: m.antesLocs || [], locais: (m.locais || []).map(l => Object.assign({ nome: '', total: '', inst: {} }, l)) };
      fila.forEach(l => l.ops.forEach(aplicar));   // o que ainda não foi confirmado continua valendo na tela
      if (primeira) montar(); else semPular(desenhar);
      return;
    }
    if (m.t === 'mudou') {
      if (m.lote) { fila = fila.filter(l => l.lote !== m.lote); gravarFila(); }
      (m.ops || []).forEach(aplicar);
      if ((m.ops || []).some(op => op.corr && op.dono)) toast('Essa presença foi marcada por outra pessoa: só ela (ou um administrador) pode tirar ou trocar o instrumento.', 'info');
      else if ((m.ops || []).some(op => op.corr && op.t === 'm')) toast('Sem internet só dá para acrescentar presença; quem já estava presente continua.', 'info');
      atualizar(m.ops || []);
      // alguém marcou ao mesmo tempo e ficou como dono: a linha volta a ficar travada aqui
      (m.ops || []).forEach(op => { if (op.t === 'm' && op.v && 'meu' in op && !op.meu) { const row = document.querySelector(`.row[data-id="${op.i}"]`), i = S.irmaos.find(x => x.id === op.i); if (row && i) { const t = document.createElement('div'); t.innerHTML = linha(i); row.replaceWith(t.firstElementChild); } } });
      mostrarVivo();
    }
  }

  /* ---------- tela ---------- */
  function semPular(fn) {
    const y = window.scrollY, a = document.activeElement;
    const sel = a && a.dataset ? (a.dataset.f ? `[data-f="${a.dataset.f}"]` : a.id ? '#' + a.id : null) : null;
    let s0 = null, s1 = null; try { s0 = a.selectionStart; s1 = a.selectionEnd; } catch (e) {}
    fn();
    if (sel) { const n = document.querySelector(sel); if (n && n !== document.activeElement) { n.focus({ preventScroll: true }); try { if (s0 != null) n.setSelectionRange(s0, s1); } catch (e) {} } }
    if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
  }
  const ministerio = () => S.irmaos.slice().sort((a, b) => ordCargo(a.cargo) - ordCargo(b.cargo) || norm(a.nome).localeCompare(norm(b.nome), 'pt-BR'));
  const presentes = () => S.irmaos.filter(i => S.marcas[i.id]).length;
  // mesma conta do relatório: músicos lançados (sem o órgão, que conta como organista)
  // + quem é do ministério, está presente e tocou um instrumento (examinadora conta como organista)
  const musicos = () => S.locais.reduce((a, l) => a + Math.max(0, total(l) - orgDe(l)), 0)
    + S.irmaos.filter(i => S.marcas[i.id] && i.grupo !== 'Examinadoras' && (S.toca[i.id] || {}).inst && norm(S.toca[i.id].inst) !== 'orgao').length;
  const nLocs = () => S.locais.filter(l => String(l.nome).trim() || total(l)).length;
  function mostrarVivo() {
    const el = document.getElementById('vivo'); if (!el) return;
    const ok = ws && ws.readyState === 1 && aberto, esp = fila.reduce((n, l) => n + l.ops.length, 0);
    el.className = 'vivo' + (ok ? '' : ' off');
    el.innerHTML = `<i></i>${PAUSA ? `tempo real desligado${esp ? ` · ${esp} esperando` : ''}` : ok ? (gente ? `ao vivo · +${gente}` : 'ao vivo') : esp ? `sem conexão · ${esp} esperando` : 'conectando…'}`;
  }
  function montar() {
    const c = S.chamada;
    if (S.modo === 'org') return montarOrg();
    app().innerHTML = `
    <header class="topo"><div class="l1"><div><small>${esc(diaSem(c.data))}</small><h1>${esc(c.ocasiao || 'Ensaio Regional')}</h1><div class="sub" id="sub"></div></div><span class="vivo off" id="vivo" aria-live="polite"><i></i>conectando…</span></div>
      <nav class="abas" role="tablist"><button type="button" role="tab" data-aba="min">${ICO('users')}Ministério <em id="nMin"></em></button><button type="button" role="tab" data-aba="mus">${ICO('music')}Músicos <em id="nMus"></em></button></nav></header>
    <main id="corpo"></main>`;
    app().querySelectorAll('[data-aba]').forEach(b => b.addEventListener('click', () => { ABA = b.dataset.aba; try { localStorage.setItem('pm_link_aba', ABA); } catch (e) {} desenhar(); window.scrollTo(0, 0); }));
    desenhar(); mostrarVivo();
  }
  function cabecalho() {
    const c = S.chamada;
    const sub = document.getElementById('sub'); if (sub) sub.textContent = [dataLonga(c.data), c.local].filter(Boolean).join(' · ');
    const h1 = document.querySelector('.topo h1'); if (h1 && S.modo !== 'org') h1.textContent = c.ocasiao || 'Ensaio Regional';
    const nm = document.getElementById('nMin'); if (nm) nm.textContent = presentes();
    const nu = document.getElementById('nMus'); if (nu) nu.textContent = musicos();
    app().querySelectorAll('[data-aba]').forEach(b => { b.classList.toggle('on', b.dataset.aba === ABA); b.setAttribute('aria-selected', b.dataset.aba === ABA); });
  }
  function desenhar() {
    if (S && S.modo === 'org') return desenharOrg();
    cabecalho();
    const el = document.getElementById('corpo'); if (!el) return;
    if (ABA === 'min') {
      el.innerHTML = `<div class="cont" id="contMin"></div>
        <div class="busca">${ICO('search')}<input id="busca" type="search" placeholder="Procurar nome ou localidade" value="${esc(BUSCA)}" autocomplete="off"></div>
        <select id="fLoc" class="floc" aria-label="Localidade">${opcoesLoc()}</select>
        <div class="lista" id="lista"></div>
        <button type="button" class="fab" id="fabNovo" aria-label="Acrescentar quem não está na lista" title="Acrescentar quem não está na lista">${ICO('plus')}</button>
        <div class="folha" id="folhaNovo" hidden><div class="folha-c" role="dialog" aria-modal="true" aria-labelledby="folhaNovoT">
        <form class="novo" id="novo"><h2 id="folhaNovoT">Não está na lista? Acrescente<button type="button" class="folha-x" id="folhaNovoX" aria-label="Fechar">${ICO('x')}</button></h2>
          <input class="s2" id="nNome" placeholder="Nome" autocomplete="off" required aria-label="Nome">
          <select class="s2" id="nCargo" aria-label="Cargo" onchange="var x=document.getElementById('nInst');if(x){x.hidden=/examinador/i.test(this.value);if(x.hidden)x.value=''}">${CARGOS.filter(([cg]) => cg !== 'Examinadora').map(([cg]) => `<option${cg === (window.__ultCargo || 'Ancião') ? ' selected' : ''}>${esc(cg)}</option>`).join('')}</select>
          <input id="nCid" placeholder="Cidade" autocomplete="off" list="dlCid" aria-label="Cidade">
          <input id="nBai" placeholder="Bairro" autocomplete="off" list="dlBai" aria-label="Bairro">
          <select class="s2" id="nInst" aria-label="Instrumento"><option value="">Não tocou (sem instrumento)</option>${INSTRUMENTOS.map(x => `<option>${esc(x)}</option>`).join('')}</select>
          <button type="submit" class="primary s2">${ICO('check')}Acrescentar presente</button></form></div></div>
        <p class="dica">Toque em <b>Marcar</b> em quem veio e, se o irmão tocou, escolha o instrumento. Quem marcou a presença de um irmão é o único que pode tirar a presença ou trocar o instrumento dele; e não dá para mudar quem já está na lista.</p>
        <datalist id="dlCid">${[...new Set(S.irmaos.map(i => i.cidade).filter(Boolean))].map(v => `<option value="${esc(v)}">`).join('')}</datalist>
        <datalist id="dlBai">${[...new Set(S.irmaos.map(i => i.bairro).filter(Boolean))].map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;
      document.getElementById('busca').addEventListener('input', e => { BUSCA = e.target.value; desenharLista(); });
      document.getElementById('fLoc').addEventListener('change', e => { LOC = e.target.value; desenharLista(); });
      document.getElementById('novo').addEventListener('submit', e => { e.preventDefault(); acrescentar(); });
      document.getElementById('fabNovo').addEventListener('click', abrirFolha);
      document.getElementById('folhaNovoX').addEventListener('click', fecharFolha);
      document.getElementById('folhaNovo').addEventListener('click', e => { if (e.target.id === 'folhaNovo') fecharFolha(); });
      desenharLista();
    } else if (MUS_MODO === 'form') {
      el.innerHTML = `<div class="cont" id="contMus"></div><div id="lf"></div><div class="dica" id="tots"></div>`;
      desenharForm(); desenharTotais();
    } else {
      el.innerHTML = `<div class="cont" id="contMus"></div>${trocaModo()}
        <div class="busca">${ICO('search')}<input id="buscaLoc" type="search" placeholder="Procurar localidade" value="${esc(BUSCA_L)}" autocomplete="off" aria-label="Procurar localidade"></div>
        <div id="locais"></div>
        <div class="dica" id="tots"></div>
        <datalist id="dlLoc">${nomesLocs().map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;
      document.getElementById('buscaLoc').addEventListener('input', e => { BUSCA_L = e.target.value; desenharLocais(); });
      desenharLocais(); desenharTotais();
    }
  }
  // instrumentos cadastrados do irmão (no sistema, aba Ministério): aparecem primeiro; "Outro instrumento…" abre a lista inteira
  const instsDe = i => String((i && i.instrumento) || '').split('/').map(x => x.trim()).filter(Boolean);
  const TODOS_INST = {};
  function opcoesCad(i, ins) {
    const l = instsDe(i).concat(ins && !instsDe(i).includes(ins) ? [ins] : []);
    return `<option value="">Não tocou</option>${l.map(x => `<option${x === ins ? ' selected' : ''}>${esc(x)}</option>`).join('')}<option value="__outro">Outro instrumento…</option>`;
  }
  function linha(i) {
    const m = S.marcas[i.id], loc = [i.cidade, i.bairro].filter(Boolean).join(' · ');
    const bt = m === 'meu' ? `<button type="button" class="bt on" data-m="${i.id}" aria-pressed="true">${ICO('check')}Presente</button>`
      : m ? `<span class="bt trav" title="Marcado por outra pessoa">${ICO('check')}Presente</span>`
      : `<button type="button" class="bt" data-m="${i.id}" aria-pressed="false">${ICO('plus')}Marcar</button>`;
    const tc = S.toca[i.id] || {}, ins = tc.inst || '';
    // presente: escolhe o instrumento, se ele tocou (o que outra pessoa já escolheu só ela muda)
    const exam = /examinador/.test(norm(i.cargo || ''));
    const toca = !m ? '' : exam ? `<span class="toca trav">conta como organista</span>` : m === 'meu'
      ? `<label class="toca">${ICO('music')}<select data-xi="${i.id}" data-f="xi:${i.id}" aria-label="Instrumento de ${esc(i.nome)}">${instsDe(i).length && !TODOS_INST[i.id] ? opcoesCad(i, ins) : `<option value="">Não tocou</option>${INSTRUMENTOS.concat(ins && !INSTRUMENTOS.includes(ins) ? [ins] : []).map(x => `<option${x === ins ? ' selected' : ''}>${esc(x)}</option>`).join('')}`}</select></label>`
      : `<span class="toca trav">${ICO('music')}${esc(ins || 'Não tocou')}</span>`;
    return `<div class="row${m ? ' v' : ''}" data-id="${i.id}"><div><b>${esc(i.nome)}</b><small>${esc(loc || i.cargo || '')}</small></div>${bt}${toca}</div>`;
  }
  const locDe = i => [i.cidade, i.bairro].map(x => String(x || '').trim()).filter(Boolean).join(' - ');
  const palavras = q => norm(q).replace(/[-–·,/]+/g, ' ').split(' ').filter(Boolean);
  function opcoesLoc() {
    const m = new Map(); S.irmaos.forEach(i => { const l = locDe(i); if (l) { const k = norm(l); m.set(k, { nome: (m.get(k) || {}).nome || l, n: ((m.get(k) || {}).n || 0) + 1 }); } });
    if (LOC && !m.has(norm(LOC))) LOC = '';
    return `<option value="">Todas as localidades</option>${[...m.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(x => `<option value="${esc(x.nome)}"${norm(x.nome) === norm(LOC) ? ' selected' : ''}>${esc(x.nome)}</option>`).join('')}`;
  }
  function desenharLista() {
    const el = document.getElementById('lista'); if (!el) return;
    const ps = palavras(BUSCA), todos = ministerio(), fl = norm(LOC);
    const lst = todos.filter(i => (!fl || norm(locDe(i)) === fl) && (!ps.length || ps.every(p => norm([i.nome, i.cidade, i.bairro, i.cargo].join(' ')).replace(/[-–·,/]+/g, ' ').includes(p))));
    let h = '', g0 = null;
    lst.forEach(i => { const g = plural(i.cargo); if (g !== g0 && S.modo !== 'org') { g0 = g; h += `<div class="gh">${esc(g)} <em>${todos.filter(x => plural(x.cargo) === g).length}</em></div>`; } h += linha(i); });
    el.innerHTML = h || `<div class="vazio">${todos.length ? 'Ninguém com essa busca. Acrescente abaixo.' : 'Ninguém na lista ainda. Acrescente abaixo quem veio.'}</div>`;
    const f = document.getElementById('fLoc'); if (f && f !== document.activeElement) f.innerHTML = opcoesLoc();
    contMin();
  }
  function contMin() {
    const el = document.getElementById('contMin'); if (S.modo === 'org') { if (el) el.textContent = S.irmaos.length ? `${presentes()} de ${S.irmaos.length} presente${presentes() === 1 ? '' : 's'}` : ''; desenharOrgResumo(); return; }
    if (el) el.innerHTML = `<span><b>${presentes()}</b>presentes</span><span><b>${S.irmaos.length}</b>na lista</span>`;
    cabecalho();
  }
  function localHTML(l) {
    const insts = Object.keys(l.inst).sort(ordInst), usados = new Set(insts), sm = soma(l);
    const dif = String(l.total).trim() !== '' && insts.length && +l.total !== sm;
    return `<div class="loc" data-l="${l.id}">
      <div class="loc-h"><div><label for="ln-${l.id}">Localidade</label><input id="ln-${l.id}" data-f="ln:${l.id}" data-ln="${l.id}" list="dlLoc" value="${esc(l.nome)}" placeholder="ex.: Peabiru - Central" autocomplete="off"></div>
        <div class="tot"><label for="lt-${l.id}">Total</label><input id="lt-${l.id}" data-f="lt:${l.id}" data-lt="${l.id}" inputmode="numeric" value="${esc(l.total)}" placeholder="${sm}"></div></div>
      <div class="insts">${insts.map(k => `<span class="inst"><span>${esc(k)}</span><button type="button" data-menos="${l.id}" data-k="${esc(k)}" aria-label="Menos ${esc(k)}">−</button><input data-f="li:${l.id}:${esc(k)}" data-li="${l.id}" data-k="${esc(k)}" inputmode="numeric" value="${l.inst[k]}" aria-label="${esc(k)}"><button type="button" data-mais="${l.id}" data-k="${esc(k)}" aria-label="Mais ${esc(k)}">+</button></span>`).join('')}
        <select data-add="${l.id}" aria-label="Acrescentar instrumento"><option value="">+ Instrumento</option>${INSTRUMENTOS.filter(x => !usados.has(x)).map(x => `<option>${esc(x)}</option>`).join('')}</select></div>
      <small class="dif" data-dif="${l.id}"${dif ? '' : ' hidden'}>A soma dos instrumentos dá ${sm}.</small></div>`;
  }
  /* ---------- Músicos: contador (escolhe a localidade; + e − em cada instrumento) ---------- */
  const COLS_BASE = INSTRUMENTOS;   // todos os instrumentos aparecem sempre
  const FAM = [['Cordas', ['Violino', 'Viola', 'Violoncelo']], ['Madeiras', ['Flauta', 'Clarinete', 'Clarinete Alto', 'Clarinete Baixo', 'Oboé', "Oboé d'Amore", 'Corne Inglês', 'Fagote', 'Saxofone Soprano', 'Saxofone Alto', 'Saxofone Tenor', 'Saxofone Barítono', 'Saxofone Baixo']], ['Metais', ['Trompete', 'Cornet', 'Flugelhorn', 'Trompa', 'Trombone', 'Trombonito', 'Euphonium', 'Tuba']], ['Órgão', ['Órgão']]];
  const famDe = k => { const f = FAM.find(([, l]) => l.includes(k)); return f ? f[0] : 'Outros'; };
  let CT = null, NOVA_LOC = ''; const EXTRA = [];
  function desenharLocais() {
    const el = document.getElementById('locais'); if (!el) return;
    if (el.querySelector('.tile-in')) return;   // digitando um número: não redesenha agora
    const alfa = (a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR', { sensitivity: 'base' });
    const ps = palavras(BUSCA_L), lst = S.locais.filter(l => !ps.length || ps.every(p => norm(l.nome).replace(/[-–·,/]+/g, ' ').includes(p))).sort(alfa);
    if (!CT || !S.locais.some(l => l.id === CT) || (ps.length && !lst.some(l => l.id === CT))) CT = (lst[0] || {}).id || null;
    const l = S.locais.find(x => x.id === CT);
    const cols = [...new Set(COLS_BASE.concat(EXTRA, l ? Object.keys(l.inst) : []))];
    const tem = new Set(S.locais.map(x => norm(x.nome))), sug = [...new Set((S.cadloc && S.cadloc.length) ? S.cadloc.map(x => x.nome) : S.antesLocs)].filter(n => !tem.has(norm(n)) && (!ps.length || ps.every(p => norm(n).replace(/[-–·,/]+/g, ' ').includes(p)))).sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
    semPular(() => { el.innerHTML = `
      ${lst.length || sug.length ? `<label class="ct-lab" for="ctSel">Localidade</label><select id="ctSel" class="floc ct-sel">
        ${CT ? '' : '<option value="" selected>Escolha a localidade…</option>'}
        ${lst.length ? `<optgroup label="Nesta lista">${lst.map(x => `<option value="${x.id}"${x.id === CT ? ' selected' : ''}>${esc(x.nome || 'Sem nome')}</option>`).join('')}</optgroup>` : ''}
        ${sug.length ? `<optgroup label="${(S.cadloc && S.cadloc.length) ? 'Outras localidades (escolha para pôr)' : 'Do último ensaio (escolha para pôr)'}">${sug.map(n => `<option value="sug:${esc(n)}">＋ ${esc(n)}</option>`).join('')}</optgroup>` : ''}
      </select>` : ''}
      <form class="ct-nova" id="ctNovaF"><input id="ctNova" list="dlLoc" placeholder="Nova localidade (ex.: Peabiru - Central)" autocomplete="off" value="${esc(NOVA_LOC || (ps.length && !lst.length ? bonito(BUSCA_L) : ''))}" aria-label="Nova localidade"><button type="submit" class="primary">${ICO('plus')}Pôr</button></form>
      ${l ? `<div class="ct-h"><b>${esc(l.nome || 'Sem nome')}</b><span>total <b>${total(l)}</b></span></div>
      ${FAM.concat([['Outros', []]]).map(([f]) => { const ks = cols.filter(k => famDe(k) === f).sort(ordInst); return ks.length ? `<div class="ct-f">${f}</div><div class="ct-g">${ks.map(k => { const v = +l.inst[k] || 0; return `<div class="tile${v ? '' : ' z'}"><span>${esc(k)}</span><b data-tn="${esc(k)}" role="button" tabindex="0" aria-label="${esc(k)}: ${v}. Toque para digitar">${v}</b><div class="tile-b"><button type="button" data-menos="${l.id}" data-k="${esc(k)}" aria-label="Menos ${esc(k)}">−</button><button type="button" data-mais="${l.id}" data-k="${esc(k)}" aria-label="Mais ${esc(k)}">+</button></div></div>`; }).join('')}</div>` : ''; }).join('')}
      `
      : `<div class="vazio">${S.locais.length ? 'Nenhuma localidade com essa busca. Escreva o nome acima e toque em Pôr.' : 'Nenhuma localidade ainda. Escreva o nome acima (ou toque numa do último ensaio).'}</div>`}`; });
  }
  function novaLocalidade(nome) {
    nome = bonito(String(nome || '').trim().replace(/\s+/g, ' ')); if (!nome) return;
    let l = S.locais.find(x => norm(x.nome) === norm(nome));
    if (!l) { l = { id: novoId(), nome, total: '', inst: {}, ord: Date.now() }; S.locais.push(l); enviar([{ t: 'l', c: S.chamada.id, id: l.id, campos: { nome, total: '' }, inst: {}, ord: l.ord }]); }
    CT = l.id; NOVA_LOC = ''; BUSCA_L = ''; const bl = document.getElementById('buscaLoc'); if (bl) bl.value = '';
    desenharLocais(); desenharTotais();
  }
  function digitarTile(b) {
    const l = S.locais.find(x => x.id === CT); if (!l) return;
    const k = b.dataset.tn, inp = document.createElement('input'); inp.inputMode = 'numeric'; inp.className = 'tile-in'; inp.value = l.inst[k] || ''; inp.setAttribute('aria-label', k);
    b.replaceWith(inp); inp.focus(); inp.select();
    const fim = () => { const n = parseInt(inp.value.replace(/\D/g, ''), 10) || 0; inp.remove(); mudarInst(l.id, k, n); desenharLocais(); };
    inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); inp.blur(); } });
    inp.addEventListener('blur', fim, { once: true });
  }
  document.addEventListener('submit', e => { if (e.target.id === 'ctNovaF') { e.preventDefault(); novaLocalidade(document.getElementById('ctNova').value); } });
  document.addEventListener('click', e => {
    if (!S) return;
    const c = e.target.closest('[data-ct]'); if (c) { CT = c.dataset.ct; desenharLocais(); return; }
    const s = e.target.closest('[data-sugloc]'); if (s) { novaLocalidade(s.dataset.sugloc); return; }
    const t = e.target.closest('b[data-tn]'); if (t) digitarTile(t);
  });
  document.addEventListener('keydown', e => { const t = e.target; if (t.dataset && t.dataset.tn && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); digitarTile(t); } });
  document.addEventListener('input', e => { if (e.target.id === 'ctNova') NOVA_LOC = e.target.value; });
  document.addEventListener('change', e => { if (e.target.id !== 'ctSel' || !e.target.value) return; const v = e.target.value; if (v.startsWith('sug:')) novaLocalidade(v.slice(4)); else { CT = v; desenharLocais(); } });
  document.addEventListener('change', e => { if (e.target.id === 'ctOutro' && e.target.value && CT) { const k = e.target.value; if (!EXTRA.includes(k)) EXTRA.push(k); mudarInst(CT, k, 1); desenharLocais(); } });

  /* ---------- Músicos: formulário rápido (escolhe a localidade, toca no instrumento e já lança) ---------- */
  const MUS_MODO = 'form';   // o contador do link foi tirado: fica só o Lançar
  const LF = { loc: '', qtd: 1, outra: false, feed: [] };
  try { LF.loc = localStorage.getItem('pm_link_lfloc_' + CODIGO) || ''; } catch (e) {}
  const FORM_INST = INSTRUMENTOS;
  const trocaModo = () => `<div class="lf-modo" role="tablist"><button type="button" data-musmodo="form" class="${MUS_MODO === 'form' ? 'on' : ''}">${ICO('plus')}Lançar</button><button type="button" data-musmodo="contador" class="${MUS_MODO === 'contador' ? 'on' : ''}">${ICO('grid')}Contador</button></div>`;
  // todas as localidades: as desta chamada e todas as já cadastradas, em ordem alfabética
  function nomesLocs() {
    // a mesma lista do sistema: só o cadastro de localidades (aba Localidades)
    const m = new Map();
    if (!(S.cadloc && S.cadloc.length)) S.locais.forEach(l => { if (String(l.nome || '').trim()) m.set(norm(l.nome), l.nome); });
    ((S.cadloc && S.cadloc.length) ? S.cadloc.map(x => x.nome) : (S.todasLocs || [])).forEach(n => { if (n && !m.has(norm(n))) m.set(norm(n), n); });
    return [...m.values()].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  }
  function selLocHTML(id) {
    const ns = nomesLocs(), atual = ns.find(n => norm(n) === norm(LF.loc)) || (LF.loc && !LF.outra ? LF.loc : '');
    return `<select id="${id}" class="floc ct-sel" aria-label="Localidade">
      <option value=""${atual || LF.outra ? '' : ' selected'}>Escolha a localidade…</option>
      ${ns.map(n => `<option value="${esc(n)}"${norm(n) === norm(atual) && !LF.outra ? ' selected' : ''}>${esc(n)}</option>`).join('')}
      ${atual && !ns.some(n => norm(n) === norm(atual)) ? `<option value="${esc(atual)}" selected>${esc(atual)}</option>` : ''}
      <option value="__outra"${LF.outra ? ' selected' : ''}>＋ Outra localidade (digitar)</option></select>
      ${LF.outra ? `<form class="ct-nova" id="lfNovaF"><input id="lfNova" placeholder="Nome da localidade (ex.: Peabiru - Central)" autocomplete="off" aria-label="Nome da nova localidade"><button type="submit" class="primary">${ICO('check')}Usar</button></form>` : ''}`;
  }
  const qtdHTML = () => `<div class="lf-qtd"><span>Quantidade</span><button type="button" data-lfq="-1" aria-label="Menos">−</button><b id="lfQ">${LF.qtd}</b><button type="button" data-lfq="1" aria-label="Mais">+</button></div>`;
  LF.sel = {};   // o que foi escolhido e ainda não foi lançado (instrumento -> quantidade)
  const selTotal = () => Object.values(LF.sel).reduce((a, n) => a + n, 0);
  function desenharForm() {
    const el = document.getElementById('lf'); if (!el) return;
    const usados = new Set(); S.locais.forEach(l => Object.keys(l.inst).forEach(k => usados.add(k)));
    const lista = [...new Set(FORM_INST.concat([...usados]))].filter(k => k !== 'Órgão');   // o órgão é só do link das organistas
    el.innerHTML = `<div class="lf">
      <label class="ct-lab lf-l2">Toque nos instrumentos (cada toque soma 1)</label>
      <div class="lf-inst">${FAM.concat([['Outros', []]]).map(([f]) => { const ks = lista.filter(k => famDe(k) === f).sort(ordInst); return ks.length ? `<div class="lf-fam">${f}</div><div class="lf-g">${ks.map(k => botaoInst(k)).join('')}</div>` : ''; }).join('')}</div>
      <div class="lf-feed" id="lfFeed"></div>
      <div class="lf-res" id="lfRes"></div>
      <div class="lf-espaco" aria-hidden="true"></div>
      <div class="lf-barra" id="lfBarra" role="region" aria-label="Localidade e lançar">${barraLocHTML('lfLoc')}<div class="lf-b-linha" id="lfBarInfo"></div></div></div>`;
    lfFeed(); lfResumo(); lfBarra();
  }
  function botaoInst(k) {
    const n = LF.sel[k] || 0;
    return `<button type="button" data-lf="${esc(k)}" class="${n ? 'sel' : ''}" aria-pressed="${n ? 'true' : 'false'}">${esc(k)}${n ? `<i class="lf-n">${n}</i><span class="lf-m" data-lfm="${esc(k)}" role="button" aria-label="Tirar 1 ${esc(k)}">−</span>` : ''}</button>`;
  }
  // barra que acompanha a página no celular: o que vai ser lançado + botão Lançar
  // a localidade fica na própria barra de baixo, junto do Lançar
  function barraLocHTML(id) {
    const h = selLocHTML(id).replace(/lfNova/g, id === 'ogLoc' ? 'ogNova' : 'lfNova');
    return `<div class="lf-b-loc">${ICO('pin')}${h}</div>`;
  }
  function lfBarra() {
    const el = document.getElementById('lfBarInfo'); if (!el) return;
    const org = S.modo === 'org', n = org ? LF.qtd : selTotal();
    const itens = org ? `${LF.qtd} organista${LF.qtd > 1 ? 's' : ''}` : Object.keys(LF.sel).sort(ordInst).map(k => `${LF.sel[k]} ${esc(k)}`).join(' · ');
    const falta = !LF.loc ? 'Escolha a localidade' : !n ? 'Toque nos instrumentos' : '';
    el.innerHTML = `<div class="lf-b-txt"><b>${falta && !(org && LF.loc) ? falta : (org ? 'Organistas' : 'Para lançar')}</b><small>${LF.loc ? itens || '—' : 'escolha acima'}</small></div>
      ${!org && n ? `<button type="button" class="lf-b-limpar" data-lflimpa>Limpar</button>` : ''}
      <button type="button" class="primary lf-b-ok" id="lfOk"${LF.loc && n ? '' : ' disabled'}>${ICO('check')}Lançar${n ? ' ' + n : ''}</button>`;    fabAcimaDaBarra();
  }
  function atualizarBotao(k) {
    document.querySelectorAll(`[data-lf="${CSS.escape(k)}"]`).forEach(b => { const t = document.createElement('div'); t.innerHTML = botaoInst(k); b.replaceWith(t.firstChild); });
    lfBarra();
  }
  function lfResumo() {
    const el = document.getElementById('lfRes'); if (!el) return;
    const l = S.locais.find(x => norm(x.nome) === norm(LF.loc));
    el.innerHTML = !LF.loc ? '' : `<div class="ct-h"><b>${esc(LF.loc)}</b><span>total <b>${l ? total(l) : 0}</b></span></div>${l && Object.keys(l.inst).length ? `<div class="tots">${Object.keys(l.inst).sort(ordInst).map(k => `<span>${esc(k)} <b>${l.inst[k]}</b></span>`).join('')}</div>` : '<div class="vazio">Nada lançado nesta localidade ainda.</div>'}`;
  }
  function lfFeed() {
    const el = document.getElementById('lfFeed') || document.getElementById('ogFeed'); if (!el) return;
    el.innerHTML = LF.feed.length ? `<h3>Lançados agora</h3>${LF.feed.slice(0, 6).map((x, n) => `<div class="${x.desfeito ? 'tirado' : ''}"><span><b>${x.itens.map(([k, d]) => `+${d} ${esc(k)}`).join(', ')}</b><small>${esc(x.nome)}</small></span>${x.desfeito ? '<em>desfeito</em>' : `<button type="button" data-lfx="${n}">desfazer</button>`}</div>`).join('')}` : '';
  }
  // manda tudo de uma vez (um lote só); devolve o que foi lançado
  function lancarVarios(nome, itens) {
    nome = String(nome || '').trim(); itens = itens.filter(([k, d]) => k && d); if (!nome || !itens.length) return false;
    const l = S.locais.find(x => norm(x.nome) === norm(nome)), id = l ? l.id : novoId();
    const ops = itens.map(([k, d]) => ({ t: 'l+', c: S.chamada.id, id, nome, k, d }));
    ops.forEach(aplicar); enviar(ops);
    return true;
  }
  function lancarAgora() {
    if (!LF.loc) return;
    const itens = S.modo === 'org' ? [['Órgão', LF.qtd]] : Object.keys(LF.sel).sort(ordInst).map(k => [k, LF.sel[k]]);
    if (!itens.length || !lancarVarios(LF.loc, itens)) return;
    LF.feed.unshift({ nome: LF.loc, itens }); LF.feed = LF.feed.slice(0, 20);
    const n = itens.reduce((a, x) => a + x[1], 0);
    LF.sel = {}; LF.qtd = 1;
    if (S.modo === 'org') { desenharOrg(); } else { desenharForm(); desenharTotais(); }
    const ok = document.getElementById('lfOk'); if (ok) flash(ok, `${ICO('check')}${n} lançado${n > 1 ? 's' : ''}!`);
  }
  // trocou de localidade com instrumentos marcados e não lançados: avisa antes
  async function trocarLoc(sel) {
    const v = sel.value, n = S.modo === 'org' ? 0 : selTotal();
    if (!n || norm(v) === norm(LF.loc)) { lfEscolherLoc(v); return; }
    const itens = Object.keys(LF.sel).sort(ordInst).map(k => `<b>${LF.sel[k]} ${esc(k)}</b>`).join(', ');
    const novo = v === '__outra' ? 'outra localidade' : `<b>${esc(v)}</b>`;
    const ok = await UI.dialog({
      title: 'Instrumentos não lançados', icon: 'alert',
      body: `<p class="ui-modal__p">Você marcou ${itens} em <b>${esc(LF.loc || 'nenhuma localidade')}</b> e ainda <b>não lançou</b>.</p><p class="ui-modal__p">Mudando para ${novo}, essas marcações são apagadas (não são lançadas).</p>`,
      actions: [{ label: 'Cancelar', value: false }, { label: 'Mudar', value: true, primary: true, icon: 'arrow-right' }]
    });
    if (ok) { const ks = Object.keys(LF.sel); LF.sel = {}; ks.forEach(atualizarBotao); lfEscolherLoc(v); }
    else { const s2 = document.getElementById(sel.id); if (s2) s2.value = nomesLocs().find(x => norm(x) === norm(LF.loc)) || LF.loc || ''; }
  }
  function lfEscolherLoc(v) {
    if (v === '__outra') { LF.outra = true; const b = document.querySelector('.lf-b-loc'); if (b) { const t = document.createElement('div'); t.innerHTML = barraLocHTML(S.modo === 'org' ? 'ogLoc' : 'lfLoc'); b.replaceWith(t.firstChild); } else if (S.modo === 'org') desenharOrg(); else desenharForm(); const i = document.getElementById('lfNova') || document.getElementById('ogNova'); if (i) i.focus(); return; }
    const eraOutra = LF.outra;
    LF.outra = false; LF.loc = v; try { localStorage.setItem('pm_link_lfloc_' + CODIGO, v); } catch (e) {}
    // só a barra e o resumo mudam (a página não pula)
    const b = document.querySelector('.lf-b-loc');
    if (b && !eraOutra) { lfBarra(); if (S.modo === 'org') desenharOrgResumo(); else lfResumo(); return; }
    if (b) { const id = S.modo === 'org' ? 'ogLoc' : 'lfLoc'; const t = document.createElement('div'); t.innerHTML = barraLocHTML(id); b.replaceWith(t.firstChild); lfBarra(); if (S.modo === 'org') desenharOrgResumo(); else lfResumo(); return; }
    if (S.modo === 'org') desenharOrg(); else desenharForm();
  }
  function flash(b, txt, depois) { if (!b) return; const o = depois || b.innerHTML; b.classList.add('ok'); b.innerHTML = txt; setTimeout(() => { b.classList.remove('ok'); b.innerHTML = o; }, 800); }
  document.addEventListener('click', e => {
    if (!S) return;
    const q = e.target.closest('[data-lfq]'); if (q) { LF.qtd = Math.max(1, Math.min(50, LF.qtd + (+q.dataset.lfq))); document.querySelectorAll('#lfQ').forEach(b => { b.textContent = LF.qtd; }); lfBarra(); return; }
    const m = e.target.closest('[data-lfm]'); if (m) { e.stopPropagation(); const k = m.dataset.lfm; if (LF.sel[k] > 1) LF.sel[k]--; else delete LF.sel[k]; atualizarBotao(k); return; }
    const b = e.target.closest('[data-lf]'); if (b) { const k = b.dataset.lf; LF.sel[k] = Math.min(99, (LF.sel[k] || 0) + 1); atualizarBotao(k); return; }
    if (e.target.closest('[data-lflimpa]')) { const ks = Object.keys(LF.sel); LF.sel = {}; ks.forEach(atualizarBotao); lfBarra(); return; }
    if (e.target.closest('#lfOk')) { lancarAgora(); return; }
    const x = e.target.closest('[data-lfx]'); if (x) { const it = LF.feed[+x.dataset.lfx]; if (it && !it.desfeito) { lancarVarios(it.nome, it.itens.map(([k, d]) => [k, -d])); it.desfeito = true; lfFeed(); if (S.modo === 'org') desenharOrgResumo(); else { lfResumo(); desenharTotais(); } } return; }
  });
  document.addEventListener('change', e => {
    if (!S) return;
    if (e.target.id === 'lfLoc' || e.target.id === 'ogLoc') { trocarLoc(e.target); return; }
  });
  document.addEventListener('submit', e => {
    if (e.target.id !== 'lfNovaF' && e.target.id !== 'ogNovaF') return; e.preventDefault();
    const v = bonito((document.getElementById('lfNova') || document.getElementById('ogNova')).value.trim()); if (!v) return;
    const ex = nomesLocs().find(n => norm(n) === norm(v)); lfEscolherLoc(ex || v);
  });

  /* ---------- link das organistas: só localidade + quantidade de organistas ---------- */
  function montarOrg() {
    const c = S.chamada;
    app().innerHTML = `
    <header class="topo og"><div class="l1"><div><small>${esc(diaSem(c.data))}</small><h1>Organistas</h1><div class="sub" id="sub"></div></div><span class="vivo off" id="vivo" aria-live="polite"><i></i>conectando…</span></div></header>
    <main id="corpo"></main>`;
    desenharOrg(); mostrarVivo();
  }
  const orgDe = l => +((l.inst || {})['Órgão']) || 0;
  function desenharOrg() {
    const el = document.getElementById('corpo'); if (!el) return;
    const sub = document.getElementById('sub'); if (sub) sub.textContent = [S.chamada.ocasiao || 'Ensaio Regional', dataLonga(S.chamada.data)].filter(Boolean).join(' · ');
    el.innerHTML = `<div class="cont" id="ogTot"></div>
      <div class="lf og-f">
        <div class="lf-p2 og-q"><label class="ct-lab">Quantas organistas?</label>${qtdHTML()}</div>
        <div class="lf-feed" id="ogFeed"></div>
      </div>
      <h2 class="sec">Organistas por localidade</h2><div class="og-lista" id="ogLista"></div>
      <h2 class="sec">Examinadoras <em class="og-n" id="contMin"></em></h2>
      <div class="lista" id="lista"></div>
      <button type="button" class="fab" id="fabExam" aria-label="Acrescentar examinadora que não está na lista" title="Acrescentar examinadora que não está na lista">${ICO('plus')}</button>
      <div class="folha" id="folhaExam" hidden><div class="folha-c" role="dialog" aria-modal="true" aria-labelledby="folhaExamT">
      <form class="novo" id="ogExam"><h2 id="folhaExamT">Examinadora não está na lista? Acrescente<button type="button" class="folha-x" id="folhaExamX" aria-label="Fechar">${ICO('x')}</button></h2>
        <input class="s2" id="eNome" placeholder="Nome" autocomplete="off" required aria-label="Nome da examinadora">
        <input id="eCid" placeholder="Cidade" autocomplete="off" aria-label="Cidade">
        <input id="eBai" placeholder="Bairro" autocomplete="off" aria-label="Bairro">
        <button type="submit" class="primary s2">${ICO('check')}Acrescentar presente</button></form></div></div>
      <p class="dica">Escolha a quantidade e, embaixo, a localidade; depois toque em <b>Lançar</b>. Errou? Toque em <b>desfazer</b> no que acabou de lançar.</p>
      <div class="lf-espaco" aria-hidden="true"></div><div class="lf-barra" id="ogBarra" role="region" aria-label="Localidade e lançar">${barraLocHTML('ogLoc')}<div class="lf-b-linha" id="lfBarInfo"></div></div>`;
    desenharOrgResumo(); lfFeed(); lfBarra(); desenharLista();
    document.getElementById('ogExam').addEventListener('submit', e => { e.preventDefault(); acrescentarExam(); });
    document.getElementById('fabExam').addEventListener('click', () => abrirFolha('folhaExam', 'eNome'));
    document.getElementById('folhaExamX').addEventListener('click', () => fecharFolha('folhaExam'));
    document.getElementById('folhaExam').addEventListener('click', e => { if (e.target.id === 'folhaExam') fecharFolha('folhaExam'); });
    fabAcimaDaBarra();
  }
  // a bolinha fica logo acima da barra de lançar (que também segue a tela)
  function fabAcimaDaBarra() { const f = document.getElementById('fabExam'), b = document.getElementById('ogBarra'); if (f && b) f.style.bottom = (b.offsetHeight + 14) + 'px'; }
  window.addEventListener('resize', fabAcimaDaBarra);
  // link das organistas: acrescentar uma examinadora que não está na lista (já presente)
  function acrescentarExam() {
    const n = document.getElementById('eNome'), nome = bonito(n.value); if (!nome) return;
    const cidade = bonito(document.getElementById('eCid').value), bairro = bonito(document.getElementById('eBai').value);
    let i = S.irmaos.find(x => norm(x.nome) === norm(nome)), ops = [];
    if (!i) { i = { id: novoId(), nome, cargo: 'Examinadora', cidade, bairro, grupo: 'Examinadoras' }; S.irmaos.push(i); ops.push({ t: 'i', id: i.id, campos: { nome, cargo: 'Examinadora', cidade, bairro } }); }
    if (!S.marcas[i.id]) { S.marcas[i.id] = 'meu'; ops.push({ t: 'm', c: S.chamada.id, i: i.id, v: 1 }); }
    if (ops.length) enviar(ops);
    ['eNome', 'eCid', 'eBai'].forEach(id => { document.getElementById(id).value = ''; });
    fecharFolha('folhaExam');
    semPular(desenharLista);
    const row = document.querySelector(`.row[data-id="${i.id}"]`); if (row) { row.classList.add('novo-r'); row.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    toast(ops.some(o => o.t === 'i') ? `${i.nome} acrescentada e marcada presente.` : `${i.nome} já estava na lista: marcada presente.`);
  }
  function desenharOrgResumo() {
    const ls = S.locais.filter(l => orgDe(l)).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR', { sensitivity: 'base' }));
    // mesma conta do relatório: organistas lançadas + examinadoras presentes
    const tot = ls.reduce((a, l) => a + orgDe(l), 0) + presentes();
    const t = document.getElementById('ogTot'); if (t) t.innerHTML = `<span><b>${tot}</b>organista${tot === 1 ? '' : 's'}</span><span><b>${ls.length}</b>localidade${ls.length === 1 ? '' : 's'}</span>`;
    const el = document.getElementById('ogLista'); if (el) el.innerHTML = ls.length ? ls.map(l => `<div class="${norm(l.nome) === norm(LF.loc) ? 'eu' : ''}"><span>${esc(l.nome)}</span><b>${orgDe(l)}</b></div>`).join('') : '<div class="vazio">Nenhuma organista lançada ainda.</div>';
  }

  /* ---------- Ministério: "Quem chegou?" ---------- */
  const QC = { q: '', ult: null, feed: [] };
  function qcDesenhar() {
    const el = document.getElementById('qcRes'); if (!el || !S) return;
    const ps = palavras(QC.q);
    if (!ps.length) { el.innerHTML = ''; return; }
    const comeca = i => palavras(i.nome).some(w => w.startsWith(ps[0])) ? 0 : 1;
    const res = S.irmaos.filter(i => ps.every(p => norm([i.nome, i.cargo, i.cidade, i.bairro].join(' ')).replace(/[-–·,/]+/g, ' ').includes(p)))
      .sort((a, b) => (S.marcas[a.id] ? 1 : 0) - (S.marcas[b.id] ? 1 : 0) || comeca(a) - comeca(b) || norm(a.nome).localeCompare(norm(b.nome), 'pt-BR')).slice(0, 6);
    el.innerHTML = res.length ? res.map(i => { const m = S.marcas[i.id]; return `<button type="button" class="qc-r${m ? ' ja' : ''}" data-qc="${i.id}"><span><b>${esc(i.nome)}</b><small>${esc([i.cargo, locDe(i)].filter(Boolean).join(' · '))}</small></span><em>${m === 'meu' ? 'presente' : m ? 'já marcado' : 'marcar'}</em></button>`; }).join('')
      : `<div class="vazio">Ninguém com “${esc(QC.q)}”. Acrescente na lista completa, abaixo.</div>`;
  }
  function qcMarcar(id) {
    const m = S.marcas[id];
    if (m && m !== 'meu') { toast('Essa presença foi marcada por outra pessoa.', 'info'); return; }
    if (!m) marcar(id);
    QC.ult = id; QC.feed = [id].concat(QC.feed.filter(x => x !== id)).slice(0, 10);
    QC.q = ''; const q = document.getElementById('qc'); if (q) q.value = '';
    qcDesenhar(); qcInstDesenhar(); qcFeed();
  }
  function qcOpcoes(id) {
    const ant = S.antes[id], uso = {};
    Object.values(S.toca).forEach(t => { if (t.inst) uso[t.inst] = (uso[t.inst] || 0) + 1; });
    return { ant, l: [...new Set([ant].concat(Object.keys(uso).sort((a, b) => uso[b] - uso[a]), ['Violino', 'Trompete', 'Trombone', 'Tuba', 'Clarinete', 'Saxofone Alto', 'Euphonium']).filter(Boolean))].slice(0, 8) };
  }
  function qcInstDesenhar() {
    const el = document.getElementById('qcInst'); if (!el || !S) return;
    const id = QC.ult, i = id && S.irmaos.find(x => x.id === id);
    if (!i || S.marcas[id] !== 'meu') { el.hidden = true; el.innerHTML = ''; return; }
    if (/examinador/.test(norm(i.cargo || ''))) { el.hidden = false; el.innerHTML = `<p>${ICO('check')}<b>${esc(i.nome)}</b> presente. Examinadora conta como organista.</p>`; return; }
    const atual = (S.toca[id] || {}).inst || '', { ant, l } = qcOpcoes(id);
    el.hidden = false;
    el.innerHTML = `<p>${ICO('check')}<b>${esc(i.nome)}</b> presente. Tocou?${ant ? `<span class="tag">último ensaio: ${esc(ant)}</span>` : ''}</p>
      <div class="chips">${[''].concat(l).map(x => `<button type="button" data-qci="${esc(x)}" class="${x === atual ? 'on' : ''}${x && x === ant ? ' ant' : ''}">${x ? esc(x) : 'Não tocou'}</button>`).join('')}
        <select data-qcs aria-label="Outro instrumento"><option value="">outro…</option>${INSTRUMENTOS.filter(x => !l.includes(x)).map(x => `<option${x === atual ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></div>`;
  }
  function qcInst(x) {
    const id = QC.ult; if (!id || S.marcas[id] !== 'meu') return;
    const ix = S.irmaos.find(y => y.id === id); if (ix && /examinador/.test(norm(ix.cargo || ''))) return;
    if (x) S.toca[id] = Object.assign({ loc: '' }, S.toca[id] || {}, { inst: x }); else if (S.toca[id]) S.toca[id].inst = '';
    enviar([{ t: 'x', c: S.chamada.id, i: id, inst: x }]);
    qcInstDesenhar(); qcFeed();
    const row = document.querySelector(`.row[data-id="${id}"]`), i = S.irmaos.find(y => y.id === id); if (row && i) { const t = document.createElement('div'); t.innerHTML = linha(i); row.replaceWith(t.firstElementChild); }
  }
  function qcFeed() {
    const el = document.getElementById('qcFeed'); if (!el || !S) return;
    const l = QC.feed.map(id => S.irmaos.find(x => x.id === id)).filter(Boolean);
    el.innerHTML = l.length ? `<h3>Marcados agora</h3>${l.map(i => { const m = S.marcas[i.id] === 'meu', t = (S.toca[i.id] || {}).inst; return `<div class="${m ? '' : 'tirado'}"><span><b>${esc(i.nome)}</b><small>${esc([i.cargo, m ? (/examinador/.test(norm(i.cargo || '')) ? 'organista' : (t || 'não tocou')) : 'tirado'].join(' · '))}</small></span>${m ? `<button type="button" data-qcx="${i.id}">desfazer</button>` : ''}</div>`; }).join('')}` : '';
  }
  document.addEventListener('click', e => {
    if (!S) return;
    const r = e.target.closest('[data-qc]'); if (r) { qcMarcar(r.dataset.qc); return; }
    const b = e.target.closest('[data-qci]'); if (b) { qcInst(b.dataset.qci); return; }
    const x = e.target.closest('[data-qcx]'); if (x) { if (S.marcas[x.dataset.qcx] === 'meu') marcar(x.dataset.qcx); if (QC.ult === x.dataset.qcx) { QC.ult = null; qcInstDesenhar(); } qcFeed(); qcDesenhar(); }
  });
  document.addEventListener('change', e => { if (e.target.matches && e.target.matches('[data-qcs]') && e.target.value) qcInst(e.target.value); });
  document.addEventListener('keydown', e => { if (e.target.id === 'qc' && e.key === 'Enter') { e.preventDefault(); const f = document.querySelector('#qcRes [data-qc]'); if (f) qcMarcar(f.dataset.qc); } });
  function desenharTotais() {
    const inst = {}; S.locais.forEach(l => Object.keys(l.inst).forEach(k => { inst[k] = (inst[k] || 0) + l.inst[k]; }));
    const c = document.getElementById('contMus'); if (c) c.innerHTML = `<span><b>${musicos()}</b>músicos</span><span><b>${nLocs()}</b>localidades</span>`;
    const t = document.getElementById('tots'); if (t) t.innerHTML = Object.keys(inst).some(k => k !== 'Órgão') ? `<div class="tots">${Object.keys(inst).filter(k => k !== 'Órgão').sort(ordInst).map(k => `<span>${esc(k)} <b>${inst[k]}</b></span>`).join('')}</div>` : '';
    cabecalho();
  }
  // mudanças que chegaram: só o necessário
  function atualizar(ops) {
    if (!S) return;
    if (ops.some(op => op.t === 'lc' || op.t === 'lc-')) { if (S.modo === 'org') { if (document.activeElement && document.activeElement.id !== 'ogNova') desenharOrg(); return; } if (MUS_MODO === 'form' && document.getElementById('lf')) desenharForm(); else if (ABA === 'mus') desenharLocais(); }
    if (S.modo === 'org') { desenharOrgResumo(); if (ops.some(op => ['m', 'mc', 'i', 'i-'].includes(op.t))) semPular(desenharLista); return; }
    if (ops.some(op => op.t === 'c')) cabecalho();
    if (ABA === 'min') {
      if (ops.some(op => op.t === 'i' || op.t === 'i-' || op.t === 'mc')) semPular(desenharLista);
      else ops.filter(op => op.t === 'm' || op.t === 'x').forEach(op => {
        const row = document.querySelector(`.row[data-id="${op.i}"]`), i = S.irmaos.find(x => x.id === op.i);
        if (row && row.contains(document.activeElement)) return;
        if (row && i) { const t = document.createElement('div'); t.innerHTML = linha(i); const n = t.firstElementChild; if (!op.meu) n.classList.add('novo-r'); row.replaceWith(n); }
      });
      contMin();
    } else if (S.modo === 'org') { desenharOrgResumo(); return; }
    else {
      if (ops.some(op => op.t === 'l' || op.t === 'l-')) { if (MUS_MODO === 'form') lfResumo(); else desenharLocais(); }
      desenharTotais();
    }
    if (ops.some(op => op.t === 'm' || op.t === 'mc' || op.t === 'i' || op.t === 'i-' || op.t === 'x')) cabecalho();
  }
  function difLocal(l) {
    const d = document.querySelector(`[data-dif="${l.id}"]`), sm = soma(l);
    if (d) { d.hidden = !(String(l.total).trim() !== '' && Object.keys(l.inst).length && +l.total !== sm); d.textContent = `A soma dos instrumentos dá ${sm}.`; }
    const t = document.querySelector(`[data-lt="${l.id}"]`); if (t) t.placeholder = sm;
  }

  /* ---------- ações ---------- */
  function marcar(id) {
    const m = S.marcas[id];
    if (m && m !== 'meu') return;   // marcado por outra pessoa: não muda
    if (m === 'meu') delete S.marcas[id]; else S.marcas[id] = 'meu';
    enviar([{ t: 'm', c: S.chamada.id, i: id, v: m ? 0 : 1 }]);
    const row = document.querySelector(`.row[data-id="${id}"]`), i = S.irmaos.find(x => x.id === id);
    if (row && i) { const t = document.createElement('div'); t.innerHTML = linha(i); row.replaceWith(t.firstElementChild); }
    contMin();
  }
  // bolinha "+" da aba Ministério: abre a folha para acrescentar quem não está na lista
  function abrirFolha(fid, campo) { const f = document.getElementById(typeof fid === 'string' ? fid : 'folhaNovo'); if (!f) return; f.hidden = false; document.body.classList.add('folha-on'); setTimeout(() => { const n = document.getElementById(typeof campo === 'string' ? campo : 'nNome'); if (n) n.focus(); }, 30); }
  function fecharFolha(fid) { const f = document.getElementById(typeof fid === 'string' ? fid : 'folhaNovo'); if (f) f.hidden = true; document.body.classList.remove('folha-on'); }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') ['folhaNovo', 'folhaExam'].forEach(id => { const f = document.getElementById(id); if (f && !f.hidden) fecharFolha(id); }); });
  function acrescentar() {
    const nome = bonito(document.getElementById('nNome').value); if (!nome) return;
    const cargo = document.getElementById('nCargo').value; window.__ultCargo = cargo;
    const cidade = bonito(document.getElementById('nCid').value), bairro = bonito(document.getElementById('nBai').value);
    let i = S.irmaos.find(x => norm(x.nome) === norm(nome)), ops = [];
    if (!i) {
      i = { id: novoId(), nome, cargo, cidade, bairro, grupo: /encarregad/i.test(cargo) ? 'Encarregados' : 'Ministério' };
      S.irmaos.push(i); ops.push({ t: 'i', id: i.id, campos: { nome, cargo, cidade, bairro } });
    }
    if (!S.marcas[i.id]) { S.marcas[i.id] = 'meu'; ops.push({ t: 'm', c: S.chamada.id, i: i.id, v: 1 }); }
    const inst = /examinador/.test(norm(i.cargo || '')) ? '' : document.getElementById('nInst').value;
    if (inst && S.marcas[i.id] === 'meu') { S.toca[i.id] = Object.assign({ loc: '' }, S.toca[i.id] || {}, { inst }); ops.push({ t: 'x', c: S.chamada.id, i: i.id, inst }); }
    if (ops.length) enviar(ops);
    ['nNome', 'nCid', 'nBai', 'nInst'].forEach(id => { document.getElementById(id).value = ''; });
    BUSCA = ''; document.getElementById('busca').value = '';
    semPular(desenharLista);
    const row = document.querySelector(`.row[data-id="${i.id}"]`); if (row) { row.classList.add('novo-r'); row.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    fecharFolha();
    toast(ops.some(o => o.t === 'i') ? `${i.nome} acrescentado e marcado presente.` : `${i.nome} já estava na lista: marcado presente.`);
  }
  function addLocal(nome) {
    // procurando e não achou: já cria com o nome procurado
    nome = palavras(nome || '').length && !S.locais.some(x => norm(x.nome) === norm(nome)) && !document.querySelector('#locais .loc') ? bonito(nome) : '';
    const l = { id: novoId(), nome, total: '', inst: {}, ord: Date.now() };
    S.locais.push(l); enviar([{ t: 'l', c: S.chamada.id, id: l.id, campos: { nome, total: '' }, inst: {}, ord: l.ord }]);
    if (!nome) { BUSCA_L = ''; const bl = document.getElementById('buscaLoc'); if (bl) bl.value = ''; }
    desenharLocais(); desenharTotais();
    const f = document.querySelector(`[data-ln="${l.id}"]`); if (f) { f.focus(); f.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }
  // + e −: manda "some 1" / "tire 1", para ninguém apagar o que outra pessoa lançou ao mesmo tempo
  function somar(l, k, d) {
    const op = { t: 'l+', c: S.chamada.id, id: l.id, nome: l.nome, k, d };
    aplicar(op); enviar([op]);
    desenharLocais(); desenharTotais();
  }
  function mudarInst(id, k, n) {
    const l = S.locais.find(x => x.id === id); if (!l) return;
    n = Math.max(0, Math.min(9999, n | 0));
    const tinha = k in l.inst;
    if (n) l.inst[k] = n; else delete l.inst[k];
    const campos = String(l.total || '').trim() !== '' ? { total: '' } : {}; if (campos.total === '') l.total = '';
    enviar([{ t: 'l', c: S.chamada.id, id, campos, inst: { [k]: n } }]);
    desenharLocais(); desenharTotais();
  }
  // digitar: junta e manda depois de uma pausa curta
  const tCampo = {};
  function digitou(chave, fn) { clearTimeout(tCampo[chave]); tCampo[chave] = setTimeout(fn, 400); }
  document.addEventListener('click', e => {
    const m = e.target.closest('[data-m]'); if (m) return marcar(m.dataset.m);
    const a = e.target.closest('[data-mais]'), b = e.target.closest('[data-menos]');
    if (a) { const l = S.locais.find(x => x.id === a.dataset.mais); if (l) somar(l, a.dataset.k, 1); }
    if (b) { const l = S.locais.find(x => x.id === b.dataset.menos); if (l && (l.inst[b.dataset.k] || 0) > 0) somar(l, b.dataset.k, -1); }
  });
  document.addEventListener('change', e => {
    const x = e.target.closest && e.target.closest('[data-xi]');
    if (x && S && x.value === '__outro') { const id = x.dataset.xi; TODOS_INST[id] = 1; const ins = (S.toca[id] || {}).inst || ''; x.innerHTML = `<option value="">Não tocou</option>${INSTRUMENTOS.concat(ins && !INSTRUMENTOS.includes(ins) ? [ins] : []).map(v => `<option${v === ins ? ' selected' : ''}>${esc(v)}</option>`).join('')}`; x.value = ins; x.focus(); try { x.showPicker && x.showPicker(); } catch (er) {} return; }
    if (x && S) { const id = x.dataset.xi; if (!S.marcas[id]) return; if (S.marcas[id] !== 'meu') return; if (x.value) S.toca[id] = Object.assign({ loc: '' }, S.toca[id] || {}, { inst: x.value }); else if (S.toca[id]) S.toca[id].inst = ''; enviar([{ t: 'x', c: S.chamada.id, i: id, inst: x.value }]); cabecalho(); return; }
    const s = e.target.closest && e.target.closest('[data-add]'); if (!s || !s.value) return;
    const id = s.dataset.add, k = s.value; s.value = '';
    const l = S.locais.find(x => x.id === id); if (!l) return;
    if (!(k in l.inst)) mudarInst(id, k, 1);
    const inp = document.querySelector(`[data-li="${id}"][data-k="${CSS.escape(k)}"]`); if (inp) { inp.focus(); inp.select(); }
  });
  document.addEventListener('input', e => {
    const el = e.target; if (!S || !el.dataset) return;
    if (el.dataset.ln) { const l = S.locais.find(x => x.id === el.dataset.ln); if (!l) return; l.nome = el.value; digitou('ln' + l.id, () => enviar([{ t: 'l', c: S.chamada.id, id: l.id, campos: { nome: l.nome }, inst: {} }])); desenharTotais(); }
    else if (el.dataset.lt) { const l = S.locais.find(x => x.id === el.dataset.lt); if (!l) return; l.total = el.value.replace(/\D/g, '').slice(0, 4); if (el.value !== l.total) el.value = l.total; digitou('lt' + l.id, () => enviar([{ t: 'l', c: S.chamada.id, id: l.id, campos: { total: l.total }, inst: {} }])); difLocal(l); desenharTotais(); }
    else if (el.dataset.li) { const l = S.locais.find(x => x.id === el.dataset.li), k = el.dataset.k; if (!l) return; const n = Math.min(9999, parseInt(el.value.replace(/\D/g, ''), 10) || 0); if (n) l.inst[k] = n; else delete l.inst[k]; digitou('li' + l.id + k, () => enviar([{ t: 'l', c: S.chamada.id, id: l.id, campos: {}, inst: { [k]: n } }])); difLocal(l); desenharTotais(); }
  });

  /* ---------- início ---------- */
  if (!CODIGO) { app().innerHTML = '<div class="fim"><h1>Link incompleto</h1><p>Abra o link inteiro que você recebeu.</p></div>'; return; }
  ligar();
})();
