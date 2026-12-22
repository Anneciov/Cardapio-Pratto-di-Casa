'use strict';
// Nota Fiscal (NFC-e) online. Roda na Vercel; só atende funcionário logado no sistema.
// O certificado fica no Supabase cifrado com NFCE_CHAVE, que só existe nas variáveis da Vercel.
const crypto = require('crypto');
const N = require('./_lib/nfce');
const { URLS, NS_NFE, so, tag, pegar, bloco } = N;

// Produção usa o banco real; previews da Vercel (homologação) usam o banco de teste.
const PRODUCAO = process.env.VERCEL_ENV === 'production';
const SB_URL = PRODUCAO ? 'https://avqytrvpmomtxehjzosq.supabase.co' : 'https://esnwhdvqkndnqloebmqb.supabase.co';
const SB_ANON = PRODUCAO ? 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF2cXl0cnZwbW9tdHhlaGp6b3NxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQwODc5NDksImV4cCI6MjEwOTY2Mzk0OX0.sxmO80BnQ4zrK3lqtR36NUUqukRfszLrbep0_lboBZw' : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVzbndoZHZxa25kbnFsb2VibXFiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc5MjMwNzIsImV4cCI6MjExMzQ5OTA3Mn0.eTN8UBQxU4IPXEZYLdEfFsALOeFBOZFYbTM9_IbNQRU';
const SITE = 'https://cardapio-pratto-di-casa.vercel.app';
const origemOk = (o) => PRODUCAO ? o === SITE : (o === SITE || /^https:\/\/cardapio-pratto-di-casa-[a-z0-9-]+\.vercel\.app$/.test(o));
const EMIT_PADRAO = { cnpj: '47765501000122', xNome: 'MEDEIROS RESTAURANTE E BUFFET LTDA', xFant: 'Pratto di Casa', cMun: '3509205', xMun: 'Cajamar', crt: '1' };

// ── Banco (sempre com o login de quem pediu: as regras do Supabase valem aqui também) ──
function banco(token) {
  const pedir = async (caminho, opcoes = {}) => {
    const r = await fetch(SB_URL + '/rest/v1/' + caminho, { ...opcoes, headers: { apikey: SB_ANON, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...(opcoes.headers || {}) } });
    const texto = await r.text();
    const j = texto ? JSON.parse(texto) : null;
    if (!r.ok) { const e = new Error((j && j.message) || 'Erro no banco (' + r.status + ')'); e.status = r.status; throw e; }
    return j;
  };
  return {
    pedir,
    rpc: (nome, args) => pedir('rpc/' + nome, { method: 'POST', body: JSON.stringify(args) }),
    gravar: (tabela, linha) => pedir(tabela, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(linha) }),
  };
}

// ── Configuração cifrada ──
const chave = () => crypto.createHash('sha256').update(process.env.NFCE_CHAVE).digest();
function cifrar(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', chave(), iv);
  const dados = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return { v: 1, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), dados: dados.toString('base64') };
}
function decifrar(env) {
  const d = crypto.createDecipheriv('aes-256-gcm', chave(), Buffer.from(env.iv, 'base64'));
  d.setAuthTag(Buffer.from(env.tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(env.dados, 'base64')), d.final()]).toString('utf8'));
}
async function lerConfig(db) {
  const l = await db.pedir('rest_nfce_config?select=dados&id=eq.1');
  const cfg = l.length ? decifrar(l[0].dados) : {};
  cfg.emit = { ...EMIT_PADRAO, ...(cfg.emit || {}) };
  return cfg;
}

