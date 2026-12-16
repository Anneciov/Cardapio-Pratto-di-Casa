'use strict';
// NFC-e SEFAZ-SP (layout 4.00): montagem, assinatura e envio. Sem estado: quem guarda é o api/nfce.js.
const https = require('https');
const crypto = require('crypto');
const forge = require('node-forge');

// ── SEFAZ-SP (NFC-e, layout 4.00) ──
const NS_NFE = 'http://www.portalfiscal.inf.br/nfe';
const NS_DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const URLS = {
  1: {
    autorizacao: 'https://nfce.fazenda.sp.gov.br/ws/NFeAutorizacao4.asmx',
    evento: 'https://nfce.fazenda.sp.gov.br/ws/NFeRecepcaoEvento4.asmx',
    status: 'https://nfce.fazenda.sp.gov.br/ws/NFeStatusServico4.asmx',
    consulta: 'https://nfce.fazenda.sp.gov.br/ws/NFeConsultaProtocolo4.asmx',
    qrcode: 'https://www.nfce.fazenda.sp.gov.br/qrcode',
    urlChave: 'https://www.nfce.fazenda.sp.gov.br/consulta',
  },
  2: {
    autorizacao: 'https://homologacao.nfce.fazenda.sp.gov.br/ws/NFeAutorizacao4.asmx',
    evento: 'https://homologacao.nfce.fazenda.sp.gov.br/ws/NFeRecepcaoEvento4.asmx',
    status: 'https://homologacao.nfce.fazenda.sp.gov.br/ws/NFeStatusServico4.asmx',
    consulta: 'https://homologacao.nfce.fazenda.sp.gov.br/ws/NFeConsultaProtocolo4.asmx',
    qrcode: 'https://www.homologacao.nfce.fazenda.sp.gov.br/qrcode',
    urlChave: 'https://www.homologacao.nfce.fazenda.sp.gov.br/consulta',
  },
};
const TEXTO_HOMOLOG = 'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';

