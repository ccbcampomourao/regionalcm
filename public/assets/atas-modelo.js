/* =====================================================================
   Atas da RLA e da RRP no modelo novo (12/2026):
   CAR.PRES.01 (cartilha), FOR.PRES.01 (lista complementar), FOR.PRES.02 (pauta),
   FOR.SEC.02 (ata) e FOR.SEC.03 (extrato), com o caminho de cada assunto (TAB.SEC.01).

   Uma ata do modelo novo tem a.modelo === 2 e guarda a.areas (departamentos), cada
   uma com itens: informe ({k:'i'}), assunto para decidir ({k:'d'}) e próxima
   reunião ({k:'p'}). As atas antigas continuam como foram feitas.
   Carregado DEPOIS de atas-reuniao.js e ANTES de atas.js: aqui só há funções.
   ===================================================================== */
const ehM2 = a => !!a && a.modelo === 2;
const M2_TIPOS = ['RLA', 'RRP'];
const M2_NOME = { RLA: 'Reunião Local da Administração', RRP: 'Reunião Regional Prévia' };
const M2_LIMITE = { RLA: 120, RRP: 180 };
// [área, o que vai na pauta, texto do informe na ata]
const M2_AREAS = {
  RLA: [
    ['Tesouraria', 'Demonstrativo financeiro, disponibilidades e necessidades de recursos', 'foram apresentados o demonstrativo financeiro, a movimentação do período e os recursos disponíveis para os compromissos programados'],
    ['Manutenção Preventiva', 'Atividades realizadas e prioridades de manutenção', 'foram apresentadas as inspeções do período e a programação das próximas manutenções'],
    ['Conselho Fiscal', 'Verificações, apontamentos e orientações aos departamentos', 'foram apresentados os resultados das verificações e os apontamentos encaminhados aos departamentos para regularização'],
    ['Patrimônio', 'Bens, contratos, documentos, seguros e vencimentos', 'foram informadas as atualizações do cadastro dos bens'],
    ['Engenharia', 'Andamento e necessidades das obras, reformas e regularizações', 'foi apresentado o andamento das obras, reformas e regularizações'],
    ['SSMA', 'Saúde, Segurança e Meio Ambiente: atividades e treinamentos', 'foram apresentadas as atividades e os treinamentos de Saúde, Segurança e Meio Ambiente'],
    ['Atividade Voluntária', 'Relatório das atividades, orientações e treinamentos', 'foi apresentado o relatório das atividades e dos treinamentos do período'],
    ['Compras e CNS', 'Compras realizadas, custos e indicadores', 'foram apresentadas as compras realizadas e os custos do período'],
    ['Distribuidora de Bíblias e Hinários', 'Distribuição, disponibilidade e reposição', 'foram apresentadas a distribuição do período e as necessidades de reposição'],
    ['Novas apresentações', 'Apresentação de colaboradores, com nome e área', ''],
    ['Secretaria', 'Agenda das próximas reuniões e comunicados', null]
  ],
  RRP: [
    ['Assuntos encaminhados pelas RLAs', 'Por Administração ou Setor, na ordem de recebimento', ''],
    ['Plano Trienal de Obras', 'Estudos apresentados pelas Administrações', 'foram apresentados os estudos do Plano Trienal de Obras'],
    ['Área de Gestão', 'Indicadores, verificações, procedimentos e comunicados', 'foram validados os indicadores do trimestre e os resultados das verificações para apresentação resumida na RRA'],
    ['Área Econômica', 'Indicadores, posição financeira e comunicados', 'foram validados os indicadores e a posição financeira para apresentação resumida na RRA'],
    ['Área de Pessoas', 'Treinamentos, colaboradores e comunicados', 'foi validado o andamento dos treinamentos para apresentação resumida na RRA'],
    ['Área de Infraestrutura', 'Obras e reformas já autorizadas, indicadores e comunicados', 'foi validado o andamento das obras e reformas já autorizadas para apresentação resumida na RRA'],
    ['Plano de Ação', 'Melhorias e correções com base nos indicadores', 'foram apresentados os planos de ação do período'],
    ['Secretaria', 'Pauta preliminar da RRA, agenda e comunicados', null]
  ]
};
const M2_FORA = { RLA: ['Novas apresentações'], RRP: ['Plano Trienal de Obras', 'Plano de Ação'] };   // ficam como sugestão, não entram sozinhas
// por onde cada assunto passa: [código, grupo, assunto, RLA RRP DCR RRA GAE CAE RRM A+A]  (D decide, C considera, P parecer, O ora, - não passa)
const M2_ONDE = ['RLA', 'RRP', 'DCR', 'RRA', 'GAE', 'CAE', 'RRM', 'A+A'];
const M2_CAMINHOS = [
  ['s1', 'Secretaria', 'Contratação de profissional pela Administração', 'D-------'], ['s2', 'Secretaria', 'Novo colaborador da Administração (não oficial)', 'D-------'], ['s3', 'Secretaria', 'Comodatário (contrato ou distrato)', 'D-------'],
  ['s4', 'Secretaria', 'Nova Administração ou setor', 'CP-CPC-D'], ['s5', 'Secretaria', 'Extinção de Administração', 'CP-CPC-D'], ['s6', 'Secretaria', 'Criação de departamento administrativo', 'CP-D----'],
  ['s7', 'Secretaria', 'Mudança da sede no mesmo município', 'CP-D----'], ['s8', 'Secretaria', 'Inclusão administrativa', 'CP-C----'],
  ['p1', 'Patrimônio', 'Locação, cessão ou comodato', 'CP-D----'], ['p2', 'Patrimônio', 'Compra de terreno ou imóvel, doação, permuta, testamento', 'CP-OCC--'], ['p3', 'Patrimônio', 'Venda de terreno ou imóvel', 'CP-OCC--'],
  ['p4', 'Patrimônio', 'Reforma sem alteração de área', 'CP-D----'], ['p5', 'Patrimônio', 'Reforma com alteração de área', 'CPPD----'], ['p6', 'Patrimônio', 'Reforma com alteração de área acima de 250 m²', 'CPPCCC-D'],
  ['p7', 'Patrimônio', 'Construção: anteprojeto até 250 lugares', 'CPPDCC--'], ['p8', 'Patrimônio', 'Construção: anteprojeto acima de 250 lugares', 'CPPDCC-D'], ['p9', 'Patrimônio', 'Construção: atualização de orçamento para início da obra', 'CPPD----'],
  ['p10', 'Patrimônio', 'Construção: atualização de orçamento, com projeto passando de 250 m²', 'CPPDCC-D'], ['p11', 'Patrimônio', 'Aditivo de reforma ou construção', 'CP-D----'], ['p12', 'Patrimônio', 'Aditivo com alteração de projeto acima de 250 m²', 'CPPDCC-D'],
  ['p13', 'Patrimônio', 'Demolição de prédio', 'CP-D----'], ['p14', 'Patrimônio', 'Fechamento definitivo de casa de oração', 'CP-DCC--'], ['p15', 'Patrimônio', 'Oficialização', 'CP-C--D-'], ['p16', 'Patrimônio', 'Abertura ou reabertura', 'CP-C--D-'],
  ['p17', 'Patrimônio', 'Transferência de município para outra Administração', 'CP-CCC-D'], ['p18', 'Patrimônio', 'Regularização de documentação de imóvel', 'CP-D----'],
  ['a1', 'Bens e contratos', 'Compra de bem de alto valor (ar-condicionado, informática…)', 'CP-D----'], ['a2', 'Bens e contratos', 'Transferência de bens móveis', 'C-------'], ['a3', 'Bens e contratos', 'Venda de bens móveis', 'C--D----'],
  ['j1', 'Bens e contratos', 'Contrato de manutenção de equipamentos', 'CP-D----'], ['j2', 'Bens e contratos', 'Contrato de prestação de serviços', 'CP-D----'], ['t1', 'Bens e contratos', 'Transferência de dinheiro entre Administrações', 'C--D----'],
  ['x', 'Outros', 'Outro ato que excede a simples gestão', 'CP-D----']
];
const m2Cam = t => M2_CAMINHOS.find(x => x[0] === t) || null;
const m2Excede = it => { const c = m2Cam(it.t); return !!c && c[3][0] === 'C'; };
const m2SoCiencia = it => { const c = m2Cam(it.t); return !!c && c[3] === 'C-------'; };
function m2Rota(it) {
  const c = m2Cam(it.t); if (!c) return '';
  const V = { D: 'decide', C: 'considera', P: 'dá parecer', O: 'ora e decide' };
  return M2_ONDE.map((o, i) => c[3][i] === '-' ? '' : `<span class="${c[3][i] === 'D' || c[3][i] === 'O' ? 'dec' : ''}"><b>${o}</b> ${V[c[3][i]]}</span>`).filter(Boolean).join('');
}
// resultados: [código, no botão, no resumo]
const M2_RES = {
  ap: ['Aprovado', 'aprovado'], co: ['Aprovado com condição', 'aprovado com condição'], ne: ['Autorizado a negociar', 'autorizado a negociar'], na: ['Não aprovado', 'não aprovado'], nv: ['Nova apreciação', 'volta na próxima'],
  pf: ['Parecer favorável', 'parecer favorável'], pr: ['Favorável com ressalva', 'parecer com ressalva'], pn: ['Parecer não favorável', 'parecer não favorável'], cp: ['Devolver para complementar', 'devolvido'], ci: ['Considerado', 'considerado']
};
function m2Opcoes(a, it) {
  if (a.tipo === 'RRP') return ['pf', 'pr', 'cp', 'pn'];
  if (m2SoCiencia(it)) return ['ci', 'nv'];
  return m2Excede(it) ? ['pf', 'pr', 'pn', 'nv'] : ['ap', 'co', 'ne', 'na', 'nv'];
}
const M2_COND = { co: ['Condição', 'ex.: à aprovação do AVCB em tempo hábil'], pr: ['Ressalva', 'ex.: à apresentação da matrícula atualizada'], nv: ['O que falta <small>(opcional)</small>', 'ex.: três orçamentos'], cp: ['O que falta', 'ex.: do orçamento e da forma de custeio'] };

