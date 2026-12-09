// Painel de curadoria: só quem tem perfis.curador = true consegue gravar (garantido pelas regras do banco).
import { supa } from './supa.js';
import { diasDoTexto } from './db-mapa.js';
import { corDoBanco } from './cores.js';
import './style.css';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fData = t => t ? new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const el = document.getElementById('painel');

const CAMPOS = [
  // [coluna, rótulo, tipo, opções/ajuda]
  ['instituicao', 'Instituição', 'text'],
  ['cor', 'Cor do banco (código, ex.: #820AD1; vazio = cor padrão do banco)', 'text', '#820AD1'],
  ['nome', 'Nome da oferta', 'text'],
  ['tipo', 'Tipo', 'select', [['caixinha', 'Caixinha / cofrinho'], ['conta', 'Conta que rende'], ['cdb', 'CDB / RDB'], ['tesouro', 'Tesouro Direto'], ['lci', 'LCI / LCA']]],
  ['tipo_label', 'Como aparece no app (ex.: Cofrinho, LCA)', 'text'],
  ['minimo', 'Aporte mínimo (R$)', 'num'],
  ['indexador', 'Indexador', 'select', [['CDI', '% do CDI'], ['Selic', 'Selic (+ taxa contratada, se tiver)'], ['Pre', 'Prefixado (taxa fixa ao ano)'], ['IPCA', 'IPCA + taxa de juros contratada (ex.: IPCA + 7,78%)']]],
  ['pct', '% do CDI (ex.: 102)', 'num'],
  ['taxa_fixa', 'Taxa contratada % a.a. (o número do prefixado, ou o que vem depois do + no IPCA+ e Selic+)', 'num'],
  ['promo_meses', 'Promoção: por quantos meses vale o % acima', 'int'],
  ['pct_depois', 'Promoção: % depois que acaba', 'num'],
  ['limite_valor', 'Teto do rendimento: o % vale até quantos reais (ex.: 5000; vazio = sem teto)', 'num'],
  ['aplicacao_max', 'Aplicação máxima por pessoa (R$; o banco não aceita mais que isso; vazio = sem máximo)', 'num'],
  ['pct_acima', 'O que passar do teto rende quanto (% do CDI; vazio = 100)', 'num'],
  ['rende_depois', 'Depois do vencimento: quanto rende o saldo da conta (% do CDI; 0 = não rende; vazio = 100)', 'num'],
  ['isento_ir', 'Isento de IR (LCI/LCA)', 'bool'],
  ['rende_fds', 'Rende também no fim de semana e feriado (ex.: 99Pay)', 'bool'],
  ['inicio_rendimento', 'Quando o rendimento aparece', 'select', [['', 'Rende no dia do depósito; aparece no dia seguinte (ex.: Mercado Pago)'], ['0', 'Rende no dia do depósito; aparece no mesmo dia (ex.: Nubank)'], ['1', 'Só começa no dia útil seguinte ao depósito (ex.: PicPay)']]],
  ['carencia_dias', 'Prazo ou carência (em dias, ex.: 90, ou meses, ex.: 6 meses)', 'int'],
  ['so_no_vencimento', 'Resgate só no vencimento', 'bool'],
  ['vencimento', 'Vencimento (só se for data fixa)', 'date'],
  ['pedir_texto', 'Quando dá pra pedir o resgate (texto)', 'text', 'Ex.: Qualquer dia e hora · Qualquer dia útil, até 16h'],
  ['credito_dias', 'Quando cai na conta (dias úteis; vazio = tenta entender pelo texto abaixo)', 'int'],
  ['credito_texto', 'Como cai na conta (texto)', 'text', 'Ex.: Na hora, via Pix pra conta do banco · 1 dia útil depois do pedido (D+1)'],
  ['protecao', 'Proteção', 'text', 'Ex.: FGC: até R$ 250 mil por CPF e instituição'],
  ['condicoes', 'Condições da taxa', 'text'],
  ['validade', 'Validade da oferta', 'text'],
  ['onde_comprar', 'Onde comprar (um banco por linha: Banco — observação)', 'area', 'Ex.: Banco do Brasil — por enquanto, só no app do BB'],
  ['fonte_url', 'Link da fonte oficial', 'text'],
  ['fonte_nome', 'Nome da fonte (ex.: Página oficial do produto)', 'text'],
];
// Formulário enxuto: o básico fica à mostra; o resto vai em "Mais detalhes" (só se a oferta tiver)
const EXTRAS = ['promo_meses', 'pct_depois', 'limite_valor', 'pct_acima', 'aplicacao_max', 'inicio_rendimento', 'rende_depois', 'isento_ir', 'validade', 'credito_dias', 'cor', 'tipo_label', 'fonte_nome'];
// Quando cada campo básico aparece (some quando não se aplica)
const MOSTRA = {
  pct: d => ['CDI', 'Selic'].includes(d.indexador),
  taxa_fixa: d => ['Pre', 'IPCA', 'Selic'].includes(d.indexador),
  so_no_vencimento: d => d.tipo !== 'caixinha' && d.tipo !== 'conta',
  vencimento: d => d.tipo !== 'caixinha' && d.tipo !== 'conta',
  carencia_dias: d => d.tipo !== 'caixinha' && d.tipo !== 'conta',
  onde_comprar: d => d.tipo === 'tesouro',
  rende_fds: d => d.tipo === 'caixinha' || d.tipo === 'conta',
};
const OBRIG = ['instituicao', 'nome', 'tipo', 'minimo', 'indexador', 'pct', 'fonte_url'];
const COMPARAR = { minimo: 'Aporte mínimo', pct: '% do indexador', taxa_fixa: 'Taxa fixa', pct_depois: '% depois da promoção', promo_meses: 'Meses de promoção', limite_valor: 'Teto do rendimento', pct_acima: '% acima do teto', aplicacao_max: 'Aplicação máxima', carencia_dias: 'Carência (dias)', credito_dias: 'Prazo de crédito', vencimento: 'Vencimento', isento_ir: 'Isenção de IR', so_no_vencimento: 'Só no vencimento', onde_comprar: 'Onde comprar' };