// Autoridade Certificadora Raiz Brasileira v10 (ITI): raiz dos servidores NFC-e da SEFAZ-SP
const ICP_RAIZ_V10 = `-----BEGIN CERTIFICATE-----
MIIGrDCCBJSgAwIBAgIJANLVi0S/gZNCMA0GCSqGSIb3DQEBDQUAMIGYMQswCQYD
VQQGEwJCUjETMBEGA1UECgwKSUNQLUJyYXNpbDE9MDsGA1UECww0SW5zdGl0dXRv
IE5hY2lvbmFsIGRlIFRlY25vbG9naWEgZGEgSW5mb3JtYWNhbyAtIElUSTE1MDMG
A1UEAwwsQXV0b3JpZGFkZSBDZXJ0aWZpY2Fkb3JhIFJhaXogQnJhc2lsZWlyYSB2
MTAwHhcNMTkwNzAxMTkxNTU5WhcNMzIwNzAxMTIwMDU5WjCBmDELMAkGA1UEBhMC
QlIxEzARBgNVBAoMCklDUC1CcmFzaWwxPTA7BgNVBAsMNEluc3RpdHV0byBOYWNp
b25hbCBkZSBUZWNub2xvZ2lhIGRhIEluZm9ybWFjYW8gLSBJVEkxNTAzBgNVBAMM
LEF1dG9yaWRhZGUgQ2VydGlmaWNhZG9yYSBSYWl6IEJyYXNpbGVpcmEgdjEwMIIC
IjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAk3AxKl1ZtP0pNyjChqO7qNkn
+/sClZeqiV/Kd7KnnbkDbI2y3VWcUG7feCE/deIxot6GH6JXncRG794UZl+4doD0
D0/cEwBd4DvrDSZm0RT40xhmYYOTxZDJxv+coTHdmsT5aNmSkktfjzYX4HQHh/7M
em+kTOpT/3E4K6B7KVs9HkOT7nXx5yU1qYbVWqI0qpJM9mOTSFx8C9HiKcHvLCvt
1ioXKPAmFuHPkayOcXP2MXeb+VRNjWKU4E+L2t5uZPKVx1M/9i1DztlLb4K8OfYg
GaPDUSF1sxnoGk5qZHLleO6KjCpmuQepmgsBvxi2YNO7X2YUwQQx1AXNSolgtkAR
5gt+1WzxhbFUhItQqlhqxgWHefLmiT5T/Ctz/P2v+zSO4efkkIzsi1iwD+ypZvM2
lnIvB24RcSN6jzmCahLPX4CwjwIK6JsSoMVxIhpZHCguUP4LXqP8IWUZ6WgS/4zB
7B9E0EICl2rM1PRy+6ulv+ZOW256e8a0pijUB+hXM1msUq9L92476FAAX8va3sP7
+Uut94+bGHmubcTLImWUPrxNT7QyrvE3FyHicfiHioeFL2oV4cXTLZrEq2wS8R4P
KPdSzNn5Z9e2uMEGYQaSNO+OwvVycpIhOBOqrm12wJ9ZhWKtM5UOo34/o37r5ZBI
TYXAGbhqQDB9mWXwH+0CAwEAAaOB9jCB8zBOBgNVHSAERzBFMEMGBWBMAQEAMDow
OAYIKwYBBQUHAgEWLGh0dHA6Ly9hY3JhaXouaWNwYnJhc2lsLmdvdi5ici9EUENh
Y3JhaXoucGRmMEAGA1UdHwQ5MDcwNaAzoDGGL2h0dHA6Ly9hY3JhaXouaWNwYnJh
c2lsLmdvdi5ici9MQ1JhY3JhaXp2MTAuY3JsMB8GA1UdIwQYMBaAFHTzfv/8n1N6
8Xzrqz6kptoYukVjMB0GA1UdDgQWBBR0837//J9TevF866s+pKbaGLpFYzAPBgNV
HRMBAf8EBTADAQH/MA4GA1UdDwEB/wQEAwIBBjANBgkqhkiG9w0BAQ0FAAOCAgEA
eCNhBSuy/Ih/T+1VOtAJju85SrtoE3vET1qXASpmjQllDHG/ph7VFNRAkC+gha+B
CbjoA5oJ/8wwl+Qdp1KGz6nXXFTLx3osU+kjm0srmBf9nyXHPqvFyvBeB0A7sYb7
TmII9GKD20oCxsdkccR/oE/JuTaNnGq0GYZ2aDb5v62uLi21Y6P9UBiTxZqQ4ojW
ET6kXNjlK238jpXv17FR8Sg3VusCvX7Q8eJkavvHHZDeWck2fSA+ycAc2JeL2Z0B
MSxGWpH32WM9J8+6XqCJUXHiWEV0zCE8wDYiYC+047pTxQI/gB/FcU7jvylh98DJ
kQPHd/Tp6Og3ynlDA9n9uBbxYHVRZs9vsZ/7xTFaxRe+zk8dhgKgZ/3RrcMFB570
2t8LFbyuUE/kQVY6rZ0QJ9qMWQ7VPLRwRhiMeU3k8WDJb/tBbOXHBqldTbWyQ+mp
MEDWhbrzE/IED82wAuO23Tb05cYk2xC7+Izef8fSc3XdJDuPSbcDpWukzyCDtSEH
isLiGEtIbYRiPsF3czlQPsnIEVoTTCWxHCH1zYR6zScSv18Qh69qVe2J40K5jZoP
GEOhq/oKhVJQAdvAFW5Odp7mF3Tk9nivjjsctJSxY26LFiV5GRV+07SSse4ti0aO
jO5PLg5SWjfcOtBG2rz02EIvQAmLcb0kGBtfdj0lW/w=
-----END CERTIFICATE-----
`;
// ── Utilidades ──
const so = (v) => String(v == null ? '' : v).replace(/\D/g, '');
const dinheiro = (v) => (Math.round(Number(v || 0) * 100) / 100).toFixed(2);