/* ---------- dados ---------- */
const m2Item = (k, x) => Object.assign(k === 'i' ? { k, txt: '' } : k === 'p' ? { k, data: '', hora: '', casa: '' } : { k, obj: '', t: '', v: null, mes: false, cust: '', res: '', cond: '', orig: '', mao: null, ext: true, dest: '' }, x || {});
function m2Area(def, tipo) {
  const ar = { nome: def[0], quem: '', min: null, pauta: def[1], itens: [] };
  if (def[2] === null) ar.itens.push(m2Item('p'));
  else if (tipo === 'RRP' && def[0] === M2_AREAS.RRP[0][0]) {} else ar.itens.push(m2Item('i', { txt: def[2] }));
  return ar;
}
const m2DefArea = (tipo, nome) => M2_AREAS[tipo].find(d => norm(d[0]) === norm(nome));
function m2Normalizar(n, a) {
  n.setor = n.setor || ''; n.extra = !!n.extra; n.aprovada = !!n.aprovada; n.casa = n.casa || ''; n.anexo = a.anexo !== false; n.faixa = a.faixa !== false;
  n.pre = Object.assign({ siga: null, lista: null, duas: null }, a.pre || {});
  n.areas = (Array.isArray(a.areas) ? a.areas : []).map(x => { const r = Object.assign({ nome: '', quem: '', min: null, pauta: '', itens: [] }, x); r.itens = (Array.isArray(x.itens) ? x.itens : []).map(i => m2Item(i.k === 'd' || i.k === 'p' ? i.k : 'i', i)); return r; });
  return n;
}
const m2Presentes = a => { if (a.presentes != null) return a.presentes; const p = a.pre; return p.siga == null && p.lista == null ? null : Math.max(0, (p.siga || 0) + (p.lista || 0) - (p.duas || 0)); };
const m2Anterior = a => DB.atas.filter(x => x !== a && x.tipo === a.tipo && ehM2(x) && x.data && (!a.data || x.data < a.data)).sort((x, y) => y.data.localeCompare(x.data))[0] || null;
const m2Casa = a => String(a.casa || '').trim() || DB.cad.ent.casa;
const m2End = a => { const e = DB.cad.ent; return String(a.endereco || '').trim() || `${e.rua}, ${e.num}, ${e.bairro}`; };
const m2RA = () => String(DB.cad.ent.ra || '').trim() || DB.cad.ent.regiao;
const m2De = a => a.tipo === 'RRP' ? `da Regional Administrativa ${m2RA()}` : `da Administração ${DB.cad.ent.regiao}${String(a.setor).trim() ? `, Setor ${String(a.setor).trim()}` : ''}`;
const m2Nome = a => `${M2_NOME[a.tipo]} (${a.tipo})${a.extra ? ' Extraordinária' : ''}`;
const m2Num = a => { const n = numeroReuniao(a), y = anoDe(a.data); return `${n && a.data ? String(n).padStart(2, '0') : '__'}/${y || '____'}`; };
const m2NN = i => String(i + 1).padStart(2, '0');
const m2Letra = j => String.fromCharCode(97 + (j % 26));

/* ---------- o texto ---------- */
const m2Min = t => { t = fimFrase(String(t || '').replace(/\s*\n+\s*/g, ' ')); return /^\p{Lu}(\p{Ll}|\s|$)/u.test(t) && !/^(Deus|Senhor|Santa|Congrega|Casa de Ora|Ir\b|Irm)/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t; };
const m2Cond = (t, p) => { t = m2Min(t); return !t ? '______' : new RegExp(`^${p}`, 'i').test(t) ? t : (p === '(à|ao|a|às|aos)\\s' ? 'a ' : 'de ') + t; };
function m2Valor(it) {
  const c = m2Min(it.cust).replace(/^com\s+/, '');
  return (it.v != null ? `, no valor ${it.mes ? 'mensal ' : ''}de até R$ ${fmtR(it.v)}` : '') + (c ? `, com ${c}` : '');
}
function m2TextoItem(a, it) {
  if (it.k === 'i') return m2Min(it.txt) || '______';
  if (it.k === 'p') {
    const cs = String(it.casa || '').trim() || m2Casa(a);
    return `os participantes foram informados de que a próxima ${a.tipo} será realizada em ${it.data ? dataExt(it.data) : '____ de __________ de ____'}, às ${it.hora ? horaEdital(it.hora) : '____'}, na Casa de Oração ${cs}`;
  }
  if (it.mao != null) return fimFrase(String(it.mao).replace(/\s*\n+\s*/g, ' ')) || '______';
  const o = m2Min(it.obj) || '______', v = m2Valor(it), A = '(à|ao|a|às|aos)\\s', D = '(de|do|da|dos|das)\\s';
  if (a.tipo === 'RRP') {
    const or = fimFrase(it.orig), ini = `${or ? or + ', ' : ''}${o}${v}`;
    if (it.res === 'pf') return `${ini}, com parecer técnico favorável, encaminhado à RRA para deliberação`;
    if (it.res === 'pr') return `${ini}, com parecer técnico favorável, condicionado ${m2Cond(it.cond, A)}, encaminhado à RRA para deliberação`;
    if (it.res === 'cp') return `${ini}, devolvido à Administração para complementação ${m2Cond(it.cond, D)}, com nova apreciação na próxima RRP`;
    if (it.res === 'pn') return `${ini}, com parecer técnico não favorável, encaminhado à RRA para conhecimento`;
    return `${ini}, ______`;
  }
  const RA = 'encaminhou o assunto à RA para análise e continuidade do fluxo competente, sem autorização de execução';
  switch (it.res) {
    case 'ap': return `a reunião aprovou ${o}${v}`;
    case 'co': return `a reunião aprovou ${o}${v}, ficando a execução condicionada ${m2Cond(it.cond, A)}`;
    case 'ne': return `a reunião aprovou o início da negociação para ${o}${v}, com retorno da proposta final para nova apreciação`;
    case 'na': return `a reunião não aprovou ${o}${v}`;
    case 'nv': return `a reunião apreciou ${o}${v}, e o assunto será deliberado na próxima reunião${String(it.cond || '').trim() ? `, após a complementação ${m2Cond(it.cond, D)}` : ''}`;
    case 'pf': return `a reunião deliberou sobre ${o}${v}, registrou parecer favorável e ${RA}`;
    case 'pr': return `a reunião deliberou sobre ${o}${v}, registrou parecer favorável, condicionado ${m2Cond(it.cond, A)}, e ${RA}`;
    case 'pn': return `a reunião deliberou sobre ${o}${v}, registrou parecer não favorável e encaminhou o assunto à RA para conhecimento, sem autorização de execução`;
    case 'ci': return `a reunião considerou ${o}${v}`;
  }
  return `a reunião ______ ${o}${v}`;
}
const m2TextoArea = (a, ar, i) => `${m2NN(i)}) ${fimFrase(ar.nome) || 'Assunto'}: ${ar.itens.length ? ar.itens.map((it, j) => (ar.itens.length > 1 ? m2Letra(j) + ') ' : '') + m2TextoItem(a, it)).join('; ') : '______'}`;
function m2Palavra(a) {
  const l = livroFrase(a.livro), c = String(a.capitulo || '').trim() || '____', vi = String(a.versoIni || '').trim(), vf = String(a.versoFim || '').trim();
  const v = vi && vf && vi !== vf ? `, versículos ${vi} a ${vf}` : vi ? `, versículo ${vi}` : '';
  if (/salmos/i.test(l)) return `no Livro dos Salmos, Salmo ${c}${v}`;
  return `${l ? 'n' + l.slice(1) : 'no ______'}, Capítulo ${c}${v}`;
}
// parágrafos da ata (texto puro)
function m2Paragrafos(a) {
  if (a.textoManual != null) return String(a.textoManual).split(/\n+/).map(x => x.trim()).filter(Boolean);
  const e = DB.cad.ent, p = m2Presentes(a);
  return [
    `Ata da ${m2Nome(a)} ${m2De(a)}, realizada na casa de oração ${m2Casa(a)}, à ${m2End(a)}, no dia ${a.data ? dataExt(a.data) : '____ de __________ de ____'}, com início às ${a.hora ? horaEdital(a.hora) : '____'} e ${p == null ? '____' : p} participantes. A reunião foi aberta em nome do Senhor Jesus com o hino ${String(a.hino || '').trim() || '____'} e uma oração. O Senhor enviou a sua Santa Palavra, registrada ${m2Palavra(a)}. Os seguintes assuntos foram tratados entre os presentes, conforme apresentação realizada:`,
    (a.areas.length ? a.areas.map((ar, i) => m2TextoArea(a, ar, i)).join('; ') : '______') + '.' + (a.anexo ? ' A apresentação realizada em reunião faz parte desta ata.' : ''),
    `Nada mais havendo para ser tratado e não havendo manifestações adicionais, a reunião foi encerrada às ${a.horaFim ? horaEdital(a.horaFim) : '____'} com oração de agradecimento, despedindo-se todos com a Santa Paz de Deus. Para constar, lavrou-se a presente ata, que após lida e aprovada, será assinada pelo irmão Ancião que presidiu e pelo irmão ${m2QuemRedige(a).cargo} que a redigiu.`,
    `${e.regiao}, ${a.data ? dataExt(a.data) : '____ de __________ de ____'}.`
  ];
}
function m2QuemRedige(a) { const l = lavraReuniao(a); return { nome: l.nome, cargo: a.lavra === 'outro' ? (String(a.lavraCargo || '').trim() || 'Secretário') : a.lavra === 'secretario' ? 'Secretário' : 'Vice-Secretário' }; }
const m2TextoHTML = a => m2Paragrafos(a).map(p => `<p>${esc(p)}</p>`).join('');
const m2Titulo = a => `ATA nº ${m2Num(a)} – ${dataBR(a.data)}`;

/* ---------- conferência: {nivel, txt, et (etapa 1 a 3), ar (área)} ---------- */
function m2Conferir(a) {
  const r = [], add = (et, nivel, txt, ar) => r.push({ et, nivel, txt, ar });
  if (!a.data) add(1, 'er', 'Falta a data');
  if (!a.hora) add(1, 'al', 'Falta o horário de início');
  if (!String(a.anciao || '').trim()) add(1, 'er', 'Falta o ancião que preside');
  if (!m2QuemRedige(a).nome) add(1, 'er', 'Falta o secretário que redige');
  if (!a.areas.length) add(1, 'er', 'A pauta está vazia');
  const min = a.areas.reduce((s, x) => s + (x.min || 0), 0);
  if (min > M2_LIMITE[a.tipo]) add(1, 'al', `A pauta passa de ${M2_LIMITE[a.tipo] / 60} horas`);
  if (a.data && DB.atas.some(x => x !== a && x.tipo === a.tipo && x.data === a.data)) add(1, 'al', `Já existe outra ${a.tipo} nesta data`);
  if (m2Presentes(a) == null) add(2, 'al', 'Falta o número de presentes');
  if (!String(a.hino || '').trim()) add(2, 'al', 'Falta o hino');
  if (!String(a.livro || '').trim() || !String(a.capitulo || '').trim()) add(2, 'al', 'Falta a Palavra');
  a.areas.forEach((ar, i) => {
    const n = `${m2NN(i)}) ${fimFrase(ar.nome) || 'Área sem nome'}`;
    if (!ar.itens.length) add(2, 'al', `${n}: nada escrito`, i);
    ar.itens.forEach((it, j) => {
      const q = ar.itens.length > 1 ? `${n}, ${m2Letra(j)}` : n;
      if (it.k === 'i') { if (!String(it.txt || '').trim()) add(2, 'al', `${q}: informe em branco`, i); return; }
      if (it.k === 'p') { if (!it.data) add(2, 'al', 'Falta a data da próxima reunião', i); return; }
      if (it.mao != null) { if (!String(it.mao).trim()) add(2, 'al', `${q}: texto em branco`, i); return; }
      if (!String(it.obj || '').trim()) add(1, 'al', `${q}: falta dizer qual é o assunto`, i);
      if (!it.res || !m2Opcoes(a, it).includes(it.res)) add(2, 'er', `${q}: falta o resultado`, i);
      else if (['co', 'pr', 'cp'].includes(it.res) && !String(it.cond || '').trim()) add(2, 'al', `${q}: falta ${it.res === 'cp' ? 'o que complementar' : it.res === 'pr' ? 'a ressalva' : 'a condição'}`, i);
    });
  });
  if (!a.horaFim) add(3, 'al', 'Falta o horário de término');
  else if (a.hora && a.horaFim <= a.hora) add(3, 'al', 'O término está antes do início');
  if (!a.aprovada) add(3, 'al', 'Marcar quando a ata for lida e aprovada');
  if (m2Paragrafos(a).join(' ').length > 9000) add(3, 'al', 'A ata pode passar de uma folha frente e verso');
  if (!compIgual(a)) add(3, 'al', 'O cadastro mudou depois desta ata');
  return r;
}
const m2FaltaEt = (a, et) => conferir(a).filter(c => c.et === et && !/aprovada$|pode passar|cadastro mudou/.test(c.txt)).length;