function certificadoAtual(cfg) {
  if (!cfg.cert || !cfg.cert.pfx) throw new Error('Certificado digital ainda não foi cadastrado na guia Configuração.');
  const c = N.lerCertificado(cfg.cert.pfx, cfg.cert.senha);
  if (new Date(c.validade) < new Date()) throw new Error('O certificado digital venceu em ' + new Date(c.validade).toLocaleDateString('pt-BR') + '. Cadastre o novo na Configuração.');
  return c;
}
const ambDe = (cfg) => (Number(cfg.ambiente) === 1 ? 1 : 2);
async function configPublica(db, cfg) {
  let cert = null;
  try { if (cfg.cert && cfg.cert.pfx) { const c = certificadoAtual(cfg); cert = { titular: c.titular, cnpj: c.cnpj, validade: c.validade }; } } catch (e) { cert = { erro: e.message }; }
  const amb = ambDe(cfg), serie = Number(cfg.serie || 1);
  const num = await db.pedir('rest_nfce_numeracao?select=proximo&ambiente=eq.' + amb + '&serie=eq.' + serie);
  return {
    ambiente: amb, serie, proximo: num.length ? num[0].proximo : 1,
    emit: cfg.emit || {}, fiscal: cfg.fiscal || {}, certificado: cert,
    csc: { id: (cfg.csc || {}).id || '', temToken: !!(cfg.csc || {}).token },
    cscHomolog: { id: (cfg.cscHomolog || {}).id || '', temToken: !!(cfg.cscHomolog || {}).token },
  };
}
function faltando(cfg) {
  const e = cfg.emit || {}, f = [];
  if (!cfg.cert || !cfg.cert.pfx) f.push('certificado digital');
  const amb = ambDe(cfg);
  const csc = amb === 1 ? cfg.csc : (cfg.cscHomolog && cfg.cscHomolog.token ? cfg.cscHomolog : cfg.csc);
  if (!csc || !csc.token || !csc.id) f.push('CSC (código e ID) do ambiente ' + (amb === 1 ? 'de produção' : 'de homologação'));
  if (so(e.cnpj).length !== 14) f.push('CNPJ');
  if (!so(e.ie)) f.push('Inscrição Estadual');
  if (!e.xNome) f.push('razão social');
  if (!e.xLgr || !e.xBairro || !e.xMun) f.push('endereço');
  if (so(e.cMun).length !== 7) f.push('código IBGE do município');
  if (so(e.cep).length !== 8) f.push('CEP');
  return f;
}

// ── Notas ──
const guardarNota = (db, nota, xml) => db.gravar('rest_nfce_notas', { chave: nota.chave, ambiente: nota.ambiente, serie: nota.serie, numero: nota.numero, status: nota.status, dados: nota, ...(xml ? { xml } : {}) });
const comCabecalho = (xml) => '<?xml version="1.0" encoding="UTF-8"?>' + xml;
const protComNs = (prot) => prot.replace(/<protNFe(?![^>]*xmlns)/, '<protNFe xmlns="' + NS_NFE + '"');
const procNFe = (nfe, prot) => comCabecalho('<nfeProc xmlns="' + NS_NFE + '" versao="4.00">' + nfe + protComNs(prot) + '</nfeProc>');

