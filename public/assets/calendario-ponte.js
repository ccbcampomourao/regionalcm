/* ============================================================
   Ponte Calendário Anual -> Lista de Serviços de Campo Mourão

   Puxa do calendário anual os serviços do início do período da
   lista até a próxima RMA (inclusive) e coloca cada um na seção
   certa da lista:
     - "Reuniões para a mocidade"  -> Reunião para Mocidade
     - "Ensaios regionais"         -> Ensaio Regional
     - todos os outros tipos       -> Reuniões Diversas
   Só acrescenta o que ainda não está na lista: nada é apagado
   nem alterado.

   O calendário pode vir deste computador (salvo automaticamente
   pelo editor do calendário) ou da nuvem.
   ============================================================ */
(function () {
  'use strict';

  var CHAVE_CAL = 'ccb_calendario_reunioes_anual';
  var MESES = { JANEIRO: 1, FEVEREIRO: 2, 'MARÇO': 3, MARCO: 3, ABRIL: 4, MAIO: 5, JUNHO: 6, JULHO: 7,
                AGOSTO: 8, SETEMBRO: 9, OUTUBRO: 10, NOVEMBRO: 11, DEZEMBRO: 12 };
  var ic = function (n) { return window.ic ? window.ic(n) : ''; };
  var esc = function (s) { return UI.esc(s); };
  var p2 = function (n) { return String(n).padStart(2, '0'); };

  /* ---------- leitura do calendário ---------- */
  function calendarioLocal() {
    try { var r = localStorage.getItem(CHAVE_CAL); return r ? JSON.parse(r) : null; } catch (e) { return null; }
  }
  function token() { return localStorage.getItem('session_token'); }
  async function api(rota, corpo) {
    var res = await fetch('/api/' + rota, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ token: token(), regiao: 'calendarioanual' }, corpo || {}))
    });
    var data = {}; try { data = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error(data.error || 'Erro de comunicação com o servidor');
    return data;
  }

  /* ---------- regras ---------- */
  // "19h30min", "19:30", "1930", "19h" -> "19:30"
  function hora(h) {
    var m = String(h || '').match(/(\d{1,2})\s*[:hH.]?\s*(\d{2})?/);
    return m ? p2(+m[1]) + ':' + (m[2] || '00') : '';
  }
  function ehRMA(e) {
    var x = String(e.x || '');
    // "RMA - ..." (a partir de 2027 "RLA - ...") ou o nome por extenso;
    // não confunde com "(depois da RMA)" nem com RML/RLM
    return /^\W*(RMA|RLA)\b/i.test(x) || /reuni[aã]o\s+(ministerial|local)\s+administrativa/i.test(x);
  }
  // RLA (antes RMA) e RLM (antes RML): as reuniões que abrem e fecham cada período da lista de Campo Mourão
  var RE_RL = {
    A: [/^\W*(RLA|RMA)\b/i, /reuni[aã]o\s+(local\s+administrativa|ministerial\s+administrativa|mensal\s+do\s+minist[eé]rio\s+e\s+administra)/i],
    M: [/^\W*(RLM|RML)\b/i, /reuni[aã]o\s+(local\s+ministerial|do\s+minist[eé]rio\s+local)/i]
  };
  function tipoRL(e) { var x = String(e.x || ''); return RE_RL.A.some(function (r) { return r.test(x); }) ? 'RLA' : RE_RL.M.some(function (r) { return r.test(x); }) ? 'RLM' : ''; }
  // Campo Mourão (botão com data-modo="rl"): a lista vai de depois da RLA e da RLM do 1º mês do período
  // até a semana da RLA e da RLM do mês seguinte ao período (inclusive)
  function modoRL() { var b = document.getElementById('btnPuxarCal'); return !!(b && b.getAttribute('data-modo') === 'rl'); }
  function sabadoDa(iso) { var p = iso.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2]); d.setDate(d.getDate() + (6 - d.getDay())); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  var chaveHora = function (s) { return s.data + ' ' + (hora(s.e.h) || '00:00'); };
  // primeira RLA e primeira RLM de uma lista de serviços já em ordem
  function primeiras(lst) { var vis = {}, out = []; lst.forEach(function (s) { var t = tipoRL(s.e); if (t && !vis[t]) { vis[t] = 1; out.push(s); } }); return out; }
  function planejarRL(cals, ate) {
    var per = periodo();
    if (!per) return { erro: 'Escolha o período da lista antes de puxar do calendário.' };
    var todos = servicos(cals);
    var y = +per.ini.slice(0, 4), m = +per.ini.slice(5, 7), fimMes1 = y + '-' + p2(m) + '-' + p2(new Date(y, m, 0).getDate());
    // abertura: RLA e RLM do 1º mês; a lista começa depois da última delas
    var abre = primeiras(todos.filter(function (s) { return s.data >= per.ini && s.data <= fimMes1; }));
    var depoisDe = abre.length ? abre.reduce(function (a, b) { return chaveHora(b) > chaveHora(a) ? b : a; }) : null;
    // fechamento: a RLA e a RLM seguintes ao período (no máximo 45 dias depois do fim dele)
    var lim = (function () { var p = per.fim.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2] + 45); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); })();
    var fecha = primeiras(todos.filter(function (s) { return s.data > per.fim && s.data <= lim; }));
    var ultFecha = fecha.length ? fecha.reduce(function (a, b) { return b.data > a.data ? b : a; }) : null;
    var fim = ultFecha ? sabadoDa(ultFecha.data) : (ate || null);
    var itens = fim ? todos.filter(function (s) { return (depoisDe ? chaveHora(s) > chaveHora(depoisDe) : s.data >= per.ini) && s.data <= fim; }) : [];
    // falta uma das duas no fim (ex.: RLM ainda não lançada): avisa, mas puxa
    var faltaFecha = ultFecha ? ['RLA', 'RLM'].filter(function (t) { return !fecha.some(function (s) { return tipoRL(s.e) === t; }); }) : [];
    return { rl: true, ini: depoisDe ? depoisDe.data : per.ini, abre: abre, depoisDe: depoisDe, fimPer: per.fim, fim: fim, fecha: fecha, rma: ultFecha, faltaFecha: faltaFecha, itens: itens };
  }
  function secaoDestino(t) { return t === 'mocidade' ? 'reuniao_mocidade' : t === 'ensaio' ? 'ensaio_regional' : 'reuniaodiversa'; }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }

  // período da lista: "NOVEMBRO/DEZEMBRO - 2026" -> { ini: 2026-11-01, fim: 2026-12-31 }
  function periodo() {
    var p = (document.getElementById('meta_periodo') || {}).value || (STATE.meta && STATE.meta.periodo) || '';
    // aceita bimestre (JANEIRO/FEVEREIRO) e trimestre (JANEIRO/FEVEREIRO/MARÇO)
    var m = p.toUpperCase().match(/([A-ZÇ]+(?:\s*\/\s*[A-ZÇ]+)+).*?(\d{4})/);
    if (!m) return null;
    var nomes = m[1].split('/').map(function (x) { return x.trim(); });
    var m1 = MESES[nomes[0]], m2 = MESES[nomes[nomes.length - 1]] || m1;
    if (!m1) return null;
    var ano = +m[2], ano2 = m2 < m1 ? ano + 1 : ano;
    var ult = new Date(ano2, m2, 0).getDate();
    return { ini: ano + '-' + p2(m1) + '-01', fim: ano2 + '-' + p2(m2) + '-' + p2(ult) };
  }
  function inicioPeriodo() { var p = periodo(); return p && p.ini; }

  function anoDe(cal) { return +((cal && cal.meta || {}).ano) || 0; }
  function contar(cal) { return cal ? Object.keys(cal.dias || {}).reduce(function (a, k) { return a + (cal.dias[k] || []).length; }, 0) : 0; }

  // todos os serviços dos calendários (um por ano), em ordem de data e hora
  function servicos(cals) {
    var out = [], vistos = {};
    cals.forEach(function (cal) {
      var ano = anoDe(cal) || new Date().getFullYear();
      if (vistos[ano]) return; vistos[ano] = 1;
      Object.keys(cal.dias || {}).forEach(function (k) {
        (cal.dias[k] || []).forEach(function (e) { out.push({ data: ano + '-' + k, e: e }); });
      });
    });
    out.sort(function (a, b) { return a.data.localeCompare(b.data) || hora(a.e.h).localeCompare(hora(b.e.h)); });
    return out;
  }

  // A RMA/RLA cai dentro de cada período (ex.: novembro e janeiro). A lista vai do início
  // do período (bimestre até 2026, trimestre a partir de 2027) até a RMA/RLA seguinte ao
  // fim do período (ex.: NOV/DEZ ou OUT/NOV/DEZ -> a de janeiro), passando
  // pela RMA do próprio período. ate: limite usado quando essa RMA ainda não foi lançada.
  function planejar(cals, ate) {
    if (!Array.isArray(cals)) cals = [cals];
    if (modoRL()) return planejarRL(cals, ate);
    var per = periodo();
    if (!per) return { erro: 'Escolha o período da lista antes de puxar do calendário.' };
    var ini = per.ini;
    var todos = servicos(cals).filter(function (s) { return s.data >= ini; });
    var rma = todos.find(function (s) { return s.data > per.fim && ehRMA(s.e); });
    var fim = rma ? rma.data : (ate || null);
    var sel = fim ? todos.filter(function (s) { return s.data <= fim; }) : [];
    return { ini: ini, fimPer: per.fim, fim: fim, rma: rma, itens: sel };
  }

  // procura o calendário de um ano: primeiro neste computador, depois na nuvem
  async function buscarAno(ano, jaTem) {
    var loc = calendarioLocal();
    if (loc && anoDe(loc) === ano && contar(loc)) return { cal: loc, origem: 'deste computador' };
    if (!token()) return null;
    var arquivos;
    try { arquivos = (await api('lista-list')).arquivos || []; } catch (e) { return null; }
    var comAno = arquivos.filter(function (a) { return String(a.nome).indexOf(String(ano)) !== -1; });
    var resto = arquivos.filter(function (a) { return comAno.indexOf(a) === -1; });
    var fila = comAno.concat(resto).filter(function (a) { return a.nome !== jaTem; }).slice(0, 10);
    for (var i = 0; i < fila.length; i++) {
      try {
        var c = (await api('lista-load', { nome: fila[i].nome })).conteudo;
        c = typeof c === 'string' ? JSON.parse(c) : c;
        if (anoDe(c) === ano && contar(c)) return { cal: c, origem: 'da nuvem (' + String(fila[i].nome).replace(/\.json$/i, '') + ')' };
      } catch (e) {}
    }
    return null;
  }

  /* ---------- montagem das entradas da lista ---------- */
  function codigosCargos() { return (STATE.cargos || []).map(function (c) { return c.code; }); }
  function entrada(s) {
    var e = s.e, tipo = secaoDestino(e.t);
    var d = { data: s.data, hora: hora(e.h), local: e.l || '' };
    if (tipo === 'reuniaodiversa') {
      var cods = codigosCargos(), chips = [], resto = [];
      (e.c || []).forEach(function (c) { if (cods.indexOf(c) !== -1) chips.push(c); else resto.push('*' + c); });
      if (e.o) resto.push(e.o);
      d.convocados = { chips: chips, texto: resto.join(', ') };
      d.evento = e.x || '';
    } else {
      d.atende = e.a && e.a.trim() ? [e.a.trim()] : [''];
    }
    return { tipo: tipo, data: d };
  }
  function chave(tipo, d) {
    return tipo + '|' + d.data + '|' + d.hora + '|' + (tipo === 'reuniaodiversa' ? norm(d.evento) : '');
  }
  function jaExiste(tipo, d) {
    var k = chave(tipo, d);
    return STATE.sections.some(function (sec) {
      return sec.typeKey === tipo && (sec.entries || []).some(function (en) { return chave(tipo, en.data || {}) === k; });
    });
  }
  // seção onde a entrada entra: a de Reuniões Diversas que já cobre aquela data (há listas com
  // duas, frente e verso); senão a última daquele tipo; se não existir, cria uma no fim
  function secaoPara(tipo, data) {
    var secs = STATE.sections.filter(function (s) { return s.typeKey === tipo; });
    if (!secs.length) {
      var nova = { id: newId(), typeKey: tipo, entries: [], isOpen: true };
      var iAv = STATE.sections.findIndex(function (s) { return s.typeKey === 'evangelizacao'; });
      if (iAv >= 0) STATE.sections.splice(iAv, 0, nova); else STATE.sections.push(nova);
      return nova;
    }
    for (var i = 0; i < secs.length - 1; i++) {
      var max = secs[i].entries.reduce(function (m, en) { return en.data && en.data.data > m ? en.data.data : m; }, '');
      if (max && data <= max) return secs[i];
    }
    return secs[secs.length - 1];
  }

  function br(iso) { var p = iso.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }

  async function aplicarDe(cal, origem, nomeNuvem) {
    var cals = [cal], origens = [anoDe(cal) + ' ' + origem];
    var plano = planejar(cals);
    if (plano.erro) { UI.toast(plano.erro, 'error'); return; }
    var anoIni = +plano.ini.slice(0, 4), anoRma = +plano.fimPer.slice(0, 4) + (plano.fimPer.slice(5, 7) === '12' ? 1 : 0);
    var anos = []; for (var a = anoIni; a <= anoRma; a++) anos.push(a);
    // a RMA seguinte pode cair no ano seguinte (lista de NOV/DEZ -> RMA de janeiro):
    // junta o calendário do outro ano que faltar, deste computador ou da nuvem
    if (!plano.fim) {
      var precisa = anos.filter(function (a) { return !cals.some(function (c) { return anoDe(c) === a; }); });
      for (var i = 0; i < precisa.length; i++) {
        var achado = await buscarAno(precisa[i], nomeNuvem);
        if (achado) { cals.push(achado.cal); origens.push(precisa[i] + ' ' + achado.origem); }
        plano = planejar(cals);
        if (plano.fim) break;
      }
    }
    if (!plano.fim) {
      var falta = anos.filter(function (a) { return !cals.some(function (c) { return anoDe(c) === a; }); });
      var ate = plano.fimPer;
      var r = await UI.dialog({ title: 'Puxar do calendário', icon: 'info',
        body: '<p class="ui-modal__p">Não encontrei a ' + (plano.rl ? 'RLA/RLM' : 'RMA/RLA') + ' seguinte ao período (depois de <b>' + br(plano.fimPer) + '</b>), que é onde a lista termina.</p>' +
          (falta.length ? '<p class="ui-modal__p">Não achei o calendário de <b>' + falta.join(' e ') + '</b> neste computador nem na nuvem. Se ela cai em ' + falta.join('/') + ', monte e salve na nuvem o calendário desse ano e tente de novo.</p>'
                        : '<p class="ui-modal__p">Lance a ' + (plano.rl ? 'RLA e a RLM' : 'RMA/RLA') + ' no calendário anual (com “' + (plano.rl ? 'RLA” ou “RLM' : 'RMA” ou “RLA') + '” no começo da descrição) e tente de novo.</p>') +
          '<p class="ui-modal__p" style="color:#7a7466">Se preferir, posso puxar agora até o fim do período (<b>' + br(ate) + '</b>) e, quando ela estiver lançada, é só puxar de novo.</p>',
        actions: [{ label: 'Cancelar', value: false }, { label: 'Puxar até ' + br(ate), value: true, primary: true }] });
      if (r !== true) return;
      plano = planejar(cals, ate);
    }
    origem = origens.join(' + ');
    var novos = [], repetidos = 0, cont = { reuniaodiversa: 0, reuniao_mocidade: 0, ensaio_regional: 0 }, linhas = [];
    var sigla = { reuniaodiversa: 'Diversas', reuniao_mocidade: 'Mocidade', ensaio_regional: 'Ensaio' };
    plano.itens.forEach(function (s) {
      var en = entrada(s), ja = jaExiste(en.tipo, en.data);
      linhas.push('<tr style="' + (ja ? 'color:#9a9384' : '') + '"><td style="white-space:nowrap;padding:3px 8px 3px 0">' + br(en.data.data).slice(0, 5) + (en.data.hora ? ' ' + en.data.hora : '') +
        '</td><td style="padding:3px 8px 3px 0">' + esc(s.e.x || '(sem descrição)') + '</td><td style="white-space:nowrap;padding:3px 0;font-size:12px">' +
        (ja ? 'já na lista' : '<b>' + sigla[en.tipo] + '</b>') + '</td></tr>');
      if (ja) { repetidos++; return; }
      novos.push(en);
    });
    var tabela = linhas.length ? '<div style="max-height:260px;overflow:auto;border:1px solid #e6dfcf;border-radius:8px;padding:6px 10px;margin:8px 0;font-size:13px"><table style="width:100%;border-collapse:collapse">' + linhas.join('') + '</table></div>' : '';
    var rotulo = { reuniaodiversa: 'Reuniões Diversas', reuniao_mocidade: 'Reunião para Mocidade', ensaio_regional: 'Ensaio Regional' };
    novos.forEach(function (n) { cont[n.tipo]++; });
    var resumo = Object.keys(cont).filter(function (k) { return cont[k]; })
      .map(function (k) { return '<li><b>' + cont[k] + '</b> em ' + rotulo[k] + '</li>'; }).join('');
    var quais = function (l) { return l.map(function (s) { return tipoRL(s.e) + ' de ' + br(s.data).slice(0, 5); }).join(' e '); };
    var intervalo = plano.rl
      ? (plano.depoisDe ? 'depois da <b>' + quais(plano.abre) + '</b>' : 'de <b>' + br(plano.ini) + '</b> <span style="color:#7a7466">(não achei RLA/RLM no 1º mês)</span>') +
        ' até ' + (plano.rma ? 'a semana da <b>' + quais(plano.fecha) + '</b> (até sábado, <b>' + br(plano.fim).slice(0, 5) + '</b>)' : '<b>' + br(plano.fim) + '</b>') +
        (plano.faltaFecha && plano.faltaFecha.length ? ' <span style="color:#a0522d">— a ' + plano.faltaFecha.join(' e a ') + ' do período seguinte ainda não está no calendário</span>' : '')
      : 'de <b>' + br(plano.ini) + '</b> até ' + (plano.rma ? 'a ' + (/^\W*RLA/i.test(plano.rma.e.x) ? 'RLA' : 'RMA') + ' de ' : '') + '<b>' + br(plano.fim) + '</b>';
    var corpo =
      '<p class="ui-modal__p">' + (origens.length > 1 ? 'Dos calendários ' : 'Do calendário ') + '<b>' + esc(origem) + '</b>, ' + intervalo + ':</p>' +
      (novos.length ? '<ul style="margin:8px 0 4px 18px;padding:0;line-height:1.7">' + resumo + '</ul>' : '<p class="ui-modal__p"><b>Nada novo para acrescentar.</b></p>') +
      (repetidos ? '<p class="ui-modal__p" style="color:#7a7466">' + repetidos + ' serviço(s) já estavam na lista e ficam como estão.</p>' : '') + tabela +
      '<p class="ui-modal__p" style="color:#7a7466">Só acrescenta: nada do que já está na lista é apagado ou alterado.</p>';
    if (!novos.length) { await UI.dialog({ title: 'Puxar do calendário', icon: 'info', body: corpo, actions: [{ label: 'Fechar', value: false, primary: true }] }); return; }
    var ok = await UI.dialog({ title: 'Puxar do calendário', icon: 'calendar', body: corpo,
      actions: [{ label: 'Cancelar', value: false }, { label: 'Acrescentar ' + novos.length, value: true, primary: true, icon: 'plus' }] });
    if (ok !== true) return;
    var antes = JSON.stringify(STATE);
    novos.forEach(function (n) { secaoPara(n.tipo, n.data.data).entries.push({ id: newId(), data: n.data, origem: 'calendario' }); });
    sortStateDates(); saveState(); renderSections(); renderPreview();
    UI.toast(novos.length + ' serviço(s) acrescentado(s) do calendário. Confira os locais e quem atende.', {
      type: 'ok', duration: 9000,
      action: { label: 'Desfazer', icon: 'undo', fn: function () { STATE = JSON.parse(antes); saveState(); renderSections(); renderPreview(); } }
    });
  }

  async function daNuvem() {
    var arquivos;
    try { arquivos = (await api('lista-list')).arquivos || []; }
    catch (e) { UI.toast('Não foi possível acessar os calendários salvos na nuvem: ' + e.message, 'error'); return; }
    if (!arquivos.length) { UI.toast('Ainda não há calendário anual salvo na nuvem.', 'info'); return; }
    var corpo = document.createElement('div'); corpo.className = 'ui-files';
    var escolhido = null, fechar = function () {};
    arquivos.slice(0, 12).forEach(function (a) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'ui-file';
      b.innerHTML = '<span class="ui-file__ic">' + ic('file') + '</span><span class="ui-file__tx"><span class="ui-file__nm">' + esc(String(a.nome).replace(/\.json$/i, '')) + '</span></span>';
      b.onclick = function () { escolhido = a.nome; fechar(true); };
      corpo.appendChild(b);
    });
    var ok = await UI.dialog({ title: 'Calendário da nuvem', subtitle: 'Escolha qual calendário usar (o mais recente está em cima).', icon: 'cloud-down',
      body: corpo, actions: [{ label: 'Cancelar', value: null }], onOpen: function (c, f) { fechar = f; } });
    if (!ok || !escolhido) return;
    var conteudo;
    try { conteudo = (await api('lista-load', { nome: escolhido })).conteudo; }
    catch (e) { UI.toast('Não foi possível abrir o calendário: ' + e.message, 'error'); return; }
    var cal; try { cal = typeof conteudo === 'string' ? JSON.parse(conteudo) : conteudo; } catch (e) { UI.toast('O arquivo do calendário está inválido.', 'error'); return; }
    aplicarDe(cal, 'da nuvem (' + String(escolhido).replace(/\.json$/i, '') + ')', escolhido);
  }

  async function puxar() {
    var local = calendarioLocal();
    var nLocal = local ? Object.keys(local.dias || {}).reduce(function (a, k) { return a + (local.dias[k] || []).length; }, 0) : 0;
    var r = await UI.dialog({
      title: 'Puxar do calendário anual', icon: 'calendar',
      subtitle: modoRL() ? 'Acrescenta Reuniões Diversas, Mocidade e Ensaio Regional de depois da RLA e RLM do 1º mês do período até a semana da RLA e RLM do período seguinte (ex.: JAN/FEV/MAR vai de depois das de janeiro até a semana das de abril).'
                         : 'Acrescenta Reuniões Diversas, Mocidade e Ensaio Regional do início do período até a RMA/RLA do período seguinte (ex.: lista do fim do ano vai até a de janeiro).',
      body: '<p class="ui-modal__p">De onde vem o calendário?</p>',
      actions: [
        { label: 'Cancelar', value: null },
        { label: 'Da nuvem', value: 'nuvem', icon: 'cloud-down' },
        { label: local ? 'Deste computador (' + nLocal + ' serviços)' : 'Deste computador (vazio)', value: 'local', primary: true, icon: 'file' }
      ]
    });
    if (r === 'nuvem') return daNuvem();
    if (r === 'local') {
      if (!local || !nLocal) { UI.toast('O calendário anual deste computador está vazio. Use “Da nuvem” ou abra o calendário anual e carregue-o.', 'info'); return; }
      return aplicarDe(local, 'deste computador');
    }
  }

  window.CalPonte = { puxar: puxar, _planejar: planejar, _tipoRL: tipoRL, _entrada: entrada, _hora: hora };
})();
