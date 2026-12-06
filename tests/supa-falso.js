// Supabase de mentira para ver o painel sem internet (npm run dev:falso → /painel). Não vai pro site publicado.
const tabelas = {
  perfis: [{ id: 'u1', curador: true }],
  ofertas: [],
  achados: [{
    id: 'a1', situacao: 'novo', oferta_id: null, encontrado_em: new Date().toISOString(),
    dados: {
      instituicao: 'Tesouro Nacional', nome: 'Tesouro IPCA+ 2032', tipo: 'tesouro', tipo_label: 'Tesouro Direto', minimo: 31.13,
      indexador: 'IPCA', pct: 100, taxa_fixa: 7.78, pedir_texto: 'Qualquer dia útil', fonte_url: 'https://www.tesourodireto.com.br/',
      observacao: 'Pesquisa de 02/12/2026.',
      confirmado: [{ campo: 'indexador', fonte: 'Site do Tesouro Direto' }, { campo: 'protecao', fonte: 'Site do Tesouro Direto' }],
      falta_conferir: [{ campo: 'taxa_fixa', motivo: 'veio de comparador de 17/11; a taxa muda todo dia' }, { campo: 'vencimento', motivo: 'a fonte só diz 2032' }, { campo: 'minimo', motivo: '1% do preço do dia; muda todo dia' }],
    },
  }],
};
const consulta = nome => {
  const r = { data: tabelas[nome] || [], error: null };
  const q = { select: () => q, order: () => q, limit: () => q, eq: () => q, delete: () => q, update: x => { console.log('UPDATE', JSON.stringify(x)); return q; }, insert: x => { console.log('INSERT', JSON.stringify(x)); return q; },
    single: async () => ({ data: r.data[0], error: null }), maybeSingle: async () => ({ data: r.data[0], error: null }), then: (ok, er) => Promise.resolve(r).then(ok, er) };
  return q;
};
export const supa = {
  auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'curadora@exemplo.com' } } } }), onAuthStateChange: () => {}, signInWithPassword: async () => ({}), signOut: async () => {} },
  from: consulta,
};