async function autorizar(db, cfg, venda) {
  const cert = certificadoAtual(cfg);
  const amb = ambDe(cfg), serie = Number(cfg.serie || 1);
  let numero;
  try { numero = await db.rpc('rest_nfce_reservar', { p_amb: amb, p_serie: serie }); }
  catch (e) { if (/NFCE_OCUPADO/.test(e.message)) { const x = new Error('Já tem uma nota sendo emitida. Aguarde.'); x.status = 409; throw x; } throw e; }
  let usado = null;
  try {
    const n = N.montarNFCe(cfg, cert, venda, numero);
    const lote = '<enviNFe xmlns="' + NS_NFE + '" versao="4.00">' + tag('idLote', String(Date.now()).slice(-15)) + tag('indSinc', '1') + n.nfe + '</enviNFe>';
    const registro = { chave: n.chave, numero, serie, ambiente: amb, dhEmi: n.dhEmi, total: Number(n.vNF), cpf: n.cpf, pagamento: venda.pagamento,
      tPag: n.tPag, vPago: Number(n.vPago), troco: Number(n.troco), qr: n.qr, urlChave: n.urlChave, itens: n.itens,
      pedidoId: venda.pedidoId || null, pedidoRef: venda.pedidoRef || null, emitente: N.dadosEmitente(cfg) };
    // gravada como pendente ANTES de enviar: se algo cair no meio, a nota não some
    await guardarNota(db, { ...registro, status: 'pendente', motivo: 'Sem resposta da SEFAZ' }, comCabecalho(n.nfe));
    let resp;
    try { resp = await N.soap(URLS[amb].autorizacao, 'NFeAutorizacao4', 'nfeAutorizacaoLote', lote, cert); }
    catch (e) {
      if (!e.incerto) { await guardarNota(db, { ...registro, status: 'nao_emitida', motivo: e.message }); throw e; }
      usado = numero;
      throw new Error(e.message + ' — a nota ficou como PENDENTE; use "Consultar" na lista de notas.');
    }
    const prot = bloco(resp, 'protNFe');
    const cStat = pegar(prot, 'cStat') || pegar(resp, 'cStat');
    const xMotivo = pegar(prot, 'xMotivo') || pegar(resp, 'xMotivo');
    if (cStat === '100' || cStat === '150') {
      usado = numero;
      const nota = { ...registro, status: 'autorizada', protocolo: pegar(prot, 'nProt'), dhRecbto: pegar(prot, 'dhRecbto'), motivo: xMotivo };
      // a SEFAZ já autorizou: se o banco falhar agora, o cupom ainda precisa sair
      try { await guardarNota(db, nota, procNFe(n.nfe, prot)); } catch (e) { console.error('[nfce] nota autorizada sem registro', nota.chave, e.message); }
      return nota;
    }
    await guardarNota(db, { ...registro, status: 'nao_emitida', motivo: 'SEFAZ recusou (' + cStat + '): ' + xMotivo });
    throw new Error('SEFAZ recusou (' + cStat + '): ' + xMotivo);
  } finally {
    await db.rpc('rest_nfce_liberar', { p_amb: amb, p_serie: serie, p_usado: usado });
  }
}

async function consultar(db, cfg, nota, xml) {
  const cert = certificadoAtual(cfg);
  const amb = Number(nota.ambiente) === 2 ? 2 : 1;
  const corpo = '<consSitNFe xmlns="' + NS_NFE + '" versao="4.00">' + tag('tpAmb', String(amb)) + tag('xServ', 'CONSULTAR') + tag('chNFe', nota.chave) + '</consSitNFe>';
  const resp = await N.soap(URLS[amb].consulta, 'NFeConsultaProtocolo4', 'nfeConsultaNF', corpo, cert);
  const prot = bloco(resp, 'protNFe');
  const cStat = pegar(prot, 'cStat') || pegar(resp, 'cStat');
  const xMotivo = pegar(prot, 'xMotivo') || pegar(resp, 'xMotivo');
  let atual = null, novoXml = null;
  if (cStat === '100' || cStat === '150') {
    atual = { ...nota, status: 'autorizada', protocolo: pegar(prot, 'nProt'), dhRecbto: pegar(prot, 'dhRecbto'), motivo: xMotivo };
    const nfe = String(xml || '').replace(/^<\?xml[^>]*>/, '');
    if (nfe.startsWith('<NFe')) novoXml = procNFe(nfe, prot);
  } else if (['101', '151', '155'].includes(cStat)) atual = { ...nota, status: 'cancelada', motivo: xMotivo };
  else if (cStat === '217') atual = { ...nota, status: 'nao_emitida', motivo: 'A SEFAZ não recebeu esta nota (' + xMotivo + ')' };
  if (!atual) return { ...nota, motivo: cStat + ': ' + xMotivo };
  await guardarNota(db, atual, novoXml);
  return atual;
}

