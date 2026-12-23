/* ============================================================
   Tela inicial: a semana em arquinhos, com as reuniões das listas
   Regional e Campo Mourão e do Calendário Anual. Só lê o que está
   salvo NESTE aparelho (não chama o servidor).
   ============================================================ */
(function () {
  'use strict';
  var MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var SEM = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
  var S3 = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  var TIPO = { batismo: 'Batismo', reuniao_mocidade: 'Reunião para Mocidade', culto_mocidade: 'Culto para Mocidade', culto_ensinamento_pais_filhos: 'Culto de Aconselhamento para Pais e Filhos',
    culto_jovens: 'Culto para Jovens', culto_ensinamento: 'Culto de Ensinamento', ensaio_regional: 'Ensaio Regional', ensaio_geral_categoria: 'Ensaio Geral por Categoria', santa_ceia: 'Santa Ceia',
    santa_ceia_extra: 'Santa Ceia Extra', obreiros: 'Novos Obreiros', reuniaopiedade: 'Reunião de Ensinamento da Piedade', reuniaodiversa: 'Reunião', reuniaodiversa_cozinha: 'Cozinha Central',
    evangelizacao: 'Reunião de Evangelização', assembleia_ordinaria: 'Assembleia Geral Ordinária', assembleia_extraordinaria: 'Assembleia Geral Extraordinária', coleta_reforco_caixa: 'Coleta para Reforço de Caixa',
    abertura_casa_oracao: 'Abertura de Casa de Oração', reabertura_casa_oracao: 'Reabertura de Casa de Oração', culto_busca_dons: 'Culto com Busca de Dons' };
  var esc = UI.esc, ic = Visual.ic, p2 = function (n) { return ('0' + n).slice(-2); };
  var iso = function (d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  var deIso = function (s) { return new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), 12); };
  var mais = function (d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; };
  var ler = function (k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  var limpo = function (t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); };
  function hora(h) {
    h = limpo(h); var m = h.match(/^(\d{1,2})\s*(?:[:.hH]\s*(\d{2})?\s*(?:min)?)?$/);
    if (!m || +m[1] > 23) return { t: h, n: h ? 1500 : 1600 };
    return { t: p2(m[1]) + ':' + (m[2] || '00'), n: +m[1] * 60 + +(m[2] || 0) };
  }
  // palavras que importam, para saber se é a mesma reunião nos dois lugares
  var SIGLA = { ago: 'assembleia geral ordinaria', age: 'assembleia geral extraordinaria', rla: 'reuniao local administrativa', rlm: 'reuniao local ministerial' };
  function palavras(t) {
    return limpo(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\b(ago|age|rla|rlm)\b/g, function (w) { return SIGLA[w]; }).split(/[^a-z0-9]+/)
      .filter(function (w) { return w && !/^(de|da|do|das|dos|e|para|p|com|em|a|o)$/.test(w); }).map(function (w) { return w.length > 3 ? w.replace(/oes$/, 'ao').replace(/s$/, '') : w; })
      .filter(function (w, i, a) { return a.indexOf(w) === i; });
  }
  function contem(a, b) {   // todas as palavras do menor estão no maior
    var x = palavras(a), y = palavras(b); if (x.length > y.length) { var z = x; x = y; y = z; }
    return x.length > 0 && x.every(function (w) { return y.indexOf(w) >= 0; });
  }
  function nomeIgual(a, b) {   // "Reunião" sozinho não diz qual é: aí só vale se for idêntico
    var x = palavras(a), y = palavras(b), m = x.length < y.length ? x : y;
    return contem(a, b) && (x.length === y.length || m.some(function (w) { return !/^(reuniao|culto|ensaio|local|regional|geral)$/.test(w); }));
  }
  function localIgual(a, b) {   // "Campo Mourão" sozinho é a Central
    if (!a || !b || contem(a, b)) return true;
    var so = function (t) { return palavras(t).every(function (w) { return /^(campo|mourao|pr)$/.test(w); }); }, cen = function (t) { return palavras(t).indexOf('central') >= 0; };
    return (so(a) && cen(b)) || (so(b) && cen(a));
  }
  function mesma(a, b) {
    return a.dia === b.dia && !a.de.some(function (o) { return b.de.indexOf(o) >= 0; }) && nomeIgual(a.nome, b.nome) && localIgual(a.local, b.local);
  }
  function unir(a, b) {
    a.de = a.de.concat(b.de); a.hs = a.hs.concat(b.hs);
    if (!a.h.t) { a.h = b.h; } if (!a.local) a.local = b.local; if (b.nome.length > a.nome.length) a.nome = b.nome;
  }

  function juntar(pode) {
    var L = [];
    function por(x) {   // primeiro junta as que batem até no horário
      x.hs = x.h.t ? [[x.de[0], x.h.t]] : [];
      for (var i = 0; i < L.length; i++) if (L[i].h.n === x.h.n && mesma(L[i], x)) { unir(L[i], x); return; }
      L.push(x);
    }
    [['regional', 'ccb_lista_state_regional', '/listaregional.html'], ['campomourao', 'ccb_lista_state_campomourao', '/listacampomourao.html']].forEach(function (f) {
      if (!pode(f[0])) return;
      var s = ler(f[1]); if (!s || !Array.isArray(s.sections)) return;
      s.sections.forEach(function (sec) {
        ((sec && sec.entries) || []).forEach(function (e) {
          var d = (e && e.data) || {}; if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data || '')) return;
          var tipo = TIPO[sec.typeKey] || limpo(sec.titulo || sec.label) || 'Reunião';
          var nome = limpo(d.evento) || (sec.typeKey === 'ensaio_geral_categoria' && limpo(d.categoria) ? tipo + ': ' + limpo(d.categoria) : tipo);
          var local = [limpo(d.cidade), limpo(d.local)].filter(Boolean).join(' - ');
          por({ dia: d.data, h: hora(d.hora), nome: nome, local: local, de: [f[0]], url: f[2] + (e.id ? '?linha=' + encodeURIComponent(e.id) : '') });
        });
      });
    });
    if (pode('calendarioanual')) {
      var c = ler('ccb_calendario_reunioes_anual');
      if (c && c.dias && c.meta && +c.meta.ano) Object.keys(c.dias).forEach(function (k) {
        if (!/^\d{2}-\d{2}$/.test(k)) return;
        (c.dias[k] || []).forEach(function (e) { var n = limpo(e.x); if (n) por({ dia: c.meta.ano + '-' + k, h: hora(e.h), nome: n, local: limpo(e.l), de: ['calendario'], url: '/calendario-reunioes.html?dia=' + k }); });
      });
    }
    // depois as que são a mesma reunião, mas com horário faltando ou diferente num dos lugares
    for (var a = 0; a < L.length; a++) for (;;) {
      var melhor = -1, dif = 1e9;
      for (var b = a + 1; b < L.length; b++) {
        var x = L[a], y = L[b]; if (x.dia !== y.dia || !mesma(x, y)) continue;
        if (x.h.t && y.h.t && !(x.local && y.local)) continue;   // horários diferentes e sem o local para confirmar
        var q = x.h.t && y.h.t ? Math.abs(x.h.n - y.h.n) : 0; if (q < dif) { dif = q; melhor = b; }
      }
      if (melhor < 0) break;
      unir(L[a], L[melhor]); L.splice(melhor, 1);
    }
    return L.sort(function (a, b) { return a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : a.h.n - b.h.n; });
  }
  function origem(de) {
    var r = de.indexOf('regional') >= 0, m = de.indexOf('campomourao') >= 0, c = de.indexOf('calendario') >= 0;
    var l = r && m ? 'das listas Regional e Campo Mourão' : r ? 'da lista Regional' : m ? 'da lista de Campo Mourão' : '';
    var t = c && l ? 'do calendário e ' + l : c ? 'do calendário' : l;
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  function avisoHora(x) {
    if (!x.hs.some(function (h) { return h[1] !== x.hs[0][1]; })) return '';
    var ON = { regional: 'na lista Regional', campomourao: 'na lista de Campo Mourão', calendario: 'no calendário' };
    return '<small class="av">Horário diferente: ' + x.hs.map(function (h) { return esc(h[1]) + ' ' + ON[h[0]]; }).join(', ') + '</small>';
  }

  var host, pode, L = [], dom, sel, hoje;
  function domingo(d) { return mais(d, -d.getDay()); }
  function doDia(k) { return L.filter(function (x) { return x.dia === k; }); }
  function item(x) {
    return '<a class="it" href="' + esc(x.url) + '"><b>' + esc(x.h.t || 'Sem hora') + '</b><span><strong>' + esc(x.nome) + '</strong>' + (x.local ? '<small>' + esc(x.local) + '</small>' : '') + '<small>' + origem(x.de) + '</small>' + avisoHora(x) + '</span></a>';
  }
  function linha(x) { var d = deIso(x.dia); return '<div class="ln"><span class="d">' + d.getDate() + '<small>' + S3[d.getDay()] + '</small></span>' + item(x) + '</div>'; }
  function data(d) { return d.getDate() + ' de ' + MES[d.getMonth()]; }

  function pintar() {
    var ini = iso(dom), fim = iso(mais(dom, 6)), k = iso(hoje), atual = ini <= k && k <= fim, d = deIso(sel), es = doDia(sel);
    var quando = sel === k ? 'Hoje, ' + SEM[d.getDay()].replace('-feira', '').toLowerCase() : sel === iso(mais(hoje, 1)) ? 'Amanhã, ' + SEM[d.getDay()].replace('-feira', '').toLowerCase() : SEM[d.getDay()].replace('-feira', '');
    var resto = L.filter(function (x) { return x.dia >= ini && x.dia <= fim && (!atual || x.dia > k); }), a = dom, b = mais(dom, 6);
    var titulo = atual ? 'Até sábado' : 'Semana de ' + (a.getMonth() === b.getMonth() ? a.getDate() : data(a)) + ' a ' + data(b);
    var prox = resto.length ? null : L.filter(function (x) { return x.dia > (atual ? k : fim); })[0];
    var dias = ''; for (var i = 0; i < 7; i++) {
      var x = mais(dom, i), kx = iso(x), n = doDia(kx).length;
      dias += '<button type="button" data-k="' + kx + '" class="' + (kx === sel ? 'on' : '') + (kx === k ? ' hj' : '') + '" aria-pressed="' + (kx === sel) + '" aria-label="' + SEM[i] + ', ' + data(x) + ', ' + (n ? n + (n === 1 ? ' reunião' : ' reuniões') : 'nenhuma reunião') + '"><small>' + S3[i] + '</small><i>' + x.getDate() + '</i><span>' + (n > 4 ? n : '<s></s>'.repeat(n)) + '</span></button>';
    }
    host.innerHTML = '<div class="sm-e"><h2>' + quando + ', ' + data(d) + '</h2><div class="sm-dia">' + (es.length ? es.map(item).join('') : '<p>' + (sel === k ? 'Nenhuma reunião hoje.' : 'Nenhuma reunião neste dia.') + '</p>') + '</div><div class="sm-f" role="group" aria-label="Dias da semana">' + dias + '</div></div>' +
      '<div class="sm-p"><div class="sm-c"><h3>' + titulo + '</h3>' + (atual && sel === k ? '' : '<button type="button" class="hoje" data-n="0">Hoje</button>') + '<button type="button" data-n="-1" aria-label="Semana anterior" title="Semana anterior">' + ic('chevron-left') + '</button><button type="button" data-n="1" aria-label="Próxima semana" title="Próxima semana">' + ic('chevron-right') + '</button></div>' +
      '<div class="sm-l">' + (resto.length ? resto.map(linha).join('') : '<p class="sm-n">' + (atual ? 'Nenhuma outra reunião nesta semana.' : 'Nenhuma reunião nesta semana.') + '</p>' + (prox ? '<h4>Próxima reunião, ' + data(deIso(prox.dia)) + '</h4>' + linha(prox) : '')) + '</div></div>';
  }
  function tocar(e) {
    var b = e.target.closest('button'); if (!b) return;
    var foco = b.dataset.k ? '[data-k="' + b.dataset.k + '"]' : '[data-n="' + b.dataset.n + '"]';
    if (b.dataset.k) sel = b.dataset.k;
    else if (b.dataset.n === '0') { dom = domingo(hoje); sel = iso(hoje); }
    else {
      dom = mais(dom, 7 * +b.dataset.n); var ini = iso(dom), fim = iso(mais(dom, 6)), k = iso(hoje);
      var p = L.filter(function (x) { return x.dia >= ini && x.dia <= fim; })[0];
      sel = ini <= k && k <= fim ? k : p ? p.dia : ini;   // cai no primeiro dia com reunião
    }
    pintar(); var f = host.querySelector(foco); if (f) f.focus({ preventScroll: true });
  }
  function atualizar(primeira) {
    var h = new Date(), virou = !hoje || iso(h) !== iso(hoje); hoje = new Date(h.getFullYear(), h.getMonth(), h.getDate(), 12);
    if (virou) { dom = domingo(hoje); sel = iso(hoje); }
    L = juntar(pode); if (!L.length) return false;
    if (primeira) { host.className = 'sem'; host.addEventListener('click', tocar); }
    pintar(); return true;
  }
  window.Semana = {
    montar: function (el, permitidas) {
      host = el; pode = function (k) { return permitidas.indexOf(k) >= 0; };
      if (!atualizar(true)) return;   // nada salvo neste aparelho: fica o título comum
      // voltou para esta tela (ou virou o dia): confere de novo
      window.addEventListener('pageshow', function (e) { if (e.persisted) atualizar(); });
      document.addEventListener('visibilitychange', function () { if (!document.hidden) atualizar(); });
    }
  };
})();
