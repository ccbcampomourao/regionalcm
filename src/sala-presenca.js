// Lista de Presença Musical "ao vivo": várias pessoas fazendo a chamada ao mesmo tempo.
//
// Um Durable Object (com SQLite) guarda a lista e é o único lugar que grava, um pedido
// de cada vez — por isso duas pessoas marcando ao mesmo tempo nunca se atropelam.
// Cada tela fica ligada por WebSocket e manda SÓ o que mudou ("fulano presente na chamada X"),
// e a sala repassa essa mudança para quem mais estiver com a lista aberta.
//
// Para gastar pouco:
// - WebSocket com hibernação: parado, a sala dorme e não conta tempo;
//   o "ping" de manter a ligação é respondido sem acordar a sala;
// - cada marcação é uma mensagem pequena (a Cloudflare conta 20 mensagens como 1 pedido);
// - a cópia no KV (a mesma de "Carregar da nuvem" e dos backups) é gravada no máximo
//   a cada 5 minutos, e só se algo mudou.
import { DurableObject } from 'cloudflare:workers';
import { salvarListaJSON, carregarListaJSON } from '../functions/_utils/listasStore.js';

const REGIAO = 'presencamusical';
const ARQ = '_presenca_musical';
const MAX_LOG = 3000;              // mudanças guardadas para quem volta (reconexão sem baixar tudo)
const BACKUP_MS = 5 * 60 * 1000;   // cópia no KV
const CAMPOS_I = ['nome', 'instrumento', 'cidade', 'bairro', 'cargo', 'grupo'];
const CAMPOS_C = ['data', 'ocasiao', 'local', 'obs', 'tipo', 'grupos', 'cidade', 'presidente', 'hino', 'capitulo', 'livro', 'regente', 'hinos'];
const CAMPOS_L = ['nome', 'total'];

// Link da chamada (para quem não tem cadastro): o que essa pessoa pode fazer
const CARGOS_LINK = ['Ancião', 'Diácono', 'Cooperador do Ofício Ministerial', 'Cooperador de Jovens e Menores', 'Encarregado Regional', 'Encarregado Local', 'Examinadora'];
const GRUPOS_MIN = ['Ministério', 'Encarregados', 'Examinadoras'];
const normal0 = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// mesmo critério da tela (presenca-musical.js): grupo pelo cargo, quando não foi escolhido
function grupoDoCargo(cargo) {
  const c = normal0(cargo);
  if (/ancia|diacon|cooperador/.test(c)) return 'Ministério';
  if (/encarregad/.test(c)) return 'Encarregados';
  if (/instrutor/.test(c)) return 'Instrutores';
  if (/examinador/.test(c)) return 'Examinadoras';
  if (/organista/.test(c)) return 'Organistas';
  return 'Músicos';
}
const grupoDe = d => d.grupo || grupoDoCargo(d.cargo);
// examinadoras só aparecem no link das organistas (no link do ministério e músicos, não)
const ehExam = d => grupoDe(d) === 'Examinadoras';
const normal = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const txt = (v, max) => String(v == null ? '' : v).slice(0, max || 200);
const idOk = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v);
// Quem marcou a presença é o "dono" dela. Pelo link (sem cadastro) só o dono — o mesmo
// aparelho — tira a presença ou escolhe/troca o instrumento. Quem tem acesso ao sistema
// (está logado) mexe em tudo. Guardado em marcas.por como "email|aparelho" (pelo link: "|aparelho").
const donoDe = eu => (eu.link ? '' : String(eu.email || '')) + '|' + String(eu.cliente || '');
function ehDono(por, eu) {
  if (!eu.link) return true;   // logado: mexe em tudo
  if (!por) return false;      // pelo link: marcação sem dono (feita antes) não é dele
  const k = String(por).indexOf('|');
  if (k < 0) return por === eu.cliente;   // marcação antiga feita pelo link
  const email = por.slice(0, k), apar = por.slice(k + 1);
  return (!eu.link && !!email && email === eu.email) || (!!apar && apar === eu.cliente);
}
// para a tela do link: "meu" só quando a marcação tem dono e é deste aparelho
const meuNoLink = (por, eu) => !!por && ehDono(por, Object.assign({}, eu, { admin: false }));
function so(campos, lista) {
  const o = {};
  if (campos && typeof campos === 'object') lista.forEach(k => { if (k in campos) o[k] = txt(campos[k], k === 'obs' || k === 'hinos' ? 500 : 200); });
  return o;
}