async function cancelar(db, cfg, nota, justificativa) {
  const cert = certificadoAtual(cfg);
  const { evento } = N.montarCancelamento(cfg, cert, nota, justificativa);
  const env = '<envEvento xmlns="' + NS_NFE + '" versao="1.00">' + tag('idLote', String(Date.now()).slice(-15)) + evento + '</envEvento>';
  const resp = await N.soap(URLS[nota.ambiente === 2 ? 2 : 1].evento, 'NFeRecepcaoEvento4', 'nfeRecepcaoEvento', env, cert);
  const ret = bloco(resp, 'retEvento');
  const cStat = pegar(ret, 'cStat') || pegar(resp, 'cStat');
  const xMotivo = pegar(ret, 'xMotivo') || pegar(resp, 'xMotivo');
  if (cStat !== '135' && cStat !== '155') throw new Error('SEFAZ recusou o cancelamento (' + cStat + '): ' + xMotivo);
  const atual = { ...nota, status: 'cancelada', motivo: xMotivo, protocoloCancelamento: pegar(ret, 'nProt'),
    xmlCancelamento: comCabecalho('<procEventoNFe xmlns="' + NS_NFE + '" versao="1.00">' + evento + ret + '</procEventoNFe>') };
  await guardarNota(db, atual);
  return atual;
}

// ── Rotas (mesmos nomes do programa local, para a tela ser a mesma) ──
async function rota(db, admin, caminho, b) {
  if (caminho === '/nfce/notas') {
    const l = await db.pedir('rest_nfce_notas?select=dados&status=neq.nao_emitida&order=criado.desc&limit=300');
    return [200, { ok: true, notas: l.map((x) => { const { xmlCancelamento, ...d } = x.dados; return d; }) }];
  }
  if (caminho === '/nfce/estado') {
    const cfg = await lerConfig(db);
    return [200, { ok: true, online: true, admin, temSenha: true, desbloqueado: true, config: await configPublica(db, cfg), falta: faltando(cfg) }];
  }

  const soAdmin = ['/nfce/config', '/nfce/cancelar', '/nfce/testar'];
  if (soAdmin.includes(caminho) && !admin) return [403, { error: 'Só um administrador pode fazer isso.' }];
  const cfg = await lerConfig(db);

  if (caminho === '/nfce/config') {
    if (b.certificado) {
      const pfx = String(b.certificado.pfx || '').replace(/^data:[^,]*,/, '');
      const c = N.lerCertificado(pfx, b.certificado.senha);
      if (new Date(c.validade) < new Date()) return [400, { error: 'Este certificado está vencido (' + new Date(c.validade).toLocaleDateString('pt-BR') + ').' }];
      cfg.cert = { pfx, senha: String(b.certificado.senha || '') };
    }
    if (b.emit) cfg.emit = { ...(cfg.emit || {}), ...b.emit };
    if (b.fiscal) cfg.fiscal = { ...(cfg.fiscal || {}), ...b.fiscal };
    if (b.ambiente) cfg.ambiente = Number(b.ambiente) === 1 ? 1 : 2;
    if (b.serie) cfg.serie = Math.max(1, Math.min(999, Number(b.serie) || 1));
    for (const k of ['csc', 'cscHomolog']) {
      if (b[k]) {
        cfg[k] = cfg[k] || {};
        if (b[k].id !== undefined) cfg[k].id = so(b[k].id);
        if (b[k].token) cfg[k].token = String(b[k].token).trim();
      }
    }
    await db.gravar('rest_nfce_config', { id: 1, dados: cifrar(cfg), atualizado: new Date().toISOString() });
    if (b.proximo) await db.rpc('rest_nfce_definir_numero', { p_amb: ambDe(cfg), p_serie: Number(cfg.serie || 1), p_prox: Math.floor(Number(b.proximo)) || 1 });
    return [200, { ok: true, config: await configPublica(db, cfg), falta: faltando(cfg) }];
  }
  if (caminho === '/nfce/testar') {
    const amb = ambDe(cfg);
    const corpo = '<consStatServ xmlns="' + NS_NFE + '" versao="4.00">' + tag('tpAmb', String(amb)) + tag('cUF', '35') + tag('xServ', 'STATUS') + '</consStatServ>';
    const resp = await N.soap(URLS[amb].status, 'NFeStatusServico4', 'nfeStatusServicoNF', corpo, certificadoAtual(cfg));
    const cStat = pegar(resp, 'cStat');
    return [200, { ok: cStat === '107', cStat, xMotivo: pegar(resp, 'xMotivo'), ambiente: amb }];
  }
  if (caminho === '/nfce/emitir') {
    const falta = faltando(cfg);
    if (falta.length) return [400, { error: 'Falta preencher na Configuração: ' + falta.join(', ') + '.' }];
    const itens = Array.isArray(b.itens) ? b.itens.filter((i) => i && Number(i.valorTotal) > 0).slice(0, 500) : [];
    if (!itens.length) return [400, { error: 'A venda não tem itens com valor.' }];
    if (b.cpf && !N.cpfValido(b.cpf)) return [400, { error: 'CPF inválido.' }];
    const nota = await autorizar(db, cfg, { itens, cpf: so(b.cpf), pagamento: String(b.pagamento || 'dinheiro'), recebido: b.recebido, pedidoId: b.pedidoId, pedidoRef: b.pedidoRef, observacao: b.observacao });
    return [200, { ok: true, nota }];
  }
  if (caminho === '/nfce/consultar' || caminho === '/nfce/cancelar') {
    const ch = so(b.chave);
    if (ch.length !== 44) return [404, { error: 'Nota não encontrada.' }];
    const l = await db.pedir('rest_nfce_notas?select=dados,xml&chave=eq.' + ch);
    if (!l.length) return [404, { error: 'Nota não encontrada.' }];
    const nota = l[0].dados;
    if (caminho === '/nfce/consultar') return [200, { ok: true, nota: await consultar(db, cfg, nota, l[0].xml) }];
    if (nota.status !== 'autorizada') return [400, { error: 'Só dá para cancelar nota autorizada.' }];
    const just = String(b.justificativa || '').trim();
    if (just.length < 15) return [400, { error: 'A justificativa precisa ter pelo menos 15 letras.' }];
    return [200, { ok: true, nota: await cancelar(db, cfg, nota, just) }];
  }
  return [404, { error: 'Rota não encontrada' }];
}