const ACENTOS = new RegExp('[' + String.fromCharCode(0x300) + '-' + String.fromCharCode(0x36f) + ']', 'g');
/** Texto para a nota: sem acento, sem espaços duplicados e com &, <, > escapados (forma canônica). */
function txt(v, max) {
  let s = String(v == null ? '' : v).normalize('NFD').replace(ACENTOS, '')
    .replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
  if (max) s = s.slice(0, max).trim();
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
const tag = (nome, valor) => '<' + nome + '>' + valor + '</' + nome + '>';

function agoraSP(atrasoSeg) {
  const d = new Date(Date.now() - (atrasoSeg || 0) * 1000);
  const p = {};
  for (const x of new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d)) p[x.type] = x.value;
  return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':' + p.second + '-03:00';
}

function dv11(num) {
  let soma = 0, peso = 2;
  for (let i = num.length - 1; i >= 0; i--) { soma += Number(num[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = soma % 11;
  return (r === 0 || r === 1) ? 0 : 11 - r;
}

function cpfValido(c) {
  c = so(c);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  for (const n of [9, 10]) {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i);
    if (((s * 10) % 11) % 10 !== Number(c[n])) return false;
  }
  return true;
}
// ── Certificado A1 (.pfx) ──
let certCache = null;
function lerCertificado(pfxB64, senha) {
  let p12;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.decode64(pfxB64)), false, String(senha || ''));
  } catch (e) {
    throw new Error('Não consegui abrir o certificado: confira a senha do certificado e se o arquivo é o .pfx do e-CNPJ.');
  }
  const bagsChave = [
    ...((p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag]) || []),
    ...((p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag]) || []),
  ];
  const chave = (bagsChave.find(b => b.key) || {}).key;
  const certs = ((p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag]) || []).map(b => b.cert).filter(Boolean);
  if (!chave || !certs.length) throw new Error('O arquivo não tem a chave e o certificado juntos (precisa ser o .pfx do certificado A1).');
  const cert = certs.find(c => c.publicKey && c.publicKey.n && c.publicKey.n.equals(chave.n)) || certs[0];
  const cadeia = certs.filter(c => c !== cert);
  const cn = (cert.subject.getField('CN') || {}).value || '';
  const cnpjCert = (cn.match(/:(\d{14})\b/) || [])[1] || '';
  return {
    chave,
    keyPem: forge.pki.privateKeyToPem(chave),
    certPem: [cert, ...cadeia].map(c => forge.pki.certificateToPem(c)).join(''),
    certB64: forge.util.encode64(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes()),
    titular: cn,
    cnpj: cnpjCert,
    inicio: cert.validity.notBefore.toISOString(),
    validade: cert.validity.notAfter.toISOString(),
  };
}
// ── Assinatura XML (XMLDSig enveloped, C14N, RSA-SHA1, como pede o manual da NF-e) ──
function assinar(xmlElemento, nomeElemento, nsElemento, id, cert) {
  // forma canônica do elemento assinado: recebe a declaração do namespace herdado do pai
  const canonico = xmlElemento.replace('<' + nomeElemento + ' ', '<' + nomeElemento + ' xmlns="' + nsElemento + '" ');
  const digest = crypto.createHash('sha1').update(canonico, 'utf8').digest('base64');
  const signedInfo = '<SignedInfo>' +
    '<CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod>' +
    '<SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></SignatureMethod>' +
    '<Reference URI="#' + id + '"><Transforms>' +
    '<Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform>' +
    '<Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform>' +
    '</Transforms><DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></DigestMethod>' +
    '<DigestValue>' + digest + '</DigestValue></Reference></SignedInfo>';
  const siCanonico = signedInfo.replace('<SignedInfo>', '<SignedInfo xmlns="' + NS_DSIG + '">');
  const md = forge.md.sha1.create(); md.update(siCanonico, 'utf8');
  const valor = forge.util.encode64(cert.chave.sign(md));
  return '<Signature xmlns="' + NS_DSIG + '">' + signedInfo + '<SignatureValue>' + valor + '</SignatureValue>' +
    '<KeyInfo><X509Data><X509Certificate>' + cert.certB64 + '</X509Certificate></X509Data></KeyInfo></Signature>';
}