/* ---------- quadro do ano ---------- */
let QUADRO = true, ANO_Q = null, BUSCA_R = '', ETAPAS = {}, AREA_AB = null;
function m2CalLocal(ano) { try { const c = JSON.parse(localStorage.getItem(CHAVE_CAL) || 'null'); return c && anoCal(c) === ano ? c : null; } catch (e) { return null; } }
function abrirQuadro() { QUADRO = true; AREA_AB = null; desenharTudo(); window.scrollTo(0, 0); }
function m2AbrirPrimeiro(cal, tipo, data, hora, n) { novaReuniao(tipo, { data, hora, n }); }
function quadroHTML() {
  const reu = doGrupo('reu'), hj = hojeISO(), anoH = +hj.slice(0, 4), tipos = ['RLA', 'RRP', 'RLM'];
  const calLoc = (() => { try { return anoCal(JSON.parse(localStorage.getItem(CHAVE_CAL) || 'null')); } catch (e) { return 0; } })();
  const anos = new Set(reu.map(a => anoDe(a.data)).filter(Boolean)); if (calLoc) anos.add(calLoc); anos.add(anoH);
  const ls = [...anos].sort((x, y) => x - y);
  if (!ls.includes(ANO_Q)) {   // abre no ano da próxima reunião
    const futuras = reu.filter(a => a.data >= hj).map(a => anoDe(a.data)); let prox = futuras.length ? Math.min(...futuras) : null;
    if (!prox && calLoc) { const c = m2CalLocal(calLoc); if (tipos.some(t => reunioesNoCalendario(c, t).some(r => r.data >= hj))) prox = calLoc; }
    ANO_Q = prox || (reu.length ? Math.max(...reu.map(a => anoDe(a.data) || 0)) || anoH : anoH);
  }
  const cal = m2CalLocal(ANO_Q), k = ls.indexOf(ANO_Q);
  const dia = iso => { const p = partesData(iso); return p ? `<span class="v-dia">${p.d}<small>${MESES[p.m - 1].slice(0, 3)}</small></span>` : '<span class="v-dia">–<small>data</small></span>'; };
  const abertas = reu.filter(a => anoDe(a.data) === ANO_Q && conferir(a).length).sort((x, y) => Math.abs(new Date(x.data) - new Date(hj)) - Math.abs(new Date(y.data) - new Date(hj)));
  const dest = abertas[0] && abertas[0].id;
  const linhas = tipos.map(t => {
    const its = reu.filter(a => a.tipo === t && anoDe(a.data) === ANO_Q).map(a => ({ a, data: a.data }));
    if (cal) reunioesNoCalendario(cal, t).forEach((r, i) => { if (!its.some(x => x.data === r.data)) its.push({ data: r.data, hora: r.hora, n: i + 1 }); });
    its.sort((x, y) => x.data.localeCompare(y.data));
    if (!its.length && t === 'RRP') return '';
    const cards = its.map(x => {
      if (!x.a) return `<button type="button" class="q-c vz" onclick="novaReuniao('${t}',{data:'${x.data}',hora:'${x.hora || ''}',n:${x.n}})">${dia(x.data)}<b>${x.n}ª ${t}</b><small>Do calendário anual</small><em class="${x.data < hj ? 'er' : 'gd'}">${x.data < hj ? 'Falta fazer a ata' : 'Começar'}</em></button>`;
      const c = conferir(x.a), n = c.length, ass = ehM2(x.a) ? x.a.areas.length : x.a.assuntos.length, dec = ehM2(x.a) ? x.a.areas.reduce((s, r) => s + r.itens.filter(i => i.k === 'd').length, 0) : 0;
      return `<button type="button" class="q-c${x.a.id === dest ? ' on' : ''}" onclick="abrirAta('${x.a.id}')">${dia(x.data)}<b>${numeroReuniao(x.a) || ''}ª ${t}${x.a.extra ? ' extraordinária' : ''}</b><small>${ass} ${ehM2(x.a) ? 'áreas' : 'assuntos'}${dec ? `, ${dec} para decidir` : ''}</small><em class="${n ? '' : 'ok'}">${n ? (n === 1 ? 'Falta 1 item' : `Faltam ${n} itens`) : 'Pronta'}</em></button>`;
    }).join('');
    return `<div class="q-l"><h3>${t}<small>${t === 'RLA' ? 'Administrativa' : t === 'RLM' ? 'Ministerial' : 'Regional Prévia'}</small></h3><div class="q-g">${cards || `<p class="q-n">Nenhuma ${t} em ${ANO_Q}${cal ? ' no calendário anual' : ''}.</p>`}<button type="button" class="q-c mais-q" onclick="novaReuniao('${t}')">${ICO('plus')}<b>Outra ${t}</b></button></div></div>`;
  }).join('');
  const semData = reu.filter(a => !anoDe(a.data));
  return `<div class="q-top"><h2>Reuniões de ${ANO_Q}</h2><div>${k > 0 ? `<button type="button" onclick="ANO_Q=${ls[k - 1]};desenharEditor()">${ICO('chevron-left')}${ls[k - 1]}</button>` : ''}${k < ls.length - 1 ? `<button type="button" onclick="ANO_Q=${ls[k + 1]};desenharEditor()">${ls[k + 1]}${ICO('chevron-right')}</button>` : ''}${linhas.includes('<h3>RRP') ? '' : `<button type="button" onclick="novaReuniao('RRP')">${ICO('plus')}RRP</button>`}</div></div>
    ${linhas}
    ${semData.length ? `<div class="q-l"><h3>Sem data</h3><div class="q-g">${semData.map(a => `<button type="button" class="q-c" onclick="abrirAta('${a.id}')">${dia('')}<b>${a.tipo}</b><em class="er">Falta a data</em></button>`).join('')}</div></div>` : ''}
    <section class="cx-m"><h3>Procurar nas atas</h3><input type="search" id="buscaR" value="${esc(BUSCA_R)}" placeholder="Um assunto, uma localidade ou um nome" aria-label="Procurar nas atas" oninput="BUSCA_R=this.value;document.getElementById('buscaRs').innerHTML=m2Buscar()"><div id="buscaRs">${m2Buscar()}</div></section>`;
}
function m2Buscar() {
  const q = norm(BUSCA_R); if (q.length < 3) return '';
  const out = [];
  doGrupo('reu').slice().sort((x, y) => String(y.data).localeCompare(String(x.data))).forEach(a => {
    const l = ehM2(a) ? (a.textoManual != null ? [['Texto da ata', a.textoManual, null]] : a.areas.flatMap((ar, i) => ar.itens.map(it => [ar.nome, m2TextoItem(a, it), i]))) : a.assuntos.map(s => [s.titulo, s.texto || (s.tes && s.tes.obs) || '', null]);
    l.forEach(([t, x, i]) => { if (norm(t + ' ' + x).includes(q)) out.push({ a, t, x, i }); });
  });
  if (!out.length) return '<p class="q-n">Nada encontrado nas atas de reuniões.</p>';
  const marca = t => { const b = norm(t); if (b.length !== t.length) return esc(t); const p = b.indexOf(q); return p < 0 ? esc(t) : esc(t.slice(0, p)) + '<mark>' + esc(t.slice(p, p + q.length)) + '</mark>' + esc(t.slice(p + q.length)); };
  return out.slice(0, 40).map(o => `<button type="button" class="q-r" onclick="abrirAta('${o.a.id}');${o.i == null ? '' : `irEtapa(2,${o.i})`}"><b>${dataBR(o.a.data)}</b><small>${o.a.tipo}, ${esc(o.t)}</small><span>${marca(String(o.x))}</span></button>`).join('') + (out.length > 40 ? `<p class="q-n">E mais ${out.length - 40}. Escreva mais para achar melhor.</p>` : '');
}

/* ---------- criar ---------- */
function m2Nova(tipo, cal) {
  const a = normalizarReuniao({ tipo, modelo: 2, conduz: '' });
  const ult = DB.atas.filter(x => x.tipo === tipo && ehM2(x)).sort((x, y) => String(y.data).localeCompare(String(x.data)))[0];
  if (ult) {
    ['hora', 'casa', 'endereco', 'setor', 'lavra', 'lavraNome', 'lavraCargo', 'anexo', 'faixa'].forEach(k => { a[k] = ult[k]; });
    a.opc = clone(ult.opc);
    // a mesma pauta da anterior: áreas, quem apresenta e tempo; os textos voltam ao modelo
    a.areas = ult.areas.map(x => { const d = m2DefArea(tipo, x.nome), n = d ? m2Area(d, tipo) : { itens: [m2Item('i')] }; return { nome: x.nome, quem: x.quem, min: x.min, pauta: x.pauta, itens: n.itens }; });
  } else {
    const ant = DB.atas.filter(x => x.tipo === tipo).sort((x, y) => String(y.data).localeCompare(String(x.data)))[0];
    if (ant) ['hora', 'lavra', 'lavraNome', 'lavraCargo'].forEach(k => { a[k] = ant[k]; });
    a.areas = M2_AREAS[tipo].filter(d => !M2_FORA[tipo].includes(d[0])).map(d => m2Area(d, tipo));
  }
  if (cal && cal.data) { a.data = cal.data; if (cal.hora) a.hora = cal.hora; a.numero = cal.n || null; a.numeroCal = !!cal.n; a.horaCal = cal.hora || ''; }
  return a;
}
// ata antiga (assuntos corridos) → modelo novo, com volta
function m2Converter() {
  const a = ATA(); if (!a || !M2_TIPOS.includes(a.tipo) || ehM2(a)) return;
  const antes = clone(a);
  const n = normalizarReuniao(Object.assign(clone(a), { modelo: 2, textoManual: null, areas: a.assuntos.filter(s => !/^pauta/i.test(s.titulo)).map(s => {
    const d = m2DefArea(a.tipo, String(s.titulo).replace(/^setor (de )?/i, ''));
    return { nome: d ? d[0] : s.titulo, quem: '', min: null, pauta: d ? d[1] : '', itens: [m2Item('i', { txt: s.texto || (s.tes ? M2_AREAS.RLA[0][2] : d && d[2]) || '' })] };
  }) }));
  DB.atas[DB.atas.indexOf(a)] = n; guardar(); desenharTudo();
  UI.toast('Ata passada para o modelo novo.', { type: 'ok', action: { label: 'Desfazer', icon: 'undo', fn: () => { const i = DB.atas.findIndex(x => x.id === antes.id); if (i >= 0) { DB.atas[i] = normalizarAta(antes); guardar(); desenharTudo(); } } } });
}

