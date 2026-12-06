// Camada de dados do app: converte as tabelas do Supabase para o formato usado nas telas.
import { supa } from './supa.js';

import { ofertaParaTela, aplicacaoParaTela, aplicacaoParaBanco, ms, n } from './db-mapa.js';
export { ofertaParaTela };

export async function carregarPublico() {
  const [of, mu, rf] = await Promise.all([
    supa.from('ofertas').select('*').eq('ativa', true),
    supa.from('ofertas_mudancas').select('*').order('em', { ascending: false }),
    supa.from('referencias').select('*'),
  ]);
  if (of.error) throw of.error;
  const porOferta = {};
  for (const c of mu.data || []) (porOferta[c.oferta_id] ||= []).push(c);
  const ref = {};
  for (const r of rf.data || []) ref[r.chave] = { valor: Number(r.valor), data_ref: r.data_ref };
  return { ofertas: of.data.map(o => ofertaParaTela(o, o.status === 'mudou' ? porOferta[o.id] || [] : [])), ref };
}

// ---------- Conta ----------
const traduz = msg => {
  if (/already registered|already exists/i.test(msg)) return 'Já existe uma conta com esse e-mail. Toque em “Já tenho conta” pra entrar.';
  if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha não conferem. Tenta de novo.';
  if (/email not confirmed/i.test(msg)) return 'Falta confirmar seu e-mail. Procure o link que mandamos.';
  if (/rate limit|too many/i.test(msg)) return 'Muitas tentativas seguidas. Espera um pouquinho e tenta de novo.';
  return 'Não deu certo: ' + msg;
};
const usuarioDe = u => (u ? { id: u.id, email: u.email, nome: u.user_metadata?.nome || u.email.split('@')[0] } : null);

export async function criarConta(nome, email, senha) {
  const { data, error } = await supa.auth.signUp({ email, password: senha, options: { data: { nome }, emailRedirectTo: location.origin } });
  if (error) return { erro: traduz(error.message) };
  if (!data.session) return { confirmar: true };
  return { usuario: usuarioDe(data.user) };
}
export async function entrar(email, senha) {
  const { data, error } = await supa.auth.signInWithPassword({ email, password: senha });
  if (error) return { erro: traduz(error.message) };
  return { usuario: usuarioDe(data.user) };
}
export const sair = () => supa.auth.signOut();
export async function usuarioAtual() { const { data } = await supa.auth.getSession(); return usuarioDe(data.session?.user); }
export function aoMudarSessao(cb) { supa.auth.onAuthStateChange((_e, s) => cb(usuarioDe(s?.user))); }

async function uid() { const { data } = await supa.auth.getSession(); return data.session?.user?.id; }

export async function carregarUsuario() {
  const id = await uid();
  const [pf, me, al, sg, av, ca] = await Promise.all([
    supa.from('perfis').select('*').eq('id', id).maybeSingle(),
    supa.from('metas').select('*').order('criado_em'),
    supa.from('alertas').select('*').order('criado_em'),
    supa.from('seguindo').select('oferta_id'),
    supa.from('avisos').select('*').order('criado_em', { ascending: false }).limit(100),
    supa.from('carteira').select('*').order('aplicado_em'),
  ]);
  for (const r of [me, al, sg, av]) if (r.error) throw r.error;
  if (ca.error) console.error(ca.error); // carteira não pode derrubar o resto
  return {
    perfil: pf.data,
    metas: me.data.map(m => ({ id: m.id, objetivo: m.objetivo, nome: m.nome, metaValor: n(m.valor), metaMeses: m.meses,
      guardaMes: n(m.guarda_mes), guardado: n(m.guardado), precisa: m.precisa, criadoEm: ms(m.criado_em), atualizadoEm: ms(m.atualizado_em) })),
    alertas: al.data.map(a => ({ id: a.id, nome: a.nome, aporteMax: n(a.aporte_max), prazoMax: a.prazo_max, tipos: a.tipos || [],
      novo: a.novidades, mudanca: a.mudancas, ativo: a.ativo })),
    seguindo: sg.data.map(s => s.oferta_id),
    carteira: (ca.data || []).map(aplicacaoParaTela),
    avisos: av.data.map(v => ({ id: v.id, offerId: v.oferta_id, titulo: v.titulo, corpo: v.corpo, porque: v.porque, quando: ms(v.criado_em), read: v.lido })),
  };
}

// ---------- Gravações (o app atualiza a tela na hora e grava em seguida) ----------
let avisarErro = msg => console.error(msg);
export function aoErro(fn) { avisarErro = fn; }
const ok = r => { if (r.error) { console.error(r.error); avisarErro('Não consegui salvar agora. Confira a conexão e tente de novo.'); } return r; };

export async function salvarPerfil(campos) { const id = await uid(); if (!id) return; ok(await supa.from('perfis').update(campos).eq('id', id)); }
export async function salvarMeta(m) {
  const id = await uid(); if (!id) return;
  ok(await supa.from('metas').upsert({ id: m.id, usuario_id: id, objetivo: m.objetivo, nome: m.nome, valor: m.metaValor, meses: m.metaMeses,
    guarda_mes: m.guardaMes || 0, guardado: m.guardado || 0, precisa: m.precisa, atualizado_em: new Date(m.atualizadoEm || Date.now()).toISOString() }));
}
export async function salvarAlerta(a) {
  const id = await uid(); if (!id) return;
  ok(await supa.from('alertas').upsert({ id: a.id, usuario_id: id, nome: a.nome, aporte_max: a.aporteMax, prazo_max: a.prazoMax || 'any',
    tipos: a.tipos || [], novidades: !!a.novo, mudancas: !!a.mudanca, ativo: a.ativo !== false }));
}
export async function excluirMeta(metaId) { ok(await supa.from('metas').delete().eq('id', metaId)); }
export async function excluirAlerta(alertaId) { ok(await supa.from('alertas').delete().eq('id', alertaId)); }
export async function seguir(ofertaId, sim) {
  const id = await uid(); if (!id) return;
  ok(sim ? await supa.from('seguindo').upsert({ usuario_id: id, oferta_id: ofertaId })
         : await supa.from('seguindo').delete().eq('usuario_id', id).eq('oferta_id', ofertaId));
}
export async function marcarLido(avisoId) { ok(await supa.from('avisos').update({ lido: true }).eq('id', avisoId)); }
export async function salvarAplicacao(a) { const id = await uid(); if (!id) return; ok(await supa.from('carteira').upsert(aplicacaoParaBanco(a, id))); }
export async function excluirAplicacao(aplId) { ok(await supa.from('carteira').delete().eq('id', aplId)); }
