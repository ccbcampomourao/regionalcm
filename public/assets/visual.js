/* ============================================================
   Visual novo (arcos). Carregar no <head>, depois do ui.js.
   Monta a barra de cima: título que troca de tela, abas, ações,
   claro/escuro e sair. Só reaproveita os botões da própria página.
   ============================================================ */
(function () {
  'use strict';
  var raiz = document.documentElement; raiz.classList.add('visual');
  var ic = function (n) { return '<svg class="ic" aria-hidden="true"><use href="/assets/icons.svg#i-' + n + '"></use></svg>'; };
  var TELAS = [
    ['regional', '/listaregional.html', 'Lista Regional', 'grid'], ['campomourao', '/listacampomourao.html', 'Campo Mourão', 'pin'],
    ['calendarioanual', '/calendario-reunioes.html', 'Reuniões do ano', 'calendar'], ['calendario', '/calendario-ensaios.html', 'Ensaios locais', 'music'],
    ['igrejas', '/relatorio-igrejas.html', 'Relatório de Igrejas', 'book'], ['atas', '/atas.html', 'Atas e Assembleias', 'gavel'],
    ['presencamusical', '/presenca-musical.html', 'Presença Musical', 'users'],
    ['cianorte', '/listacianorte.html', 'Cianorte', 'pin'], ['ubirata', '/listaubirata.html', 'Ubiratã', 'pin'], ['pitanga', '/listapitanga.html', 'Pitanga', 'pin'],
    ['goioere', '/listagoioere.html', 'Goioerê', 'pin'], ['ivaipora', '/listaivaipora.html', 'Ivaiporã', 'pin']
  ];
  var REG = ['campomourao', 'cianorte', 'ubirata', 'pitanga', 'goioere', 'ivaipora'];
  function permitidas(lists, admin) {
    lists = lists || [];
    return TELAS.filter(function (t) { return admin || (t[0] === 'igrejas' ? lists.some(function (k) { return REG.indexOf(k) >= 0; }) : lists.indexOf(t[0]) >= 0); });
  }
  function minhas() { var s = window.UI && UI.sessao(); return s ? permitidas(s.lists, s.role === 'admin') : []; }
  var caminho = function (u) { return String(u).replace(/\.html$/, '').replace(/\/$/, ''); };

  function barra(op) {
    op = op || {};
    var s = (window.UI && UI.sessao()) || {}, telas = minhas(), aqui = caminho(location.pathname);
    var eu = telas.filter(function (t) { return caminho(t[1]) === aqui; })[0];
    var vt = document.createElement('div'); vt.className = 'vt';
    var tit = op.titulo || (eu && eu[2]) || document.title;
    var varias = telas.length > 1 || s.role === 'admin';
    vt.innerHTML = '<button type="button" class="vt-tit" aria-haspopup="true" aria-expanded="false"' + (varias ? ' title="Trocar de tela"' : ' disabled') + '><span></span>' + (varias ? ic('chevron-down') : '') + '</button>';
    vt.querySelector('.vt-tit span').textContent = tit;
    var topo = document.querySelector('.topo-ed'); if (topo) vt.appendChild(topo);
    var fim = document.createElement('div'); fim.style.cssText = 'display:flex;gap:6px;flex:none' + (topo ? '' : ';margin-left:auto');
    fim.innerHTML = '<button type="button" class="vt-b so" data-v="tema"></button><button type="button" class="vt-b so" data-v="sair" title="Sair da conta" aria-label="Sair">' + ic('logout') + '</button>';
    vt.appendChild(fim);
    if (op.titulo === 'Início' && s.role === 'admin') fim.insertAdjacentHTML('afterbegin', '<a class="vt-b" href="/admin.html">' + ic('users') + '<span>Contas</span></a>');
    var bt = fim.querySelector('[data-v=tema]');
    function pintar() { var e = raiz.classList.contains('escuro'); bt.innerHTML = ic(e ? 'sun' : 'moon'); bt.title = e ? 'Usar a cor clara' : 'Usar a cor escura'; bt.setAttribute('aria-label', bt.title); }
    bt.onclick = function () { Tema.trocar(); pintar(); }; pintar();
    fim.querySelector('[data-v=sair]').onclick = function () { UI.sair(); };
    document.body.insertBefore(vt, document.body.firstChild);
    var abas = vt.querySelector('.abas');
    if (abas) { // no celular a aba escolhida fica sempre à vista
      var mostrar = function () { var on = abas.querySelector('.on'); if (on && abas.scrollWidth > abas.clientWidth) abas.scrollTo({ left: on.offsetLeft - abas.offsetLeft - (abas.clientWidth - on.offsetWidth) / 2, behavior: 'smooth' }); };
      new MutationObserver(mostrar).observe(abas, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); setTimeout(mostrar, 300);
      abas.addEventListener('click', function (e) { if (e.target.closest('button')) window.scrollTo(0, 0); });
    }
    if (varias) {
      var m = document.createElement('nav'); m.className = 'vt-menu'; m.hidden = true; m.setAttribute('aria-label', 'Trocar de tela');
      m.innerHTML = '<a href="/minhas-listas.html">' + ic('grid') + 'Início</a>' + telas.map(function (t) { return '<a href="' + t[1] + '"' + (t === eu ? ' class="on" aria-current="page"' : '') + '>' + ic(t[3]) + t[2] + '</a>'; }).join('') +
        (s.role === 'admin' ? '<a href="/admin.html">' + ic('users') + 'Contas e acessos</a>' : '');
      document.body.appendChild(m);
      var b = vt.querySelector('.vt-tit');
      var fechar = function () { m.hidden = true; b.setAttribute('aria-expanded', 'false'); };
      b.onclick = function (e) { e.stopPropagation(); if (!m.hidden) { fechar(); return; } var r = b.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(r.left - 8, innerWidth - 308)) + 'px'; m.style.top = (r.bottom + 4) + 'px'; m.hidden = false; b.setAttribute('aria-expanded', 'true'); };
      document.addEventListener('click', function (e) { if (!m.contains(e.target)) fechar(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fechar(); });
    }
    return vt;
  }
  window.Visual = { barra: barra, permitidas: permitidas, ic: ic };
  // telas de edição: a barra entra sozinha
  document.addEventListener('DOMContentLoaded', function () { if (document.querySelector('.topo-ed')) barra(); });
})();