module.exports = async (req, res) => {
  const enviar = (status, corpo) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(corpo)); };
  try {
    if (req.method !== 'POST') return enviar(405, { error: 'Use POST' });
    if (req.headers.origin && !origemOk(req.headers.origin)) return enviar(403, { error: 'Origem não permitida' });
    if (String(process.env.NFCE_CHAVE || '').length < 32) return enviar(503, { error: 'A Nota Fiscal online ainda não foi ativada na Vercel (falta NFCE_CHAVE).', inativa: true });
    const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
    if (!token) return enviar(401, { error: 'Faça login no sistema.' });
    const db = banco(token);
    let eu;
    // o Supabase valida o login; a regra da tabela devolve só a linha de quem está logado
    try { eu = await db.pedir('rest_staff?select=admin'); } catch (e) { return enviar(401, { error: 'Login expirado. Entre de novo no sistema.' }); }
    if (!eu.length) return enviar(403, { error: 'Sua conta não tem acesso.' });
    const { rota: caminho, corpo } = req.body || {};
    const [status, saida] = await rota(db, !!eu[0].admin, String(caminho || ''), corpo || {});
    enviar(status, saida);
  } catch (e) {
    enviar(e.status && e.status !== 401 ? e.status : 400, { error: e.message || 'Erro na Nota Fiscal' });
  }
};
module.exports.rota = rota;