export class SalaPresencaMusical extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec('CREATE TABLE IF NOT EXISTS irmaos (id TEXT PRIMARY KEY, dados TEXT NOT NULL)');
      this.sql.exec('CREATE TABLE IF NOT EXISTS chamadas (id TEXT PRIMARY KEY, dados TEXT NOT NULL)');
      this.sql.exec('CREATE TABLE IF NOT EXISTS marcas (c TEXT NOT NULL, i TEXT NOT NULL, PRIMARY KEY (c, i))');
      this.sql.exec('CREATE TABLE IF NOT EXISTS log (seq INTEGER PRIMARY KEY, op TEXT NOT NULL)');
      // Ensaio Regional: músicos contados por localidade (total e quantidade de cada instrumento)
      this.sql.exec('CREATE TABLE IF NOT EXISTS locais (c TEXT NOT NULL, id TEXT NOT NULL, dados TEXT NOT NULL, PRIMARY KEY (c, id))');
      // links de chamada para quem não tem cadastro (código -> chamada)
      // Ensaio Regional: instrumento (e localidade) de quem é do ministério e tocou
      this.sql.exec('CREATE TABLE IF NOT EXISTS toca (c TEXT NOT NULL, i TEXT NOT NULL, dados TEXT NOT NULL, PRIMARY KEY (c, i))');
      this.sql.exec('CREATE TABLE IF NOT EXISTS links (code TEXT PRIMARY KEY, c TEXT NOT NULL, criado INTEGER)');
      // modo do link: '' = ministério e músicos; 'org' = só organistas (link das irmãs)
      try { this.sql.exec("ALTER TABLE links ADD COLUMN modo TEXT DEFAULT ''"); } catch (e) { /* já tem */ }
      // quem marcou (pelo link): só quem marcou pelo link pode desmarcar a própria marcação
      try { this.sql.exec("ALTER TABLE marcas ADD COLUMN por TEXT DEFAULT ''"); } catch (e) { /* já tem */ }
      this.sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)');
      // localidade criada ao mesmo tempo por dois aparelhos com o mesmo nome: a segunda vira "apelido" da primeira
      this.sql.exec('CREATE TABLE IF NOT EXISTS alias (c TEXT NOT NULL, de TEXT NOT NULL, para TEXT NOT NULL, PRIMARY KEY (c, de))');
      // lotes já gravados: se o aparelho mandar de novo (caiu a internet antes da confirmação), não soma duas vezes
      this.sql.exec('CREATE TABLE IF NOT EXISTS lotes (id TEXT PRIMARY KEY, em INTEGER)');
      // cadastro de localidades (uma lista só para ministério, músicos e links)
      this.sql.exec('CREATE TABLE IF NOT EXISTS cadloc (id TEXT PRIMARY KEY, nome TEXT NOT NULL)');
      if (!this.meta('iniciado')) {
        // primeira vez: começa com a lista que já estava salva na nuvem
        try { this.importar(JSON.parse(await carregarListaJSON(env, REGIAO, ARQ + '.json'))); } catch (e) { /* ainda não havia lista */ }
        this.setMeta('seq', '0');
        this.setMeta('iniciado', String(Date.now()));
      }
    });
    // "ping" de manter a ligação: respondido sem acordar a sala (não conta tempo)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  meta(k) { const r = this.sql.exec('SELECT v FROM meta WHERE k = ?', k).toArray(); return r.length ? r[0].v : null; }
  setMeta(k, v) { this.sql.exec('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, String(v)); }
  seq() { return +(this.meta('seq') || 0); }

  importar(db) {
    db = db && typeof db === 'object' ? db : {};
    this.sql.exec('DELETE FROM irmaos'); this.sql.exec('DELETE FROM chamadas'); this.sql.exec('DELETE FROM marcas'); this.sql.exec('DELETE FROM locais'); this.sql.exec('DELETE FROM toca');
    if (Array.isArray(db.cadloc)) { this.sql.exec('DELETE FROM cadloc'); db.cadloc.forEach(x => { if (x && idOk(x.id) && String(x.nome || '').trim()) this.sql.exec('INSERT OR REPLACE INTO cadloc (id, nome) VALUES (?, ?)', x.id, txt(x.nome, 120).trim()); }); }
    (Array.isArray(db.irmaos) ? db.irmaos : []).forEach(i => {
      if (!i || !idOk(i.id)) return;
      this.sql.exec('INSERT OR REPLACE INTO irmaos (id, dados) VALUES (?, ?)', i.id, JSON.stringify(so(i, CAMPOS_I)));
    });
    (Array.isArray(db.chamadas) ? db.chamadas : []).forEach(c => {
      if (!c || !idOk(c.id)) return;
      this.sql.exec('INSERT OR REPLACE INTO chamadas (id, dados) VALUES (?, ?)', c.id, JSON.stringify(so(c, CAMPOS_C)));
      Object.keys(c.marcas || {}).forEach(i => { if (idOk(i) && c.marcas[i] === 'v') this.sql.exec('INSERT OR IGNORE INTO marcas (c, i) VALUES (?, ?)', c.id, i); });
      (Array.isArray(c.locais) ? c.locais : []).forEach((l, n) => { if (l && idOk(l.id)) this.gravarLocal(c.id, l.id, so(l, CAMPOS_L), l.inst, n); });
      Object.keys(c.toca && typeof c.toca === 'object' ? c.toca : {}).forEach(i => { const x = c.toca[i] || {}; if (idOk(i) && (x.inst || x.loc)) this.sql.exec('INSERT OR REPLACE INTO toca (c, i, dados) VALUES (?, ?, ?)', c.id, i, JSON.stringify({ inst: txt(x.inst, 40), loc: txt(x.loc, 120) })); });
    });
  }

  tudo() {
    const marcas = {};
    const donos = {};
    for (const r of this.sql.exec('SELECT c, i, por FROM marcas')) { (marcas[r.c] = marcas[r.c] || {})[r.i] = 'v'; if (r.por) (donos[r.c] = donos[r.c] || {})[r.i] = r.por; }
    const irmaos = [...this.sql.exec('SELECT id, dados FROM irmaos')].map(r => Object.assign({ id: r.id }, JSON.parse(r.dados)));
    const locais = {};
    for (const r of this.sql.exec('SELECT c, id, dados FROM locais')) (locais[r.c] = locais[r.c] || []).push(Object.assign({ id: r.id }, JSON.parse(r.dados)));
    Object.values(locais).forEach(l => l.sort((a, b) => (a.ord || 0) - (b.ord || 0)));
    const links = {}, linksOrg = {};
    for (const r of this.sql.exec('SELECT code, c, modo FROM links')) { if (r.modo === 'org') linksOrg[r.c] = r.code; else links[r.c] = r.code; }
    const toca = {};
    for (const r of this.sql.exec('SELECT c, i, dados FROM toca')) { const d = JSON.parse(r.dados); (toca[r.c] = toca[r.c] || {})[r.i] = { inst: d.inst || '', loc: d.loc || '' }; }
    const chamadas = [...this.sql.exec('SELECT id, dados FROM chamadas')].map(r => Object.assign({ id: r.id }, JSON.parse(r.dados), { marcas: marcas[r.id] || {}, donos: donos[r.id] || {}, locais: locais[r.id] || [], toca: toca[r.id] || {} }, links[r.id] ? { link: links[r.id] } : {}, linksOrg[r.id] ? { linkOrg: linksOrg[r.id] } : {}));
    const cadloc = this.sql.exec('SELECT id, nome FROM cadloc').toArray().map(x => ({ id: x.id, nome: x.nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
    return { versao: 2, atualizado: +(this.meta('atualizado') || 0), irmaos, chamadas, cadloc };
  }

  // o que quem entra pelo link vê: só aquela chamada e o ministério (nada dos músicos por nome)
  tudoLink(c, eu) {
    const r = this.sql.exec('SELECT dados FROM chamadas WHERE id = ?', c).toArray();
    if (!r.length) return null;
    const ch = JSON.parse(r[0].dados);
    const irmaos = [...this.sql.exec('SELECT id, dados FROM irmaos')].map(x => Object.assign({ id: x.id }, JSON.parse(x.dados)))
      .filter(i => GRUPOS_MIN.includes(grupoDe(i)))
      .map(i => ({ id: i.id, nome: i.nome, cargo: i.cargo || '', cidade: i.cidade || '', bairro: i.bairro || '', grupo: grupoDe(i), instrumento: i.instrumento || '' }));
    const marcas = {};
    for (const m of this.sql.exec('SELECT i, por FROM marcas WHERE c = ?', c)) marcas[m.i] = meuNoLink(m.por, eu) ? 'meu' : 'v';
    // link das organistas: só as examinadoras; link do ministério e músicos: sem elas
    const exam = eu.modo === 'org';
    const irmaosL = irmaos.filter(i => (i.grupo === 'Examinadoras') === exam), idsL = new Set(irmaosL.map(i => i.id));
    Object.keys(marcas).forEach(k => { if (!idsL.has(k)) delete marcas[k]; });
    const locais = [...this.sql.exec('SELECT id, dados FROM locais WHERE c = ?', c)].map(x => Object.assign({ id: x.id }, JSON.parse(x.dados))).sort((a, b) => (a.ord || 0) - (b.ord || 0));
    const toca = {};
    for (const t of this.sql.exec('SELECT i, dados FROM toca WHERE c = ?', c)) { const d = JSON.parse(t.dados); toca[t.i] = { inst: d.inst || '', loc: d.loc || '' }; }
    // do ensaio regional anterior: instrumento de cada um e as localidades (só para sugerir)
    let ant = null;
    for (const x of this.sql.exec('SELECT id, dados FROM chamadas')) { if (x.id === c) continue; const d = JSON.parse(x.dados); if (d.tipo === 'regional' && String(d.data || '') <= String(ch.data || '9999') && (!ant || String(d.data || '') > ant.data)) ant = { id: x.id, data: String(d.data || '') }; }
    const antes = {}, antesLocs = [];
    if (ant) {
      for (const t of this.sql.exec('SELECT i, dados FROM toca WHERE c = ?', ant.id)) { const d = JSON.parse(t.dados); if (d.inst) antes[t.i] = d.inst; }
      for (const x of this.sql.exec('SELECT dados FROM locais WHERE c = ?', ant.id)) { const d = JSON.parse(x.dados); if (d.nome) antesLocs.push(d.nome); }
    }
    // todas as localidades já cadastradas (de todos os ensaios e do ministério), para escolher na lista
    const vistas = new Map();
    const pos = n => { n = String(n || '').replace(/\s+/g, ' ').trim(); if (n && !vistas.has(normal(n))) vistas.set(normal(n), n); };
    for (const x of this.sql.exec('SELECT dados FROM locais')) pos(JSON.parse(x.dados).nome);
    for (const x of this.sql.exec('SELECT dados FROM irmaos')) { const d = JSON.parse(x.dados); pos([d.cidade, d.bairro].map(v => String(v || '').trim()).filter(Boolean).join(' - ')); }
    const cad = this.sql.exec('SELECT id, nome FROM cadloc').toArray().map(x => ({ id: x.id, nome: x.nome }));
    // com cadastro de localidades: só ele vale (o que foi tirado some dos links)
    const todasLocs = cad.length ? cad.map(x => x.nome).sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })) : [...vistas.values()].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
    const chamada = { id: c, data: ch.data || '', ocasiao: ch.ocasiao || '', local: ch.local || '', tipo: ch.tipo || 'nomes' };
    // link das organistas: as localidades, a contagem e as examinadoras (nada do ministério)
    if (eu.modo === 'org') return { modo: 'org', chamada, irmaos: irmaosL, marcas, locais, toca: {}, antes: {}, antesLocs, todasLocs, cadloc: cad };
    return { modo: '', chamada, irmaos: irmaosL, marcas, locais, toca, antes, antesLocs, todasLocs, cadloc: cad };
  }

  // pelo link só vale: marcar presença (desmarcar só o que o próprio aparelho marcou),
  // acrescentar alguém do ministério (sem mudar quem já está) e contar músicos por localidade
  permitidoLink(op, eu, troca) {
    if (!op || typeof op !== 'object') return null;
    // somar/tirar músicos de uma localidade (o link das organistas só mexe no órgão)
    if (op.t === 'l+') { if (op.c !== eu.c) return null; if ((eu.modo === 'org') !== (normal(op.k) === 'orgao')) return null; return op; }   // órgão só pelo link das organistas; o das organistas só órgão
    const org = eu.modo === 'org';
    if (org && op.t !== 'm' && op.t !== 'i') return null;
    if (op.t === 'm') {
      const i = troca[op.i] || op.i;
      if (op.c !== eu.c || !idOk(i)) return null;
      // examinadora só pelo link das organistas; o resto só pelo link do ministério
      if (this.examId(i, troca) !== org) return null;
      if (!op.v) {
        const m = this.sql.exec('SELECT por FROM marcas WHERE c = ? AND i = ?', op.c, i).toArray();
        if (!m.length) return null;
        if (!meuNoLink(m[0].por, eu)) return { t: 'm', c: op.c, i, v: 1, pc: m[0].por || '', corr: 1, dono: 1 };
      }
      if (op.v) (troca['#marcados'] = troca['#marcados'] || new Set()).add(i);
      return { t: 'm', c: op.c, i, v: op.v ? 1 : 0 };
    }
    if (op.t === 'i') {
      if (!idOk(op.id) || this.existe('irmaos', op.id)) return null;   // quem já está não muda
      const cp = op.campos || {}, nome = txt(cp.nome, 120).replace(/\s+/g, ' ').trim();
      if (!nome) return null;
      const cargo = org ? 'Examinadora' : CARGOS_LINK.includes(cp.cargo) && cp.cargo !== 'Examinadora' ? cp.cargo : 'Ancião';
      // mesmo nome já cadastrado: usa quem já está
      for (const x of this.sql.exec('SELECT id, dados FROM irmaos')) { if (normal(JSON.parse(x.dados).nome) === normal(nome)) { troca[op.id] = x.id; return null; } }
      (troca['#novos'] = troca['#novos'] || new Set()).add(op.id);
      if (org) (troca['#exam'] = troca['#exam'] || new Set()).add(op.id);
      return { t: 'i', id: op.id, campos: { nome, cargo, grupo: grupoDoCargo(cargo), instrumento: '', cidade: txt(cp.cidade, 80), bairro: txt(cp.bairro, 80) } };
    }
    if (op.t === 'l') { if (op.c !== eu.c) return null; return op; }
    if (op.t === 'x') {
      // instrumento de quem é do ministério e está presente; trocar o que outra pessoa já
      // escolheu só vale para quem marcou a presença dele neste aparelho
      const i = troca[op.i] || op.i;
      if (op.c !== eu.c || !idOk(i)) return null;
      // (quem foi acrescentado e marcado neste mesmo envio ainda não está gravado)
      const novo = troca['#novos'] && troca['#novos'].has(i), marcadoAgora = troca['#marcados'] && troca['#marcados'].has(i);
      const r = this.sql.exec('SELECT dados FROM irmaos WHERE id = ?', i).toArray();
      if (!novo && (!r.length || !GRUPOS_MIN.includes(grupoDe(JSON.parse(r[0].dados))))) return null;
      let m = this.sql.exec('SELECT por FROM marcas WHERE c = ? AND i = ?', op.c, i).toArray();
      if (marcadoAgora && (!m.length || !m[0].por)) m = [{ por: donoDe(eu) }];
      if (!m.length) return null;
      const t = this.sql.exec('SELECT dados FROM toca WHERE c = ? AND i = ?', op.c, i).toArray();
      const atual = t.length ? JSON.parse(t[0].dados) : { inst: '', loc: '' };
      const inst = txt(op.inst, 40).trim();
      // só quem marcou a presença dele (neste aparelho) escolhe ou troca o instrumento
      if (!meuNoLink(m[0].por, eu)) return (atual.inst || '') === inst ? null : { t: 'x', c: op.c, i, inst: atual.inst || '', loc: atual.loc || '', corr: 1, dono: 1 };
      return { t: 'x', c: op.c, i, inst, loc: atual.loc || '' };
    }
    return null;
  }
  // é examinadora? (quem foi acrescentado neste mesmo envio ainda não está gravado)
  examId(i, troca) {
    if (troca && troca['#novos'] && troca['#novos'].has(i)) return !!(troca['#exam'] && troca['#exam'].has(i));
    const r = this.sql.exec('SELECT dados FROM irmaos WHERE id = ?', i).toArray();
    return !!(r.length && ehExam(JSON.parse(r[0].dados)));
  }
  // o que repassar para quem está pelo link
  paraLink(ops, eu) {
    const out = [];
    let fechar = false;
    const org = eu.modo === 'org';
    let exams = null;
    const examSet = () => exams || (exams = new Set([...this.sql.exec('SELECT id, dados FROM irmaos')].filter(x => ehExam(JSON.parse(x.dados))).map(x => x.id)));
    ops.forEach(op => {
      if (op.t === 'lc' || op.t === 'lc-') { out.push(op.corr ? Object.assign({}, op, { corr: undefined }) : op); return; }   // cadastro de localidades: todos os links
      if (org && !['l', 'l-', 'c', 'c-', 'link-', 'tudo', 'm', 'mc', 'i', 'i-'].includes(op.t)) return;
      // examinadoras: só no link das organistas
      if (op.t === 'm' && examSet().has(op.i) !== org) return;
      if (op.t === 'mc') op = Object.assign({}, op, { lista: (op.lista || []).filter(i => examSet().has(i) === org) });
      if ((op.t === 'm' || op.t === 'mc' || op.t === 'l' || op.t === 'l-' || op.t === 'x') && op.c === eu.c) out.push(op.t === 'm' ? Object.assign({}, op, { meu: meuNoLink(op.pc, eu) ? 1 : 0, pc: undefined }) : op.t === 'mc' ? Object.assign({}, op, { donos: undefined, meus: (op.lista || []).filter(i => meuNoLink((op.donos || {})[i], eu)) }) : op);
      else if (op.t === 'c' && op.id === eu.c) out.push({ t: 'c', id: op.id, campos: so(op.campos, ['data', 'ocasiao', 'local', 'tipo']) });
      else if (op.t === 'i') {
        const r = this.sql.exec('SELECT dados FROM irmaos WHERE id = ?', op.id).toArray();
        if (r.length) { const d = JSON.parse(r[0].dados); out.push(GRUPOS_MIN.includes(grupoDe(d)) && ehExam(d) === org ? { t: 'i', id: op.id, campos: { nome: d.nome || '', cargo: d.cargo || '', cidade: d.cidade || '', bairro: d.bairro || '', grupo: grupoDe(d), instrumento: d.instrumento || '' } } : { t: 'i-', id: op.id }); }
      } else if (op.t === 'i-') out.push(op);
      else if ((op.t === 'c-' && op.id === eu.c) || (op.t === 'link-' && op.c === eu.c && !this.sql.exec('SELECT 1 FROM links WHERE code = ?', eu.link).toArray().length)) fechar = true;
      else if (op.t === 'tudo') fechar = 'tudo';
    });
    return { out, fechar };
  }

  // uma localidade do Ensaio Regional: junta só o que veio (nome, total, e os instrumentos que mudaram)
  gravarLocal(c, id, campos, inst, ord) {
    const r = this.sql.exec('SELECT dados FROM locais WHERE c = ? AND id = ?', c, id).toArray();
    const d = r.length ? JSON.parse(r[0].dados) : { nome: '', total: '', inst: {}, ord: ord != null ? ord : Date.now() };
    Object.assign(d, campos || {});
    d.inst = d.inst || {};
    if (inst && typeof inst === 'object') Object.keys(inst).slice(0, 80).forEach(k => {
      const nome = txt(k, 40).trim(); if (!nome) return;
      const n = Math.max(0, Math.min(9999, parseInt(inst[k], 10) || 0));
      if (n) d.inst[nome] = n; else delete d.inst[nome];
    });
    this.sql.exec('INSERT INTO locais (c, id, dados) VALUES (?, ?, ?) ON CONFLICT(c, id) DO UPDATE SET dados = excluded.dados', c, id, JSON.stringify(d));
  }

  // localidades: apelido (criada junto com outra de mesmo nome) -> a que ficou valendo
  localDe(c, id) { const r = this.sql.exec('SELECT para FROM alias WHERE c = ? AND de = ?', c, id).toArray(); return r.length ? r[0].para : id; }
  temLocal(c, id) { return this.sql.exec('SELECT 1 FROM locais WHERE c = ? AND id = ?', c, id).toArray().length > 0; }
  localPorNome(c, nome) { const n = normal(nome); if (!n) return null; for (const x of this.sql.exec('SELECT id, dados FROM locais WHERE c = ? ORDER BY rowid', c)) { if (normal(JSON.parse(x.dados).nome) === n) return x.id; } return null; }
  existe(tab, id) { return this.sql.exec(`SELECT 1 FROM ${tab} WHERE id = ?`, id).toArray().length > 0; }
  mesclar(tab, id, campos) {
    const r = this.sql.exec(`SELECT dados FROM ${tab} WHERE id = ?`, id).toArray();
    const dados = Object.assign(r.length ? JSON.parse(r[0].dados) : {}, campos);
    this.sql.exec(`INSERT INTO ${tab} (id, dados) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET dados = excluded.dados`, id, JSON.stringify(dados));
  }

  // Aplica uma mudança e devolve a versão "limpa" dela (ou null se não vale).
  // semRede: a mudança foi feita com o aparelho SEM internet. Nesse caso ela só pode
  // ACRESCENTAR presença: tirar alguém de presente (ou limpar a chamada) não vale, porque
  // a pessoa não estava vendo o que os outros marcaram. A sala devolve a presença certa
  // para esse aparelho (op com corr: 1), para a tela dele voltar a ficar igual à de todos.
  aplicar(op, semRede, eu) {
    eu = eu || {};
    if (!op || typeof op !== 'object') return null;
    switch (op.t) {
      case 'm': {   // marca / desmarca presente
        if (!idOk(op.c) || !idOk(op.i) || !this.existe('chamadas', op.c)) return null;
        const ant = this.sql.exec('SELECT por FROM marcas WHERE c = ? AND i = ?', op.c, op.i).toArray();
        if (!op.v && semRede) return ant.length ? { t: 'm', c: op.c, i: op.i, v: 1, pc: ant[0].por || '', corr: 1 } : null;
        // tirar a presença: só quem marcou (mesmo usuário ou aparelho) ou um administrador
        if (!op.v && ant.length && !ehDono(ant[0].por, eu)) return { t: 'm', c: op.c, i: op.i, v: 1, pc: ant[0].por || '', corr: 1, dono: 1 };
        if (op.v) this.sql.exec('INSERT OR IGNORE INTO marcas (c, i, por) VALUES (?, ?, ?)', op.c, op.i, donoDe(eu));
        else this.sql.exec('DELETE FROM marcas WHERE c = ? AND i = ?', op.c, op.i);
        // pc = quem ficou como "dono" (o primeiro que marcou)
        const dono = op.v ? ((this.sql.exec('SELECT por FROM marcas WHERE c = ? AND i = ?', op.c, op.i).toArray()[0] || {}).por || '') : '';
        return { t: 'm', c: op.c, i: op.i, v: op.v ? 1 : 0, pc: dono };
      }
      case 'mc': {  // todas as marcações de uma chamada (limpar / desfazer)
        if (!idOk(op.c) || !this.existe('chamadas', op.c)) return null;
        const lista = (Array.isArray(op.lista) ? op.lista : []).filter(idOk);
        const eu2 = donoDe(eu);
        const comoFicou = corr => { const donos = {}, l = []; for (const x of this.sql.exec('SELECT i, por FROM marcas WHERE c = ?', op.c)) { l.push(x.i); if (x.por) donos[x.i] = x.por; } return Object.assign({ t: 'mc', c: op.c, lista: l, donos }, corr ? { corr: 1 } : {}); };
        if (semRede) {   // sem internet: só acrescenta; devolve como a chamada ficou
          lista.forEach(i => this.sql.exec('INSERT OR IGNORE INTO marcas (c, i, por) VALUES (?, ?, ?)', op.c, i, eu2));
          return comoFicou(true);
        }
        // tira só o que pode (o que é seu, ou tudo se for administrador); acrescenta o resto
        const quer = new Set(lista); let barrou = false;
        for (const x of [...this.sql.exec('SELECT i, por FROM marcas WHERE c = ?', op.c)]) {
          if (quer.has(x.i)) continue;
          if (ehDono(x.por, eu)) this.sql.exec('DELETE FROM marcas WHERE c = ? AND i = ?', op.c, x.i); else barrou = true;
        }
        lista.forEach(i => this.sql.exec('INSERT OR IGNORE INTO marcas (c, i, por) VALUES (?, ?, ?)', op.c, i, eu2));
        return Object.assign(comoFicou(barrou), barrou ? { dono: 1 } : {});
      }
      case 'i': {   // irmão: novo ou só os campos que mudaram
        if (!idOk(op.id)) return null;
        const campos = so(op.campos, CAMPOS_I);
        this.mesclar('irmaos', op.id, campos);
        return { t: 'i', id: op.id, campos };
      }
      case 'lc': {  // cadastro de localidades: nova ou nome trocado (não deixa duas com o mesmo nome)
        if (eu.link || !idOk(op.id)) return null;
        const nome = txt(op.nome, 120).replace(/\s+/g, ' ').trim(); if (!nome) return null;
        for (const x of this.sql.exec('SELECT id, nome FROM cadloc')) { if (x.id !== op.id && normal(x.nome) === normal(nome)) return this.existe('cadloc', op.id) ? null : { t: 'lc-', id: op.id, corr: 1 }; }
        this.sql.exec('INSERT OR REPLACE INTO cadloc (id, nome) VALUES (?, ?)', op.id, nome);
        return { t: 'lc', id: op.id, nome };
      }
      case 'lc-': {
        if (eu.link || !idOk(op.id)) return null;
        this.sql.exec('DELETE FROM cadloc WHERE id = ?', op.id);
        return { t: 'lc-', id: op.id };
      }
      case 'i-': {
        if (!idOk(op.id)) return null;
        this.sql.exec('DELETE FROM irmaos WHERE id = ?', op.id);
        this.sql.exec('DELETE FROM marcas WHERE i = ?', op.id);
        this.sql.exec('DELETE FROM toca WHERE i = ?', op.id);
        return { t: 'i-', id: op.id };
      }
      case 'c': {   // chamada: nova ou só os campos que mudaram
        if (!idOk(op.id)) return null;
        const campos = so(op.campos, CAMPOS_C);
        this.mesclar('chamadas', op.id, campos);
        return { t: 'c', id: op.id, campos };
      }
      case 'c-': {
        if (!idOk(op.id)) return null;
        this.sql.exec('DELETE FROM chamadas WHERE id = ?', op.id);
        this.sql.exec('DELETE FROM marcas WHERE c = ?', op.id);
        this.sql.exec('DELETE FROM locais WHERE c = ?', op.id);
        this.sql.exec('DELETE FROM links WHERE c = ?', op.id);
        this.sql.exec('DELETE FROM toca WHERE c = ?', op.id);
        return { t: 'c-', id: op.id };
      }
      case 'l': {   // localidade do Ensaio Regional: nome, total e instrumentos (só o que mudou)
        if (!idOk(op.c) || !idOk(op.id) || !this.existe('chamadas', op.c)) return null;
        const campos = so(op.campos, CAMPOS_L);
        const inst = {};
        if (op.inst && typeof op.inst === 'object') Object.keys(op.inst).slice(0, 80).forEach(k => { inst[txt(k, 40)] = Math.max(0, Math.min(9999, parseInt(op.inst[k], 10) || 0)); });
        const id = this.localDe(op.c, op.id);
        if (!this.temLocal(op.c, id)) {
          // localidade nova com o nome de uma que já existe (dois aparelhos criaram juntos): junta na que já existe,
          // somando o que veio (para quem criou, a localidade começava do zero)
          const mesma = campos.nome ? this.localPorNome(op.c, campos.nome) : null;
          if (mesma) {
            this.sql.exec('INSERT OR REPLACE INTO alias (c, de, para) VALUES (?, ?, ?)', op.c, op.id, mesma);
            const atual = JSON.parse(this.sql.exec('SELECT dados FROM locais WHERE c = ? AND id = ?', op.c, mesma).toArray()[0].dados);
            const soma = {}; Object.keys(inst).forEach(k => { soma[k] = Math.min(9999, (parseInt((atual.inst || {})[k], 10) || 0) + inst[k]); });
            this.gravarLocal(op.c, mesma, {}, soma);
            return { t: 'l', c: op.c, id: mesma, campos: {}, inst: soma, pedido: op.id, soma: 1 };
          }
          // mudança numa localidade que não existe mais (foi tirada ou juntada): não recria uma sem nome
          if (!('nome' in campos)) return null;
        }
        this.gravarLocal(op.c, id, campos, inst, op.ord);
        return id === op.id ? { t: 'l', c: op.c, id, campos, inst, ord: op.ord } : { t: 'l', c: op.c, id, campos, inst, pedido: op.id };
      }
      case 'l+': {  // soma (ou tira) músicos de um instrumento numa localidade; acha a localidade pelo nome
        if (!idOk(op.c) || !this.existe('chamadas', op.c)) return null;
        const nome = txt(op.nome, 120).replace(/\s+/g, ' ').trim(), k = txt(op.k, 40).trim(), d = Math.max(-999, Math.min(999, parseInt(op.d, 10) || 0));
        if (!k || !d) return null;
        const pedido = idOk(op.id) ? op.id : null, viaAlias = pedido ? this.localDe(op.c, pedido) : null;
        let id = viaAlias && this.temLocal(op.c, viaAlias) ? viaAlias : null;
        if (!id && nome) { id = this.localPorNome(op.c, nome); if (id && pedido && id !== pedido) this.sql.exec('INSERT OR REPLACE INTO alias (c, de, para) VALUES (?, ?, ?)', op.c, pedido, id); }
        if (!id) { if (!nome || !pedido || d < 0) return null; id = pedido; }
        const r0 = this.sql.exec('SELECT dados FROM locais WHERE c = ? AND id = ?', op.c, id).toArray();
        const atual = r0.length ? JSON.parse(r0[0].dados) : { nome, inst: {}, ord: Date.now() };
        const n = Math.max(0, Math.min(9999, (parseInt((atual.inst || {})[k], 10) || 0) + d));
        const campos = r0.length ? {} : { nome, total: '' };
        if (r0.length && String(atual.total || '').trim() !== '') campos.total = '';   // total digitado deixa de valer: soma os instrumentos
        this.gravarLocal(op.c, id, campos, { [k]: n }, r0.length ? undefined : atual.ord);
        return { t: 'l', c: op.c, id, campos: r0.length ? campos : { nome, total: '' }, inst: { [k]: n }, ord: r0.length ? undefined : atual.ord, pedido: op.id || null, soma: 1 };
      }
      case 'lj': {  // junta localidades repetidas (mesmo nome) de uma chamada: soma tudo na mais antiga
        if (eu.link || !idOk(op.c) || !this.existe('chamadas', op.c)) return null;
        const grupos = new Map();
        for (const x of this.sql.exec('SELECT id, dados FROM locais WHERE c = ? ORDER BY rowid', op.c)) { const d = JSON.parse(x.dados), n = normal(d.nome); if (!n) continue; (grupos.get(n) || grupos.set(n, []).get(n)).push({ id: x.id, d }); }
        const out = [];
        grupos.forEach(g => {
          if (g.length < 2) return;
          const [a, ...resto] = g, inst = Object.assign({}, a.d.inst || {});
          resto.forEach(b => { Object.keys(b.d.inst || {}).forEach(k => { inst[k] = Math.min(9999, (parseInt(inst[k], 10) || 0) + (parseInt(b.d.inst[k], 10) || 0)); }); });
          this.gravarLocal(op.c, a.id, String(a.d.total || '').trim() !== '' ? { total: '' } : {}, inst);
          out.push({ t: 'l', c: op.c, id: a.id, campos: {}, inst, soma: 1 });
          resto.forEach(b => {
            this.sql.exec('DELETE FROM locais WHERE c = ? AND id = ?', op.c, b.id);
            this.sql.exec('INSERT OR REPLACE INTO alias (c, de, para) VALUES (?, ?, ?)', op.c, b.id, a.id);
            this.sql.exec('UPDATE alias SET para = ? WHERE c = ? AND para = ?', a.id, op.c, b.id);
            out.push({ t: 'l-', c: op.c, id: b.id, para: a.id });
          });
        });
        return out.length ? out : null;
      }
      case 'l-': {
        if (!idOk(op.c) || !idOk(op.id)) return null;
        const id = this.localDe(op.c, op.id);
        this.sql.exec('DELETE FROM locais WHERE c = ? AND id = ?', op.c, id);
        this.sql.exec('DELETE FROM alias WHERE c = ? AND (de = ? OR para = ?)', op.c, id, id);
        return { t: 'l-', c: op.c, id };
      }
      case 'x': {   // Ensaio Regional: instrumento/localidade de quem é do ministério (vazio = tira)
        if (!idOk(op.c) || !idOk(op.i) || !this.existe('chamadas', op.c)) return null;
        const inst = txt(op.inst, 40).trim(), loc = txt(op.loc, 120).trim();
        // instrumento de quem está presente: só quem marcou a presença dele (ou um administrador)
        const m = this.sql.exec('SELECT por FROM marcas WHERE c = ? AND i = ?', op.c, op.i).toArray();
        if (m.length && !ehDono(m[0].por, eu)) {
          const t = this.sql.exec('SELECT dados FROM toca WHERE c = ? AND i = ?', op.c, op.i).toArray(), a = t.length ? JSON.parse(t[0].dados) : {};
          return { t: 'x', c: op.c, i: op.i, inst: a.inst || '', loc: a.loc || '', corr: 1, dono: 1 };
        }
        if (inst || loc) this.sql.exec('INSERT INTO toca (c, i, dados) VALUES (?, ?, ?) ON CONFLICT(c, i) DO UPDATE SET dados = excluded.dados', op.c, op.i, JSON.stringify({ inst, loc }));
        else this.sql.exec('DELETE FROM toca WHERE c = ? AND i = ?', op.c, op.i);
        return { t: 'x', c: op.c, i: op.i, inst, loc };
      }
      case 'link': {  // cria (ou devolve) o link desta chamada
        if (eu.link || !idOk(op.c) || !this.existe('chamadas', op.c)) return null;
        const modo = op.modo === 'org' ? 'org' : '';
        let r = this.sql.exec("SELECT code FROM links WHERE c = ? AND COALESCE(modo, '') = ?", op.c, modo).toArray();
        let code = r.length ? r[0].code : null;
        if (!code) { code = crypto.randomUUID().replace(/-/g, '').slice(0, 22); this.sql.exec('INSERT INTO links (code, c, criado, modo) VALUES (?, ?, ?, ?)', code, op.c, Date.now(), modo); }
        return { t: 'link', c: op.c, code, modo, corr: 1 };
      }
      case 'link-': {
        if (eu.link || !idOk(op.c)) return null;
        if (op.modo === 'org' || op.modo === '') { this.sql.exec("DELETE FROM links WHERE c = ? AND COALESCE(modo, '') = ?", op.c, op.modo); return { t: 'link-', c: op.c, modo: op.modo, corr: 1 }; }
        this.sql.exec('DELETE FROM links WHERE c = ?', op.c);
        return { t: 'link-', c: op.c, corr: 1 };
      }
      case 'tudo': { // abrir backup / carregar arquivo: troca a lista inteira
        this.importar(op.db);
        return { t: 'tudo', db: this.tudo() };
      }
    }
    return null;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const email = request.headers.get('X-Email') || 'alguém';
    const codigo = request.headers.get('X-Link');
    let c = null, modoLink = '';
    const pausado = this.meta('pausa') === '1';
    if (codigo) {   // link da chamada: confere antes de tudo (410 = desativado, 423 = tempo real desligado)
      const r = this.sql.exec('SELECT c, modo FROM links WHERE code = ?', codigo).toArray();
      if (!r.length) return new Response('Link desativado', { status: 410 });
      if (pausado) return new Response('Tempo real desligado', { status: 423 });
      c = r[0].c; modoLink = r[0].modo === 'org' ? 'org' : '';
    } else if (url.pathname.endsWith('/estado')) {
      const acao = request.headers.get('X-Acao');
      // ligar/desligar o tempo real para todos (só quem tem acesso ao sistema chega aqui)
      if (acao === 'pausa') {
        const v = request.headers.get('X-V') === '1';
        this.setMeta('pausa', v ? '1' : '0'); this.setMeta('pausaPor', v ? email : '');
        if (v) {
          const s = JSON.stringify({ t: 'pausa', v: 1, por: email });
          for (const w of this.ctx.getWebSockets()) { try { w.send(s); w.close(4409, 'pausa'); } catch (e) {} }
        }
        return Response.json({ ok: true, pausa: v });
      }
      if (acao === 'status') return Response.json({ ok: true, pausa: pausado, por: pausado ? this.meta('pausaPor') || '' : '' });
      return Response.json({ ok: true, seq: this.seq(), pausa: pausado, db: this.tudo() });
    }
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Esperava WebSocket', { status: 426 });
    const par = new WebSocketPair();
    const [cliente, servidor] = Object.values(par);
    this.ctx.acceptWebSocket(servidor);
    servidor.serializeAttachment(codigo
      ? { email: modoLink === 'org' ? 'link das organistas' : 'pelo link', link: codigo, c, modo: modoLink, cliente: txt(url.searchParams.get('cliente'), 40), desde: Date.now() }
      : { email, admin: request.headers.get('X-Admin') === '1', cliente: txt(url.searchParams.get('cliente'), 40), desde: Date.now() });
    return new Response(null, { status: 101, webSocket: cliente });
  }

  gente(exceto) {
    return this.ctx.getWebSockets().filter(ws => ws !== exceto).map(ws => { try { return ws.deserializeAttachment() || {}; } catch (e) { return {}; } })
      .filter(a => a.email).map(a => ({ email: a.email, cliente: a.cliente, desde: a.desde }));
  }
  espalhar(msg, exceto) {
    const s = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exceto) continue;
      let a = {}; try { a = ws.deserializeAttachment() || {}; } catch (e) {}
      try {
        if (!a.link) { ws.send(s); continue; }
        if (msg.t === 'gente') { ws.send(JSON.stringify({ t: 'gente', n: msg.lista.length })); continue; }
        if (msg.t !== 'mudou') continue;
        const { out, fechar } = this.paraLink(msg.ops || [], a);
        if (fechar === 'tudo') { const d = this.tudoLink(a.c, a); if (d) ws.send(JSON.stringify(Object.assign({ t: 'tudo' }, d))); else ws.close(4410, 'link'); continue; }
        if (fechar) { ws.send(JSON.stringify({ t: 'fim' })); ws.close(4410, 'link'); continue; }
        if (out.length || (msg.cliente && msg.cliente === a.cliente)) ws.send(JSON.stringify({ t: 'mudou', lote: msg.cliente === a.cliente ? msg.lote : null, ops: out }));
      } catch (e) {}
    }
  }

  async webSocketMessage(ws, data) {
    let msg; try { msg = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data)); } catch (e) { return; }
    const eu = (() => { try { return ws.deserializeAttachment() || {}; } catch (e) { return {}; } })();

    if (eu.link) {
      // pelo link: confere se o link ainda vale
      const ok = this.sql.exec('SELECT c FROM links WHERE code = ?', eu.link).toArray();
      if (!ok.length) { ws.send(JSON.stringify({ t: 'fim' })); ws.close(4410, 'link'); return; }
      if (msg.t === 'ola') {
        const d = this.tudoLink(eu.c, eu);
        if (!d) { ws.send(JSON.stringify({ t: 'fim' })); ws.close(4410, 'link'); return; }
        ws.send(JSON.stringify(Object.assign({ t: 'tudo' }, d)));
        this.espalhar({ t: 'gente', lista: this.gente() });
        return;
      }
      if (msg.t === 'ops' && Array.isArray(msg.ops)) {
        const troca = {}, limpas = [];
        msg.ops.slice(0, 200).forEach(op => { const x = this.permitidoLink(op, eu, troca); if (x) limpas.push(x); });
        msg = { t: 'ops', lote: msg.lote, off: msg.off, ops: limpas };
      } else return;
    }

    // correção ("corr") quem cria é a sala, nunca quem manda
    if (!eu.link && msg.t === 'ops' && Array.isArray(msg.ops)) msg.ops = msg.ops.map(o => (o && typeof o === 'object' && o.corr) ? Object.assign({}, o, { corr: 0 }) : o);
    if (msg.t === 'ola') {
      ws.send(JSON.stringify({ t: 'eu', email: eu.email || '', admin: !!eu.admin, dono: donoDe(eu) }));
      // quem chega (ou volta): manda só o que mudou desde a última vez, ou a lista inteira
      const seq = this.seq(), desde = +msg.desde || 0;
      const menor = this.sql.exec('SELECT MIN(seq) AS s FROM log').toArray()[0].s;
      if (desde > 0 && desde <= seq && (desde === seq || (menor != null && desde >= menor - 1))) {
        const ops = [...this.sql.exec('SELECT op FROM log WHERE seq > ? ORDER BY seq', desde)].map(r => JSON.parse(r.op));
        ws.send(JSON.stringify({ t: 'mudou', ops, seq }));
      } else {
        ws.send(JSON.stringify({ t: 'tudo', db: this.tudo(), seq }));
      }
      // tempo real desligado: quem tem acesso recebe a lista atualizada e fica em pausa
      if (this.meta('pausa') === '1') { ws.send(JSON.stringify({ t: 'pausa', v: 1, por: this.meta('pausaPor') || '' })); try { ws.close(4409, 'pausa'); } catch (e) {} return; }
      this.espalhar({ t: 'gente', lista: this.gente() });
      return;
    }

    if (msg.t === 'ops' && Array.isArray(msg.ops)) {
      if (this.meta('pausa') === '1') return;   // desligado: nada é gravado (fica esperando no aparelho)
      // o mesmo lote de novo (a confirmação se perdeu e o aparelho reenviou): só confirma, sem gravar outra vez
      const lote = typeof msg.lote === 'string' ? msg.lote.slice(0, 40) : '';
      if (lote && this.sql.exec('SELECT 1 FROM lotes WHERE id = ?', lote).toArray().length) {
        try { ws.send(JSON.stringify({ t: 'mudou', lote, cliente: eu.cliente || null, ops: [], seq: this.seq() })); } catch (e) {}
        return;
      }
      const feitas = [];
      let seq = this.seq();
      this.ctx.storage.transactionSync(() => {
        msg.ops.slice(0, 2000).forEach(op => {
          const res = op.corr ? op : this.aplicar(op, !!msg.off, eu); if (!res) return;
          (Array.isArray(res) ? res : [res]).forEach(ok => {
            seq++;
            const reg = Object.assign(ok, { seq, por: eu.email || '' });
            // a troca da lista inteira não fica no histórico (é grande): quem voltar recebe "tudo"
            this.sql.exec('INSERT INTO log (seq, op) VALUES (?, ?)', seq, JSON.stringify(ok.t === 'tudo' ? { t: 'nada', seq } : reg));
            feitas.push(reg);
          });
        });
        if (feitas.some(o => o.t === 'tudo')) this.sql.exec('DELETE FROM log');
        this.setMeta('seq', seq);
        if (feitas.length) { this.setMeta('atualizado', Date.now()); this.setMeta('ultimoPor', eu.email || ''); }
        if (seq % 200 === 0) this.sql.exec('DELETE FROM log WHERE seq <= ?', seq - MAX_LOG);
        if (lote) { this.sql.exec('INSERT OR IGNORE INTO lotes (id, em) VALUES (?, ?)', lote, Date.now()); if (seq % 50 === 0) this.sql.exec('DELETE FROM lotes WHERE em < ?', Date.now() - 3 * 86400000); }
      });
      // confirma para quem mandou (mesmo se nada valeu) e repassa para todos
      // quem criou/desativou o link só interessa a quem tem cadastro
      this.espalhar({ t: 'mudou', lote: msg.lote || null, cliente: eu.cliente || null, ops: feitas, seq });
      if (feitas.some(o => o.t === 'link-')) {
        const fora = feitas.filter(o => o.t === 'link-').map(o => o.c);
        for (const w of this.ctx.getWebSockets()) { let a = {}; try { a = w.deserializeAttachment() || {}; } catch (e) {} if (a.link && fora.includes(a.c) && !this.sql.exec('SELECT 1 FROM links WHERE code = ?', a.link).toArray().length) { try { w.send(JSON.stringify({ t: 'fim' })); w.close(4410, 'link'); } catch (e) {} } }
      }
      if (feitas.length && (await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + BACKUP_MS);
    }
  }

  async webSocketClose(ws) {
    try { ws.close(1000, 'tchau'); } catch (e) {}
    this.espalhar({ t: 'gente', lista: this.gente(ws) }, ws);
  }
  async webSocketError(ws) { this.webSocketClose(ws); }

  // cópia no KV (usada por "Carregar da nuvem", backups e por quem ainda estiver sem o modo ao vivo)
  async alarm() {
    const por = this.meta('ultimoPor') || '';
    await salvarListaJSON(this.env, REGIAO, ARQ, JSON.stringify(this.tudo()), por ? por + ' (ao vivo)' : 'ao vivo');
  }
}