// ── Comunicação com a SEFAZ (SOAP 1.2 com o certificado do cliente; a SEFAZ-SP renegocia o TLS) ──
function soap(url, servico, acao, corpo, cert) {
  const envelope = '<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body>' +
    '<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/' + servico + '">' + corpo + '</nfeDadosMsg></soap12:Body></soap12:Envelope>';
  const u = new URL(url);
  return new Promise((ok, erro) => {
    let enviado = false; // depois de enviado, uma falha deixa a dúvida se a SEFAZ recebeu
    const req = https.request({
      hostname: u.hostname, path: u.pathname, method: 'POST', port: 443,
      key: cert.keyPem, cert: cert.certPem, ca: [ICP_RAIZ_V10],
      minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2', agent: false, timeout: 30000,
      headers: {
        'Content-Type': 'application/soap+xml; charset=utf-8; action="http://www.portalfiscal.inf.br/nfe/wsdl/' + servico + '/' + acao + '"',
        'Content-Length': Buffer.byteLength(envelope),
      },
    }, (res) => {
      let b = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { b += c; });
      res.on('end', () => {
        if (res.statusCode !== 200) return erro(new Error('SEFAZ respondeu HTTP ' + res.statusCode + (res.statusCode === 403 ? ' (certificado recusado)' : '')));
        // (HTTP diferente de 200: a SEFAZ não processou nada, não há dúvida)
        ok(b);
      });
    });
    req.on('finish', () => { enviado = true; });
    req.on('timeout', () => req.destroy(new Error('A SEFAZ não respondeu em 30 segundos')));
    req.on('error', (e) => { const x = new Error((enviado ? 'A SEFAZ não respondeu: ' : 'Sem conexão com a SEFAZ: ') + e.message); x.incerto = enviado; erro(x); });
    req.end(envelope);
  });
}
const pegar = (xml, nome) => { const m = new RegExp('<(?:\\w+:)?' + nome + '[^>]*>([\\s\\S]*?)</(?:\\w+:)?' + nome + '>').exec(xml || ''); return m ? m[1] : ''; };
const bloco = (xml, nome) => { const m = new RegExp('<(?:\\w+:)?' + nome + '[\\s>][\\s\\S]*?</(?:\\w+:)?' + nome + '>').exec(xml || ''); return m ? m[0] : ''; };

// ── Montagem da NFC-e ──
const PAGAMENTOS = { dinheiro: '01', credito: '03', debito: '04', crediario: '05', vr: '10', pix: '17' };