/* ---------- mexer na pauta ---------- */
function irEtapa(n, ar) {
  const a = ATA(); if (!a) return; ETAPAS[a.id] = n; if (ar != null) AREA_AB = ar; desenharEditor();
  if (ar != null) { const el = document.querySelector(`.ar-m[data-ar="${ar}"]`); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  else { const v = document.querySelector('.et-m'), t = (document.querySelector('.vt') || {}).offsetHeight || 0; if (v && v.getBoundingClientRect().top < t) window.scrollTo({ top: v.getBoundingClientRect().top + scrollY - t - 8 }); }
}
function togArea(i) { AREA_AB = AREA_AB === i ? null : i; desenharEditor(); if (AREA_AB != null) { const el = document.querySelector(`.ar-m[data-ar="${i}"]`), t = (document.querySelector('.vt') || {}).offsetHeight || 0; if (el && el.getBoundingClientRect().top < t) window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - t - 10 }); } }
function m2AddArea(nome) {
  const a = ATA(), d = nome && m2DefArea(a.tipo, nome), ar = d ? m2Area(d, a.tipo) : { nome: '', quem: '', min: null, pauta: '', itens: [m2Item('i')] };
  let p = a.areas.length;
  if (d) { const L = M2_AREAS[a.tipo], ord = L.indexOf(d); p = a.areas.findIndex(x => { const k = L.indexOf(m2DefArea(a.tipo, x.nome)); return k > ord; }); if (p < 0) p = a.areas.length; }
  else if (p && /^secretaria$/i.test(a.areas[p - 1].nome)) p--;   // a Secretaria fecha a pauta
  a.areas.splice(p, 0, ar); AREA_AB = p; guardar(); desenharEditor();
  const f = document.querySelector(`.ar-m[data-ar="${p}"] ${d ? 'input,textarea' : 'input'}`); if (f) f.focus();
}
function m2RemArea(i) { const a = ATA(), [x] = a.areas.splice(i, 1); AREA_AB = null; guardar(); desenharEditor(); UI.toast(`“${fimFrase(x.nome) || 'Área'}” saiu da pauta.`, { action: { label: 'Desfazer', icon: 'undo', fn: () => { a.areas.splice(i, 0, x); guardar(); desenharEditor(); } } }); }
function m2MovArea(i, d) { const l = ATA().areas, j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; AREA_AB = j; guardar(); desenharEditor(); }
function m2AddItem(i, k) { const ar = ATA().areas[i]; ar.itens.push(m2Item(k)); guardar(); desenharEditor(); const l = document.querySelectorAll(`.ar-m[data-ar="${i}"] .im-m`), u = l[l.length - 1], f = u && u.querySelector('textarea,input'); if (f) f.focus(); }
function m2RemItem(i, j) { const ar = ATA().areas[i], [x] = ar.itens.splice(j, 1); guardar(); desenharEditor(); UI.toast('Item removido.', { action: { label: 'Desfazer', icon: 'undo', fn: () => { ar.itens.splice(j, 0, x); guardar(); desenharEditor(); } } }); }
function m2MovItem(i, j, d) { const l = ATA().areas[i].itens, k = j + d; if (k < 0 || k >= l.length) return; [l[j], l[k]] = [l[k], l[j]]; guardar(); desenharEditor(); }
function m2Res(i, j, r) { const it = ATA().areas[i].itens[j]; it.res = it.res === r ? '' : r; guardar(); desenharEditor(); }
function m2Tipo(i, j, t) { const a = ATA(), it = a.areas[i].itens[j]; it.t = t; if (it.res && !m2Opcoes(a, it).includes(it.res)) it.res = ''; guardar(); desenharEditor(); }
function m2Mao(i, j, liga) { const a = ATA(), it = a.areas[i].itens[j]; if (liga) { it.mao = null; const t = m2TextoItem(a, it); it.mao = t; } else it.mao = null; guardar(); desenharEditor(); }
function m2Proxima() {
  const a = ATA(), it = a.areas.flatMap(x => x.itens).find(x => x.k === 'p'); if (!it) return;
  (async () => {
    const ano = anoDe(a.data) || +hojeISO().slice(0, 4), base = a.data || hojeISO(); let r = null;
    for (const y of [ano, ano + 1]) { const c = await calendarioDoAno(y); if (c) r = reunioesNoCalendario(c, a.tipo).find(x => x.data > base); if (r) break; }
    if (!r) { UI.toast(`Não achei a próxima ${a.tipo} no calendário anual.`, 'info'); return; }
    it.data = r.data; it.hora = r.hora || a.hora; guardar(); desenharEditor();
  })();
}
// o que ficou pendente na reunião anterior e ainda não está nesta pauta
function m2Voltam(a) {
  const u = m2Anterior(a); if (!u) return [];
  const tem = new Set(a.areas.flatMap(x => x.itens).filter(x => x.k === 'd').map(x => norm(x.obj)));
  const nao = new Set(a.semVolta || []);
  return u.areas.flatMap(ar => ar.itens.filter(it => it.k === 'd' && ['ne', 'nv', 'co', 'cp', ...(u.extra ? ['ap', 'na', 'pf', 'pr', 'pn'] : [])].includes(it.res) && String(it.obj).trim() && !tem.has(norm(it.obj)) && !nao.has(norm(it.obj))).map(it => ({ ar, it, u })));
}
function m2Trazer(k) {
  const a = ATA(), x = m2Voltam(a)[k]; if (!x) return;
  let i = a.areas.findIndex(y => norm(y.nome) === norm(x.ar.nome));
  if (i < 0) { const d = m2DefArea(a.tipo, x.ar.nome); a.areas.push(d ? m2Area(d, a.tipo) : { nome: x.ar.nome, quem: x.ar.quem, min: null, pauta: x.ar.pauta, itens: [] }); i = a.areas.length - 1; }
  a.areas[i].itens.push(m2Item('d', { obj: x.it.obj, t: x.it.t, v: x.it.v, mes: x.it.mes, cust: x.it.cust, orig: x.it.orig }));
  AREA_AB = i; guardar(); desenharEditor(); UI.toast('Assunto trazido para esta pauta.', 'ok');
}
function m2SemVolta(k) { const a = ATA(), x = m2Voltam(a)[k]; if (!x) return; a.semVolta = (a.semVolta || []).concat(norm(x.it.obj)); guardar(); desenharEditor(); }

/* ---------- editor ---------- */
const cxM = (tit, corpo, dir) => `<section class="cx-m"><h3>${tit}${dir || ''}</h3>${corpo}</section>`;
const m2TA = (b, v, ph, rot) => `<textarea class="cresce" rows="1" data-b="${b}" placeholder="${esc(ph || '')}" aria-label="${esc(rot || ph || '')}">${esc(v == null ? '' : v)}</textarea>`;
const m2Opt = ks => (v, a) => ks.map(k => `<option value="${k}"${v === k ? ' selected' : ''}>${CARGO_ROT[k]}${a.comp.cargos[k] ? ': ' + esc(a.comp.cargos[k]) : ' (vago)'}</option>`).join('');
function reuniaoHTML(a) {   // título, etapas e a etapa aberta (vale para as atas antigas e a RLM também)
  const conf = conferir(a), novo = ehM2(a);
  if (!ETAPAS[a.id]) ETAPAS[a.id] = !a.data || a.data > hojeISO() ? 1 : conf.some(c => c.et === 2) || !novo ? 2 : 3;
  const et = ETAPAS[a.id], n = [1, 2, 3].map(e => novo ? m2FaltaEt(a, e) : null);
  const ab = (e, r, s) => `<button type="button" role="tab" aria-selected="${et === e}" class="${et === e ? 'on' : ''}" onclick="irEtapa(${e})"><b>${r}</b><small data-d="et:${e}">${novo ? m2RotEt(n[e - 1]) : s}</small></button>`;
  const corpo = novo ? (et === 1 ? m2Antes(a) : et === 2 ? m2Durante(a) : m2Fechar(a))
    : et === 1 ? blocoReuniao(a) + blocoPessoas(a) : et === 2 ? blocoAbertura(a) + blocoAssuntos(a) : blocoFaltas(conf) + blocoDocReuniao(a) + blocoTexto(a);
  const vira = !novo && M2_TIPOS.includes(a.tipo) ? `<div class="av-m">${ICO('info')}<span>Esta ata está no modelo antigo. Se ela ainda não foi assinada, dá para passar para o modelo novo da RLA.</span><button type="button" onclick="m2Converter()">Passar para o modelo novo</button></div>` : '';
  return `<div class="tp-m"><button type="button" class="vol" onclick="abrirQuadro()">${ICO('arrow-left')}<span>Reuniões</span></button><h2 data-d="tit-m">${m2Cabeca(a)}</h2>
      <div class="menu" id="menuAta"><button type="button" onclick="togMenu(event,'menuAta')" aria-label="Mais opções">Mais${ICO('chevron-down')}</button><div class="menu-box"><button type="button" onclick="duplicarAta()">${ICO('copy')}Duplicar esta ata</button><button type="button" class="danger" onclick="excluirAta()">${ICO('trash')}Excluir esta ata</button></div></div></div>
    ${vira}<div class="et-m" role="tablist">${ab(1, 'Antes', 'Data e quem preside')}${ab(2, 'Na reunião', 'Palavra e assuntos')}${ab(3, 'Para fechar', 'Conferir e gerar')}</div><div class="pn-m${novo ? '' : ' ant'}">${corpo}</div>`;
}
const m2RotEt = n => n ? `<span class="er">${n === 1 ? 'Falta 1' : 'Faltam ' + n}</span>` : '<span class="ok">Completo</span>';
const m2Cabeca = a => `${numeroReuniao(a) && a.data ? numeroReuniao(a) + 'ª ' : ''}${a.tipo}${a.extra ? ' extraordinária' : ''}${a.data ? ', ' + dataExt(a.data) : ', sem data'}`;
const blocoFaltas = conf => conf.length ? cxM('O que falta', `<ul class="fal">${conf.map(c => `<li class="${c.nivel}">${c.et ? `<button type="button" onclick="irEtapa(${c.et}${c.ar != null ? ',' + c.ar : ''})">${esc(c.txt)}${ICO('chevron-right')}</button>` : `<span>${esc(c.txt)}</span>`}</li>`).join('')}</ul>`) : `<div class="av-m ok">${ICO('check-circle')}<span>Tudo preenchido e conferido.</span></div>`;

