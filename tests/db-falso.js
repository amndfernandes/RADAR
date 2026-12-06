// Banco de mentira para testar as telas sem internet (npm run dev:falso). Não vai pro site publicado.
import { ofertaParaTela } from '../src/db-mapa.js';

const agora = Date.now(), H = 36e5, D = 24 * H;
const iso = t => new Date(t).toISOString();
const linhas = [
  { id: 'o1', instituicao: 'Banco Exemplo', nome: 'Cofrinho Exemplo', tipo: 'caixinha', tipo_label: 'Cofrinho', minimo: 1, pct: 115, pct_depois: 100, condicoes: 'Depositar R$ 1.000 por mês. Rende 115% até R$ 5 mil', limite_valor: 5000, aplicacao_max: 20000, pct_acima: 100, indexador: 'CDI', isento_ir: false, carencia_dias: 0, credito_dias: 0, pedir_texto: 'Qualquer dia e hora', credito_texto: 'Na hora, via Pix pra conta Exemplo', protecao: 'FGC: até R$ 250 mil por CPF e instituição', fonte_url: 'https://exemplo.com/cofrinho', fonte_nome: 'Página oficial', status: 'novo', conferido_em: iso(agora - 3 * H), publicado_em: iso(agora - 3 * H) },
  { id: 'o2', instituicao: 'Banco Teste', nome: 'CDB Teste 12 meses', tipo: 'cdb', minimo: 100, pct: 112, indexador: 'CDI', isento_ir: false, carencia_dias: 0, so_no_vencimento: true, vencimento: new Date(agora + 366 * D).toISOString().slice(0, 10), credito_dias: 1, credito_texto: '1 dia útil depois do vencimento', protecao: 'FGC: até R$ 250 mil por CPF e instituição', fonte_url: 'https://exemplo.com/cdb', status: null, conferido_em: iso(agora - D), publicado_em: iso(agora - 5 * D) },
  { id: 'o3', instituicao: 'Tesouro Nacional', nome: 'Tesouro Selic 2031', tipo: 'tesouro', tipo_label: 'Tesouro Direto', minimo: 203.18, minimo_data: '2026-12-01', pct: 100, indexador: 'Selic', taxa_fixa: 0.08, isento_ir: false, carencia_dias: 0, credito_dias: 0, pedir_texto: 'Qualquer dia útil', credito_texto: 'No mesmo dia útil, se pedir até o horário de corte', protecao: 'Garantido pelo Tesouro Nacional', onde_comprar: 'Nubank — sem taxa do banco\nPagBank — sem taxa do banco\nBanco do Brasil — taxa do banco: confira no app', fonte_url: 'https://www.tesourodireto.com.br', status: null, conferido_em: iso(agora - 2 * H), publicado_em: iso(agora - 30 * D) },
];
const mem = { usuario: null, metas: [], alertas: [], seguindo: [], avisos: [], perfil: { renda_faixa: null, sim_inicial: null, sim_mensal: null } };

export const carregarPublico = async () => ({
  ofertas: linhas.map(r => ofertaParaTela(r)),
  ref: { cdi: { valor: 14.65, data_ref: new Date().toISOString().slice(0, 10) }, selic: { valor: 14.75 } },
});
export const criarConta = async (nome, email) => (mem.usuario = { id: 'u1', nome, email }, { usuario: mem.usuario });
export const entrar = async (email, senha) => senha === 'errada' ? { erro: 'E-mail ou senha não conferem. Tenta de novo.' } : (mem.usuario = { id: 'u1', nome: 'Pessoa Teste', email }, { usuario: mem.usuario });
export const sair = async () => { mem.usuario = null; };
export const usuarioAtual = async () => mem.usuario;
export const aoMudarSessao = () => {};
export const aoErro = () => {};
export const carregarUsuario = async () => ({ perfil: mem.perfil, metas: globalThis.__metasFalsas || [], alertas: [], seguindo: [], avisos: [], carteira: [] });
const log = (...a) => (globalThis.__gravacoes ||= []).push(a);
export const salvarPerfil = async c => log('perfil', c);
export const salvarMeta = async m => log('meta', m.id, m.nome);
export const salvarAlerta = async a => log('alerta', a.id, a.prazoMax);
export const excluirMeta = async id => log('excluir-meta', id);
export const excluirAlerta = async id => log('excluir', id);
export const seguir = async (id, s) => log('seguir', id, s);
export const marcarLido = async id => log('lido', id);
export const salvarAplicacao = async a => log('carteira', a.id, a.valor);
export const excluirAplicacao = async id => log('carteira-excluir', id);