function montarNFCe(cfg, cert, venda, numero) {
  const amb = Number(cfg.ambiente) === 1 ? 1 : 2;
  const e = cfg.emit || {};
  const f = cfg.fiscal || {};
  const csc = amb === 1 ? (cfg.csc || {}) : (cfg.cscHomolog && cfg.cscHomolog.token ? cfg.cscHomolog : (cfg.csc || {}));
  const cnpj = so(e.cnpj);
  const serie = Number(cfg.serie || 1);
  const dhEmi = agoraSP(30);
  let cNF;
  do { cNF = String(crypto.randomInt(10000000, 99999999)); } while (cNF === String(numero).padStart(8, '0'));
  const base = '35' + dhEmi.slice(2, 4) + dhEmi.slice(5, 7) + cnpj + '65' + String(serie).padStart(3, '0') +
    String(numero).padStart(9, '0') + '1' + cNF;
  const cDV = dv11(base);
  const chave = base + cDV;
  const id = 'NFe' + chave;

  const itens = venda.itens.map((it, i) => {
    const q = Math.max(0.0001, Number(it.quantidade || 1));
    const vProd = Number(dinheiro(it.valorTotal));
    const vUn = (vProd / q).toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
    const vUnFmt = vUn.includes('.') && vUn.split('.')[1].length >= 2 ? vUn : Number(vUn).toFixed(2);
    const xProd = amb === 2 && i === 0 ? TEXTO_HOMOLOG : txt(it.descricao, 120);
    const un = txt(it.unidade || f.unidade || 'UN', 6);
    return { n: i + 1, q, vProd, vUnFmt, xProd, un, ncm: so(it.ncm || f.ncm || '21069090').padEnd(8, '0').slice(0, 8), cfop: so(it.cfop || f.cfop || '5102'), cod: txt(it.codigo || String(i + 1), 60) };
  });
  const vNF = dinheiro(itens.reduce((a, x) => a + x.vProd, 0));
  if (Number(vNF) <= 0) throw new Error('A venda está sem valor.');

  const ide = '<ide>' + tag('cUF', '35') + tag('cNF', cNF) + tag('natOp', 'VENDA') + tag('mod', '65') + tag('serie', String(serie)) +
    tag('nNF', String(numero)) + tag('dhEmi', dhEmi) + tag('tpNF', '1') + tag('idDest', '1') + tag('cMunFG', so(e.cMun)) +
    tag('tpImp', '4') + tag('tpEmis', '1') + tag('cDV', String(cDV)) + tag('tpAmb', String(amb)) + tag('finNFe', '1') +
    tag('indFinal', '1') + tag('indPres', '1') + tag('procEmi', '0') + tag('verProc', 'PrattoDiCasa 1.0') + '</ide>';

  const ender = '<enderEmit>' + tag('xLgr', txt(e.xLgr, 60)) + tag('nro', txt(e.nro || 'SN', 60)) + (e.xCpl ? tag('xCpl', txt(e.xCpl, 60)) : '') +
    tag('xBairro', txt(e.xBairro, 60)) + tag('cMun', so(e.cMun)) + tag('xMun', txt(e.xMun, 60)) + tag('UF', 'SP') + tag('CEP', so(e.cep)) +
    tag('cPais', '1058') + tag('xPais', 'BRASIL') + (so(e.fone).length >= 6 ? tag('fone', so(e.fone)) : '') + '</enderEmit>';
  const emit = '<emit>' + tag('CNPJ', cnpj) + tag('xNome', txt(e.xNome, 60)) + (e.xFant ? tag('xFant', txt(e.xFant, 60)) : '') + ender +
    tag('IE', so(e.ie)) + tag('CRT', String(e.crt || '1')) + '</emit>';

  const cpf = so(venda.cpf);
  const dest = cpf ? '<dest>' + tag('CPF', cpf) + (amb === 2 ? tag('xNome', 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL') : '') + tag('indIEDest', '9') + '</dest>' : '';

  const crt = String(e.crt || '1');
  const icms = (crt === '1' || crt === '4')
    ? '<ICMS><ICMSSN102>' + tag('orig', String(f.origem || '0')) + tag('CSOSN', String(f.csosn || '102')) + '</ICMSSN102></ICMS>'
    : '<ICMS><ICMS40>' + tag('orig', String(f.origem || '0')) + tag('CST', String(f.cst || '41')) + '</ICMS40></ICMS>';
  const det = itens.map(x => '<det nItem="' + x.n + '"><prod>' + tag('cProd', x.cod) + tag('cEAN', 'SEM GTIN') + tag('xProd', x.xProd) +
    tag('NCM', x.ncm) + tag('CFOP', x.cfop) + tag('uCom', x.un) + tag('qCom', x.q.toFixed(4)) + tag('vUnCom', x.vUnFmt) +
    tag('vProd', dinheiro(x.vProd)) + tag('cEANTrib', 'SEM GTIN') + tag('uTrib', x.un) + tag('qTrib', x.q.toFixed(4)) +
    tag('vUnTrib', x.vUnFmt) + tag('indTot', '1') + '</prod><imposto>' + icms + '</imposto></det>').join('');

  const zero = '0.00';
  const total = '<total><ICMSTot>' + tag('vBC', zero) + tag('vICMS', zero) + tag('vICMSDeson', zero) + tag('vFCP', zero) + tag('vBCST', zero) +
    tag('vST', zero) + tag('vFCPST', zero) + tag('vFCPSTRet', zero) + tag('vProd', vNF) + tag('vFrete', zero) + tag('vSeg', zero) +
    tag('vDesc', zero) + tag('vII', zero) + tag('vIPI', zero) + tag('vIPIDevol', zero) + tag('vPIS', zero) + tag('vCOFINS', zero) +
    tag('vOutro', zero) + tag('vNF', vNF) + '</ICMSTot></total>';

  const tPag = PAGAMENTOS[venda.pagamento] || '01';
  const card = ['03', '04', '10', '17'].includes(tPag) ? '<card>' + tag('tpIntegra', '2') + '</card>' : '';
  const vPago = tPag === '01' && Number(venda.recebido) > Number(vNF) ? dinheiro(venda.recebido) : vNF;
  const troco = dinheiro(Number(vPago) - Number(vNF));
  const pag = '<pag><detPag>' + tag('tPag', tPag) + tag('vPag', vPago) + card + '</detPag>' + (Number(troco) > 0 ? tag('vTroco', troco) : '') + '</pag>';
  const infAdic = venda.observacao ? '<infAdic>' + tag('infCpl', txt(venda.observacao, 500)) + '</infAdic>' : '';

  const infNFe = '<infNFe Id="' + id + '" versao="4.00">' + ide + emit + dest + det + total + '<transp><modFrete>9</modFrete></transp>' + pag + infAdic + '</infNFe>';
  const assinatura = assinar(infNFe, 'infNFe', NS_NFE, id, cert);

  const cIdToken = String(Number(so(csc.id) || '0'));
  const baseQr = chave + '|2|' + amb + '|' + cIdToken;
  const hashQr = crypto.createHash('sha1').update(baseQr + String(csc.token || ''), 'utf8').digest('hex').toUpperCase();
  const qr = URLS[amb].qrcode + '?p=' + baseQr + '|' + hashQr;
  const supl = '<infNFeSupl><qrCode><![CDATA[' + qr + ']]></qrCode><urlChave>' + URLS[amb].urlChave + '</urlChave></infNFeSupl>';
  const nfe = '<NFe xmlns="' + NS_NFE + '">' + infNFe + supl + assinatura + '</NFe>';
  return { nfe, chave, numero, serie, dhEmi, ambiente: amb, qr, urlChave: URLS[amb].urlChave, vNF, troco, vPago, tPag, cpf, itens: itens.map(x => ({ descricao: x.xProd.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'), quantidade: x.q, unidade: x.un, valorUnitario: Number(x.vUnFmt), valorTotal: x.vProd, codigo: x.cod })) };
}

function montarCancelamento(cfg, cert, nota, justificativa) {
  const amb = Number(nota.ambiente) === 2 ? 2 : 1;
  const id = 'ID110111' + nota.chave + '01';
  const infEvento = '<infEvento Id="' + id + '">' + tag('cOrgao', '35') + tag('tpAmb', String(amb)) + tag('CNPJ', so((cfg.emit || {}).cnpj)) +
    tag('chNFe', nota.chave) + tag('dhEvento', agoraSP(30)) + tag('tpEvento', '110111') + tag('nSeqEvento', '1') + tag('verEvento', '1.00') +
    '<detEvento versao="1.00">' + tag('descEvento', 'Cancelamento') + tag('nProt', nota.protocolo) + tag('xJust', txt(justificativa, 255)) + '</detEvento></infEvento>';
  const evento = '<evento xmlns="' + NS_NFE + '" versao="1.00">' + infEvento + assinar(infEvento, 'infEvento', NS_NFE, id, cert) + '</evento>';
  return { evento, id };
}
function dadosEmitente(cfg) {
  const e = cfg.emit || {};
  return { xNome: e.xNome || '', xFant: e.xFant || '', cnpj: so(e.cnpj), ie: so(e.ie),
    endereco: [e.xLgr, e.nro, e.xCpl, e.xBairro, e.xMun ? e.xMun + '/SP' : ''].filter(Boolean).join(', ') };
}
module.exports = { URLS, NS_NFE, so, tag, pegar, bloco, soap, cpfValido, lerCertificado, montarNFCe, montarCancelamento, dadosEmitente };