const S = { usuario: null, curador: false, aba: 'revisar', ofertas: [], achados: [], edit: null, erro: null, ocupado: false };

function toast(msg) {
  const t = document.getElementById('toast');
  t.innerHTML = '<div class="toast" role="status"><span>' + esc(msg) + '</span></div>';
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.innerHTML = ''), 5000);
}

async function carregar() {
  const [o, a] = await Promise.all([
    supa.from('ofertas').select('*').order('publicado_em', { ascending: false }),
    supa.from('achados').select('*').order('encontrado_em', { ascending: false }).limit(200),
  ]);
  if (o.error || a.error) { toast('Erro ao carregar: ' + (o.error || a.error).message); return; }
  S.ofertas = o.data; S.achados = a.data;
}

// ---------- Telas ----------
function cabecalho() {
  return '<div class="p-head"><div class="t"><img src="/icone.svg" width="40" height="40" alt=""><div><h2>Curadoria do Radar</h2><small>Painel privado · nada aparece no app sem aprovação</small></div></div>' +
    (S.usuario ? '<span style="font-size:13px">' + esc(S.usuario.email) + '</span><button class="btn btn-claro btn-sm" data-a="sair">Sair</button>' : '') + '</div>';
}
function telaLogin() {
  return cabecalho() + '<div class="p-body"><div class="p-card" style="max-width:420px"><h3>Entrar</h3>' +
    '<div class="campo"><label for="l-email">E-mail</label><input class="txt" id="l-email" type="email" autocomplete="email"></div>' +
    '<div class="campo"><label for="l-senha">Senha</label><input class="txt" id="l-senha" type="password" autocomplete="current-password"></div>' +
    (S.erro ? '<p class="erro-msg">' + esc(S.erro) + '</p>' : '') +
    '<button class="btn btn-pri" data-a="entrar">Entrar</button><p class="nota">Use a mesma conta do app. O acesso ao painel é liberado só para a curadoria.</p></div></div>';
}
function telaSemAcesso() {
  return cabecalho() + '<div class="p-body"><div class="p-card" style="max-width:520px"><h3>Sem acesso ao painel</h3><p>Sua conta ainda não está liberada como curadoria. Peça pra liberar e entre de novo.</p></div></div>';
}
function abas() {
  const n = S.achados.filter(a => a.situacao === 'pendente').length, nv = S.achados.filter(a => a.situacao === 'novo').length;
  return '<div class="exp-tabs" style="margin-bottom:4px">' +
    [['revisar', 'Pra revisar' + (nv ? ' (' + nv + ')' : '')], ['fila', 'Analisar melhor' + (n ? ' (' + n + ')' : '')], ['ofertas', 'Publicadas (' + S.ofertas.filter(o => o.ativa).length + ')'], ['historico', 'Decididos']]
      .map(([v, l]) => '<button aria-selected="' + (S.aba === v) + '" data-a="aba" data-v="' + v + '">' + l + '</button>').join('') +
    '<button class="btn btn-pri btn-sm" style="margin-left:auto;align-self:center;margin-bottom:6px" data-a="nova">+ Nova oferta</button></div>';
}
function linhaOferta(o) {
  const taxa = o.indexador === 'Pre' ? o.taxa_fixa + '% a.a.' : o.indexador === 'IPCA' ? 'IPCA + ' + o.taxa_fixa + '%' : o.pct + '% do ' + o.indexador;
  return '<button class="item" data-a="editar" data-id="' + o.id + '"><div class="l1">' +
    (o.status === 'novo' ? '<span class="ptag novo">Novo</span>' : o.status === 'mudou' ? '<span class="ptag upd">Mudou</span>' : '') +
    (!o.ativa ? '<span class="ptag rej">Pausada</span>' : '') + (o.credito_dias == null ? '<span class="ptag falta">Sem prazo de crédito</span>' : '') +
    '<b>' + esc(o.nome) + ' · ' + esc(o.instituicao) + '</b></div><div class="meta"><span>' + esc(taxa) + '</span><span>mín. R$ ' + Number(o.minimo).toLocaleString('pt-BR') + '</span><span>conferido ' + fData(o.conferido_em) + '</span></div></button>';
}
function linhaAchado(a) {
  const d = a.dados || {};
  return '<button class="item" data-a="abrir-achado" data-id="' + a.id + '"><div class="l1"><span class="ptag ' + (a.situacao === 'pendente' ? 'pend' : a.situacao === 'rejeitado' ? 'rej' : 'ok') + '">' +
    ({ pendente: 'Analisar melhor', rejeitado: 'Rejeitado', publicado: 'Publicado', novo: 'Novo' })[a.situacao] + '</span><b>' + esc(d.nome || 'Sem nome') + ' · ' + esc(d.instituicao || '') + '</b></div>' +
    '<div class="meta">' + (a.motivo ? '<span style="font-family:inherit">' + esc(a.motivo) + '</span>' : '') + '<span>' + fData(a.decidido_em || a.encontrado_em) + '</span></div></button>';
}
function campoFicha(c, d) {
  let v = c[0] === 'carencia_dias' && d.prazo_meses ? d.prazo_meses + ' meses' : d[c[0]];
  if (c[0] === 'inicio_rendimento') v = v == null ? '' : String(v);
  if (c[0] === 'cor' && !v) v = corDoBanco(d.instituicao); // cor parecida com a do banco, sem precisar preencher
  return '<div class="campo-w" data-k="' + c[0] + '">' + campoHtml(c, v) + '</div>';
}
// Esconde os campos que não se aplicam ao tipo/indexador escolhido (sem perder o que já está escrito)
function aplicarVisibilidade() {
  const tipo = document.getElementById('f-tipo')?.value, indexador = document.getElementById('f-indexador')?.value;
  for (const [k, f] of Object.entries(MOSTRA)) {
    const w = document.querySelector('.campo-w[data-k="' + k + '"]'); if (!w) continue;
    const falta = S.edit && listaConf(S.edit.falta).some(x => x.campo === k);
    w.style.display = f({ tipo, indexador }) || falta ? '' : 'none';
  }
}
document.addEventListener('change', ev => { if (ev.target.id === 'f-tipo' || ev.target.id === 'f-indexador') aplicarVisibilidade(); });
function campoHtml([k, rot, tipo, extra], v) {
  const id = 'f-' + k;
  if (S.edit && listaConf(S.edit.falta).some(x => x.campo === k)) rot = '<span class="tag-falta">Falta conferir</span> ' + rot;
  if (tipo === 'bool') return '<label class="sw-row" style="padding:6px 0"><span>' + rot + '</span><input type="checkbox" id="' + id + '"' + (v ? ' checked' : '') + '></label>';
  if (tipo === 'select') return '<div class="campo"><label for="' + id + '">' + rot + '</label><select class="sel" id="' + id + '">' + extra.map(([ov, ol]) => '<option value="' + ov + '"' + (v === ov ? ' selected' : '') + '>' + ol + '</option>').join('') + '</select></div>';
  const t = tipo === 'date' ? 'date' : 'text', im = tipo === 'num' || tipo === 'int' ? ' inputmode="decimal"' : '';
  const val = v == null ? '' : (tipo === 'num' ? String(v).replace('.', ',') : v);
  if (tipo === 'area') return '<div class="campo" style="grid-column:1/-1"><label for="' + id + '">' + rot + '</label><textarea id="' + id + '" rows="4" placeholder="' + esc(extra || '') + '">' + esc(v || '') + '</textarea></div>';
  if (tipo === 'date') return '<div class="campo"><label for="' + id + '">' + rot + '</label><input class="txt" id="' + id + '" type="date" value="' + esc(v || '') + '"><button type="button" class="btn-txt" style="align-self:flex-start;font-size:13px" data-a="limpar-data" data-k="' + k + '">Apagar data</button></div>';
  return '<div class="campo"><label for="' + id + '">' + rot + (OBRIG.includes(k) ? ' *' : '') + '</label><input class="txt" id="' + id + '" type="' + t + '"' + im + ' value="' + esc(val) + '"' + (extra && typeof extra === 'string' ? ' placeholder="' + esc(extra) + '"' : '') + '></div>';
}
const rotulo = k => { const c = CAMPOS.find(x => x[0] === k); return c ? c[1].replace(/\s*\(.*\)$/, '') : k; };
const listaConf = l => (Array.isArray(l) ? l : []).filter(Boolean).map(x => typeof x === 'string' ? { campo: x } : x);
function notaHtml(e) {
  const ok = listaConf(e.confirmado), falta = listaConf(e.falta);
  if (!e.nota && !ok.length && !falta.length) return '';
  const li = (x, extra) => '<li><b>' + esc(rotulo(x.campo)) + '</b>' + (extra ? ' · ' + esc(extra) : '') + '</li>';
  return '<div class="confirma nota-pesq"><b>Nota da pesquisa</b>' +
    (falta.length ? '<div class="np-bloco np-falta"><span class="np-tit">! Falta conferir</span><ul>' + falta.map(x => li(x, x.motivo)).join('') + '</ul></div>' : '') +
    (ok.length ? '<div class="np-bloco np-ok"><span class="np-tit">✓ Confirmado</span><ul>' + ok.map(x => li(x, x.fonte)).join('') + '</ul></div>' : '') +
    (e.nota ? (ok.length || falta.length ? '<span class="np-tit" style="margin-top:4px">Observação</span>' : '') + '<span style="font-size:13px">' + esc(e.nota) + '</span>' : '') +
    (e.dados.fonte_url ? '<a href="' + esc(e.dados.fonte_url) + '" target="_blank" rel="noopener" style="font-size:13px">Abrir a fonte oficial ↗</a>' : '') + '</div>';
}
function pedidoGPT(d, falta) {
  // Uma linha por campo da ficha, na mesma ordem e com o mesmo nome, pra copiar a resposta campo a campo
  const fmt = (c, x) => {
    const [, , tipo, extra] = c;
    if (tipo === 'bool') return x ? 'Sim' : 'Não';
    if (x == null || x === '') return '(vazio)';
    if (tipo === 'select') { const o = extra.find(([ov]) => ov === x); return o ? o[1] : x; }
    if (tipo === 'date') return String(x).split('-').reverse().join('/');
    if (tipo === 'num') return String(x).replace('.', ',');
    if (tipo === 'area') return String(x).trim().replace(/\s*\n+\s*/g, '; ');
    return String(x);
  };
  const jeito = c => c[2] === 'bool' ? 'Sim ou Não' : c[2] === 'select' ? 'uma destas opções: ' + c[3].map(o => '"' + o[1] + '"').join(' ou ') : c[2] === 'date' ? 'data DD/MM/AAAA' : c[2] === 'num' || c[2] === 'int' ? 'só o número' : 'texto curto';
  // Mesma ordem e mesmos campos que aparecem na ficha: os básicos que valem pra essa oferta, depois os de "Mais detalhes" que estão preenchidos
  const vale = c => !MOSTRA[c[0]] || MOSTRA[c[0]](d);
  const temValor = c => d[c[0]] != null && d[c[0]] !== '' && !(c[2] === 'bool' && !d[c[0]]);
  const basicos = CAMPOS.filter(c => !EXTRAS.includes(c[0]) && vale(c));
  const extras = CAMPOS.filter(c => EXTRAS.includes(c[0]) && c[0] !== 'cor' && c[0] !== 'credito_dias' && temValor(c));
  const campos = basicos.concat(extras);
  const valorDe = c => c[0] === 'carencia_dias' && d.prazo_meses ? d.prazo_meses + ' meses' : fmt(c, d[c[0]]);
  const fontes = listaConf(S.edit && S.edit.confirmado).map(x => rotulo(x.campo) + ' (' + x.fonte + ')');
  const duv = listaConf(falta).map(x => rotulo(x.campo));
  return 'Já pesquisei esta oferta de renda fixa nas fontes oficiais e preenchi a ficha abaixo. Antes de publicar num app, quero uma segunda validação, campo por campo. Hoje é ' + new Date().toLocaleDateString('pt-BR') + '.\n\n' +
    'Ficha preenchida (mesma ordem da tela)' + (extras.length ? '; os itens a partir do ' + (basicos.length + 1) + ' ficam em "Mais detalhes"' : '') + ':\n' +
    campos.map((c, k) => (k + 1) + '. ' + rotulo(c[0]) + ': ' + valorDe(c)).join('\n') + '\n\n' +
    (fontes.length ? 'Onde eu confirmei: ' + fontes.join('; ') + '.\n\n' : '') +
    (duv.length ? 'Não consegui confirmar: ' + duv.join(', ') + '. Capriche nesses.\n\n' : '') +
    'Confira cada campo nas fontes oficiais (site, central de ajuda, FAQ ou regulamento da instituição).\n\n' +
    'Responda SÓ com ' + campos.length + ' linhas, uma por campo, na mesma ordem, com o mesmo número e o mesmo nome, sem texto antes ou depois. Cada linha assim:\n' +
    'N. Nome do campo: VALOR PRA PREENCHER | CONFERE ou CORRIGI ou NÃO SEI | link da fonte\n\n' +
    'Regras:\n' +
    '- VALOR PRA PREENCHER é exatamente o que eu devo digitar no campo, no formato pedido:\n' +
    campos.map((c, k) => '  ' + (k + 1) + '. ' + rotulo(c[0]) + ': ' + (c[0] === 'carencia_dias' ? 'número de dias (ex.: 90) ou meses (ex.: 6 meses); 0 se dá pra tirar quando quiser' : jeito(c))).join('\n') + '\n' +
    '- Se o campo não se aplica a essa oferta, escreva (vazio) | CONFERE.\n' +
    '- Se não achar fonte oficial, repita o valor que eu mandei e marque NÃO SEI. Não chute números.';
}
function telaFicha() {
  const e = S.edit, d = e.dados;
  const titulo = e.ofertaId ? 'Editar oferta publicada' : e.achadoId ? 'Revisar achado da pesquisa' : 'Nova oferta';
  return '<div class="p-card ficha"><div class="tit"><h3>' + titulo + '</h3><button class="btn-txt" data-a="fechar">Fechar</button></div>' +
    notaHtml(e) +
    '<div class="gpt-box"><span><b>Segunda opinião no ChatGPT</b><br><small>Copia um pedido com os dados desta ficha. Cole no ChatGPT e compare antes de publicar.</small></span><div class="row" style="gap:10px;flex-wrap:wrap"><button class="btn btn-claro btn-sm" data-a="copiar-gpt">Copiar pedido</button><a class="btn-txt" href="https://chatgpt.com/" target="_blank" rel="noopener">Abrir o ChatGPT ↗</a></div></div>' +
    (e.ofertaId ? '<p class="nota">Ao publicar, as mudanças nos números aparecem no app como “Mudou” e quem segue ou tem alerta recebe aviso. Correções de texto não geram aviso.</p>' : '<p class="nota">Confira tudo na fonte oficial antes de publicar. Campos com * são obrigatórios.</p>') +
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px 14px">' + CAMPOS.filter(c => !EXTRAS.includes(c[0])).map(c => campoFicha(c, d)).join('') + '</div>' +
    '<details class="mais-campos"' + (CAMPOS.some(c => EXTRAS.includes(c[0]) && listaConf(e.falta).some(x => x.campo === c[0])) ? ' open' : '') + '><summary>Mais detalhes (só se a oferta tiver promoção, teto, isenção de IR...)</summary>' +
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px 14px;margin-top:10px">' + CAMPOS.filter(c => EXTRAS.includes(c[0])).map(c => campoFicha(c, d)).join('') + '</div></details>' +
    (S.erro ? '<p class="erro-msg">' + esc(S.erro) + '</p>' : '') +
    (e.acao === 'pendente' ? '<div class="confirma"><label for="f-motivo"><b>O que falta conferir?</b></label><textarea id="f-motivo">' + esc(e.motivo || '') + '</textarea><div class="row"><button class="btn btn-pri btn-sm" data-a="confirma-pendente">Guardar em Analisar melhor</button><button class="btn-txt" data-a="cancela-acao">Cancelar</button></div></div>' :
     e.acao === 'rejeitar' ? '<div class="confirma"><label for="f-motivo"><b>Por que rejeitar?</b> <span class="nota">Fica registrado.</span></label><textarea id="f-motivo"></textarea><div class="row"><button class="btn btn-pri btn-sm" data-a="confirma-rejeitar">Rejeitar</button><button class="btn-txt" data-a="cancela-acao">Cancelar</button></div></div>' :
     '<div class="row" style="flex-wrap:wrap;gap:8px"><button class="btn btn-pri btn-sm" data-a="publicar"' + (S.ocupado ? ' disabled' : '') + '>' + (e.ofertaId ? 'Publicar alterações' : 'Publicar no app') + '</button>' +
     (!e.ofertaId ? '<button class="btn btn-claro btn-sm" data-a="pendente">Analisar melhor</button><button class="btn btn-claro btn-sm" data-a="rejeitar">Rejeitar</button>' :
       '<button class="btn btn-claro btn-sm" data-a="pausar">' + (S.ofertas.find(o => o.id === e.ofertaId)?.ativa ? 'Tirar do app' : 'Voltar pro app') + '</button><button class="btn btn-claro btn-sm" data-a="conferido">Marcar como conferida hoje</button>') + '</div>') +
    '</div>';
}
function render() {
  if (!S.usuario) { el.innerHTML = telaLogin(); return; }
  if (!S.curador) { el.innerHTML = telaSemAcesso(); return; }
  let lista;
  if (S.aba === 'ofertas') lista = S.ofertas.length ? S.ofertas.map(linhaOferta).join('') : '<p class="vazio">Nenhuma oferta publicada ainda. Comece em “+ Nova oferta”.</p>';
  else if (S.aba === 'revisar') { const f = S.achados.filter(a => a.situacao === 'novo'); lista = f.length ? f.map(linhaAchado).join('') : '<p class="vazio">Nada novo pra revisar. As pesquisas colocam os achados aqui.</p>'; }
  else if (S.aba === 'fila') { const f = S.achados.filter(a => a.situacao === 'pendente'); lista = f.length ? f.map(linhaAchado).join('') : '<p class="vazio">Nada esperando. Ofertas com informação faltando ficam aqui.</p>'; }
  else { const f = S.achados.filter(a => ['publicado', 'rejeitado'].includes(a.situacao)); lista = f.length ? f.map(linhaAchado).join('') : '<p class="vazio">Nenhuma decisão registrada ainda.</p>'; }
  el.innerHTML = cabecalho() + '<div class="p-body">' + abas() + '<div class="fila-wrap"><div class="stack">' + lista + '</div>' + (S.edit ? telaFicha() : '<div class="p-card"><p class="nota">Escolha um item ou crie uma nova oferta.</p></div>') + '</div></div>';
  if (S.edit) aplicarVisibilidade();
}