function m2Antes(a) {
  const e = DB.cad.ent, auto = numeroAuto(a), v = m2Voltam(a);
  return cxM('Quando e quem preside', `<div class="gm">
      ${campo('Data', `<input type="date" data-b="a:data" data-r="ed" value="${esc(a.data)}">`)}
      ${campo('Início', `<input type="time" data-b="a:hora" value="${esc(a.hora)}">`)}
      ${campo('Número da ata no ano', `<input inputmode="numeric" data-b="a:numero" data-t="int" data-r="ed" value="${a.numero || ''}" placeholder="${auto || 'ex.: 1'}">`)}
      ${campo('Ancião que preside', inp('a:anciao', a.anciao, `list="dlAnciaes" placeholder="${DB.cad.anciaes.length ? 'Escolha ou digite' : 'Nome do ancião'}"`), 'l2')}
      ${campo('Casa de oração', inp('a:casa', a.casa, `placeholder="${esc(e.casa)}"`))}
    </div><div class="bts"><button type="button" onclick="puxarCalendario()">${ICO('calendar')}Puxar do calendário anual</button></div>
    <details class="mais-d"${M2_MAIS ? ' open' : ''} ontoggle="M2_MAIS=this.open"><summary>Endereço, setor, secretário e reunião extraordinária${ICO('chevron-down')}</summary><div class="gm">
      ${campo('Endereço <small>(se não for a sede)</small>', inp('a:endereco', a.endereco, `placeholder="${esc(`${e.rua}, ${e.num}, ${e.bairro}`)}"`), 'l2')}
      ${a.tipo === 'RLA' ? campo('Setor <small>(se houver)</small>', inp('a:setor', a.setor, 'placeholder="Sem setor"')) : ''}
      ${campo('Regional Administrativa', inp('c:ent.ra', e.ra || '', `placeholder="${esc(e.regiao)}"`))}
      ${campo('Quem redige a ata', `<select data-b="a:lavra" data-r="ed">${m2Opt(['secretario', 'vs1', 'vs2'])(a.lavra, a)}<option value="outro"${a.lavra === 'outro' ? ' selected' : ''}>Outro irmão</option></select>`, 'l2')}
      ${a.lavra === 'outro' ? campo('Nome de quem redige', inp('a:lavraNome', a.lavraNome, 'list="dlPessoas" placeholder="Nome"')) : ''}
      <label class="ck l2"><input type="checkbox" data-b="a:extra" data-r="ed"${a.extra ? ' checked' : ''}><span>Reunião extraordinária</span></label>
    </div></details>`)
    + (v.length ? cxM('Ficou da reunião passada', `<ul class="volta">${v.map((x, k) => `<li><span><b>${esc(cap(fimFrase(x.it.obj)))}</b><small>${esc(x.ar.nome)}, ${M2_RES[x.it.res][1]} em ${dataBR(x.u.data)}</small></span><button type="button" class="primary" onclick="m2Trazer(${k})">Trazer para a pauta</button><button type="button" onclick="m2SemVolta(${k})">Já resolvido</button></li>`).join('')}</ul>`) : '')
    + cxM('Pauta', m2ListaAreas(a, 1), `<span class="r" data-d="min-m">${m2Tempo(a)}</span>`)
    + cxM('Para levar na reunião', `<div class="docs">
        <div><b>Pauta</b><small>FOR.PRES.02, para validar com o ancião</small>${m2Bts('pauta')}</div>
        <div><b>Lista de presença complementar</b><small>FOR.PRES.01, para quem não registra no SIGA. <label>Folhas <input inputmode="numeric" data-b="a:opc.presenca" data-t="int" value="${a.opc.presenca ?? 1}"></label></small>${m2Bts('lista')}</div>
        <div><b>Ata pré-redigida</b><small>FOR.SEC.02, com o que já está na pauta</small>${m2Bts('ata')}</div></div>`)
    + m2Continuar(2, 'Seguir para a reunião');
}
let M2_MAIS = false;
const m2Continuar = (n, r) => `<div class="seg"><button type="button" class="primary" onclick="irEtapa(${n})">${r}${ICO('chevron-right')}</button></div>`;
const m2Bts = q => `<span class="bts"><button type="button" onclick="gerarDoc('${q}')">${ICO('print')}PDF</button><button type="button" onclick="gerarDoc('${q}','word')">${ICO('file')}Word</button><button type="button" onclick="gerarDoc('${q}','ver')">${ICO('eye')}Ver</button></span>`;
const m2Tempo = a => { const m = a.areas.reduce((s, x) => s + (x.min || 0), 0); return m ? `<span class="${m > M2_LIMITE[a.tipo] ? 'er' : ''}">${Math.floor(m / 60) ? Math.floor(m / 60) + 'h' : ''}${m % 60 ? String(m % 60).padStart(m >= 60 ? 2 : 1, '0') + (m >= 60 ? '' : ' min') : ''} de ${M2_LIMITE[a.tipo] / 60}h</span>` : `Limite de ${M2_LIMITE[a.tipo] / 60} horas`; };

