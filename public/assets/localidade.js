/* ============================================================
   Listas das outras localidades (Cianorte, Ubiratã, Pitanga,
   Goioerê e Ivaiporã): a tela de edição, igual para todas.
   Cada página guarda os próprios dados e monta a própria folha
   (buildDocumentHTML); aqui fica só a edição. Os dados salvos,
   os backups e o que sai impresso continuam no mesmo formato.
     Localidade.montar({ nova, nomeNovo, campos(sec), ... })
   ============================================================ */
(function () {
  'use strict';
  var ic = function (n) { return '<svg class="ic" aria-hidden="true"><use href="/assets/icons.svg#i-' + n + '"></use></svg>'; };
  var esc = function (s) { return UI.esc(s == null ? '' : s); };
  var MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var SEM = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  var $ = function (id) { return document.getElementById(id); };
  var cfg = {}, atual = null, abertas = new WeakSet(), arrastada = null, tempo = 0, previaDireta = null;

  function data(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m && +m[1] > 1900 ? new Date(+m[1], m[2] - 1, +m[3]) : null; }
  function dias(iso) {
    var d = data(iso);
    return '<span class="v-dia' + (d && !d.getDay() ? ' dom' : '') + '">' + (d ? d.getDate() : '–') + '<small>' + (d ? MES[d.getMonth()] : 'data') + '</small></span>';
  }
  function secoes() { return STATE.sections || (STATE.sections = []); }
  function linhas(sec) { return sec.entries || (sec.entries = []); }
  function plural(n, a, b) { return n + ' ' + (n === 1 ? a : b); }

  /* guarda na hora; a folha ao lado é redesenhada logo depois, sem segurar a digitação */
  function guardar() {
    try { (window.saveData || window.saveState)(); } catch (e) {}
    if (window.marcarSalvo) marcarSalvo();
  }
  function previa() { clearTimeout(tempo); tempo = setTimeout(function () { previaDireta(); }, 160); }
  function mudou() { guardar(); previa(); resumo(); }
  function crescer(t) { t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }

  /* ---------- linha fechada: tudo escrito, sem cortar ---------- */
  function resumoLinha(sec, ent) {
    var campos = cfg.campos(sec), c = {}, i;
    for (i = 0; i < campos.length; i++) c[campos[i].k] = campos[i];
    var temData = c.data && c.data.t === 'date', dt = temData ? data(ent.data) : null, hora = String(ent.hora || '').trim();
    var textos = campos.filter(function (f) { return !(f.k === 'data' && temData) && f.k !== 'hora'; });
    var pr = textos[0], resto = textos.slice(1).filter(function (f) { return String(ent[f.k] || '').trim(); });
    var h = temData ? dias(ent.data) : '';
    if (temData) h += '<span class="lr-h"><b>' + esc(hora) + '</b><small>' + (dt ? SEM[dt.getDay()] : '') + '</small></span>';
    var linha2 = temData ? '<small class="lr-hm">' + esc([dt ? SEM[dt.getDay()] : '', hora].filter(Boolean).join(', ')) + '</small>' : '';
    var p = pr ? String(ent[pr.k] || '').trim() : '';
    h += '<span class="lr-t"><span>' + (p ? '<b class="lr-p">' + esc(p).replace(/\n/g, '<br>') + '</b>' : '<b class="lr-p falta">Falta ' + esc((pr && pr.f) || 'preencher') + '</b>') + linha2 + '</span>' +
      resto.map(function (f) { return '<span class="lr-v"><small>' + esc(f.l.replace(/ \(.*/, '')) + '</small>' + esc(ent[f.k]).replace(/\n/g, '<br>') + '</span>'; }).join('') + '</span>';
    return h + ic('chevron-right');
  }

  function campo(sec, ent, f, el) {
    var d = document.createElement('div'); d.className = 'lc-c'; d.style.setProperty('--s', f.s || 6);
    var id = 'lc' + (campo.n = (campo.n || 0) + 1);
    var inp = document.createElement(f.t === 'area' ? 'textarea' : 'input');
    if (f.t !== 'area') inp.type = f.t || 'text'; else inp.rows = 2;
    inp.id = id; inp.value = ent[f.k] || ''; if (f.ph) inp.placeholder = f.ph; if (f.mask) inp.inputMode = 'numeric';
    d.innerHTML = '<label for="' + id + '">' + esc(f.l) + '</label>'; d.appendChild(inp);
    inp.addEventListener('input', function () {
      if (f.mask) { var v = inp.value.replace(/\D/g, '').slice(0, 4); inp.value = v.length > 2 ? v.slice(0, 2) + ':' + v.slice(2) : v; }
      ent[f.k] = inp.value; if (f.t === 'area') crescer(inp); el.pintar(); mudou();
    });
    /* a ordem por data vale na hora na folha; na tela a linha só muda de lugar quando é fechada */
    if (f.t === 'date' || f.k === 'hora') inp.addEventListener('change', function () { sortStateDates(); mudou(); });
    if (f.cap) inp.addEventListener('blur', function () { var v = cfg.capitalizar(inp.value); if (v !== inp.value) { inp.value = v; ent[f.k] = v; el.pintar(); mudou(); } });
    return d;
  }
  function botao(icone, texto, cls, fn, titulo) {
    var b = document.createElement('button'); b.type = 'button'; if (cls) b.className = cls; b.innerHTML = (icone ? ic(icone) : '') + (texto ? '<span>' + esc(texto) + '</span>' : '');
    if (titulo) { b.title = titulo; b.setAttribute('aria-label', titulo); } b.onclick = fn; return b;
  }

  function linha(sec, ent) {
    var el = document.createElement('div'); el.className = 'lcl';
    var res = document.createElement('div'); res.className = 'lin-res'; res.setAttribute('role', 'button'); res.tabIndex = 0;
    el.pintar = function () { res.innerHTML = resumoLinha(sec, ent); };
    el.abrir = function (foco) {
      abertas.add(ent); el.classList.add('aberta'); res.setAttribute('aria-expanded', 'true');
      if (!el.corpo) {
        var c = el.corpo = document.createElement('div'); c.className = 'lcl-c';
        cfg.campos(sec).forEach(function (f) { c.appendChild(campo(sec, ent, f, el)); });
        var a = document.createElement('div'); a.className = 'lcl-a';
        a.appendChild(botao('check', 'Pronto', 'primary', function () { el.fechar(true); }));
        a.appendChild(botao('copy', 'Duplicar', '', function () { duplicar(sec, ent); }));
        if (destinos(sec).length) a.appendChild(botao('move', 'Mover', '', function () { mover(sec, ent); }));
        a.appendChild(botao('trash', 'Excluir', 'danger', function () { excluirLinha(sec, ent); }));
        c.appendChild(a); el.appendChild(c);
        Array.prototype.forEach.call(c.querySelectorAll('textarea'), crescer);
      }
      if (foco) { var i = el.corpo.querySelector('input,textarea'); if (i) i.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    };
    el.fechar = function () { abertas.delete(ent); sortStateDates(); desenhar(); previa(); piscar(ent); };
    res.onclick = function () { if (el.classList.contains('aberta')) el.fechar(); else el.abrir(); };
    res.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); res.onclick(); } };
    el.pintar(); el.appendChild(res); el.ent = ent; res.setAttribute('aria-expanded', 'false');
    if (abertas.has(ent)) el.abrir();
    return el;
  }
  function achar(ent) { return Array.prototype.filter.call(document.querySelectorAll('.lcl'), function (e) { return e.ent === ent; })[0]; }
  function piscar(ent) { var e = achar(ent); if (!e) return; e.classList.add('realce'); e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); setTimeout(function () { e.classList.remove('realce'); }, 1800); }

  /* ---------- ações das linhas ---------- */
  function vazia(sec) { var o = {}; if (cfg.id) o.id = cfg.id(); cfg.campos(sec).forEach(function (f) { o[f.k] = ''; }); return o; }
  function novaLinha(sec) {
    linhas(sec).forEach(function (e) { abertas.delete(e); });
    var o = vazia(sec); sec.entries.push(o); abertas.add(o); desenhar(); mudou();
    var e = achar(o); if (e) e.abrir(true);
  }
  function duplicar(sec, ent) {
    var o = Object.assign({}, ent); if (cfg.id) o.id = cfg.id();
    sec.entries.splice(sec.entries.indexOf(ent) + 1, 0, o); abertas.delete(ent); abertas.add(o); desenhar(); mudou();
    var e = achar(o); if (e) e.abrir(true); UI.toast('Linha duplicada. Mude o que for diferente.', 'ok');
  }
  function excluirLinha(sec, ent) {
    var i = sec.entries.indexOf(ent); sec.entries.splice(i, 1); desenhar(); mudou();
    UI.toast('Linha excluída.', { type: 'info', action: { label: 'Desfazer', icon: 'undo', fn: function () { sec.entries.splice(i, 0, ent); abertas.delete(ent); atual = sec; desenhar(); mudou(); piscar(ent); } } });
  }
  function chave(sec) { return (cfg.campos(sec) || []).map(function (f) { return f.k; }).join(); }
  function destinos(sec) { var k = chave(sec); return secoes().filter(function (s) { return s !== sec && chave(s) === k; }); }
  function escolher(titulo, itens) {
    return new Promise(function (ok) {
      var c = document.createElement('div'); c.className = 'lc-esc'; var feito = null;
      UI.dialog({ title: titulo, body: c, actions: [{ label: 'Cancelar', value: null }], onOpen: function (cx, fechar) {
        itens.forEach(function (it, i) {
          var b = document.createElement('button'); b.type = 'button'; b.innerHTML = '<b>' + esc(it[0]) + '</b>' + (it[1] ? '<small>' + esc(it[1]) + '</small>' : '');
          b.onclick = function () { feito = i; fechar(true); }; c.appendChild(b);
        });
      } }).then(function () { ok(feito); });
    });
  }
  function mover(sec, ent) {
    var ds = destinos(sec);
    escolher('Mover para qual tabela?', ds.map(function (s) { return [s.title, plural(linhas(s).length, 'linha', 'linhas')]; })).then(function (i) {
      if (i == null) return;
      sec.entries.splice(sec.entries.indexOf(ent), 1); linhas(ds[i]).push(ent); abertas.delete(ent); sortStateDates(); atual = ds[i]; desenhar(); mudou(); piscar(ent);
    });
  }

  /* ---------- tabelas ---------- */
  function abrirSec(sec) { linhas0(); atual = sec; desenhar(); }
  function linhas0() { secoes().forEach(function (s) { (s.entries || []).forEach(function (e) { abertas.delete(e); }); }); }
  function criar(tipo) {
    var s = cfg.nova(tipo); secoes().push(s); linhas0(); atual = s; desenhar(); mudou();
    var t = document.querySelector('.lcs-t'); if (t) { t.focus(); t.select(); }
  }
  function novaTabela() {
    aba('tab');
    var tipos = cfg.tipos || [];
    if (tipos.length < 2) { criar(tipos[0] && tipos[0][0]); return; }
    escolher(cfg.nomeNovo || 'Nova tabela', tipos.map(function (t) { return [t[1], t[2]]; })).then(function (i) { if (i != null) criar(tipos[i][0]); });
  }
  function levar(sec, para) {
    var s = secoes(), de = s.indexOf(sec); if (para < 0 || para >= s.length || de === para) return;
    s.splice(de, 1); s.splice(para, 0, sec); desenhar(); mudou();
  }
  function excluirSec(sec) {
    var n = (sec.entries || []).length;
    UI.confirm('Excluir “' + (sec.title || 'tabela') + '”?', n ? 'As ' + n + ' linhas dela saem da lista.' : 'Ela sai da lista.', { danger: true, ok: 'Excluir' }).then(function (ok) {
      if (!ok) return; var s = secoes(), i = s.indexOf(sec); s.splice(i, 1); atual = s[Math.min(i, s.length - 1)] || null; desenhar(); mudou();
    });
  }

  function navegacao() {
    var nav = $('lcNav'), s = secoes(); nav.replaceChildren(); nav.hidden = !s.length;
    s.forEach(function (sec, i) {
      var b = botao('', '', sec === atual ? 'on' : '', function () { abrirSec(sec); });
      b.innerHTML = '<span>' + esc(sec.title || 'Sem nome') + '</span>' + (sec.entries ? '<em>' + sec.entries.length + '</em>' : ''); b.setAttribute('aria-pressed', sec === atual);
      b.draggable = true;
      b.ondragstart = function (e) { arrastada = sec; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', sec.title || ''); };
      b.ondragover = function (e) { if (arrastada) { e.preventDefault(); b.classList.add('sobre'); } };
      b.ondragleave = function () { b.classList.remove('sobre'); };
      b.ondrop = function (e) { e.preventDefault(); if (arrastada) levar(arrastada, i); arrastada = null; };
      b.ondragend = function () { arrastada = null; b.classList.remove('sobre'); };
      nav.appendChild(b);
    });
    var on = nav.querySelector('.on'); if (on && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = on.offsetLeft - 40;
  }
  function desenhar() {
    var host = $('sectionsContainer'), s = secoes();
    if (!atual || s.indexOf(atual) < 0) atual = s[0] || null;
    navegacao(); host.replaceChildren(); resumo();
    if (!atual) return;
    var sec = atual, i = s.indexOf(sec), el = document.createElement('section'); el.className = 'section open lcs';
    var cab = document.createElement('div'); cab.className = 'lcs-h';
    var t = document.createElement('input'); t.type = 'text'; t.className = 'lcs-t'; t.value = sec.title || ''; t.placeholder = 'Nome da tabela'; t.setAttribute('aria-label', 'Nome da tabela');
    t.oninput = function () { sec.title = t.value; navegacao(); mudou(); };
    cab.appendChild(t);
    var ac = document.createElement('div'); ac.className = 'lcs-a';
    if (cfg.larguras) {
      var seg = document.createElement('span'); seg.className = 'lc-seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Largura na folha');
      [['full', 'Largura toda'], ['half', 'Meia folha']].forEach(function (o) {
        var b = botao('', o[1], (sec.width || 'full') === o[0] ? 'on' : '', function () { sec.width = o[0]; desenhar(); mudou(); }); b.setAttribute('aria-pressed', (sec.width || 'full') === o[0]); seg.appendChild(b);
      });
      ac.appendChild(seg);
    }
    if (s.length > 1) {
      var ant = botao('chevron-left', '', 'so', function () { levar(sec, i - 1); }, 'Passar esta tabela para antes'); ant.disabled = !i;
      var dep = botao('chevron-right', '', 'so', function () { levar(sec, i + 1); }, 'Passar esta tabela para depois'); dep.disabled = i === s.length - 1;
      ac.appendChild(ant); ac.appendChild(dep);
    }
    ac.appendChild(botao('trash', '', 'so danger', function () { excluirSec(sec); }, 'Excluir esta tabela'));
    cab.appendChild(ac); el.appendChild(cab);
    var corpo = document.createElement('div'); corpo.className = 'lcs-c';
    var campos = cfg.campos(sec);
    if (!campos) {
      var ta = document.createElement('textarea'); ta.className = 'lcs-x'; ta.value = sec.texto || ''; ta.placeholder = 'Escreva o texto que vai sair na folha'; ta.setAttribute('aria-label', 'Texto');
      ta.oninput = function () { sec.texto = ta.value; crescer(ta); mudou(); };
      if (cfg.capitalizar) ta.onblur = function () { var v = cfg.capitalizar(ta.value); if (v !== ta.value) { ta.value = sec.texto = v; mudou(); } };
      corpo.appendChild(ta); setTimeout(function () { crescer(ta); }, 0);
    } else {
      var mes = null, porMes = campos[0] && campos.some(function (f) { return f.k === 'data' && f.t === 'date'; });
      if (!linhas(sec).length) { var v = document.createElement('p'); v.className = 'lc-nada'; v.textContent = 'Nenhuma linha ainda.'; corpo.appendChild(v); }
      linhas(sec).forEach(function (ent) {
        if (porMes) {
          var d = data(ent.data), k = d ? d.getFullYear() * 12 + d.getMonth() : -1;
          if (k !== mes) { mes = k; var m = document.createElement('div'); m.className = 'lin-mes'; m.textContent = d ? d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(' de ', ' ').replace(/^./, function (c) { return c.toUpperCase(); }) : 'Sem data'; corpo.appendChild(m); }
        }
        corpo.appendChild(linha(sec, ent));
      });
      corpo.appendChild(botao('plus', 'Acrescentar linha', 'lc-mais', function () { novaLinha(sec); }));
    }
    el.appendChild(corpo); host.appendChild(el);
    Array.prototype.forEach.call(host.querySelectorAll('.aberta textarea'), crescer);
  }
  function resumo() {
    var s = secoes(), n = s.reduce(function (a, x) { return a + (x.entries || []).length; }, 0), m = STATE.meta || {}, p = m.periodo || m.data || '', d = data(p);
    $('resPer').textContent = d ? d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }) : (p || 'Escolher a data');
    $('resTab').textContent = s.length ? plural(s.length, 'tabela', 'tabelas') + ', ' + plural(n, 'linha', 'linhas') : '';
    var em = $('lcNav').querySelector('.on em'); if (em && atual && atual.entries) em.textContent = atual.entries.length;
  }

  function verPrevia(on) {
    $('previewHost').classList.toggle('mobile-open', on); document.body.classList.toggle('mobile-preview-active', on);
    if (on) { previaDireta(); setTimeout(scalePreview, 30); }
  }
  function limpar() {
    UI.confirm('Limpar a lista inteira?', 'Todas as tabelas e linhas saem da tela. Se quiser guardar antes, use Arquivo › Baixar backup.', { danger: true, ok: 'Limpar tudo' }).then(function (ok) {
      if (!ok) return; atual = null; resetAll(); UI.toast('Lista limpa.', 'ok');
    });
  }

  function montar(o) {
    cfg = o; o.campos = o.campos || function () { return []; };
    var nome = window.updatePreview ? 'updatePreview' : 'renderPreview';
    previaDireta = window[nome]; window[nome] = previa;
    window.renderSections = function () { sortStateDates(); desenhar(); };
    if (window.renderAddButtons) window.renderAddButtons = function () {};
    var imprimir = window.gerarPDF; window.gerarPDF = function () { sortStateDates(); imprimir(); };
    // digitação do cabeçalho (algumas telas não guardavam o rodapé)
    Array.prototype.forEach.call(document.querySelectorAll('[data-meta]'), function (i) {
      i.addEventListener('input', function () { STATE.meta[i.dataset.meta] = i.value; mudou(); });
      if (i.dataset.cap && o.capitalizar) i.addEventListener('blur', function () { i.value = o.capitalizar(i.value); STATE.meta[i.dataset.meta] = i.value; mudou(); });
    });
    window.alert = function (t) { UI.toast(t, 'error'); };
    AppBar.montar([
      { ic: 'grid', rot: 'Tabelas', fn: function () { verPrevia(false); aba('tab'); window.scrollTo({ top: 0, behavior: 'smooth' }); }, ativo: function () { return !document.body.classList.contains('mobile-preview-active'); } },
      { ic: 'eye', rot: 'Prévia', fn: function () { verPrevia(true); }, ativo: function () { return document.body.classList.contains('mobile-preview-active'); } },
      { ic: 'file', rot: 'Arquivo', menu: '#menuArq .menu-box' },
      { ic: 'print', rot: 'Gerar PDF', fn: function () { gerarPDF(); }, destaque: true }
    ]);
  }
  window.Localidade = { montar: montar, novaTabela: novaTabela, limpar: limpar, verPrevia: verPrevia };
})();