// ---------- Ficha ----------
function lerFicha() {
  const d = {};
  for (const [k, , tipo] of CAMPOS) {
    const i = document.getElementById('f-' + k); if (!i) continue;
    if (tipo === 'bool') d[k] = i.checked;
    else if (tipo === 'num' || tipo === 'int') {
      const bruto = i.value.trim(), s = bruto.replace(/\./g, '').replace(',', '.');
      // Carência aceita "6 meses": guarda os meses (vencimento na mesma data do mês) e os dias aproximados
      if (k === 'carencia_dias') { const mm = /^(\d+)\s*m/i.exec(bruto); d.prazo_meses = mm ? Number(mm[1]) : null; if (mm) { d[k] = Math.round(d.prazo_meses * 30.44); continue; } }
      let v = s === '' ? null : (tipo === 'int' ? parseInt(s, 10) : parseFloat(s));
      if (v != null && isNaN(v)) v = k === 'credito_dias' ? diasDoTexto(bruto) : NaN; // aceita "em até 1 dia útil"
      if (v != null && isNaN(v)) { d.__invalido = rot; v = null; }
      d[k] = v;
    }
    else d[k] = i.value.trim() || null;
  }
  if (d.indexador && d.indexador !== 'CDI' && d.pct == null) d.pct = 100; // % só existe pra CDI/Selic
  d.inicio_rendimento = d.inicio_rendimento == null || d.inicio_rendimento === '' ? null : Number(d.inicio_rendimento);
  if (d.tipo === 'lci') d.isento_ir = true; // LCI/LCA é sempre isenta pra pessoa física
  if (d.credito_dias == null) d.credito_dias = diasDoTexto(d.credito_texto); // entende "em até 1 dia útil", "D+1", "na hora"
  return d;
}
function validar(d) {
  if (d.__invalido) return 'Use só números em: ' + d.__invalido + '.';
  for (const k of OBRIG) if (d[k] == null || d[k] === '') return 'Preencha: ' + CAMPOS.find(c => c[0] === k)[1] + '.';
  if (d.cor && !/^#[0-9a-fA-F]{6}$/.test(d.cor)) return 'A cor precisa ser um código como #820AD1.';
  if (!/^https:\/\//.test(d.fonte_url)) return 'O link da fonte precisa começar com https://';
  if (d.so_no_vencimento && !d.vencimento && !(d.carencia_dias > 0)) return 'Coloque a data de vencimento ou, se ele vence um tempo depois de aplicar, o prazo na Carência (ex.: 6 meses ou 365).';
  if ((d.indexador === 'Pre' || d.indexador === 'IPCA') && d.taxa_fixa == null) return 'Coloque a taxa fixa ao ano.';
  if (d.promo_meses && d.pct_depois == null) return 'Coloque o % depois da promoção.';
  return null;
}
async function publicar() {
  const e = S.edit, d = lerFicha(); e.dados = d;
  const err = validar(d); if (err) { S.erro = err; render(); return; }
  if (!d.credito_texto && d.credito_dias == null && !confirm('O campo “Como cai na conta” está vazio. O app vai mostrar “Prazo ainda não confirmado”. Publicar mesmo assim?')) return;
  S.ocupado = true; render();
  const agora = new Date().toISOString();
  let r, oferta;
  if (e.ofertaId) {
    const antiga = S.ofertas.find(o => o.id === e.ofertaId);
    const mud = Object.entries(COMPARAR).filter(([k]) => !igual(antiga[k], d[k])).map(([k, rot]) => ({ oferta_id: e.ofertaId, campo: rot, antes: fmt(antiga[k], k), depois: fmt(d[k], k) }));
    const extra = mud.length ? { status: 'mudou', publicado_em: agora } : {};
    r = await supa.from('ofertas').update({ ...d, ...extra, conferido_em: agora, atualizado_em: agora }).eq('id', e.ofertaId).select().single();
    if (!r.error && mud.length) { await supa.from('ofertas_mudancas').delete().eq('oferta_id', e.ofertaId); await supa.from('ofertas_mudancas').insert(mud); }
    oferta = r.data; toast(mud.length ? 'Publicado. Quem acompanha essa oferta vai receber aviso.' : 'Correção salva, sem aviso.');
  } else {
    r = await supa.from('ofertas').insert({ ...d, status: 'novo', conferido_em: agora, publicado_em: agora }).select().single();
    oferta = r.data; toast('Publicado no app. Quem tem alerta que combina recebe aviso.');
  }
  if (!r.error) await registrarDecisao('publicado', null, d, oferta?.id);
  S.ocupado = false;
  if (r.error) { S.erro = 'Não deu pra publicar: ' + r.error.message; render(); return; }
  S.edit = null; await carregar(); render();
}
const igual = (x, y) => { if ((x ?? '') === '' && (y ?? '') === '') return true; if (typeof x === 'boolean' || typeof y === 'boolean') return !!x === !!y; const nx = Number(x), ny = Number(y); if (!isNaN(nx) && !isNaN(ny) && x !== '' && y !== '') return nx === ny; return String(x ?? '') === String(y ?? ''); };
const fmt = (v, k) => {
  if (v == null || v === '') return k === 'limite_valor' ? 'Sem teto' : k === 'aplicacao_max' ? 'Sem máximo' : '—';
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  if (k === 'minimo' || k === 'limite_valor' || k === 'aplicacao_max') return 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: Number(v) % 1 ? 2 : 0, maximumFractionDigits: 2 });
  if (k === 'pct' || k === 'pct_depois' || k === 'pct_acima') return String(v).replace('.', ',') + '% do CDI';
  if (k === 'carencia_dias') return v + ' dias';
  return String(v).replace('.', ',');
};
async function registrarDecisao(situacao, motivo, dados, ofertaId) {
  const base = { situacao, motivo, dados, oferta_id: ofertaId || null, decidido_por: S.usuario.id, decidido_em: new Date().toISOString() };
  if (S.edit?.achadoId) return supa.from('achados').update(base).eq('id', S.edit.achadoId);
  return supa.from('achados').insert(base);
}