function m2ListaAreas(a, et) {
  const conf = conferir(a);
  const tem = new Set(a.areas.map(x => norm(x.nome))), falta = M2_AREAS[a.tipo].filter(d => !tem.has(norm(d[0])));
  return `<div class="ars">${a.areas.map((ar, i) => {
    const ab = AREA_AB === i, f = conf.filter(c => c.ar === i && c.et === et);
    return `<div class="ar-m${ab ? ' on' : ''}" data-ar="${i}"><button type="button" class="ar-h" aria-expanded="${ab}" onclick="togArea(${i})"><i class="${f.length ? 'er' : et === 2 ? 'ok' : ''}" data-d="num:${i}">${i + 1}</i><span><b data-d="nm:${i}">${esc(ar.nome || 'Área sem nome')}</b><small data-d="res:${i}">${m2ResumoArea(a, ar, et)}</small></span>${ICO(ab ? 'chevron-down' : 'chevron-right')}</button>${ab ? `<div class="ar-c">${et === 1 ? m2AreaPauta(a, ar, i) : m2AreaTexto(a, ar, i)}</div>` : ''}</div>`;
  }).join('') || '<p class="q-n">A pauta está vazia. Escolha as áreas abaixo.</p>'}</div>
  <div class="chips">${falta.map(d => `<button type="button" onclick="m2AddArea('${d[0]}')">${ICO('plus')}${d[0]}</button>`).join('')}<button type="button" onclick="m2AddArea()">${ICO('plus')}Outra área</button></div>`;
}
function m2ResumoArea(a, ar, et) {
  if (et === 1) {
    const d = ar.itens.filter(x => x.k === 'd');
    return esc([ar.pauta, d.length ? (d.length === 1 ? '1 assunto para decidir' : `${d.length} assuntos para decidir`) : '', [ar.quem, ar.min ? ar.min + ' min' : ''].filter(Boolean).join(', ')].filter(Boolean).join('. '));
  }
  return ar.itens.length ? ar.itens.map((it, j) => (ar.itens.length > 1 ? `${m2Letra(j)}) ` : '') + (it.k === 'd' && !it.res && it.mao == null ? `${esc(cap(m2Min(it.obj)) || 'Assunto sem nome')} <span class="er">falta o resultado</span>` : esc(cap(m2TextoItem(a, it))))).join('<br>') : 'Nada escrito';
}
const m2AcoesArea = (a, i) => `<div class="ac-m"><button type="button" class="primary" onclick="togArea(${i})">${ICO('check')}Pronto</button><button type="button" onclick="m2MovArea(${i},-1)"${i ? '' : ' disabled'}>${ICO('arrow-up')}Subir</button><button type="button" onclick="m2MovArea(${i},1)"${i < a.areas.length - 1 ? '' : ' disabled'}>${ICO('arrow-down')}Descer</button><button type="button" class="danger" onclick="m2RemArea(${i})">${ICO('trash')}Tirar da pauta</button></div>`;
function m2AreaPauta(a, ar, i) {
  return `<div class="gm">${campo('Área', inp(`a:areas.${i}.nome`, ar.nome, 'placeholder="Nome da área"'))}${campo('Quem apresenta', inp(`a:areas.${i}.quem`, ar.quem, 'list="dlPessoas" placeholder="Nome"'))}${campo('Minutos', `<input inputmode="numeric" data-b="a:areas.${i}.min" data-t="int" value="${ar.min || ''}" placeholder="ex.: 10">`)}
    ${campo('O que será apresentado', m2TA(`a:areas.${i}.pauta`, ar.pauta, 'Em poucas palavras'), 'lt')}</div>
    ${ar.itens.map((it, j) => it.k === 'd' ? m2Decidir(a, i, j, it, false) : '').join('')}
    <div class="bts"><button type="button" onclick="m2AddItem(${i},'d')">${ICO('plus')}Assunto para decidir</button></div>${m2AcoesArea(a, i)}`;
}
function m2AreaTexto(a, ar, i) {
  return ar.itens.map((it, j) => {
    const L = ar.itens.length > 1 ? `<i>${m2Letra(j)})</i> ` : '', mv = ar.itens.length > 1 ? `<button type="button" class="ib" title="Subir" aria-label="Subir" onclick="m2MovItem(${i},${j},-1)"${j ? '' : ' disabled'}>${ICO('arrow-up')}</button><button type="button" class="ib" title="Descer" aria-label="Descer" onclick="m2MovItem(${i},${j},1)"${j < ar.itens.length - 1 ? '' : ' disabled'}>${ICO('arrow-down')}</button>` : '';
    const tira = `<span class="ib-g">${mv}<button type="button" class="ib" title="Remover" aria-label="Remover este item" onclick="m2RemItem(${i},${j})">${ICO('trash')}</button></span>`;
    if (it.k === 'i') return `<div class="im-m"><h4>${L}Informe${tira}</h4>${m2TA(`a:areas.${i}.itens.${j}.txt`, it.txt, /^novas/i.test(ar.nome) ? 'ex.: foram apresentados os irmãos Fulano (Engenharia) e Beltrano (Patrimônio)' : 'O fato, em uma frase curta', 'Texto do informe')}</div>`;
    if (it.k === 'p') return `<div class="im-m"><h4>${L}Próxima ${a.tipo}${tira}</h4><div class="gm">${campo('Data', `<input type="date" data-b="a:areas.${i}.itens.${j}.data" value="${esc(it.data)}">`)}${campo('Horário', `<input type="time" data-b="a:areas.${i}.itens.${j}.hora" value="${esc(it.hora)}">`)}${campo('Casa de oração', inp(`a:areas.${i}.itens.${j}.casa`, it.casa, `placeholder="${esc(m2Casa(a))}"`))}</div><div class="bts"><button type="button" onclick="m2Proxima()">${ICO('calendar')}Puxar a próxima do calendário</button></div></div>`;
    return m2Decidir(a, i, j, it, true, L, tira);
  }).join('') + `<div class="bts"><button type="button" onclick="m2AddItem(${i},'i')">${ICO('plus')}Informe</button><button type="button" onclick="m2AddItem(${i},'d')">${ICO('plus')}Assunto para decidir</button></div>${m2AcoesArea(a, i)}`;
}
function m2Decidir(a, i, j, it, comRes, L, tira) {
  const b = `a:areas.${i}.itens.${j}`, gs = [...new Set(M2_CAMINHOS.map(c => c[1]))], cam = m2Cam(it.t);
  const tipo = a.tipo === 'RRP' ? campo('De onde veio', m2TA(b + '.orig', it.orig, 'ex.: Administração Farol, Ata RLA nº 02/2027, item 05b', 'De onde veio'), 'l2')
    : campo('Tipo do assunto', `<select aria-label="Tipo do assunto" onchange="m2Tipo(${i},${j},this.value)"><option value="">Simples gestão (rotina, a RLA decide)</option>${gs.map(g => `<optgroup label="${g}">${M2_CAMINHOS.filter(c => c[1] === g).map(c => `<option value="${c[0]}"${it.t === c[0] ? ' selected' : ''}>${esc(c[2])}</option>`).join('')}</optgroup>`).join('')}</select>`, 'l2');
  const cond = M2_COND[it.res];
  return `<div class="im-m dec"><h4>${L || ''}Assunto para decidir${tira || `<span class="ib-g"><button type="button" class="ib" title="Remover" aria-label="Remover este assunto" onclick="m2RemItem(${i},${j})">${ICO('trash')}</button></span>`}</h4>
    ${it.mao != null && comRes ? '' : `<div class="gm">${campo('Assunto e local', m2TA(b + '.obj', it.obj, 'ex.: a substituição das calhas da Casa de Oração do Farol'), 'lt')}${tipo}
      ${campo('Valor até (R$)', `<input class="num" inputmode="decimal" data-b="${b}.v" data-t="money" value="${fmtR(it.v)}" placeholder="Sem valor">`)}
      ${campo('Com que recursos <small>(opcional)</small>', m2TA(b + '.cust', it.cust, 'ex.: recursos disponíveis informados pela Tesouraria', 'Com que recursos'), 'l2')}
      <label class="ck"><input type="checkbox" data-b="${b}.mes"${it.mes ? ' checked' : ''}><span>Valor por mês</span></label></div>
    ${cam && a.tipo === 'RLA' ? `<div class="rota">${m2Rota(it)}</div>${m2Excede(it) && !m2SoCiencia(it) ? '<p class="nota">Excede a simples gestão: a RLA dá o parecer e encaminha. O parecer não autoriza a execução.</p>' : ''}` : ''}`}
    ${comRes ? `${it.mao != null ? '' : `<div class="res-m" role="group" aria-label="Resultado">${m2Opcoes(a, it).map(k => `<button type="button" class="${it.res === k ? 'on' : ''}" aria-pressed="${it.res === k}" onclick="m2Res(${i},${j},'${k}')">${M2_RES[k][0]}</button>`).join('')}</div>${cond ? campo(cond[0], m2TA(b + '.cond', it.cond, cond[1])) : ''}`}
      ${it.mao != null ? campo('Texto deste assunto na ata', m2TA(b + '.mao', it.mao)) : `<div class="sai"><small>Sai na ata</small><p data-d="sai:${i}:${j}">${esc(m2TextoItem(a, it))}</p></div>`}
      <button type="button" class="lk" onclick="m2Mao(${i},${j},${it.mao == null})">${it.mao == null ? 'Ajustar esta frase à mão' : 'Voltar à frase automática'}</button>` : ''}</div>`;
}
function m2Durante(a) {
  const p = a.pre, n3 = (k, r) => campo(r, `<input inputmode="numeric" data-b="a:pre.${k}" data-t="int" value="${p[k] == null ? '' : p[k]}" placeholder="0">`);
  return cxM('Abertura', `<div class="gm g5">
      ${campo('Hino', `<input inputmode="numeric" data-b="a:hino" value="${esc(a.hino)}" placeholder="ex.: 244">`)}
      ${campo('Livro', inp('a:livro', a.livro, 'list="dlLivros" placeholder="ex.: Atos"'))}
      ${campo('Capítulo', `<input inputmode="numeric" data-b="a:capitulo" value="${esc(a.capitulo)}" placeholder="ex.: 3">`)}
      ${campo('Do versículo', `<input inputmode="numeric" data-b="a:versoIni" value="${esc(a.versoIni)}" placeholder="1">`)}
      ${campo('Ao versículo', `<input inputmode="numeric" data-b="a:versoFim" value="${esc(a.versoFim)}" placeholder="12">`)}
    </div>`)
    + cxM('Presentes', `<div class="gm g4m">${n3('siga', 'No SIGA')}${n3('lista', 'Na lista complementar')}${n3('duas', 'Nas duas listas')}${campo('Total na ata', `<input inputmode="numeric" data-b="a:presentes" data-t="int" value="${a.presentes == null ? '' : a.presentes}" placeholder="${(() => { const x = m2Presentes(Object.assign({}, a, { presentes: null })); return x == null ? 'Some ou digite' : x; })()}" id="totP">`)}</div>`)
    + cxM('Assuntos', m2ListaAreas(a, 2)) + m2Continuar(3, 'Seguir para o fechamento');
}
function m2Extratos(a) { return a.areas.flatMap((ar, i) => ar.itens.map((it, j) => ({ ar, i, it, j })).filter(x => x.it.k === 'd' && (x.it.res || x.it.mao != null))); }
const m2Dest = (a, x) => String(x.it.dest || '').trim() || (a.tipo === 'RRP' ? (x.it.res === 'cp' ? 'Administração de origem' : 'Secretaria da Regional, para a pauta da RRA') : m2Excede(x.it) && !m2SoCiencia(x.it) ? `Regional Administrativa ${m2RA()}` : x.ar.quem ? `${x.ar.quem}, responsável por ${x.ar.nome}` : `Responsável por ${x.ar.nome}`);
function m2Fechar(a) {
  const ex = m2Extratos(a), man = a.textoManual != null;
  return cxM('Encerramento', `<div class="gm">${campo('Término', `<input type="time" data-b="a:horaFim" value="${esc(a.horaFim)}">`)}
      <label class="ck l2 gr"><input type="checkbox" data-b="a:aprovada" data-r="ed"${a.aprovada ? ' checked' : ''}><span>A ata foi lida e aprovada na reunião<small>Os extratos só podem sair depois disso</small></span></label></div>`)
    + `<div data-d="falta-m">${blocoFaltas(conferir(a))}</div>`
    + cxM('Texto da ata', `${man ? `<div class="av-m">${ICO('alert')}<span>Texto editado à mão: o que você mudar nos campos não entra mais na ata.</span><button type="button" onclick="textoAuto()">Voltar ao automático</button></div>` : ''}
      <div class="folha-tela m2" id="folhaTexto"><div class="ft-tit" data-d="titulo">${m2Titulo(a)}</div><p class="ft-l">Deus seja louvado. Amém.</p>${man ? `<textarea class="cresce" data-b="a:textoManual" aria-label="Texto da ata">${esc(a.textoManual)}</textarea>` : `<div class="ft-p" data-d="texto">${m2TextoHTML(a)}</div>`}</div>
      <div class="bts"><button type="button" onclick="copiarTexto()">${ICO('copy')}Copiar o texto</button>${man ? '' : `<button type="button" onclick="textoMao()">${ICO('edit')}Editar o texto à mão</button>`}</div>`)
    + cxM('Documentos', `<div class="docs"><div class="pri"><b>Ata</b><small>FOR.SEC.02</small>${m2Bts('ata')}</div></div>
      <label class="ck"><input type="checkbox" data-b="a:anexo" data-r="ed"${a.anexo ? ' checked' : ''}><span>Dizer que a apresentação faz parte da ata</span></label>
      <label class="ck"><input type="checkbox" data-b="a:faixa" data-r="ed"${a.faixa ? ' checked' : ''}><span>Rodapé “Documento Público” no extrato, como está no modelo</span></label>`)
    + cxM('Extratos', ex.length ? `<ul class="exs">${ex.map(x => `<li><label class="ck"><input type="checkbox" data-b="a:areas.${x.i}.itens.${x.j}.ext" data-r="ed"${x.it.ext ? ' checked' : ''}><span><b>${m2NN(x.i)}) ${esc(x.ar.nome)}${x.ar.itens.length > 1 ? ', ' + m2Letra(x.j) : ''}</b><small>${esc(cap(fimFrase(x.it.obj)))}${x.it.res ? ', ' + M2_RES[x.it.res][1] : ''}</small></span></label>${x.it.ext ? campo('Destinatário', m2TA(`a:areas.${x.i}.itens.${x.j}.dest`, x.it.dest, m2Dest(a, x), 'Destinatário')) : ''}</li>`).join('')}</ul>${a.aprovada ? '' : '<p class="nota">Marque acima que a ata foi aprovada para emitir os extratos.</p>'}${m2Bts('extratos')}` : '<p class="q-n">Só os assuntos para decidir geram extrato, e esta ata ainda não tem nenhum com resultado.</p>');
}
function m2Derivado(a, el, k) {
  const [q, i, j] = k.split(':'), ar = a.areas && a.areas[+i], et = ETAPAS[a.id];
  if (q === 'tit-m') return m2Cabeca(a);
  if (q === 'et') return ehM2(a) ? m2RotEt(m2FaltaEt(a, +i)) : null;
  if (q === 'min-m') return m2Tempo(a);
  if (q === 'falta-m') return blocoFaltas(conferir(a));
  if (!ar) return null;
  if (q === 'nm') return esc(ar.nome || 'Área sem nome');
  if (q === 'res') return m2ResumoArea(a, ar, et);
  if (q === 'num') { el.className = conferir(a).some(c => c.ar === +i && c.et === et) ? 'er' : et === 2 ? 'ok' : ''; return null; }
  if (q === 'sai') return ar.itens[+j] ? esc(m2TextoItem(a, ar.itens[+j])) : null;
  return null;
}
// os campos de texto crescem com o que se escreve: nada fica cortado
function m2Cresce(t) { if (!t.offsetParent) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }
const m2Crescer = () => document.querySelectorAll('textarea.cresce').forEach(m2Cresce);
document.addEventListener('input', e => {
  const t = e.target; if (t.matches && t.matches('textarea.cresce')) m2Cresce(t);
  if (t.dataset && /^a:pre\./.test(t.dataset.b || '')) { const a = ATA(), p = document.getElementById('totP'); setTimeout(() => { const x = m2Presentes(Object.assign({}, a, { presentes: null })); if (p) p.placeholder = x == null ? 'Some ou digite' : x; }, 0); }
});
window.addEventListener('resize', m2Crescer);

