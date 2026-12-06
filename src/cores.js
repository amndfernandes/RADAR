// Cores dos bancos mais comuns. Usadas quando a oferta não traz cor própria (campo "cor" no painel).
export const CORES_BANCOS = {
  'nubank': '#820AD1', 'nu': '#820AD1',
  'picpay': '#21C25E',
  'mercado pago': '#009EE3',
  'itaú': '#EC7000', 'itau': '#EC7000',
  'inter': '#FF7A00', 'banco inter': '#FF7A00',
  'tesouro nacional': '#0B3B6E', 'tesouro direto': '#0B3B6E',
  'pagbank': '#1BB99A', 'pagseguro': '#1BB99A',
  'c6 bank': '#242424', 'c6': '#242424',
  'banco do brasil': '#FCE80A', 'bb': '#FCE80A',
  'caixa': '#005CA9', 'caixa econômica federal': '#005CA9',
  'bradesco': '#CC092F', 'santander': '#EC0000',
  'banco bmg': '#FF6B00', 'bmg': '#FF6B00',
  'infinitepay': '#D2FA52', 'infinite pay': '#D2FA52',
  'sofisa': '#00A19A', 'sofisa direto': '#00A19A', 'agibank': '#0055A5', 'banco pan': '#00AEEF', 'pan': '#00AEEF',
  'nomad': '#FFD100', 'banco original': '#00A651', 'original': '#00A651', 'daycoval': '#1F3A93', 'mercantil': '#E30613',
  'recargapay': '#2E5BFF', 'ame': '#E6007E', 'ame digital': '#E6007E', 'banrisul': '#004A8F', 'sicoob': '#003641', 'sicredi': '#3FA535',
  'iti': '#FF5B00', 'next': '#00FF5F', 'stone': '#00A868', 'cora': '#FE3E6D',
  '99pay': '#FFDD00', 'xp': '#000000', 'btg pactual': '#0D2240', 'neon': '#00A5F0', 'will bank': '#FFD400',
};
export const corDoBanco = nome => CORES_BANCOS[String(nome || '').trim().toLowerCase()] || null;
// Texto escuro em fundo claro (ex.: amarelo), branco no resto
export const corTexto = hex => { const h = String(hex || '').replace('#', ''); if (h.length !== 6) return '#fff';
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#1A2B24' : '#fff'; };