// ---------- Eventos ----------
document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-a]'); if (!b || b.disabled) return;
  const a = b.dataset.a, id = b.dataset.id; S.erro = null;
  switch (a) {
    case 'entrar': {
      const email = document.getElementById('l-email').value.trim(), senha = document.getElementById('l-senha').value;
      const { error } = await supa.auth.signInWithPassword({ email, password: senha });
      if (error) { S.erro = /invalid/i.test(error.message) ? 'E-mail ou senha não conferem.' : error.message; render(); return; }
      await iniciar(); return;
    }
    case 'sair': await supa.auth.signOut(); S.usuario = null; S.curador = false; break;
    case 'aba': S.aba = b.dataset.v; S.edit = null; break;
    case 'nova': S.edit = { dados: { tipo: 'caixinha', indexador: 'CDI', pct: 100, carencia_dias: 0, isento_ir: false, so_no_vencimento: false } }; break;
    case 'editar': { const o = S.ofertas.find(x => x.id === id); S.edit = { ofertaId: id, dados: { ...o } }; break; }
    case 'abrir-achado': { const x = S.achados.find(y => y.id === id); S.edit = { achadoId: ['pendente', 'novo'].includes(x.situacao) ? id : null, nota: x.dados?.observacao, confirmado: x.dados?.confirmado, falta: x.dados?.falta_conferir, ofertaId: x.oferta_id && x.situacao !== 'rejeitado' ? x.oferta_id : null, dados: { ...x.dados }, motivo: x.motivo }; if (x.situacao === 'publicado') { const o = S.ofertas.find(y => y.id === x.oferta_id); if (o) S.edit.dados = { ...o }; } break; }
    case 'fechar': S.edit = null; break;
    case 'copiar-gpt': {
      const d = { ...S.edit.dados, ...lerFicha() }, txt = pedidoGPT(d, S.edit.falta);
      try { await navigator.clipboard.writeText(txt); toast('Pedido copiado. Agora é só colar no ChatGPT.'); }
      catch (e) { const t = document.createElement('textarea'); t.value = txt; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); toast('Pedido copiado. Agora é só colar no ChatGPT.'); } catch (e2) { toast('Não consegui copiar. Tenta de novo.'); } t.remove(); }
      return;
    }
    case 'publicar': await publicar(); return;
    case 'pendente': S.edit.dados = lerFicha(); S.edit.acao = 'pendente'; break;
    case 'rejeitar': S.edit.dados = lerFicha(); S.edit.acao = 'rejeitar'; break;
    case 'cancela-acao': S.edit.acao = null; break;
    case 'confirma-pendente': case 'confirma-rejeitar': {
      const motivo = document.getElementById('f-motivo').value.trim() || (a === 'confirma-pendente' ? 'Informação incompleta.' : 'Sem motivo informado.');
      const r = await registrarDecisao(a === 'confirma-pendente' ? 'pendente' : 'rejeitado', motivo, S.edit.dados, null);
      if (r.error) { S.erro = r.error.message; break; }
      toast(a === 'confirma-pendente' ? 'Guardado em “Analisar melhor”.' : 'Rejeitado e registrado.');
      S.edit = null; await carregar(); break;
    }
    case 'pausar': { const o = S.ofertas.find(x => x.id === S.edit.ofertaId); const r = await supa.from('ofertas').update({ ativa: !o.ativa }).eq('id', o.id); if (r.error) S.erro = r.error.message; else { toast(o.ativa ? 'Oferta tirada do app.' : 'Oferta de volta no app.'); await carregar(); } break; }
    case 'conferido': { const r = await supa.from('ofertas').update({ conferido_em: new Date().toISOString() }).eq('id', S.edit.ofertaId); if (!r.error) { toast('Marcada como conferida agora.'); await carregar(); } break; }
    case 'limpar-data': { const i = document.getElementById('f-' + b.dataset.k); if (i) i.value = ''; return; } // no iPhone o campo de data não deixa apagar
    default: return;
  }
  render();
  // Em tela estreita (celular) a ficha fica embaixo da lista: rola até ela pra não parecer que nada abriu
  if (/^abrir-|^nova/.test(a) && S.edit) { const f = document.querySelector('.ficha'); if (f && window.innerWidth <= 1350) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
});

async function iniciar() {
  const { data } = await supa.auth.getSession();
  S.usuario = data.session?.user || null;
  if (S.usuario) {
    const { data: p } = await supa.from('perfis').select('curador').eq('id', S.usuario.id).maybeSingle();
    S.curador = !!p?.curador;
    if (S.curador) await carregar();
  }
  render();
}
iniciar();