/* ---------- documentos ---------- */
let DOC_Q = 'ata';
async function gerarDoc(q, modo) {
  const a = ATA(); if (!a) return;
  if (q === 'extratos') {
    if (!m2Extratos(a).some(x => x.it.ext)) { UI.toast('Marque pelo menos um assunto para o extrato.', 'info'); return; }
    if (!a.aprovada && modo !== 'ver') { UI.toast('O extrato só sai depois que a ata for aprovada. Marque isso em Encerramento.', 'info'); return; }
  }
  DOC_Q = q;
  if (modo === 'word') await baixarWord(); else abrirDoc(modo !== 'ver');
}
function m2Documento(a) {
  const e = DB.cad.ent, q = DOC_Q, o = location.origin + '/assets/';
  const L = x => esc(x == null || x === '' ? '' : x);
  const local = `${m2End(a)} – ${e.regiao} – ${e.ufSigla || e.uf}`;
  const faixaP = 'Documento Público</b>, de uso exclusivo da <b>Congregação Cristã no Brasil</b>, com autorização para publicação e compartilhamento, desde que seu conteúdo seja preservado e a fonte devidamente citada.<br><b>CÓPIAS SÃO PERMITIDAS</b> e não violam as normas institucionais.';
  const rodS = (cod, nome, pag) => `<div class="rs1"><div>${cod}_Rev 01_ ${nome}</div><div class="rs-p">${pag}</div></div>${a.faixa ? `<div class="rs2"><div class="rs-t"><b>${faixaP}</div><div class="rs-i"><img src="${o}ata-publico.png" alt="Informação pública"></div></div>` : ''}`;
  const rodF = cod => `<div class="rf1"><b>Documento interno</b>, de uso exclusivo da Congregação Cristã no Brasil. Proibida a reprodução, distribuição sem autorização formal.<br><b>CÓPIAS EXTERNAS NÃO AUTORIZADAS</b> violam as normas institucionais.</div><div class="rf2">${cod}</div>`;
  const cabS = t => `<div class="cs"><div class="cs-l"><img src="${o}ata-selo.png" alt="Congregação Cristã no Brasil"></div><div class="cs-t">${t}</div></div>`;
  const cabF = (cod, t, pub, pag) => `<table class="cf"><colgroup><col style="width:17.5%"><col style="width:4%"><col style="width:41%"><col style="width:8.5%"><col style="width:16%"><col style="width:13%"></colgroup>
    <tr><td rowspan="4" class="cc">CCB</td><td colspan="2" class="c b">FOR – FORMULÁRIO</td><td class="c b">Rótulo</td><td colspan="2"><b>Código:</b> ${cod} &nbsp; <b>Rev.:</b> 00</td></tr>
    <tr><td colspan="2" rowspan="3" class="c b tt">${t}</td><td rowspan="3" class="c"><img src="${o}ata-interno.png" alt="Informação interna"></td><td class="b">Esfera de Aplicação:</td><td class="c">Administrativo</td></tr>
    <tr><td class="b">Data Elaboração:</td><td class="c">23/11/2026</td></tr><tr><td class="b">Data Revisão:</td><td class="c">-</td></tr>
    <tr><td class="b">Departamento:</td><td colspan="3">Presidência</td><td class="b">Data de Validade:</td><td class="c">23/11/2028</td></tr>
    <tr><td class="b">Fontes / Referência:</td><td colspan="3">CAR.PRES.01 – REUNIÕES ADMINISTRATIVAS – RLA / RRP / RRA</td><td class="b">Página:</td><td class="c">${pag}</td></tr>
    <tr><td class="b">Abrangência Geográfica:</td><td colspan="3">Nacional</td><td class="b">Idioma:</td><td class="c">Português - BR</td></tr>
    <tr><td class="b">Público-alvo:</td><td colspan="5">${pub}</td></tr></table>`;
  const folha = (cab, corpo, rod, cls) => `<section class="folha m2 ${cls || ''}"><div class="rod-tela rod-m">${rod}</div><table class="pg"><thead><tr><td>${cab}</td></tr></thead><tfoot><tr><td><div class="rod-esp"></div></td></tr></tfoot><tbody><tr><td>${corpo}</td></tr></tbody></table></section>`;
  const faixaAz = l3 => `<div class="fx"><b>${L(e.nome)}</b><br>${a.tipo === 'RRP' ? `Regional Administrativa ${L(m2RA())}` : `Administração ${L(e.regiao)}${String(a.setor).trim() ? ' – Setor ' + L(a.setor) : ''}`}${l3 ? '<br>' + l3 : ''}</div>`;
  const red = m2QuemRedige(a), ass = (n1, c1, n2, c2) => `<div class="am"><div class="am-c"><div class="am-l"></div><div>${L(n1) || '&nbsp;'}, ${c1}</div></div><div class="am-c"><div class="am-l"></div><div>${L(n2) || '&nbsp;'}, ${c2}</div></div></div>`;
  let corpo = '', rod = '', tit = '', pgCSS = '';
  if (q === 'pauta') {
    tit = 'Pauta'; rod = rodF('FOR.PRES.02_REV00');
    const M = t => a.tipo === t ? '☒' : '☐';
    const desc = ar => { const d = ar.itens.filter(x => x.k === 'd'); return `${L(fimFrase(ar.pauta))}${ar.pauta ? '. ' : ''}<span class="cl">${ar.itens.some(x => x.k !== 'd') || !d.length ? 'INFORMATIVO' : ''}</span>${d.map((x, k) => `<div class="pd">${d.length > 1 ? m2Letra(k) + ') ' : ''}${L(cap(m2Min((a.tipo === 'RRP' && x.orig ? fimFrase(x.orig) + ': ' : '') + x.obj)) || '______')}${L(m2Valor(x))}. <span class="cl">DELIBERATIVO</span></div>`).join('')}`; };
    const tab = (t, ars) => `<table class="tb tp"><colgroup><col style="width:24%"><col style="width:52%"><col style="width:24%"></colgroup><thead><tr><th colspan="3" class="az">${t}</th></tr><tr><th>ASSUNTO</th><th>DESCRIÇÃO</th><th>QUEM APRESENTA</th></tr></thead><tbody>${ars.map(ar => `<tr><td>${m2NN(a.areas.indexOf(ar))}) ${L(ar.nome)}</td><td>${desc(ar)}</td><td class="c">${L(ar.quem) || '&nbsp;'}${ar.min ? `<br><span class="mn">${ar.min} min</span>` : ''}</td></tr>`).join('')}</tbody></table>`;
    const prim = a.tipo === 'RRP' ? a.areas.filter(x => /rlas|trienal/i.test(x.nome)) : a.areas, seg = a.areas.filter(x => !prim.includes(x));
    corpo = folha(cabF('FOR.PRES.02', 'PAUTA DA RLA / RRP / RRA', 'Secretários', '1'), `<h1 class="pt">PAUTA DA REUNIÃO</h1>
      <table class="tb id"><colgroup><col style="width:25%"><col style="width:5%"><col style="width:20%"><col style="width:5%"><col style="width:20%"><col style="width:5%"><col style="width:20%"></colgroup><tr><td class="az b">Reunião:</td><td class="c cb">${M('RLA')}</td><td class="az b">RLA</td><td class="c cb">${M('RRP')}</td><td class="az b">RRP</td><td class="c cb">☐</td><td class="az b">RRA</td></tr>
      ${[['Nº da reunião:', `${numeroReuniao(a) && a.data ? numeroReuniao(a) + 'ª ' : ''}${m2Nome(a)}`], ['Data e horário:', `${dataBR(a.data)}, ${a.hora || '__:__'}`], ['Local:', `Casa de Oração ${m2Casa(a)}, ${local}`], ['Regional Administrativa:', m2RA()], ['Administração(ões):', a.tipo === 'RRP' ? '' : `${e.regiao}${String(a.setor).trim() ? ', Setor ' + a.setor : ''}`]].map(([r, v]) => `<tr><td class="az b">${r}</td><td colspan="6">${L(v) || '&nbsp;'}</td></tr>`).join('')}</table>
      ${prim.length ? tab(a.tipo === 'RRP' ? 'ASSUNTOS DAS ADMINISTRAÇÕES' : `ASSUNTOS DA ADMINISTRAÇÃO – Administração: ${L(e.regiao)}`, prim) : ''}${seg.length ? tab('EXPEDIENTE DA R.A.', seg) : ''}`, rod);
  } else if (q === 'lista') {
    tit = 'Lista de presença'; rod = rodF('FOR.PRES.01_REV00');
    const n = Math.max(1, Math.min(20, +a.opc.presenca || 1)), p = a.pre;
    for (let f = 0; f < n; f++) corpo += folha(cabF('FOR.PRES.01', 'LISTA DE PRESENÇA COMPLEMENTAR DA RLA / RRP / RRA', 'Administrações e Setores (Secretário e Ministério participantes dos assuntos administrativos)', `${f + 1} / ${n}`), `<div class="ni"><b>Nota importante:</b> Registrar os participantes não autenticados no SIGA, inclusive colaboradores convocados. Na apuração do total da ata, contar cada participante uma única vez.</div>
      <table class="tb li"><colgroup><col style="width:33%"><col style="width:39.5%"><col style="width:9%"><col style="width:18.5%"></colgroup><tr><th colspan="4" class="az">IDENTIFICAÇÃO</th></tr><tr><td class="cz b">${a.tipo} da Administração ou Setor</td><td>${L(a.tipo === 'RRP' ? m2RA() : e.regiao + (String(a.setor).trim() ? ', Setor ' + a.setor : ''))}</td><td class="cz b">Data</td><td>${a.data ? dataBR(a.data) : '&nbsp;'}</td></tr><tr><td class="cz b">Casa de Oração</td><td>${L(m2Casa(a))}</td><td class="cz b">Ata nº</td><td>${a.data ? m2Num(a) : '&nbsp;'}</td></tr></table>
      <table class="tb li lp"><colgroup><col style="width:6.5%"><col style="width:34.5%"><col style="width:24%"><col style="width:17.5%"><col style="width:17.5%"></colgroup><tr><th colspan="5" class="az">PARTICIPANTES NÃO REGISTRADOS NO SIGA</th></tr><tr><th class="cz">Nº</th><th class="cz">NOME</th><th class="cz">ÁREA / FUNÇÃO</th><th class="cz">LOCALIDADES</th><th class="cz">ASSINATURA</th></tr>${Array.from({ length: 20 }, (_, k) => `<tr class="ln"><td class="c">${f * 20 + k + 1}</td><td></td><td></td><td></td><td></td></tr>`).join('')}</table>
      ${f === n - 1 ? `<table class="tb li"><colgroup><col style="width:35.5%"><col style="width:20%"><col style="width:26%"><col style="width:18.5%"></colgroup><tr><th colspan="4" class="az">APURAÇÃO DO TOTAL PARA A ATA</th></tr><tr><td class="cz b">Presentes no SIGA</td><td class="c">${p.siga ?? '&nbsp;'}</td><td class="cz b">Presentes nesta lista</td><td class="c">${p.lista ?? '&nbsp;'}</td></tr><tr><td class="cz b">(–) Registrados nas duas listas</td><td class="c">${p.duas ?? '&nbsp;'}</td><td class="cz b">(=) TOTAL PARA A ATA</td><td class="c">${m2Presentes(a) ?? '&nbsp;'}</td></tr></table>` : ''}`, rod);
  } else if (q === 'extratos') {
    tit = 'Extratos'; const nm = 'MODELO DE EXTRATO DE DELIBERAÇÃO DA RLA / RRP / RRA'; rod = rodS('FOR.SEC.03', nm, 'Página: 1 / 1');
    m2Extratos(a).filter(x => x.it.ext).forEach(x => {
      corpo += folha(cabS(`EXTRATO DE DELIBERAÇÃO DA ${a.tipo}`), `${faixaAz('')}
      <h1 class="ct">EXTRATO DA ATA DA ${esc(m2Nome(a).toUpperCase())} nº ${m2Num(a)} – ${dataBR(a.data)}</h1><p class="b">Deus seja louvado. Amém.</p>
      <p>Extrai-se da Ata nº ${m2Num(a)} da ${esc(m2Nome(a))} ${esc(m2De(a))}, realizada em ${a.data ? dataExt(a.data) : '______'}, o assunto abaixo, transcrito fielmente:</p>
      <table class="tb ex"><colgroup><col style="width:22%"><col style="width:78%"></colgroup><tr><th colspan="2" class="az">ASSUNTO EXTRAÍDO DA ATA</th></tr><tr><td class="cz b">Departamento / item</td><td>${m2NN(x.i)}) ${L(x.ar.nome)}${x.ar.itens.length > 1 ? ' – ' + m2Letra(x.j) : ''}</td></tr>
      <tr><td class="cz"><b>Deliberação</b> (transcrição fiel, com valores, condições e limites)</td><td class="de">${L(m2TextoItem(a, x.it))}.</td></tr><tr><td class="cz b">Destinatário</td><td>${L(m2Dest(a, x))}</td></tr></table>
      <p class="dt">${L(e.regiao)}, ${a.data ? dataExt(a.data) : '______'}.</p>${ass(a.anciao, 'Ancião que presidiu', red.nome, red.cargo)}`, rod);
    });
  } else {
    // a ata sai no modelo clássico, só em preto; pauta, extrato e lista seguem o formulário original
    tit = 'Ata'; const adm = a.tipo === 'RRP' ? `Regional Administrativa ${m2RA()}` : `Administração ${e.regiao}${String(a.setor).trim() ? `, Setor ${String(a.setor).trim()}` : ''}`;
    const pe = `Ata nº ${m2Num(a)} da ${a.tipo}${a.extra ? ' Extraordinária' : ''}, ${adm}`, css = t => '"' + String(t).replace(/[\\"<\n]/g, c => '\\' + c.charCodeAt(0).toString(16) + ' ') + '"';
    const cx = "border-top:.6pt solid #000;padding-top:1.5mm;vertical-align:top;font:9.5pt 'Times New Roman','Liberation Serif',Tinos,serif;color:#000";
    pgCSS = `@page{margin:11mm 15mm 17mm 18mm;@bottom-left{content:${css(pe)};width:76%;text-align:left;${cx}}@bottom-right{content:"Página " counter(page) " de " counter(pages);width:24%;text-align:right;${cx}}}`;
    const ps = m2Paragrafos(a), fim = a.textoManual == null ? ps.pop() : null;
    corpo = folha(`<div class="kc"><img src="${o}ata-selo.png" alt="Congregação Cristã no Brasil"><div class="kc-t">Ata da ${L(M2_NOME[a.tipo])}${a.extra ? ' Extraordinária' : ''}</div><div class="kc-e">${L(adm)}, Casa de Oração ${L(m2Casa(a))}<br>${L(`${m2End(a)}, ${e.regiao} - ${e.ufSigla || e.uf}`)}</div></div>`,
      `<h1 class="ct">${m2Titulo(a)}</h1><p class="b">Deus seja louvado. Amém.</p>${ps.map(t => `<p>${esc(t)}</p>`).join('')}<div class="fim">${fim ? `<p class="dt">${esc(fim)}</p>` : ''}${ass(a.anciao, 'Ancião que presidiu', red.nome, red.cargo + ' que redigiu')}</div>`,
      `<div class="kr"><div>${esc(pe)}</div><div class="kr-p">Página <span data-campo="PAGE">1</span> de <span data-campo="NUMPAGES">1</span></div></div>`, 'clas');
  }
  const V = "Verdana,'DejaVu Sans',Geneva,sans-serif", alt = q === 'pauta' || q === 'lista' ? 19 : a.faixa ? 24 : 10, ata = q === 'ata';
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${tit} ${a.tipo} ${a.data ? dataHif(a.data) : ''} - ${esc(e.regiao)}</title><style>
${ata ? fontesCSS() : ''}
@page{size:A4 portrait;margin:9mm 10mm 10mm}
${pgCSS}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{font-family:${V};color:#000;font-size:10pt;line-height:1.38;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.folha{break-before:page;page-break-before:always}
.folha:first-child{break-before:auto;page-break-before:auto}
table{border-collapse:collapse}
table.pg{width:100%}
table.pg > thead > tr > td,table.pg > tbody > tr > td,table.pg > tfoot > tr > td{padding:0;vertical-align:top}
.rod-esp{height:${alt}mm}
.rod-tela{display:none}
.rod-r{position:fixed;left:0;right:0;bottom:0}
p{margin:0 0 6pt;text-align:justify}
.b{font-weight:700}
.cs{display:grid;grid-template-columns:42mm 1fr;align-items:center;border-bottom:.8pt solid #555;padding-bottom:3mm;margin-bottom:6mm}
.cs-l img{width:35mm;height:auto;display:block}
.cs-t{text-align:center;font-weight:700;font-size:14pt;line-height:1.3;padding-right:20mm}
.fx{background:#D9E2F3;border:.6pt solid #8EAADB;text-align:center;padding:1mm 2mm;line-height:1.32}
h1.ct{font-size:11pt;text-align:center;margin:7mm 0 3mm;line-height:1.35}
.dt{text-align:left;margin-top:5mm}
.fim{break-inside:avoid}
.am{display:grid;grid-template-columns:1fr 1fr;margin-top:17mm;break-inside:avoid}
.am-c{text-align:center;padding:0 5mm}
.am-l{border-top:.8pt solid #000;margin:0 8mm 1.5mm;height:0}
.rs1{display:grid;grid-template-columns:1fr 40mm;font-size:7pt;border-top:.6pt solid #555;padding:1.2mm 2mm 1mm}
.rs-p{text-align:right}
.rs2{display:grid;grid-template-columns:1fr 9mm;align-items:center;border-top:.6pt solid #555;padding-top:1.5mm;color:#00B050;font-size:7pt;line-height:1.35}
.rs-t{text-align:center;padding:0 8mm}
.rs-i img{width:6mm;height:auto;display:block}
.rf1{text-align:center;color:#0070C0;font-size:7pt;line-height:1.5}
.rf2{text-align:right;font-weight:700;font-size:7pt;margin-top:1mm}
table.cf{width:100%;table-layout:fixed;font-size:7pt;line-height:1.25;margin-bottom:5mm}
table.cf td{border:.7pt solid #000;padding:.8mm 1.2mm}
table.cf .c{text-align:center}
table.cf .cc{text-align:center;font-weight:700;font-size:30pt;line-height:1;vertical-align:middle;padding:0}
table.cf .tt{font-size:11pt;line-height:1.3;vertical-align:middle}
table.cf img{height:13mm;width:auto;display:inline-block;vertical-align:middle}
table.tb{width:100%;table-layout:fixed;font-size:9pt;line-height:1.32;margin-bottom:5mm}
table.tb td,table.tb th{border:.6pt solid #8EAADB;padding:1mm 1.6mm;text-align:left;vertical-align:middle;overflow-wrap:break-word}
table.tb th,table.tb .c{text-align:center}
.az{background:#D9E2F3}
.cz{background:#F2F2F2}
h1.pt{font-size:12pt;text-align:center;margin:0 0 3mm}
table.id td,table.tp td,table.tp th{border-color:#000}
table.id td{padding:.9mm 1.6mm}
table.id{margin-bottom:3.5mm}
.cb{font-size:13pt;line-height:1;font-family:'Segoe UI Symbol','DejaVu Sans',${V}}
table.tp td{padding:1mm 1.6mm;vertical-align:top}
table.tp tr,table.li tr{break-inside:avoid}
table.tp:last-child{margin-bottom:0}
.pd{margin-top:1.2mm}
.cl{font-weight:700;font-size:7.5pt;color:#1F3864}
.mn{font-size:8pt;color:#444}
.ni{background:#EAF1FB;border-left:2pt solid #2E74B5;padding:1.2mm 3mm;margin-bottom:4mm;text-align:justify;font-size:9pt}
table.li{margin-bottom:2.5mm}
table.lp tr.ln td{height:6.1mm;padding:0 1.6mm}
table.ex{font-size:10pt}
table.ex .de{text-align:justify;padding:2mm 1.6mm}
.clas{font-family:'ArialAta',Arial,sans-serif;font-size:11pt;line-height:1.36}
.clas p{margin:0 0 8pt}
.clas .rod-esp{height:0}
.kc,.kr,.clas h1.ct{font-family:'Times New Roman','Liberation Serif',Tinos,serif}
.kc{text-align:center;line-height:1.3;margin-bottom:5mm}
.kc img{width:30mm;height:auto;display:block;margin:0 auto 2mm}
.kc-t{font-size:15pt;font-weight:700}
.kc-e{font-size:10.5pt;margin-top:1mm;border-bottom:3pt double #000;padding-bottom:4mm}
.clas h1.ct{font-size:14pt;margin:0 0 5mm}
.kr{display:grid;grid-template-columns:1fr 34mm;font-size:9.5pt;border-top:.6pt solid #000;padding-top:1.5mm}
.kr-p{text-align:right}
</style></head><body>${corpo}${ata ? '' : `<div class="rod-r">${rod}</div>`}</body></html>`;
}
