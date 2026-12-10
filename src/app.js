import * as db from './db.js';
import { corDoBanco, corTexto } from './cores.js';
import { somaMeses } from './db-mapa.js';
import { estimar, taxaEfetiva, temCondicao } from './carteira.js';
import './style.css';

// ---------- Constantes e utilidades ----------
let CDI = 14.65, SELIC = null, IPCA = null; // atualizados por carregarDados()
const H = 3600e3, D = 24*H;
const T0 = Date.UTC(2026,10,30,11,0); // 30/11/2026 08:00 em Brasília
const KEY = 'radar-v1';
const SEMANA = ['dom','seg','ter','qua','qui','sex','sáb'];
const pad2 = n => String(n).padStart(2,'0');
const brt = ms => new Date(ms - 3*H);
const fHora = ms => { const d=brt(ms); return pad2(d.getUTCHours())+':'+pad2(d.getUTCMinutes()); };
const fData = ms => { const d=brt(ms); return pad2(d.getUTCDate())+'/'+pad2(d.getUTCMonth()+1)+'/'+d.getUTCFullYear(); };
const fDataHora = ms => fData(ms)+', '+fHora(ms);
const fDia = ms => { const d=brt(ms); return SEMANA[d.getUTCDay()]+', '+pad2(d.getUTCDate())+'/'+pad2(d.getUTCMonth()+1); };
const vencData = o => { const m=/(\d{2}\/\d{2}\/\d{4})/.exec(o.pedir||''); return m?m[1]:null; };
const quandoSolicitar = o => {
  const t=(o.pedir||'').trim();
  if(o.lockMeses>0) return vencData(o) ? 'Somente no vencimento, em '+vencData(o) : 'Somente no vencimento';
  if(/^qualquer dia e hora$/i.test(t)) return 'A qualquer momento';
  if(/^qualquer dia útil/i.test(t)) return 'Em qualquer dia útil'+t.replace(/^qualquer dia útil/i,'');
  const m=/^depois de (\d+) dias, em (.*)$/i.exec(t); if(m) return 'Após '+m[1]+' dias da aplicação, em '+m[2];
  return t || (carencia(o)===1 ? 'A partir do dia útil seguinte à aplicação' : carencia(o)>0 ? 'Após '+carencia(o)+' dias da aplicação' : 'A qualquer momento');
};
const quandoRecebo = o => {
  const t=(o.creditoTexto||'').trim();
  if(!t) return 'Prazo ainda não confirmado';
  return (t.charAt(0).toUpperCase()+t.slice(1)).replace(/^Na hora, via Pix pra /i,'Imediatamente via Pix na ').replace(/^Na hora, na /i,'Imediatamente na ').replace(/^Na hora$/i,'Imediatamente')
    .replace(/se pedir até/i,'se a solicitação for feita até').replace(/depois do pedido/i,'após a solicitação').replace(/depois do vencimento/i,'após o vencimento');
};
const resgateResumo = o => {
  const cred = o.creditoDias==null ? 'prazo de crédito ainda não confirmado' : o.creditoDias===0 ? null : 'crédito em '+(o.creditoDias===1?'1 dia útil':o.creditoDias+' dias úteis');
  if(o.lockMeses>0) return 'somente no vencimento'+(vencData(o)?', em '+vencData(o):'')+(cred?', com '+cred:'');
  if(carencia(o)>0) return (carencia(o)===1?'a partir do dia útil seguinte à aplicação':'a partir de '+carencia(o)+' dias da aplicação')+(cred?', com '+cred:'');
  return 'liquidez diária'+(cred?(o.creditoDias==null?'; ':', com ')+cred:'');
};
const quandoResgatePrazo = o => 'O resgate poderá ser solicitado '+(o.lockMeses>0?(vencData(o)?'no vencimento, em '+vencData(o):'no vencimento'):(carencia(o)===1?'a partir do dia útil seguinte à aplicação':'após '+carencia(o)+' dias da aplicação'))+'.';
const simPessoal = () => !!S.conta && (!!ctxMeta() || !!S.simInformado);
const temFGC = o => /^FGC:/.test(o.protecao||'');
const conferidoTxt = ms => { const d=brt(ms); return pad2(d.getUTCDate())+'/'+pad2(d.getUTCMonth()+1)+' às '+d.getUTCHours()+'h'+(d.getUTCMinutes()?pad2(d.getUTCMinutes()):''); };
const quando = (ms, agora) => { const a=brt(agora), d=brt(ms); return (a.getUTCDate()===d.getUTCDate() && a.getUTCMonth()===d.getUTCMonth()) ? 'hoje, '+fHora(ms) : fDia(ms)+', '+fHora(ms); };
const brl = v => (v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const brl0 = v => 'R$ '+Math.round(v||0).toLocaleString('pt-BR');
const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = s => { if(typeof s==='number') return s; s=String(s||'').replace(/[^\d,\.]/g,''); if(!s) return null; s=s.replace(/\./g,'').replace(',','.'); const n=parseFloat(s); return isNaN(n)?null:n; };
const clone = o => JSON.parse(JSON.stringify(o));

const INST = {
  'Nuvem Bank':{cor:'#2F5FD0',s:'NB'}, 'Banco Ipê':{cor:'#8A5A00',s:'IP'}, 'Coop Cerrado':{cor:'#3F6A0C',s:'CC'},
  'Banco Jabuticaba':{cor:'#5B2391',s:'BJ'}, 'Banco Pitanga':{cor:'#C0262D',s:'BP'}, 'Corretora Aurora':{cor:'#0B5E8E',s:'CA'},
  'Fintech Faísca':{cor:'#9A6A00',s:'FF'}
};
const instInfo = n => INST[n] || {cor:'#145A43', s:(n||'?').split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase()};

const RENDAS = [
  {id:'ate1500', label:'Até R$ 1.500', mid:1300},
  {id:'1500a2000', label:'De R$ 1.500 a R$ 2.000', mid:1750},
  {id:'2000a3000', label:'De R$ 2.000 a R$ 3.000', mid:2500},
  {id:'3000a5000', label:'De R$ 3.000 a R$ 5.000', mid:4000},
  {id:'mais5000', label:'Mais de R$ 5.000', mid:6000}
];
const OBJETIVOS = [
  {id:'reserva', label:'Reserva para imprevistos', sug:3000},
  {id:'viagem', label:'Viagem', sug:2000},
  {id:'curso', label:'Curso ou faculdade', sug:1500},
  {id:'celular', label:'Celular ou notebook', sug:2500},
  {id:'casa', label:'Casa ou apartamento', sug:10000},
  {id:'veiculo', label:'Carro ou moto', sug:8000},
  {id:'outro', label:'Outro objetivo', sug:1000}
];
const PRECISA = [
  {id:'qualquer', label:'Sim, pode surgir um imprevisto', sub:'Preciso que o dinheiro caia na conta até o dia seguinte.', credito:1},
  {id:'dias', label:'Talvez, mas posso esperar alguns dias', sub:'Posso esperar até 5 dias úteis para receber o dinheiro.', credito:5},
  {id:'fim', label:'Não, só vou usar quando atingir a meta', sub:'Posso deixar o dinheiro aplicado até lá.', credito:999}
];
const semMetaP = () => S.profile.objetivo==='semmeta';
const precisaLabel = o => (semMetaP() && o.id==='fim') ? 'Não, posso deixar guardado por um bom tempo' : o.label;
const precisaSub = o => (semMetaP() && o.id==='fim') ? 'Posso deixar o dinheiro aplicado por vários meses.' : o.sub;
const CREDITO_OPC = [
  {v:0, label:'No mesmo dia'}, {v:1, label:'Até 1 dia útil'}, {v:5, label:'Até 5 dias úteis'}, {v:999, label:'Sem preferência'}
];
const caiTxt = d => d==null ? '' : ', cai '+creditoTxtCurto(d);
const creditoTxtCurto = d => d==null ? 'não informado' : d===0 ? 'na hora' : d===1 ? 'em 1 dia útil' : 'em '+d+' dias úteis';
const creditoMaxTxt = v => v===0 ? 'no mesmo dia do pedido' : v===1 ? 'em até 1 dia útil' : v===999 ? 'sem preferência' : 'em até '+v+' dias úteis';
const ehCx = t => t==='caixinha' || t==='conta'; // conta que rende funciona como cofrinho
const TIPOS = [['caixinha','Caixinhas e cofrinhos'],['conta','Contas que rendem'],['cdb','CDBs'],['tesouro','Tesouro Direto'],['lci','LCIs e LCAs']];
const TIPO_CURTO = {conta:'Conta que rende', caixinha:'Caixinha', cdb:'CDB', tesouro:'Tesouro Direto', lci:'LCI/LCA'};
const tipoLabel = o => o.tipoLabel || TIPO_CURTO[o.tipo] || 'Renda fixa';
const carencia = o => o.carenciaDias!=null ? o.carenciaDias : (o.lockMeses||0)*30;
const CARENCIA_OPC = [{v:0,label:'A qualquer momento'},{v:90,label:'Em até 3 meses'},{v:365,label:'Em até 1 ano'},{v:99999,label:'Sem preferência'}];
const carenciaTxt = d => d<=0 ? 'a qualquer momento' : d===1 ? 'a partir do dia útil seguinte' : d<60 ? 'depois de '+d+' dias' : d<360 ? 'depois de '+Math.round(d/30)+' meses' : d<=370 ? 'depois de 1 ano' : 'depois de '+Math.round(d/365)+' anos';
const PRAZO_OPC = [['d1','Até 1 dia útil'],['d5','Até 5 dias úteis'],['m3','Em até 3 meses'],['y1','Em até 1 ano'],['any','Sem preferência']];
const prazoMaxTxt = v => ({d1:'em até 1 dia útil',d5:'em até 5 dias úteis',m3:'em até 3 meses',y1:'em até 1 ano'})[v] || 'sem preferência';
const tempoTotal = o => o.creditoDias==null ? Infinity : carencia(o) + o.creditoDias;
const bateprazo = (o,v) => { const c=carencia(o), t=tempoTotal(o);
  if(v==='d1') return c===0 && o.creditoDias!=null && o.creditoDias<=1;
  if(v==='d5') return c===0 && o.creditoDias!=null && o.creditoDias<=5;
  if(v==='m3') return t<=90; if(v==='y1') return t<=365; return true; };
const prazoMinimo = o => (PRAZO_OPC.find(([v])=>v!=='any' && bateprazo(o,v))||['any'])[0];
const tempoTotalTxt = o => { const c=carencia(o), d=o.creditoDias; if(d==null) return 'prazo pra cair na conta não informado';
  if(c===0) return 'dinheiro na conta '+creditoTxtCurto(d)+' depois do pedido';
  return 'dinheiro disponível '+carenciaTxt(c)+' + '+(d===0?'na hora':d===1?'1 dia útil':d+' dias úteis'); };
const carenciaMaxTxt = v => v===0 ? 'a qualquer momento' : v===90 ? 'em até 3 meses' : v===365 ? 'em até 1 ano' : 'sem preferência';
const baseTxt = o => o.base==='Selic' ? 'da Selic' : 'do CDI';
const taxaTxt = o => o.base==='Pre' ? (o.taxaFixa||0).toLocaleString('pt-BR')+'% ao ano (prefixado)' : o.base==='IPCA' ? 'IPCA + '+(o.taxaFixa||0).toLocaleString('pt-BR')+'% ao ano' : o.base==='Selic' ? 'Selic'+(o.taxaFixa?' + '+o.taxaFixa.toLocaleString('pt-BR')+'%':'') : o.pct+'% '+baseTxt(o);

function estadoInicial(){
  return {
    clock:Date.now(),
    app:{screen:'splash', step:0, tab:'radar', offerId:null, prazo:null, filtro:'tudo', banner:null, erro:null, draft:null, voltarPara:null, editRetorno:false},
    profile:{done:false, explorando:false, nome:'', objetivo:null, metaValor:null, metaMeses:null, guardaAgora:null, guardaMes:null, precisa:null, renda:undefined},
    offers:[], follows:[], alerts:[], notifs:[], metas:[], carteira:[], sim:{ini:0, men:100}, conta:null, refData:null
  };
}

let S;
try { const raw = localStorage.getItem(KEY); S = raw ? JSON.parse(raw) : null; } catch(e){ S = null; }
if(!S || !S.app) S = estadoInicial();
S.clock = Date.now(); S.app.banner = null; S.app.erro = null;
// Dados da conta vêm do banco; nunca confiar no que ficou salvo no navegador
S.offers = []; S.conta = null; S.metas = []; S.alerts = []; S.follows = []; S.notifs = []; S.carteira = [];
// Garante campos novos em estados salvos por versões antigas
S = Object.assign(estadoInicial(), S, {app: Object.assign(estadoInicial().app, S.app), profile: Object.assign(estadoInicial().profile, S.profile||{})});
if(['conta','resumo','alerta'].includes(S.app.screen)) S.app.screen = 'main';
// Tela do dia: uma vez por dia, na primeira abertura
if(S.app.screen!=='splash' && S.app.diaVisto!==fData(S.clock)){ S.app.diaVisto=fData(S.clock); S.app.screen='dia'; }
function salvar(){ try{ const {offers, metas, alerts, follows, notifs, conta, carteira, ...resto} = S; localStorage.setItem(KEY, JSON.stringify(resto)); }catch(e){} }

// ---------- Cálculos ----------
function taxaAnual(o, m){
  const pct = (o.promoMeses && m >= o.promoMeses && o.pctDepois!=null) ? o.pctDepois : o.pct;
  if(o.base==='Pre') return o.taxaFixa||0;
  if(o.base==='IPCA') return ((1+(IPCA||0)/100)*(1+(o.taxaFixa||0)/100)-1)*100;
  if(o.base==='Selic') return (SELIC||CDI)*pct/100 + (o.taxaFixa||0);
  return CDI*pct/100;
}
function taxaMes(o, m){ return Math.pow(1 + taxaAnual(o,m)/100, 1/12) - 1; }
function aliqIR(dias){ return dias<=180 ? .225 : dias<=360 ? .20 : dias<=720 ? .175 : .15; }
// Aporte mensal no começo de cada mês, inclusive o primeiro. O dinheiro só entra na aplicação
// sempre que o acumulado alcança o aporte mínimo (vale pra cada nova aplicação).
function projetar(o, ini, men, meses){
  // Com vencimento fixo (resgate só no vencimento): depois que vence, o dinheiro volta pra conta
  // e a conta considera 100% do CDI, sem mínimo. Aportes depois do vencimento também vão pra lá.
  const L = o.lockMeses>0 && meses>o.lockMeses ? o.lockMeses : null;
  const dep = {base:'CDI', pct:o.rendeDepois??100};
  let invest=0, bruto=0, ir=0, pend=0, inicio=null;
  const aportes=[[0,ini+men]]; for(let k=1;k<meses;k++) aportes.push([k,men]);
  if(L===null && ((o.limite>0) || (o.maximo>0))) return projetarComTeto(o, aportes, meses);
  for(const [k,c] of aportes){
    if(L!==null && k>=L){
      const v0=(c||0)+pend; pend=0; if(!(v0>0)) continue;
      if(inicio===null) inicio=k;
      let v=v0; for(let m=k;m<meses;m++) v*=1+taxaMes(dep,m); ir+=(v-v0)*aliqIR((meses-k)*30); bruto+=v; invest+=v0; continue;
    }
    pend+=c||0;
    if(!(pend>0 && pend>=(o.min||0))) continue; // cada aplicação precisa alcançar o mínimo
    if(inicio===null) inicio=k;
    if(L!==null){
      let v=pend; for(let m=k;m<L;m++) v*=1+taxaMes(o,m);
      const ir1 = o.isentoIR ? 0 : (v-pend)*aliqIR((L-k)*30);
      let w=v-ir1; const w0=w; for(let m=L;m<meses;m++) w*=1+taxaMes(dep,m);
      const ir2=(w-w0)*aliqIR((meses-L)*30);
      ir+=ir1+ir2; bruto+=w+ir1; invest+=pend; pend=0; continue;
    }
    let v=pend; for(let m=k;m<meses;m++) v*=1+taxaMes(o,m); const g=v-pend; if(!o.isentoIR) ir+=g*aliqIR((meses-k)*30); bruto+=v; invest+=pend; pend=0;
  }
  return {invest, ir, final:bruto-ir+pend, rend:bruto-ir-invest, inicio, parado:pend};
}
// Oferta com teto: o % maior vale só até "limite" (o resto rende pctAcima) e/ou o banco aceita no máximo "maximo" por pessoa.
// Simula o saldo mês a mês. O que passa do máximo não entra (fica de fora da conta, em "fora").
// IR: sobre o ganho total, com a alíquota do tempo médio que o dinheiro ficou aplicado.
function projetarComTeto(o, aportes, meses){
  const acima = {base:o.base, pct:o.pctAcima??100, taxaFixa:o.taxaFixa};
  let saldo=0, invest=0, pend=0, fora=0, inicio=null, diasPond=0;
  for(let k=0;k<meses;k++){
    const c = (aportes[k]&&aportes[k][1])||0;
    pend+=c;
    if(pend>0 && pend>=(o.min||0)){
      let entra=pend; pend=0;
      if(o.maximo>0){ const cabe=Math.max(0, o.maximo-invest); if(entra>cabe){ fora+=entra-cabe; entra=cabe; } }
      if(entra>0){ if(inicio===null) inicio=k; invest+=entra; saldo+=entra; diasPond+=entra*(meses-k)*30; }
    }
    if(saldo>0){ const lim=o.limite>0?Math.min(saldo,o.limite):saldo; saldo = lim*(1+taxaMes(o,k)) + (saldo-lim)*(1+taxaMes(acima,k)); }
  }
  const ganho=saldo-invest, ir = o.isentoIR||invest<=0 ? 0 : ganho*aliqIR(diasPond/invest);
  return {invest, ir, final:saldo-ir+pend, rend:saldo-ir-invest, inicio, parado:pend, fora};
}
// Conta reversa: quanto guardar por mês nesta oferta pra chegar na meta, já contando o rendimento líquido
function mensalNecessario(o, meta, ja, meses){
  if(!(meta>0) || !(meses>0)) return null;
  const prim = o.lockMeses>0 ? o.lockMeses*30 : carencia(o); if(meses*30 < prim) return null;
  ja = ja||0; if(projetar(o, ja, 0, meses).final >= meta) return 0;
  let lo=0, hi=Math.max(meta,1);
  if(projetar(o, ja, hi, meses).final < meta) return null;
  for(let i=0;i<40;i++){ const mid=(lo+hi)/2; if(projetar(o, ja, mid, meses).final >= meta) hi=mid; else lo=mid; }
  return Math.ceil(hi);
}
// Frase da meta no card (no lugar do "Cabe no seu bolso")
function fraseMetaCard(o){
  const p=ctxP(); if(!p.done || !(p.metaValor>0) || !p.metaMeses) return '';
  const nec=mensalNecessario(o, p.metaValor, p.guardaAgora, p.metaMeses), simples=Math.max(0,(p.metaValor-(p.guardaAgora||0))/p.metaMeses);
  if(nec==null || simples-nec<1) return '';
  return 'Com o rendimento daqui, guardando cerca de <b>'+brl0(nec)+' por mês</b> você chega nos '+brl0(p.metaValor)+' em '+mesesTxt(p.metaMeses)+'.';
}
// Quando o único porém é o prazo de resgate: junta a conta da meta e o aviso numa frase só (amarela)
function fraseMetaAtencao(o, av){
  const f=fraseMetaCard(o); if(!f) return '';
  const atencoes=av.itens.filter(x=>x.t==='at'); if(atencoes.length!==1 || !/^Resgate/.test(atencoes[0].txt)) return '';
  const porem = o.lockMeses>0 ? 'o dinheiro fica preso no CDB '+(vencData(o)?'até '+vencData(o):'por '+mesesTxt(o.prazoMeses||o.lockMeses)+' depois de aplicar')+' e depois volta pra sua conta, '+rendeDepoisTxt(o)
    : carencia(o)===1 ? 'o dinheiro só pode ser resgatado a partir do dia útil seguinte' : carencia(o)>0 ? 'o dinheiro fica preso nos primeiros '+carencia(o)+' dias'
    : 'o dinheiro demora '+(o.creditoDias===1?'1 dia útil':o.creditoDias+' dias úteis')+' pra cair na conta';
  return f.replace(/\.$/,'')+', mas '+porem+'.';
}
const rendeDepoisTxt = o => (o.rendeDepois??100)===0 ? 'parado, sem render (a conta não paga rendimento)' : 'rendendo '+(o.rendeDepois??100).toLocaleString('pt-BR')+'% do CDI';
const depoisVencTxt = (o, meses) => o.lockMeses>0 && meses>o.lockMeses ? 'Depois do vencimento'+(vencData(o)?', em '+vencData(o):'')+', a conta considera o dinheiro (e os próximos aportes) '+rendeDepoisTxt(o)+'.' : '';
const mesOrdinal = k => (k+1)+'º mês';
// Situação da oferta no prazo de comparação
function situacao(o, meses){
  const sim=simBase();
  const prim = o.lockMeses>0 ? o.lockMeses*30 : carencia(o);
  if(meses*30 < prim){
    const m = Math.ceil(prim/30);
    return {ok:false, motivo:'prazo', frase: o.lockMeses>0 ? 'Resgate só no vencimento, em '+mesesTxt(o.lockMeses) : 'Resgate só depois de '+mesesTxt(m),
      sub:'Não dá pra comparar em '+mesesTxt(meses)+'. Escolha um prazo de '+mesesTxt(m)+' ou mais pra ver a estimativa.'};
  }
  const pj=projetar(o, sim.ini, sim.men, meses);
  if(pj.inicio===null){
    let k=0, acc=sim.ini+sim.men; while(acc<o.min && k<600 && sim.men>0){ k++; acc+=sim.men; }
    return {ok:false, motivo:'minimo', frase:'Pede '+brl0(o.min)+' pra começar',
      sub: sim.men>0 ? 'Guardando '+brl0(sim.men)+' por mês, você junta o mínimo só no '+mesOrdinal(k)+', depois do prazo de '+mesesTxt(meses)+'.' : 'Com o valor simulado, você não chega ao mínimo.'};
  }
  return {ok:true, pj, inicio:pj.inicio};
}
// Liquidez diária de verdade: sem carência/vencimento e cai em até 1 dia útil. Tesouro só Selic/Reserva (os outros podem perder valor se vender antes)
const tiraQuandoQuiser = o => !o.lockMeses && carencia(o)===0 && o.creditoDias!=null && o.creditoDias<=1 && (o.tipo!=='tesouro' || /selic|reserva/i.test(o.nome));
function ctxMeta(){ return S.app.contexto ? S.metas.find(m=>m.id===S.app.contexto) || null : null; }
// Valor guardado da meta: o que a pessoa anotou na meta + aplicações da carteira ligadas a ela (com rendimento)
function carteiraDaMeta(m){ if(!S.carteira||!S.carteira.some(a=>a.metaId===m.id)) return 0; let t=0; calcCarteira().gs.forEach(g=>g.itens.forEach(({a,e})=>{ if(a.metaId===m.id) t+=e.saldo; })); return t; }
function guardadoMeta(m){ return (m.guardado||0)+carteiraDaMeta(m); }
function metaComoP(m){ return {done:true, objetivo:m.objetivo, metaValor:m.metaValor, metaMeses:m.metaMeses, guardaAgora:guardadoMeta(m), guardaMes:m.guardaMes, precisa:m.precisa, renda:S.profile.renda}; }
function ctxP(){ const m=ctxMeta(); return m ? metaComoP(m) : {done:false, renda:S.profile.renda}; }
function simBase(){
  const m=ctxMeta();
  let ini = m ? (m.guardado||0) : (S.sim.ini||0), men = m ? (m.guardaMes||0) : (S.sim.men||0);
  if(!ini && !men) ini = 100;
  return {ini, men, real: !!m};
}
const diaBR = t => Math.floor((t - 3*36e5)/864e5);
function prazoAtual(){ const m=ctxMeta(); return S.app.prazo || (m&&m.metaMeses) || 12; }
function prazoChips(){ const m=ctxMeta(); const set=new Set([3,6,12,24]); if(m&&m.metaMeses) set.add(m.metaMeses); if(S.app.prazo) set.add(S.app.prazo); return [...set].sort((a,b)=>a-b); }
const mesesTxt = m => m===1 ? '1 mês' : m+' meses';
const rendaMid = () => { const r=RENDAS.find(x=>x.id===S.profile.renda); return r ? r.mid : null; };

function avaliar(o){
  const p=ctxP(), sim=simBase(), meses=prazoAtual();
  const itens=[]; let cabe=true, aviso=null;
  const pr = p.done ? PRECISA.find(x=>x.id===p.precisa) : null;
  // 1) valor mínimo
  if(!p.done) itens.push({t:'in', txt:'Valor mínimo para começar: '+brl(o.min)+'.'});
  else {
    const capacidade = Math.max(p.guardaAgora||0, p.guardaMes||0);
    if(o.min <= capacidade) itens.push({t:'ok', txt:'Valor mínimo para começar: '+brl(o.min)+'.'});
    else { cabe=false; const m = p.guardaMes ? Math.ceil(o.min/p.guardaMes) : null;
      itens.push({t:'at', txt:'Valor mínimo para começar: '+brl(o.min)+'. '+(m?'Com '+brl0(p.guardaMes)+' por mês, você junta esse valor em '+mesesTxt(m)+'.':'Acima do valor que você informou.')}); }
  }
  // 2) resgate
  let rt='in', extra='';
  if(pr){
    if(o.lockMeses>0){
      if(p.precisa==='fim' && (semMetaP() || o.lockMeses <= (p.metaMeses||0))) rt='ok';
      else { rt='at'; cabe=false; extra=p.precisa==='fim' ? ' Isso é depois do prazo da sua meta.' : ' Você indicou que pode precisar antes.'; }
    } else if(carencia(o)>0 && p.precisa!=='fim'){ rt='at'; cabe=false; extra=' Você indicou que pode precisar antes.'; }
    else if(o.creditoDias==null) rt='at';
    else if(o.creditoDias <= pr.credito) rt='ok';
    else { rt='at'; cabe=false; extra=' Você indicou que precisa de um prazo menor.'; }
  }
  itens.push({t:rt, txt:'Resgate: '+resgateResumo(o)+'.'+extra});
  // 3) meta
  if(p.done && p.metaValor){
    const mm = p.metaMeses || meses, st = situacao(o, mm);
    if(st.ok){
      const fin = st.pj.final, dif = Math.round(fin - p.metaValor);
      const comp = dif===0 ? 'igual ao valor da sua meta' : 'cerca de '+brl0(Math.abs(dif))+(dif>0?' acima':' abaixo')+' da sua meta';
      itens.push({t: dif>=0?'ok':'in', txt:'Sua meta: o saldo estimado em '+mesesTxt(mm)+' é de '+brl(fin)+', '+comp+'.'});
    } else itens.push({t:'in', txt:'Sua meta: não dá para estimar o saldo em '+mesesTxt(mm)+'. '+st.frase+'.'});
    const nec = mensalNecessario(o, p.metaValor, p.guardaAgora, mm), simples = Math.max(0, (p.metaValor-(p.guardaAgora||0))/mm);
    if(nec!=null && simples-nec>=1) itens.push({t:'ok', txt:'Com o rendimento daqui, guardando cerca de '+brl0(nec)+' por mês você chega nos '+brl0(p.metaValor)+' em '+mesesTxt(mm)+'. Sem rendimento, seriam '+brl0(Math.ceil(simples))+'.'});
  }
  return {cabe: p.done ? cabe : null, itens, aviso};
}

function bateAlerta(a, o, kind){
  if(!a.ativo) return false;
  if(kind==='novo' && !a.novo) return false;
  if(kind==='mudou' && !a.mudanca) return false;
  if(a.tipos.length && !a.tipos.includes(o.tipo)) return false;
  if(o.min > a.aporteMax) return false;
  if(!bateprazo(o, a.prazoMax||'any')) return false;
  return true;
}
function motivoAlerta(a, o){
  const partes = ['aporte mínimo de '+brl(o.min)+' (seu limite: '+brl0(a.aporteMax)+')'];
  partes.push(tempoTotalTxt(o)+((a.prazoMax||'any')!=='any'?' (você pediu '+prazoMaxTxt(a.prazoMax)+')':''));
  if(a.tipos.length) partes.push('é '+tipoLabel(o)+', um dos tipos que você escolheu');
  return 'Bateu com “'+a.nome+'”: '+partes.join(', ')+'.';
}

// ---------- Ícone ----------
function icone(sz){
  return '<svg width="'+sz+'" height="'+sz+'" viewBox="0 0 64 64" role="img" aria-label="Ícone RADAR"><rect width="64" height="64" rx="15" fill="#0B3B2C"/>'+
    '<path d="M14 31a18 18 0 0 1 36 0" fill="none" stroke="#C8B8FA" stroke-width="3.5" stroke-linecap="round"/>'+
    '<path d="M22 31a10 10 0 0 1 20 0" fill="none" stroke="#FF7A2F" stroke-width="3.5" stroke-linecap="round"/>'+
    '<circle cx="32" cy="30" r="3.6" fill="#FFFFFF"/>'+
    '<text x="32" y="52" text-anchor="middle" font-family="Bricolage Grotesque, Arial Black, sans-serif" font-weight="800" font-size="14.5" letter-spacing=".4" fill="#FFFFFF">RADAR</text></svg>';
}
const IC = {
  radar:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 14a8 8 0 0 1 16 0"/><path d="M8 14a4 4 0 0 1 8 0"/><circle cx="12" cy="14" r="1.4" fill="currentColor"/></svg>',
  seguindo:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 4h12v16l-6-4-6 4z"/></svg>',
  sino:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  voce:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  carteira:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="4" y="8" width="16" height="11" rx="2.5"/><circle cx="16" cy="13.5" r="1.3" fill="currentColor"/></svg>',
  voltar:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>'
};
const logo = (n, corOferta) => { const i=instInfo(n); const cor=(/^#[0-9a-f]{6}$/i.test(corOferta||'')?corOferta:null)||corDoBanco(n)||i.cor; return '<span class="logo" style="background:'+cor+';color:'+corTexto(cor)+'">'+esc(i.s)+'</span>'; };

// ---------- APP: telas ----------
const FRASES_DIA = [
  ['Hoje eu aceito boas notícias.','Se vierem por Pix, melhor ainda.'],
  ['Dinheiro parado também cansa.','Bora botar ele pra render.'],
  ['Pouquinho todo mês','ainda é bem mais que nada.'],
  ['Juros compostos: a fofoca boa','que cresce sozinha.'],
  ['Hoje o cofrinho acordou motivado.','E você?'],
  ['Guardar R$ 20 também é plano.','Pequeno, mas é plano.'],
  ['Sua meta mandou um oi.','Disse que tá com saudade.']
];
// Muda à meia-noite de Brasília (mesmo momento em que a tela do dia volta a aparecer)
const diaBRT = t => Math.floor((t - 3*H)/D);
const fraseDoDia = () => FRASES_DIA[Math.max(0, diaBRT(S.clock) - diaBRT(T0)) % FRASES_DIA.length];
const primeiroNome = () => S.conta ? S.conta.nome.trim().split(/\s+/)[0] : '';
function telaDia(){
  const f=fraseDoDia();
  return '<div style="min-height:100%;background:var(--lilas);display:flex;flex-direction:column;justify-content:space-between;gap:20px;padding:24px 26px 30px">'+
    '<h1 style="font-family:var(--f-disp);font-weight:800;font-size:20px;color:#4B3897;margin:4px 0 0">Um Oi do Radar</h1>'+
    '<div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:28px"><div style="display:grid;place-items:center" aria-hidden="true"><svg viewBox="0 0 240 230" width="230" height="220">'+
      '<circle cx="120" cy="118" r="96" fill="#DCD0FF"/>'+
      '<g transform="rotate(-8 120 120)"><rect x="72" y="34" width="96" height="172" rx="18" fill="#0B3B2C"/><rect x="79" y="46" width="82" height="148" rx="11" fill="#FFFFFF"/><rect x="106" y="38" width="28" height="4" rx="2" fill="#2A5A4A"/>'+
      '<rect x="84" y="118" width="72" height="9" rx="4.5" fill="#ECE5FF"/><rect x="84" y="134" width="52" height="9" rx="4.5" fill="#ECE5FF"/><rect x="84" y="150" width="62" height="9" rx="4.5" fill="#ECE5FF"/></g>'+
      '<g><rect x="40" y="60" width="160" height="50" rx="14" fill="#FF7A2F"/><circle cx="64" cy="85" r="13" fill="#FFFFFF"/><path d="M58 85l4.5 4.5L71 80" fill="none" stroke="#0B3B2C" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'+
      '<rect x="84" y="74" width="80" height="8" rx="4" fill="#2A1203" opacity=".85"/><rect x="84" y="88" width="56" height="7" rx="3.5" fill="#2A1203" opacity=".45"/></g>'+
      '<circle cx="196" cy="150" r="15" fill="#FFC94D" stroke="#0B3B2C" stroke-width="2.5"/><text x="196" y="156" text-anchor="middle" font-family="Bricolage Grotesque, Arial Black, sans-serif" font-weight="800" font-size="15" fill="#0B3B2C">$</text>'+
      '<circle cx="46" cy="160" r="11" fill="#FFC94D" stroke="#0B3B2C" stroke-width="2.5"/><text x="46" y="165" text-anchor="middle" font-family="Bricolage Grotesque, Arial Black, sans-serif" font-weight="800" font-size="12" fill="#0B3B2C">$</text>'+
      '<path d="M206 40l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#0B3B2C"/><path d="M30 110l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#FF7A2F"/><path d="M188 196l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#0B3B2C"/>'+
    '</svg></div>'+
    '<p class="frase-dia" style="font-family:var(--f-disp);font-weight:800;font-size:27px;line-height:1.15;color:var(--verde);text-wrap:balance">'+esc(f[0])+'<br><span style="color:#4B3897">'+esc(f[1])+'</span></p></div>'+
    '<button class="btn btn-pri" data-a="dia-ok">Bora pro Radar</button></div>';
}
function telaConta(){
  const m=S.app.authModo||'criar', F=S.app.authForm||{}, pend=S.app.authPend;
  const motivo = !pend ? '' : pend.tipo==='meta' ? 'Pra salvar sua meta, crie uma conta. É rapidinho.' : pend.tipo==='seguir' ? 'Pra seguir essa oferta e receber avisos, crie uma conta.' : pend.tipo==='simular' ? 'Pra simular com os seus valores, crie uma conta. É rapidinho.' : 'Pra salvar seu alerta, crie uma conta.';
  const campo=(id,lbl,k,tipo,ph,ac)=>'<div class="campo"><label for="'+id+'">'+lbl+'</label><input class="txt" id="'+id+'" type="'+tipo+'" autocomplete="'+ac+'" data-bind="app.authForm.'+k+'" value="'+esc(F[k]||'')+'" placeholder="'+ph+'"></div>';
  if(m==='confirmar') return '<div class="ob"><div class="pad"><h2 class="pergunta">Confirme seu e-mail</h2>'+
    '<p class="ajuda">Mandamos um link pra <b>'+esc(S.app.authEmail||'')+'</b>. Abra o e-mail, toque no link e volte aqui pra entrar.</p><p class="nota">Não chegou? Confira a caixa de spam ou promoções.</p></div>'+
    '<div class="rodape-fixo"><button class="btn btn-pri" data-a="conta-modo" data-v="entrar">Já confirmei, quero entrar</button><button class="btn-txt" style="align-self:center" data-a="conta-voltar">Agora não</button></div></div>';
  return '<div class="ob"><div class="pad">'+
    '<h2 class="pergunta">'+(m==='criar'?'Criar conta':'Entrar')+'</h2>'+
    '<p class="ajuda">'+(m==='criar' ? (motivo||'Com uma conta, suas metas, alertas e ofertas seguidas ficam salvos.') : (pend?'Entre pra continuar de onde parou.':'Entre com seu e-mail e senha.'))+'</p>'+
    (m==='criar'?campo('c-nome','Nome','nome','text','Seu nome','name'):'')+
    campo('c-email','E-mail','email','email','voce@exemplo.com','email')+
    campo('c-senha','Senha','senha','password',m==='criar'?'Pelo menos 6 caracteres':'Sua senha',m==='criar'?'new-password':'current-password')+
    (S.app.erro?'<p class="erro-msg" role="alert">'+esc(S.app.erro)+'</p>':'')+
    (m==='criar'?'<p class="nota">Ao criar a conta, você concorda em receber avisos do Radar por e-mail. Dá pra pausar quando quiser.</p>':'')+
    '</div><div class="rodape-fixo"><button class="btn btn-pri" data-a="'+(m==='criar'?'conta-criar':'conta-entrar')+'"'+(S.app.ocupado?' disabled':'')+'>'+(S.app.ocupado?'Um instante…':m==='criar'?'Criar conta':'Entrar')+'</button>'+
    '<button class="btn btn-claro" data-a="conta-modo" data-v="'+(m==='criar'?'entrar':'criar')+'">'+(m==='criar'?'Já tenho conta':'Criar uma conta nova')+'</button><button class="btn-txt" style="align-self:center" data-a="conta-voltar">Agora não</button></div></div>';
}
function telaSplash(){
  return '<div class="splash"><div>'+icone(72)+'<h1>Bem-vindo ao seu Radar</h1><p class="sub">Deu para separar uma parte do salário?</p><p class="sub" style="display:block;color:var(--laranja);font-weight:700;font-size:19px;margin-top:10px">Seu dinheiro pode render mais.</p><p class="sub">No Radar, você compara opções de renda fixa, simula com os seus valores e escolhe o que mais combina com você.</p></div>'+
  '<div class="ondas" aria-hidden="true"><svg viewBox="0 0 300 200" width="100%" height="200"><g fill="none" stroke-width="2"><circle cx="150" cy="200" r="60" stroke="#FF7A2F"/><circle cx="150" cy="200" r="110" stroke="#C8B8FA" opacity=".7"/><circle cx="150" cy="200" r="160" stroke="#C8B8FA" opacity=".35"/></g><circle cx="98" cy="128" r="6" fill="#FF7A2F"/><circle cx="214" cy="104" r="5" fill="#C8B8FA"/><circle cx="182" cy="160" r="4" fill="#FFFFFF"/></svg></div>'+
  '<div class="stack"><button class="btn btn-pri" data-a="explorar">Explorar o Radar</button><p style="text-align:center;font-size:11.5px;color:#9FC2B2">Versão de teste</p></div></div>';
}
const btnVoltar = () => '';
const cabTab = (h2, sub) => '<div class="row" style="flex-wrap:nowrap;align-items:flex-start;gap:10px">'+btnVoltar()+'<div class="sec-h" style="min-width:0">'+h2+(sub||'')+'</div></div>';
function telaIntro(){
  return '<div class="splash intro"><div><h1>Como o Radar te ajuda</h1></div>'+
  '<div class="stack">'+
   '<div class="intro-item"><span class="ic">1</span><div><b>Descubra novidades</b><span>Acompanhe lançamentos de renda fixa e mudanças nas taxas e condições.</span></div></div>'+
   '<div class="intro-item"><span class="ic">2</span><div><b>Quanto eu preciso para começar?</b><span>Veja o valor mínimo para investir e quanto seu dinheiro pode render em reais.</span></div></div>'+
   '<div class="intro-item"><span class="ic">3</span><div><b>Prazo de resgate</b><span>Confira quando o resgate pode ser feito e em quanto tempo o valor estará disponível na sua conta.</span></div></div>'+
  '</div><div class="stack"><button class="btn btn-pri" data-a="ob-start">Montar meu Radar</button><button class="btn btn-sec" style="color:#fff" data-a="explorar">Explorar primeiro</button></div></div>';
}
function obShell(step, total, corpo, rodape){
  return '<div class="ob"><div class="pad"><div class="ob-top"><button class="voltar" data-a="ob-back" aria-label="Voltar">'+IC.voltar+'</button><div class="dots">'+
    Array.from({length:total},(_,i)=>'<i class="'+(i<=step?'on':'')+'"></i>').join('')+'</div></div>'+corpo+
    (S.app.erro?'<p class="erro-msg" role="alert">'+esc(S.app.erro)+'</p>':'')+'</div><div class="rodape-fixo">'+rodape+'</div></div>';
}
function moneyInput(id, path, val, ph){
  return '<div class="money"><span>R$</span><input id="'+id+'" inputmode="decimal" autocomplete="off" data-bind="'+path+'" data-num="1" value="'+(val!=null?esc(String(val).replace('.',',')):'')+'" placeholder="'+(ph||'0')+'"></div>';
}
function telaOnboarding(){
  const p=S.profile, st=S.app.step, total=S.app.obTemRenda?5:4;
  const cont = (lbl) => '<button class="btn btn-pri" data-a="ob-next">'+(lbl||'Continuar')+'</button>';
  if(st===0){
    return obShell(0,total,
      '<h2 class="pergunta">Bora começar pela sua meta</h2>'+
      '<div class="campo"><span class="lbl">Qual é o seu objetivo?</span><div class="chips" style="display:grid;grid-template-columns:1fr 1fr">'+OBJETIVOS.map(o=>'<button class="chip" style="border-radius:14px;text-align:left;line-height:1.25" aria-pressed="'+(p.objetivo===o.id)+'" data-a="set-obj" data-v="'+o.id+'">'+o.label+'</button>').join('')+'</div></div>'+
      (p.objetivo==='semmeta'
        ? '<p class="dica">Tudo bem, muita gente começa assim. Você pode explorar as ofertas e definir uma meta depois, no seu perfil.</p>'
        : '<div class="campo"><label for="i-meta">Qual valor você quer alcançar?</label>'+moneyInput('i-meta','profile.metaValor',p.metaValor,'2.000')+'</div>')+
      (p.objetivo==='outro'?'<div class="campo"><label for="i-meta-nome">Qual é a meta?</label><input class="txt" id="i-meta-nome" data-bind="profile.metaNome" value="'+esc(p.metaNome||'')+'" placeholder="Ex.: Show em São Paulo"></div>':'')+
      (S.app.obPedeNome?'<div class="campo"><label for="i-nome">Como posso te chamar? <span style="font-weight:500;color:var(--tinta-2)">(opcional)</span></label><input class="txt" id="i-nome" data-bind="profile.nome" value="'+esc(p.nome||'')+'" placeholder="Seu nome ou apelido"></div>':''),
      cont());
  }
  if(st===1){
    const opts=[3,6,12,18,24];
    const porMes = p.metaValor && p.metaMeses ? brl0(p.metaValor/p.metaMeses) : null;
    return obShell(1,total,
      '<h2 class="pergunta">Em quanto tempo quer chegar nos '+brl0(p.metaValor)+'?</h2>'+
      '<div class="chips">'+opts.map(m=>'<button class="chip" aria-pressed="'+(p.metaMeses===m)+'" data-a="set-prazo-meta" data-v="'+m+'">'+mesesTxt(m)+'</button>').join('')+'</div>'+
      '<div class="campo"><label for="i-prazo">Outro prazo</label><div class="money" style="max-width:200px"><input id="i-prazo" inputmode="numeric" autocomplete="off" data-bind="profile.metaMeses" data-num="1" value="'+(p.metaMeses && !opts.includes(p.metaMeses)?p.metaMeses:'')+'" placeholder="Ex.: 5"><span>meses</span></div></div>'+
      (porMes?'<p class="dica">Sem contar o rendimento, dá aproximadamente <b>'+porMes+' por mês</b>. Com o rendimento, dá pra guardar um pouco menos.</p>':'<p class="ajuda">Não precisa ser exato. Dá pra mudar depois.</p>'),
      cont());
  }
  if(st===2){
    return obShell(2,total,
      '<h2 class="pergunta">Quanto dá pra guardar por mês, sem apertar?</h2><p class="ajuda">Pode ser uma estimativa. Você pode ajustar depois.</p>'+
      '<div class="campo"><label for="i-mes">Valor mensal</label>'+moneyInput('i-mes','profile.guardaMes',p.guardaMes,'0')+'<div class="chips">'+[50,200,500,1000].map(v=>'<button class="chip sm" aria-pressed="'+(p.guardaMes===v)+'" data-a="set-num" data-k="guardaMes" data-v="'+v+'">'+brl0(v)+'</button>').join('')+'</div></div>'+
      '<div class="campo"><label for="i-agora">'+(p.objetivo==='semmeta'?'Quanto você já tem guardado?':'Quanto você já guardou para essa meta?')+' <span style="font-weight:500;color:var(--tinta-2)">(opcional)</span></label>'+moneyInput('i-agora','profile.guardaAgora',p.guardaAgora||null,'0')+
      '</div>',
      cont());
  }
  if(st===3){
    return obShell(3,total,
      '<h2 class="pergunta">'+(semMetaP()?'Talvez você precise desse dinheiro de repente?':'Talvez você precise desse dinheiro antes de atingir a meta?')+'</h2><p class="ajuda">Sua resposta ajuda o Radar a mostrar primeiro as opções com um prazo de resgate que funciona pra você.</p>'+
      '<div class="stack">'+PRECISA.map(o=>'<button class="opcao" aria-pressed="'+(p.precisa===o.id)+'" data-a="set-precisa" data-v="'+o.id+'"><span class="radio"></span><span><b>'+precisaLabel(o)+'</b><span>'+precisaSub(o)+'</span></span></button>').join('')+'</div>',
      cont());
  }
  if(st===4){
    return obShell(4,total,
      '<h2 class="pergunta">E quanto costuma entrar por mês?</h2><p class="ajuda">Se a sua renda varia, escolha a faixa que mais se aproxima de um mês normal pra você.</p>'+
      '<div class="stack">'+RENDAS.map(o=>'<button class="opcao" aria-pressed="'+(p.renda===o.id)+'" data-a="set-renda" data-v="'+o.id+'"><span class="radio"></span><span><b>'+o.label+'</b></span></button>').join('')+'</div>',
      cont()+'<button class="btn btn-claro" data-a="pular-renda">Prefiro não responder</button>');
  }
  return '';
}
function metaTxt(p, obj){ return p.objetivo==='semmeta' ? 'Ainda não tenho uma meta' : (obj?obj.label+' · ':'')+brl0(p.metaValor)+(p.metaMeses?' em '+mesesTxt(p.metaMeses):''); }
const fmtR = v => Number.isInteger(Math.round(v*100)/100) ? brl0(v) : brl(v);
function cardProjecaoMeta(p){
  if(p.objetivo==='semmeta' || !(p.metaValor>0) || !p.metaMeses || p.guardaMes==null) return '';
  const ja = p.guardaAgora||0, total = ja + p.guardaMes*p.metaMeses, dif = Math.round((total - p.metaValor)*100)/100;
  const bg = dif<0 ? '#F9D7CB' : dif>0 ? '#E5F5EA' : 'var(--lilas)';
  const linha = dif<0 ? 'Faltariam '+fmtR(-dif)+' pra sua meta.' : dif>0 ? 'São '+fmtR(dif)+' a mais que a sua meta.' : 'Esse é o valor da sua meta.';
  const frase = 'Sem rendimentos, você teria <b style="white-space:nowrap">'+fmtR(total)+'</b> em '+mesesTxt(p.metaMeses)+'.';
  if(dif<0){
    // Com rendimento dá? Conta com as ofertas do Radar, respeitando carência/vencimento
    const da = (o, men, meses) => { const prim = o.lockMeses>0 ? o.lockMeses*30 : carencia(o); return meses*30 >= prim && projetar(o, ja, men, meses).final >= p.metaValor; };
    const chegam = S.offers.filter(o=>da(o, p.guardaMes, p.metaMeses)).length;
    let extra, cor;
    if(chegam){ cor='#E5F5EA'; extra='<p><b>Com rendimento, dá pra chegar.</b> '+(chegam===1?'Uma opção do Radar te leva':chegam+' opções do Radar te levam')+' aos '+fmtR(p.metaValor)+' guardando '+fmtR(p.guardaMes)+' por mês.</p>'; }
    else {
      cor='#F9D7CB';
      const melhor = Math.max(0, ...S.offers.map(o=>{ const prim=o.lockMeses>0?o.lockMeses*30:carencia(o); return p.metaMeses*30>=prim ? projetar(o, ja, p.guardaMes, p.metaMeses).final : 0; }));
      const precisa = S.offers.map(o=>mensalNecessario(o, p.metaValor, ja, p.metaMeses)).filter(v=>v!=null);
      let mesesPrec=null; if(p.guardaMes>0) for(let m=p.metaMeses+1;m<=360 && mesesPrec==null;m++) if(S.offers.some(o=>da(o, p.guardaMes, m))) mesesPrec=m;
      extra='<p>Mesmo com rendimento, '+(melhor>0?'você chegaria a aproximadamente <b>'+brl0(melhor)+'</b> na melhor opção do Radar.':'as opções do Radar não chegam lá nesse prazo.')+'</p>'+
        '<p>Pra bater a meta'+(precisa.length?', dá pra guardar cerca de <b>'+brl0(Math.min(...precisa))+' por mês</b>':'')+(mesesPrec?(precisa.length?' ou ':', dá pra ')+'aumentar o prazo pra '+mesesTxt(mesesPrec):'')+'.</p>';
    }
    return '<div class="proj-meta" data-res="abaixo" style="background:'+cor+';color:var(--tinta);border-radius:14px;padding:12px 13px;font-size:13.5px;line-height:1.45;display:flex;flex-direction:column;gap:4px"><p>'+frase+' '+linha+'</p>'+extra+'</div>';
  }
  return '<div class="proj-meta" data-res="'+(dif<0?'abaixo':dif>0?'acima':'igual')+'" style="background:'+bg+';color:var(--tinta);border-radius:14px;padding:12px 13px;font-size:13.5px;line-height:1.45;display:flex;flex-direction:column;gap:4px"><p>'+frase+'</p><p>'+linha+'</p>'+'</div>';
}
function telaResumo(){
  const p=S.profile, obj=OBJETIVOS.find(o=>o.id===p.objetivo), pr=PRECISA.find(o=>o.id===p.precisa), r=RENDAS.find(o=>o.id===p.renda);
  const m=S.metas.find(x=>x.id===S.app.metaEditId);
  const item=(k,v,step)=>'<div class="resumo-item"><div><small>'+k+'</small><b>'+v+'</b></div><button class="btn-txt" data-a="ob-edit" data-v="'+step+'">Editar</button></div>';
  return '<div class="ob"><div class="pad"><div class="ob-top">'+btnVoltar()+'</div><h2 class="pergunta">Meta salva: '+esc(m?m.nome:'')+'</h2>'+
    '<p class="ajuda">Ela fica em Você, em “Minhas metas”. Dá pra acompanhar e atualizar o valor guardado quando quiser.</p>'+
    '<div class="stack">'+item('Meta', metaTxt(p,obj),0)+cardProjecaoMeta(p)+
    item('Guardando', brl0(p.guardaMes||0)+' por mês'+(p.guardaAgora?' · '+brl0(p.guardaAgora)+' já guardados':''),2)+
    item('Se precisar antes', pr?precisaLabel(pr):'—',3)+'</div></div>'+
    '<div class="rodape-fixo"><button class="btn btn-pri" data-a="ctx-meta" data-id="'+(m?m.id:'')+'">Ver opções pra essa meta</button>'+
    '<div class="row" style="flex-wrap:nowrap"><button class="btn btn-claro btn-sm" style="flex:1" data-a="ver-meta" data-id="'+(m?m.id:'')+'">Ver em Minhas metas</button><button class="btn btn-claro btn-sm" style="flex:1" data-a="novo-alerta" data-from="resumo">Criar alerta</button></div></div></div>';
}
function draftPadrao(m){
  m = m || ctxMeta();
  if(!m) return {id:null, nome:'Oportunidades que cabem no bolso', aporteMax: S.sim.men || 50, prazoMax:'any', tipos:[], novo:true, mudanca:true, ativo:true};
  const pr=PRECISA.find(o=>o.id===m.precisa);
  return {id:null, nome:'Pra minha meta: '+m.nome.toLowerCase(), aporteMax: m.guardaMes || m.guardado || 50,
    prazoMax: !pr ? 'd1' : pr.id==='fim' ? (!m.metaMeses ? 'any' : m.metaMeses>=12 ? 'y1' : m.metaMeses>=3 ? 'm3' : 'd5') : (pr.credito>1 ? 'd5' : 'd1'),
    tipos:[], novo:true, mudanca:true, ativo:true};
}
function telaAlertaEdit(){
  const d=S.app.draft;
  return '<div class="ob"><div class="pad"><div class="ob-top"><b style="font-family:var(--f-disp);font-size:17px">'+(d.id?'Editar alerta':'Novo alerta')+'</b></div>'+
    '<p class="ajuda">Escolha o que quer acompanhar. O Radar te avisa quando tiver novidade.</p>'+
    '<div class="campo"><label for="a-nome">Nome do alerta</label><input class="txt" id="a-nome" data-bind="app.draft.nome" value="'+esc(d.nome)+'"></div>'+
    '<div class="campo"><label for="a-min">Aporte mínimo de até</label>'+moneyInput('a-min','app.draft.aporteMax',d.aporteMax,'50')+'</div>'+
    '<div class="campo"><span class="lbl">Quando você quer poder usar esse dinheiro?</span><div class="chips">'+PRAZO_OPC.map(([v,l])=>'<button class="chip sm" aria-pressed="'+((d.prazoMax||'any')===v)+'" data-a="draft-prazo" data-v="'+v+'">'+l+'</button>').join('')+'</div></div>'+
    '<div class="campo"><span class="lbl">Tipo de aplicação</span><p class="nota" style="margin-top:-2px">Você pode escolher mais de um tipo.</p><div class="chips">'+
      '<button class="chip sm" aria-pressed="'+(!d.tipos.length)+'" data-a="draft-tipo" data-v="todos">Todos os tipos</button>'+
      TIPOS.map(([v,l])=>'<button class="chip sm" aria-pressed="'+d.tipos.includes(v)+'" data-a="draft-tipo" data-v="'+v+'">'+l+'</button>').join('')+'</div></div>'+
    '<div class="campo"><span class="lbl">Me avise quando</span><p class="nota" style="margin-top:-2px">Os avisos seguem os critérios que você escolheu acima.</p>'+
      '<button class="chk" aria-pressed="'+d.novo+'" data-a="draft-toggle" data-k="novo"><span class="box">✓</span><span>Surgir uma nova oferta de renda fixa</span></button>'+
      '<button class="chk" aria-pressed="'+d.mudanca+'" data-a="draft-toggle" data-k="mudanca"><span class="box">✓</span><span>Mudarem as condições de uma oferta<span style="display:block;font-size:12px;color:var(--tinta-2)">Taxa de rendimento, valor mínimo para investir ou regras de resgate.</span></span></button></div>'+
    (S.app.erro?'<p class="erro-msg" role="alert">'+esc(S.app.erro)+'</p>':'')+
    '</div><div class="rodape-fixo"><button class="btn btn-pri" data-a="alerta-salvar">Salvar alerta</button>'+
    (d.id?'<div class="row" style="justify-content:space-between"><button class="btn btn-claro btn-sm" data-a="alerta-pausar" data-id="'+d.id+'">'+(d.ativo?'Pausar alerta':'Retomar alerta')+'</button><button class="btn btn-sm btn-perigo" data-a="alerta-excluir" data-id="'+d.id+'">Excluir</button></div>':'<button class="btn btn-claro" data-a="alerta-cancel">Agora não</button>')+
    '</div></div>';
}

// Tesouro: o título é o mesmo em qualquer banco; mostra onde dá pra comprar
const ondeCurto = o => { const l=o.ondeComprar||[]; return !l.length ? '' : l.length===1 ? 'só no '+l[0].banco : 'em '+l.length+' bancos'; };
const blocoOndeComprar = o => { const l=o.ondeComprar||[]; if(!l.length) return '';
  const isento = /reserva|selic/i.test(o.nome);
  return '<div class="bloco"><h3>Onde comprar</h3><ul class="onde">'+l.map(x=>{ const c=corDoBanco(x.banco)||'#6b7c72';
    return '<li><span class="onde-cor" style="background:'+c+'"></span><span><b>'+esc(x.banco)+'</b>'+(x.obs?'<br><small>'+esc(x.obs)+'</small>':'')+'</span></li>'; }).join('')+'</ul>'+
    '<p class="nota">O título e o rendimento são os mesmos em qualquer banco, e o dinheiro fica no seu CPF, registrado na B3. A B3 cobra 0,20% ao ano'+(isento?' só sobre o que passar de R$ 10 mil.':'.')+'</p></div>'; };
// Teto que vale mostrar no card (antes só aparecia no detalhe)
const taxaCardTxt = o => {
  const t = o.base==='CDI' || !o.base ? fNum(o.pct)+'% do CDI' : taxaAplTxt(o);
  const ate = (String(o.validade||'').match(/\d{2}\/\d{2}\/\d{4}/)||[])[0];
  const teto = o.limite>0 ? brl0(o.limite) : '';
  if(o.promoMeses && o.base==='CDI') return 'Rende '+t+(ate?' até '+ate:' nos primeiros '+mesesTxt(o.promoMeses))+(teto?' (até '+teto+')':'')+'; depois, '+fNum(o.pctDepois??100)+'%.';
  if(teto) return 'Rende '+t+' até '+teto+'; o que passar rende '+fNum(o.pctAcima??100)+'%.';
  return 'Rende '+t+'.';
};
const tetoTxt = o => taxaCardTxt(o)+(o.maximo>0 ? ' Aceita no máximo '+brl0(o.maximo)+' por pessoa.' : '');
// O aviso amarelo da meta já fala do vencimento? Então não repete embaixo do saldo
const vencNoAviso = (o, av) => o.lockMeses>0 && av && av.cabe===false && !!fraseMetaAtencao(o, av);
function cardOferta(o){
  const sim=simBase(), meses=prazoAtual(), st=situacao(o,meses), av=avaliar(o);
  const destaque = S.app.destaque===o.id;
  return '<button class="oferta'+(destaque?' destaque':'')+'" data-a="abrir-oferta" data-id="'+o.id+'">'+
    '<div class="of-top">'+logo(o.inst, o.cor)+'<div class="nm"><small>'+esc(o.inst)+' · '+esc(tipoLabel(o))+(ondeCurto(o)?' · '+esc(ondeCurto(o)):'')+'</small><b>'+esc(o.nome)+'</b></div>'+
    (o.status==='mudou'?'<span class="tag tag-mudou">Mudou</span>':(o.publicado&&diaBR(o.publicado)===diaBR(Date.now()))?'<span class="tag tag-novo">Novo</span>':'')+'</div>'+
    (st.ok ? '<div class="rend2"><span>Rendimento líquido estimado em '+mesesTxt(meses)+'</span><b>+'+brl(st.pj.rend)+'</b></div>'+
      '<div class="saldo-linha"><span>Saldo líquido estimado ao fim de&nbsp;'+mesesTxt(meses).replace(' ','&nbsp;')+'</span>'+(simPessoal()?'<b>'+brl(st.pj.final)+'</b>':'<span class="link-sim" data-a="simular-meus" role="button" tabindex="0">Simular com meus valores</span>')+'</div>'+
      (st.pj.fora>0?'<p class="nota" style="margin-top:-6px">'+taxaCardTxt(o)+' Aceita no máximo '+brl0(o.maximo)+' por pessoa. A conta usa só esse valor; os outros '+brl0(st.pj.fora)+' ficam de fora.</p>':(tetoTxt(o)?'<p class="nota" style="margin-top:-6px">'+tetoTxt(o)+'</p>':''))+
      (depoisVencTxt(o,meses) && !vencNoAviso(o,av)?'<p class="nota" style="margin-top:-6px">'+(vencData(o)?'Vence em '+vencData(o):'Vence '+mesesTxt(o.prazoMeses||o.lockMeses)+' depois de aplicar')+'. Depois disso, o dinheiro fica na conta '+rendeDepoisTxt(o)+'.</p>':'')+(st.inicio>0?'<p class="nota" style="margin-top:-6px">Começa a render no '+mesOrdinal(st.inicio)+', quando você juntar os '+brl0(o.min)+' do mínimo.</p>':'')
      : '<div class="rend"><b style="font-size:17px;color:var(--verde)">'+esc(st.frase)+'</b></div><p class="nota" style="margin-top:-6px">'+(st.motivo==='prazo'?esc(quandoResgatePrazo(o)):esc(st.sub))+'</p>')+
    '<div class="facts"><div class="fact"><small>Pra começar</small><b>'+(o.tipo==='tesouro'&&o.minimoData?'~':'')+brl(o.min)+'</b>'+(o.tipo==='tesouro'&&o.minimoData?'<span class="min-nota">1% do título, muda todo dia</span>':'')+'</div><div class="fact"><small>Resgate</small><b>'+(o.lockMeses?'Só no vencimento':carencia(o)>0?(carencia(o)===1?'Do dia útil seguinte em diante':carencia(o)<60?'Após '+carencia(o)+' dias':'Após '+Math.round(carencia(o)/30)+' meses')+caiTxt(o.creditoDias):(/dia(s)? út/i.test(o.pedir||'') ? 'Qualquer dia útil'+(o.creditoDias===0?', cai no mesmo dia':caiTxt(o.creditoDias)) : 'Quando quiser'+caiTxt(o.creditoDias)))+'</b></div></div>'+
    ((av.cabe===null && !S.follows.includes(o.id)) ? '' : '<div class="row" style="justify-content:space-between">'+(av.cabe===null?'<span></span>':av.cabe?(fraseMetaCard(o)?'<span class="fit ok fit-meta">'+fraseMetaCard(o)+'</span>':'<span class="fit ok">✓ Cabe no seu bolso</span>'):(fraseMetaAtencao(o,av)?'<span class="fit atencao fit-meta">'+fraseMetaAtencao(o,av)+'</span>':'<span class="fit atencao">! Vale olhar com calma</span>'))+
    (S.follows.includes(o.id)?'<span class="nota">Seguindo</span>':'')+'</div>')+'</button>';
}
function telaRadar(){
  const p=S.profile, unread=S.notifs.filter(n=>!n.read).length;
  let offers=S.offers.slice();
  const ordAtual = ['rendimento','minimo'].includes(S.app.ordem) ? S.app.ordem : 'recentes';
  if(S.app.fInst) offers=offers.filter(o=>o.inst===S.app.fInst);
  if(S.app.fFgc) offers=offers.filter(temFGC);
  if(S.app.fTipo) offers=offers.filter(o=>o.tipo===S.app.fTipo);
  if(S.app.fLivre) offers=offers.filter(tiraQuandoQuiser);
  if(S.app.fCabe && ctxMeta()) offers=offers.filter(o=>avaliar(o).cabe);
  // Novidades: só o que entrou ou mudou hoje (dia de Brasília)
  const hojeBR=diaBR(Date.now()), ehNovidade=o=>(o.publicado&&diaBR(o.publicado)===hojeBR)||(o.status==='mudou'&&o.mudouEm&&diaBR(o.mudouEm)===hojeBR);
  const novid = offers.filter(ehNovidade).length;
  // Abas por tipo: cofrinhos, CDBs e outros (CDB, Tesouro, LCI/LCA), contas que rendem
  const ABAS=[['cofrinhos','Cofrinhos',o=>o.tipo==='caixinha'],['outros','CDBs e outros',o=>o.tipo!=='caixinha'&&o.tipo!=='conta'],['contas','Contas que rendem',o=>o.tipo==='conta']];
  const f=ABAS.some(x=>x[0]===S.app.filtro)?S.app.filtro:'cofrinhos';
  const nAba=Object.fromEntries(ABAS.map(([v,,t])=>[v,offers.filter(t).length]));
  offers=offers.filter(ABAS.find(x=>x[0]===f)[2]);
  offers.sort((a,b)=> b.publicado-a.publicado);
  if(ordAtual==='minimo') offers.sort((a,b)=> a.min-b.min || b.publicado-a.publicado);
  if(ordAtual==='rendimento'){
    const ms=prazoAtual(), sits=new Map(offers.map(o=>[o.id,situacao(o,ms)]));
    const comp=offers.filter(o=>sits.get(o.id).ok).sort((a,b)=>sits.get(b.id).pj.rend-sits.get(a.id).pj.rend);
    offers=comp.concat(offers.filter(o=>!sits.get(o.id).ok));
  }
  const sim=simBase(), meses=prazoAtual();
  let topo='<div class="topo">'+btnVoltar()+icone(40)+'<div class="ola"><small>'+fDia(S.clock)+'</small><b>Oi'+(primeiroNome()?', '+esc(primeiroNome()):'')+'!</b></div><button class="sino" data-a="tab" data-v="alertas" aria-label="Avisos">'+IC.sino.replace('<svg','<svg width="20" height="20"')+(unread?'<span class="badge">'+unread+'</span>':'')+'</button></div>';
  const cm=ctxMeta(); let meta='', simBloco='';
  if(cm){
    meta='<div class="meta-ctx"><b>Opções pra: '+esc(cm.nome)+' · '+brl0(cm.metaValor)+' em '+mesesTxt(cm.metaMeses)+'</b>'+
      '<div class="row" style="gap:16px"><button class="btn-txt" data-a="ver-meta" data-id="'+cm.id+'">Ver meta</button><button class="btn-txt" data-a="ctx-sair">Explorar sem meta</button></div></div>';
    simBloco='<div class="exp-sim"><span>Comparando com <b>'+(cm.guardado?brl0(cm.guardado)+' já guardados + ':'')+brl0(cm.guardaMes||0)+' por mês</b></span></div>';
  } else {
    meta='<div class="cta-card compacto"><b>Guardando para alguma meta?</b><p>Pensando numa viagem ou num celular novo? Explore as oportunidades.</p><button class="btn btn-pri btn-sm" data-a="ob-start">Encontrar opções para uma meta</button>'+
      (S.metas.length?'<div class="row" style="gap:6px"><span style="font-size:12.5px;color:#CFE5DA">Ou veja opções pra:</span>'+S.metas.map(m=>'<button class="chip sm" style="background:transparent;color:#fff;border-color:rgba(255,255,255,.4)" data-a="ctx-meta" data-id="'+m.id+'">'+esc(m.nome)+'</button>').join('')+'</div>':'')+'</div>';
    simBloco = S.app.editSim
      ? '<div class="bloco"><b style="font-size:13.5px">Simular com</b><div class="campo"><label for="s-ini">Valor pra começar</label>'+moneyInput('s-ini','sim.ini',S.sim.ini,'0')+'</div><div class="campo"><label for="s-men">Valor por mês</label>'+moneyInput('s-men','sim.men',S.sim.men,'0')+'</div><div class="row"><button class="btn btn-pri btn-sm" data-a="sim-ok">Aplicar</button></div></div>'
      : '<div class="exp-sim"><span>Simulando com <b>'+(S.sim.ini?brl0(S.sim.ini)+' pra começar + ':'')+brl0(S.sim.men||0)+' por mês</b>'+(simPessoal()?'':' (exemplo)')+'</span>'+(simPessoal()?'<button class="btn-txt" data-a="sim-edit">Alterar</button>':'<button class="btn-txt" data-a="simular-meus">Simular com meus valores</button>')+'</div>';
  }
  const chips = '<div class="grp"><span>Comparando tudo em</span><div class="lin">'+prazoChips().map(m=>'<button class="chip sm" aria-pressed="'+(meses===m)+'" data-a="set-prazo" data-v="'+m+'">'+mesesTxt(m)+'</button>').join('')+'<label class="prazo-outro"><input inputmode="numeric" maxlength="3" data-a-change="prazo-outro" placeholder="outro" aria-label="Outro prazo em meses"><span>meses</span></label></div></div>';
  const insts=[...new Set(S.offers.map(o=>o.inst))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const nFiltros=(S.app.fInst?1:0)+(S.app.fFgc?1:0)+(S.app.fTipo?1:0)+(S.app.fLivre?1:0)+(S.app.fCabe&&cm?1:0);
  const abas = '<div class="exp-tabs">'+ABAS.map(([v,l])=>'<button role="tab" aria-selected="'+(f===v)+'" data-a="filtro" data-v="'+v+'">'+l+'</button>').join('')+'</div>';
  const btnFiltro = '<button class="btn-filtro" data-a="filtro-abrir" aria-expanded="'+(!!S.app.filtroAberto)+'"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filtrar'+(nFiltros?'<span class="n">'+nFiltros+'</span>':'')+'</button>';
  const barra = '<div class="exp-bar"><label for="e-ordem">Ordenar por <select class="sel" id="e-ordem" data-a-change="ordem">'+[['recentes','Mais recentes'],['rendimento','Maior rendimento'],['minimo','Menor valor pra começar']].map(([v,l])=>'<option value="'+v+'"'+(ordAtual===v?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'+btnFiltro+
    '</div>';
  const caixaFiltro = !S.app.filtroAberto ? '' : '<div class="filtro-box"><div class="campo"><label for="e-tipo">Tipo</label><select class="sel" id="e-tipo" data-a-change="ftipo"><option value="">Todos os tipos</option>'+TIPOS.map(([v,l])=>'<option value="'+v+'"'+(S.app.fTipo===v?' selected':'')+'>'+l+'</option>').join('')+'</select></div>'+
    '<button class="sw-row" role="switch" aria-checked="'+(!!S.app.fLivre)+'" data-a="f-livre"><span>Liquidez diária<small>Resgate a qualquer momento, sem carência nem vencimento, com crédito em até 1 dia útil.</small></span><span class="sw" aria-hidden="true"></span></button>'+
    '<div class="campo"><label for="e-inst">Instituição</label><select class="sel" id="e-inst" data-a-change="finst"><option value="">Todas as instituições</option>'+insts.map(n=>'<option'+(S.app.fInst===n?' selected':'')+'>'+esc(n)+'</option>').join('')+'</select></div>'+
    '<button class="sw-row" role="switch" aria-checked="'+(!!S.app.fFgc)+'" data-a="f-fgc"><span>Só ofertas com cobertura do FGC<small>Mostra apenas as que têm cobertura do FGC confirmada.</small></span><span class="sw" aria-hidden="true"></span></button>'+
    (cm?'<button class="sw-row" role="switch" aria-checked="'+(!!S.app.fCabe)+'" data-a="f-cabe"><span>Só o que cabe no bolso<small>De acordo com a sua meta “'+esc(cm.nome)+'”.</small></span><span class="sw" aria-hidden="true"></span></button>':'')+
    '<div class="row" style="justify-content:space-between">'+(nFiltros?'<button class="btn-txt" style="font-size:12.5px" data-a="f-limpar">Limpar filtros</button>':'<span></span>')+'<button class="btn btn-claro btn-sm" data-a="filtro-abrir">Ver '+offers.length+' oferta'+(offers.length===1?'':'s')+'</button></div></div>';

  return '<div class="pad">'+topo+meta+
    '<div class="sec-h exp-h"><h2>Radar de oportunidades</h2><small>Conferido em '+conferidoTxt(Math.max(...S.offers.map(o=>o.conferido)))+'</small></div>'+
    '<div class="exp-ctrl">'+chips+abas+simBloco+barra+caixaFiltro+'</div>'+(S.app.ordem==='rendimento'&&offers.some(o=>!situacao(o,meses).ok)?'':'')+
    (offers.length?offers.map(cardOferta).join(''):(f==='contas'&&!nAba.contas?'<p class="vazio">Em breve: contas em que o dinheiro rende só de ficar parado, sem precisar fazer nada.</p>':'<p class="vazio">Nada por aqui com essa combinação.'+(nFiltros?' <button class="btn-txt" data-a="f-limpar">Limpar filtros</button>':' Assim que surgir algo, aparece aqui.')+'</p>'))+
    '<p class="nota">Estimativas com CDI de '+CDI.toLocaleString('pt-BR')+'% ao ano ('+conferidoTxt(Math.max(...S.offers.map(o=>o.conferido))).split(' ')[0]+'), com o Imposto de Renda já descontado. O rendimento pode mudar e não é garantido. Não é recomendação de investimento.</p></div>';
}
function telaOferta(){
  const o=S.offers.find(x=>x.id===S.app.offerId); if(!o){ S.app.screen='main'; return telaMain(); }
  const sim=simBase(), meses=prazoAtual(), st=situacao(o,meses), pj=st.pj, av=avaliar(o), seg=S.follows.includes(o.id);
  const taxa = taxaTxt(o)+(o.promoMeses?' por '+o.promoMeses+' meses, depois '+o.pctDepois+'% '+baseTxt(o):'')+(o.isentoIR?' · isento de IR':'');
  return '<div class="det-head"><div class="row" style="justify-content:flex-end;min-height:24px">'+
    (o.status==='mudou'?'<span class="tag tag-mudou">Mudou</span>':(o.publicado&&diaBR(o.publicado)===diaBR(Date.now()))?'<span class="tag tag-novo">Novo</span>':'')+'</div>'+
    '<div class="of-top">'+logo(o.inst, o.cor)+'<div class="nm"><small>'+esc(o.inst)+' · '+esc(tipoLabel(o))+(ondeCurto(o)?' · '+esc(ondeCurto(o)):'')+'</small><h1>'+esc(o.nome)+'</h1></div></div>'+
    '<div class="estim">'+(st.ok ? '<div class="est-linha"><p>Rendimento líquido estimado em '+mesesTxt(meses)+'</p><b>+'+brl(pj.rend)+'</b></div>'+
    '<div class="est-linha"><p>Saldo líquido estimado ao fim de '+mesesTxt(meses)+'</p><b class="saldo">'+brl(pj.final)+'</b></div>'+
    '<p class="est-nota">A simulação considera '+(sim.ini?brl0(sim.ini)+' de aplicação inicial e '+brl0(sim.men)+' por mês':brl0(sim.men)+' por mês, sem aplicação inicial')+'. '+(o.isentoIR?'Isento de IR.':'Já descontado o IR.')+'</p>'+
    (depoisVencTxt(o,meses)?'<p class="est-nota">'+esc(depoisVencTxt(o,meses))+'</p>':'')+(st.inicio>0?'<p class="est-nota">O valor mínimo por aplicação é '+brl0(o.min)+'. Por isso, o dinheiro começa a render no '+mesOrdinal(st.inicio)+'.</p>':'')
    : '<p>Estimativa em '+mesesTxt(meses)+'</p><b style="font-size:21px;color:#fff">'+esc(st.frase)+'</b><p class="est-nota">'+(st.motivo==='prazo' ? 'O resgate poderá ser solicitado '+(o.lockMeses>0?(vencData(o)?'no vencimento, em '+vencData(o):'no vencimento'):'após '+carencia(o)+' dias da aplicação')+'. Escolha um prazo de '+mesesTxt(Math.ceil((o.lockMeses>0?o.lockMeses*30:carencia(o))/30))+' ou mais para ver a estimativa.' : esc(st.sub))+'</p>')+
    '<div class="chips" style="margin-top:8px">'+prazoChips().map(m=>'<button class="chip sm" aria-pressed="'+(meses===m)+'" data-a="set-prazo" data-v="'+m+'">'+mesesTxt(m)+'</button>').join('')+'</div></div></div>'+
    '<div class="pad">'+
    '<div class="bloco porque"><h3>Por que combina (ou não) com você</h3><ul>'+av.itens.concat(av.aviso?[{t:'at', txt:esc(av.aviso)}]:[]).map(i=>'<li><span class="ic '+i.t+'">'+(i.t==='ok'?'✓':i.t==='at'?'!':'i')+'</span><span>'+i.txt+'</span></li>').join('')+'</ul>'+
      (ctxMeta()?'':'<button class="btn btn-pri btn-sm" data-a="ob-start">Encontrar opções para uma meta</button>')+'</div>'+
    (o.status==='mudou'&&o.changes&&o.changes.length?'<div class="bloco"><h3>O que mudou</h3><table class="antes"><thead><tr><th>Item</th><th>Antes</th><th>Agora</th></tr></thead><tbody>'+o.changes.map(c=>'<tr><td>'+esc(c.campo)+'</td><td class="a">'+esc(c.antes)+'</td><td class="d">'+esc(c.depois)+'</td></tr>').join('')+'</tbody></table></div>':'')+
    '<div class="bloco"><h3>Condições de resgate</h3><div class="resgate"><div><small>Quando posso solicitar?</small><b>'+esc(quandoSolicitar(o))+'</b></div><div><small>Quando recebo?</small><b>'+esc(quandoRecebo(o))+'</b></div></div></div>'+
    blocoOndeComprar(o)+
    '<div class="bloco"><h3>Detalhes</h3><dl class="lista">'+
      '<div><dt>Instituição</dt><dd>'+esc(o.inst)+'</dd></div>'+
      '<div><dt>Aporte mínimo</dt><dd>'+brl(o.min)+(o.tipo==='tesouro'&&o.minimoData?'<span class="min-nota">1% do título no dia '+o.minimoData.split("-").reverse().slice(0,2).join("/")+'. Muda todo dia: confira no <a href="https://www.tesourodireto.com.br/titulos/precos-e-taxas.htm" target="_blank" rel="noopener">site do Tesouro</a>.</span>':'')+'</dd></div>'+
      '<div><dt>Taxa e indexador</dt><dd>'+esc(taxa)+' · '+esc(o.indexador)+'</dd></div>'+
      (ehCx(o.tipo)?'<div><dt>Fim de semana</dt><dd>'+(o.rendeFds?'Rende todo dia, inclusive fim de semana e feriado':'Rende só em dias úteis')+'</dd></div>':'')+
      (o.maximo>0?'<div><dt>Aplicação máxima</dt><dd>'+brl0(o.maximo)+' por pessoa</dd></div>':'')+
      '<div><dt>Condições da taxa</dt><dd>'+esc(o.condicoes)+'</dd></div>'+
      '<div><dt>Validade da oferta</dt><dd>'+esc(o.validade)+'</dd></div>'+
      '<div><dt>Proteção</dt><dd>'+esc(o.protecao)+'</dd></div>'+
      '<div><dt>Fonte</dt><dd>'+esc(o.fonteNome||'Página oficial')+'<br><a class="nota" href="'+esc(o.fonte)+'" target="_blank" rel="noopener">'+esc(o.fonte.replace(/^https?:\/\//,''))+'</a></dd></div>'+
      '<div><dt>Conferido em</dt><dd>'+fDataHora(o.conferido)+'</dd></div>'+
    '</dl></div>'+
    '<div class="stack"><button class="btn btn-claro" data-a="cart-de-oferta" data-id="'+o.id+'">Coloquei dinheiro aqui</button><button class="btn '+(seg?'btn-claro':'btn-pri')+'" data-a="seguir" data-id="'+o.id+'">'+(seg?'Seguindo ✓ (toque pra deixar de seguir)':'Seguir este '+tipoLabel(o).toLowerCase().replace(/\b(cdb|rdb|lci|lca)\b/g, x=>x.toUpperCase()))+'</button>'+
    '<button class="btn btn-claro" data-a="alerta-parecido" data-id="'+o.id+'">Criar alerta parecido</button></div>'+
    '<p class="nota">Seguindo, você recebe aviso de qualquer mudança nesta oferta.</p></div>';
}
function telaSeguindo(){
  const l=S.offers.filter(o=>S.follows.includes(o.id));
  return '<div class="pad">'+cabTab('<h2>Seguindo</h2>','<small>Te aviso quando algo mudar nessas ofertas.</small>')+
    (l.length?l.map(cardOferta).join(''):'<p class="vazio">Você ainda não segue nada. Abra uma oferta no Radar e toque em “Seguir”.</p>')+'</div>';
}
function telaAlertas(){
  const ns=S.notifs.slice().sort((a,b)=>b.quando-a.quando);
  return '<div class="pad">'+cabTab('<h2>Avisos</h2>','<small>Novas ofertas e mudanças de acordo com os seus alertas.</small>')+
    (ns.length?ns.map(n=>'<button class="aviso'+(n.read?'':' nl')+'" data-a="abrir-aviso" data-id="'+n.id+'"><span class="ponto'+(n.read?' lido':'')+'"></span><span><b>'+esc(n.titulo)+'</b><p>'+esc(n.corpo)+'</p><span class="porque-bateu" style="display:block">'+esc(n.porque)+'</span><small>'+quando(n.quando,S.clock)+' · toque pra abrir</small></span></button>').join(''):'<p class="vazio">'+(S.alerts.length?'Nenhum aviso por enquanto.':'Crie um alerta pra receber novidades que combinam com você.')+'</p>')+
    '<div class="sec-h" style="margin-top:6px"><h2 style="font-size:19px">Meus alertas</h2></div>'+
    (S.alerts.length?S.alerts.map(a=>'<div class="alerta-card"><div class="h"><b>'+esc(a.nome)+'</b><span class="status '+(a.ativo?'on':'off')+'">'+(a.ativo?'Ativo':'Pausado')+'</span></div>'+
      '<div class="crit"><span>Começa com até '+brl0(a.aporteMax)+'</span><span>Dinheiro disponível '+prazoMaxTxt(a.prazoMax)+'</span><span>'+(a.tipos.length?a.tipos.map(t=>TIPOS.find(x=>x[0]===t)[1]).join(', '):'Todos os tipos')+'</span><span>'+[a.novo?'Novidades':null,a.mudanca?'Mudanças':null].filter(Boolean).join(' e ')+'</span></div>'+
      '<div class="row"><button class="btn btn-claro btn-sm" data-a="alerta-editar" data-id="'+a.id+'">Editar</button><button class="btn btn-claro btn-sm" data-a="alerta-pausar" data-id="'+a.id+'">'+(a.ativo?'Pausar':'Retomar')+'</button></div></div>').join(''):'<p class="vazio">Sem alertas ainda.</p>')+
    '<button class="btn btn-pri" data-a="novo-alerta" data-from="alertas">+ Novo alerta</button></div>';
}
function cardMeta(m){
  const daCart=carteiraDaMeta(m), tot=(m.guardado||0)+daCart;
  const pc=Math.min(100, Math.round(tot/(m.metaValor||1)*100));
  const fimData = (()=>{ const d=brt(m.criadoEm); d.setUTCMonth(d.getUTCMonth()+m.metaMeses); return ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][d.getUTCMonth()]+'/'+d.getUTCFullYear(); })();
  const editando = S.app.atualizandoMeta===m.id;
  return '<div class="alerta-card meta-item'+(S.app.destaqueMeta===m.id?' destaque':'')+'" data-meta="'+m.id+'"'+(S.app.destaqueMeta===m.id?' style="border-color:var(--laranja-2);box-shadow:0 0 0 3px var(--laranja-bg)"':'')+'>'+
    '<div class="h"><b>'+esc(m.nome)+'</b></div>'+
    '<div><p class="progresso" style="font-size:14px"><b>'+brl0(tot)+'</b> de '+brl0(m.metaValor)+' guardados</p>'+(daCart?'<p class="nota">'+(m.guardado?brl0(m.guardado)+' anotados aqui + ':'')+brl0(daCart)+' da sua carteira, já com rendimento</p>':'')+'<div class="barra" style="background:var(--verde-3);margin-top:6px"><i style="width:'+Math.max(pc,2)+'%"></i></div>'+
    '<p class="nota" style="margin-top:6px">'+pc+'% da meta · valor guardado atualizado em '+fData(m.atualizadoEm)+'</p></div>'+
    (editando
      ? '<div class="confirma"><label for="u-'+m.id+'"><b>Quanto você já separou pra essa meta, no total'+(daCart?', fora o que está na carteira':'')+'?</b></label>'+moneyInput('u-'+m.id,'',m.guardado||0,'0').replace(' data-bind=""','')+'<p class="nota">Informe o total, não só o que entrou agora. O Radar não acessa sua conta: você atualiza quando quiser.</p>'+(S.app.erro?'<p class="erro-msg">'+esc(S.app.erro)+'</p>':'')+'<div class="row"><button class="btn btn-pri btn-sm" data-a="meta-salvar-guardado" data-id="'+m.id+'">Salvar</button><button class="btn btn-claro btn-sm" data-a="meta-cancelar">Cancelar</button></div></div>'
      : '<button class="btn btn-pri btn-sm" data-a="meta-atualizar" data-id="'+m.id+'">Atualizar valor guardado</button>')+
    '<div class="row"><button class="btn btn-claro btn-sm" data-a="ctx-meta" data-id="'+m.id+'">Ver opções</button><button class="btn btn-claro btn-sm" data-a="meta-editar" data-id="'+m.id+'">Editar meta</button></div>'+
    (S.app.excluindoMeta===m.id
      ? '<div class="confirma"><b>Excluir a meta “'+esc(m.nome)+'”?</b><p class="nota">'+(daCart?'O dinheiro anotado na carteira continua lá, só deixa de contar pra essa meta.':'Não dá pra desfazer.')+'</p><div class="row"><button class="btn btn-sm btn-perigo" data-a="meta-excluir-ok" data-id="'+m.id+'">Excluir</button><button class="btn-txt" data-a="meta-excluir-nao">Cancelar</button></div></div>'
      : '<button class="btn-txt" style="align-self:flex-start;color:#B4421C;font-size:13px" data-a="meta-excluir" data-id="'+m.id+'">Excluir meta</button>')+'</div>';
}
// ---------- Minha carteira ----------
const hojeISO = () => new Date(Date.now()-3*36e5).toISOString().slice(0,10);
const dBR = s => s ? s.split('-').reverse().join('/') : '';
const fNum = v => Number(v||0).toLocaleString('pt-BR');
const sinal = v => (v<0?'−':'+')+brl(Math.abs(v));
const chaveCart = a => a.ofertaId || (a.inst+'|'+a.nome).toLowerCase();
function novoDraftCart(){ return {escolha:'', outro:false, inst:'', nome:'', tipo:'caixinha', base:'CDI', taxa:null, vencimento:'', ir:'sim', valor:null, aplicadoEm:hojeISO()}; }
function draftDeOferta(o){
  return {escolha:o.id, outro:false, ofertaId:o.id, inst:o.inst, nome:o.nome, tipo:o.tipo, cor:o.cor, base:o.base, pct:o.pct, taxaFixa:o.taxaFixa,
    promoMeses:o.promoMeses, pctDepois:o.pctDepois, limite:o.limite, pctAcima:o.pctAcima, isentoIR:!!o.isentoIR,
    taxa: o.base==='CDI' ? o.pct : o.taxaFixa, vencimento:ehCx(o.tipo)?'':(o.vencimento||''), ir:o.isentoIR?'nao':'sim', valor:null, aplicadoEm:hojeISO(), cumpre:''};
}
function draftDeAplicacao(a){
  const o=a.ofertaId && S.offers.find(x=>x.id===a.ofertaId);
  return Object.assign({}, a, a.valor<0?{tira:true, valor:-a.valor}:{}, {escolha:o?o.id:'outro', outro:!o, taxa: a.base==='CDI' ? a.pct : a.taxaFixa, vencimento:a.vencimento||'', ir:a.isentoIR?'nao':'sim', cumpre:a.cumpreCondicao===true?'sim':a.cumpreCondicao===false?'nao':''});
}
// Cofrinho ligado a uma oferta do Radar usa a taxa de hoje; CDB e Tesouro ficam com a taxa anotada (contratada)
function taxaDaAplicacao(a){
  const o=a.ofertaId && S.offers.find(x=>x.id===a.ofertaId);
  // Se a taxa maior tem condição (ex.: R$ 1.000 por mês na conta) e a pessoa não disse que cumpre, conta com a taxa sem condição
  if(o && ehCx(o.tipo)) return Object.assign({}, a, taxaEfetiva(o, a.cumpreCondicao));
  return a;
}
const taxaAplTxt = a => a.base==='Pre' ? fNum(a.taxaFixa)+'% ao ano' : a.base==='IPCA' ? 'IPCA + '+fNum(a.taxaFixa)+'%' : a.base==='Selic' ? 'Selic'+(a.taxaFixa?' + '+fNum(a.taxaFixa)+'%':'') : fNum(a.pct)+'% do CDI';
// Bancos cujo app mostra o saldo do cofrinho já líquido (sem IOF e IR). Aí a carteira mostra igual, pra bater com o app.
// Padrão (pedido do Marcus em 06/12): cofrinho mostra saldo líquido; os bancos abaixo mostram o bruto em destaque.
const BANCOS_BRUTO = ['nubank'];
// Bancos cujo saldo no app já desconta IOF e IR (PicPay: R$ 50 de 03/12 mostrou R$ 50,01 em 08/12, igual à conta com IOF)
const SALDO_COM_IOF = ['picpay'];
// Cofrinho sem IR nem IOF até a data (99Pay: "até 31/12/2026, o lucro não tem desconto de IR nem de IOF")
const ISENTO_ATE = { '99pay': '2026-12-31' };
const instKey = a => String(a.inst||'').trim().toLowerCase();
const mostraLiquido = (a, of) => ehCx(a.tipo || (of && of.tipo)) && !BANCOS_BRUTO.includes(instKey(a));
function calcCarteira(){
  const ref={cdi:CDI, selic:SELIC||CDI, ipca:IPCA||0}, hoje=hojeISO(), usado={}, grupos=new Map();
  S.carteira.slice().sort((a,b)=>a.aplicadoEm<b.aplicadoEm?-1:a.aplicadoEm>b.aplicadoEm?1:0).forEach(a=>{
    let p=taxaDaAplicacao(a); const k=chaveCart(a);
    // o teto (ex.: 115% até R$ 5 mil) vale pra soma do que está naquele cofrinho, por ordem de depósito
    if(p.limite!=null && p.limite>0){ const resto=Math.max(0, p.limite-(usado[k]||0)); usado[k]=(usado[k]||0)+(a.saldoCorrigido ?? a.valor); p=Object.assign({},p,{limite:resto}); }
    const e=estimar(p, ref, hoje);
    const of=a.ofertaId && S.offers.find(x=>x.id===a.ofertaId);
    if(!grupos.has(k)) grupos.set(k, {k, inst:a.inst, nome:a.nome, cor:a.cor, p:taxaDaAplicacao(a), pctCheio:of?of.pct:null, condicoes:of?String(of.condicoes||'').split(/\.\s/)[0]:'', itens:[], valor:0, saldo:0, rendeu:0, porDia:0, liquido:0, iof:0, acima:0, corrigidoEm:null});
    if(ISENTO_ATE[instKey(a)] && hoje<=ISENTO_ATE[instKey(a)]){ e.iof=0; e.ir=0; e.liquido=e.saldo; e.rendeuLiquido=e.rendeu; }
    if(mostraLiquido(a, of) && SALDO_COM_IOF.includes(instKey(a))){
      // Saldo do banco = líquido de IOF e IR desde o depósito; a correção manual vira um ajuste fixo sobre essa conta
      const p0=Object.assign({}, p, {saldoCorrigido:null, corrigidoEm:null}), liq=d=>estimar(p0, ref, d).liquido;
      const ajuste = a.saldoCorrigido!=null && a.corrigidoEm ? a.saldoCorrigido - liq(a.corrigidoEm) : 0;
      const datas=[...new Set(estimar(p0, ref, hoje).extrato.map(x=>x.data))].filter(d=>!a.corrigidoEm || d>a.corrigidoEm);
      let ant = a.corrigidoEm ? liq(a.corrigidoEm) : a.valor;
      e.extrato = datas.map(d=>{ const l=liq(d), v=l-ant; ant=l; return {data:d, v}; });
      e.saldo = liq(hoje) + ajuste; e.rendeu = e.saldo - a.valor; e.liq=true; e.semTeto=true;
    } else if(mostraLiquido(a, of)){
      // O app do banco mostra o rendimento já sem IR (o IOF só sai se tirar). Conferido no MP em 08/12: R$ 100,08 → R$ 100,13.
      // Se a pessoa corrigiu o saldo com o valor do app (já líquido), o IR só vale sobre o que rendeu depois da correção.
      const isento=a.isentoIR || (ISENTO_ATE[instKey(a)] && hoje<=ISENTO_ATE[instKey(a)]), aliq=isento?0:aliqIR(e.diasCorridos), base=a.saldoCorrigido!=null?a.saldoCorrigido:a.valor;
      const imp=aliq*Math.max(0, e.saldo-base), f=1-aliq; e.extrato=(e.extrato||[]).map(x=>({data:x.data, v:x.v*f})); e.saldo-=imp; e.rendeu-=imp; e.liq=true; }
    const g=grupos.get(k); g.liq=!!e.liq; g.itens.push({a, e}); g.valor+=a.valor; g.saldo+=e.saldo; g.rendeu+=e.rendeu; g.porDia+=e.porDia; g.liquido+=e.liquido; g.iof+=e.iof; g.acima+=e.acimaDoLimite; if(a.corrigidoEm && (!g.corrigidoEm || a.corrigidoEm>g.corrigidoEm)) g.corrigidoEm=a.corrigidoEm;
  });
  // Saldo líquido: o banco credita o rendimento de cada dia arredondado PRA CIMA no centavo (MP: R$ 0,045 vira R$ 0,05; R$ 0,0226 vira R$ 0,03)
  grupos.forEach(g=>{ if(!g.liq || g.itens.some(({e})=>e.semTeto)) return;
    const dias=new Map(); g.itens.forEach(({e})=>(e.extrato||[]).forEach(x=>dias.set(x.data,(dias.get(x.data)||0)+x.v)));
    dias.forEach((v,k)=>dias.set(k, v>0 ? Math.ceil(v*100-1e-6)/100 : Math.round(v*100)/100));
    const base=g.itens.reduce((t,{a})=>t+(a.saldoCorrigido!=null?a.saldoCorrigido:a.valor),0);
    g.dias=dias; g.saldo=base+[...dias.values()].reduce((t,v)=>t+v,0); g.rendeu=g.saldo-g.valor; });
  const gs=[...grupos.values()].sort((x,y)=>y.saldo-x.saldo);
  const tot=gs.reduce((t,g)=>({valor:t.valor+g.valor, saldo:t.saldo+g.saldo, rendeu:t.rendeu+g.rendeu, porDia:t.porDia+g.porDia, liquido:t.liquido+g.liquido, iof:t.iof+g.iof}), {valor:0,saldo:0,rendeu:0,porDia:0,liquido:0,iof:0});
  return {gs, tot};
}
// Extrato: rendimento de cada dia (na data em que o banco mostra) + depósitos
function extratoGrupo(g){
  const dias=g.dias || new Map();
  if(!g.dias) g.itens.forEach(({e})=>(e.extrato||[]).forEach(x=>dias.set(x.data,(dias.get(x.data)||0)+x.v)));
  const linhas=[...dias.entries()].map(([data,v])=>({data,v,tipo:'r'})).concat(g.itens.map(({a})=>({data:a.aplicadoEm, v:a.valor, tipo:'d'})))
    // Saldo corrigido: o que rendeu antes da correção entra numa linha só (o Radar não sabe dia a dia)
    .concat([...g.itens.filter(({a})=>a.saldoCorrigido!=null && a.corrigidoEm).reduce((m,{a})=>m.set(a.corrigidoEm,(m.get(a.corrigidoEm)||0)+a.saldoCorrigido-a.valor),new Map()).entries()].map(([data,v])=>({data, v, tipo:'c'})));
  linhas.sort((x,y)=>x.data<y.data?1:x.data>y.data?-1:(x.tipo==='d'?1:-1));
  const sem=['dom','seg','ter','qua','qui','sex','sáb'];
  const dl=iso=>sem[new Date(iso+'T12:00:00Z').getUTCDay()]+', '+iso.slice(8,10)+'/'+iso.slice(5,7);
  return '<div class="extrato"><div class="row" style="justify-content:space-between"><b style="font-size:14px">Extrato estimado</b><button class="btn-txt" data-a="cart-extrato" data-id="">Fechar</button></div>'+
    linhas.slice(0,120).map(l=>'<div class="ext-linha'+(l.tipo==='d'?' dep':'')+'"><span>'+dl(l.data)+(l.tipo==='d'?(l.v<0?' · você tirou':' · você colocou'):l.tipo==='c'?' · rendeu até aqui (saldo que você corrigiu)':'')+'</span><b>'+(l.tipo==='d'?(l.v<0?'−'+brl(-l.v):brl(l.v)):(l.v<0?'':'+')+brl(l.v))+'</b></div>').join('')+
    '<p class="nota">'+(g.liq?'Valores líquidos, já sem IR, como o app do banco mostra.':'Valores brutos, antes de IOF e IR.')+' Sábado, domingo e feriado não rendem'+(g.p.rendeFds?', exceto aqui, que rende todo dia':'')+'.</p></div>';
}
function cardGrupoCart(g){
  const p=g.p, venceu=g.itens.every(x=>x.e.venceu);
  const varias=g.itens.length>1;
  return '<div class="alerta-card cart-item">'+
    '<div class="cart-abre" role="button" tabindex="0" data-a="cart-extrato" data-id="'+(S.app.cartExtrato===g.k?'':esc(g.k))+'" aria-expanded="'+(S.app.cartExtrato===g.k)+'" style="display:flex;flex-direction:column;gap:12px;cursor:pointer">'+
    '<div class="of-top">'+logo(g.inst, g.cor)+'<div class="nm"><small>'+esc(g.inst)+' · '+esc(taxaAplTxt(p))+(p.limite?' até '+brl0(p.limite):'')+'</small><b>'+esc(g.nome)+'</b></div><span class="cart-seta" aria-hidden="true">'+(S.app.cartExtrato===g.k?'⌃':'⌄')+'</span></div>'+
    '<div class="cart-nums" style="grid-template-columns:repeat(2,1fr)"><div><small>Saldo '+(g.liq?'líquido':'bruto')+'</small><b>'+brl(g.saldo)+'</b></div><div><small>Rendeu '+(g.liq?'líquido':'bruto')+'</small><b class="'+(g.rendeu<0?'':'pos')+'">'+sinal(g.rendeu)+'</b></div></div></div>'+
    (!g.liq && g.liquido>0 && g.liquido<g.saldo-0.004?'<p class="nota" style="margin-top:-4px">Líquido hoje, sem IOF e IR: <b style="font-size:inherit">'+brl(g.liquido)+'</b></p>':'')+
    (g.corrigidoEm?'<p class="nota">Saldo corrigido por você em '+dBR(g.corrigidoEm)+'. Daqui pra frente o Radar soma o rendimento a partir dele.</p>':'')+
    (p.semCondicao?'<p class="cart-dica">Contei '+fNum(p.pct)+'% do CDI, que é o que essa conta paga sem condição. Pros '+fNum(g.pctCheio)+'% é preciso: '+esc(g.condicoes)+'. Se você cumpre, toque em Editar e marque "Sim".</p>':'')+
    (venceu?'<p class="nota">Venceu: o dinheiro já deve ter voltado pra sua conta no banco. Se for o caso, tire daqui e anote onde ele foi parar.</p>':'')+
    (g.acima>=100?'<p class="cart-dica">Aqui os '+fNum(p.pct)+'% valem até '+brl0(p.limite)+'. Os '+brl0(g.acima)+' de cima rendem '+fNum(p.pctAcima??100)+'% do CDI. Dá pra levar esse resto pra outro lugar que pague mais.</p>':'')+
    (S.app.cartCorrigir===g.k
      ? '<div class="confirma"><label for="c-corr"><b>Quanto aparece hoje no app do banco?</b></label>'+moneyInput('c-corr','app.cartCorrigirValor',S.app.cartCorrigirValor,'0')+'<p class="nota">Coloque o saldo desse lugar no banco. O Radar ajusta e continua a conta a partir dele.</p>'+(S.app.erro?'<p class="erro-msg">'+esc(S.app.erro)+'</p>':'')+'<div class="row"><button class="btn btn-pri btn-sm" data-a="cart-corr-salvar">Salvar</button><button class="btn btn-claro btn-sm" data-a="cart-corr-cancelar">Cancelar</button></div></div>'
      : '<button class="btn-txt" style="align-self:flex-start" data-a="cart-corrigir" data-id="'+esc(g.k)+'">O banco mostra outro valor? Corrigir</button>')+
    (S.app.cartExtrato!==g.k ? '' : '<div class="cart-lista">')+(S.app.cartExtrato!==g.k ? '' : g.itens.map(({a,e})=>'<div class="cart-linha"><span>'+(a.valor<0?'Tirou '+brl(-a.valor):brl(a.valor))+' em '+dBR(a.aplicadoEm)+(a.vencimento?' · vence '+dBR(a.vencimento):'')+(a.metaId&&S.metas.find(x=>x.id===a.metaId)?' · pra '+esc(S.metas.find(x=>x.id===a.metaId).nome):'')+'</span><button class="btn-txt" data-a="cart-editar" data-id="'+a.id+'">Editar</button></div>').join('')+'</div>')+
    '<div class="row" style="gap:18px"><button class="btn-txt" data-a="cart-mais" data-id="'+g.itens[0].a.id+'">+ Coloquei mais aqui</button><button class="btn-txt" data-a="cart-tirar" data-id="'+g.itens[0].a.id+'">− Tirei uma parte</button></div>'+
    (S.app.cartExtrato===g.k ? extratoGrupo(g) : '')+
    (varias?'':'')+'</div>';
}
function formCart(){
  const d=S.app.cartDraft, o=d.ofertaId && S.offers.find(x=>x.id===d.ofertaId);
  if(d.tira) return '<div class="alerta-card cart-form"><h3 style="font-size:17px">'+(d.id?'Editar retirada':'Anotar uma retirada')+'</h3><p class="nota">'+esc((d.inst?d.inst+' · ':'')+d.nome)+'</p>'+
    '<div class="campo"><label for="c-valor">Quanto você tirou?</label>'+moneyInput('c-valor','app.cartDraft.valor',d.valor,'0')+'</div>'+
    '<div class="campo"><label for="c-data">Quando?</label><input class="txt" id="c-data" type="date" max="'+hojeISO()+'" data-bind="app.cartDraft.aplicadoEm" value="'+esc(d.aplicadoEm||'')+'"></div>'+
    (S.app.erro?'<p class="erro-msg">'+esc(S.app.erro)+'</p>':'')+
    '<div class="row"><button class="btn btn-pri btn-sm" data-a="cart-salvar">Salvar</button><button class="btn btn-claro btn-sm" data-a="cart-cancelar">Cancelar</button></div>'+
    (d.id?'<button class="btn-txt" style="align-self:flex-start;color:#B4421C" data-a="cart-excluir">Apagar essa retirada</button>':'')+'</div>';
  const ofs=S.offers.slice().sort((a,b)=>(a.inst+a.nome).localeCompare(b.inst+b.nome,'pt-BR'));
  const sel=(id,path,val,opts)=>'<select class="txt" id="'+id+'" data-bind="'+path+'">'+opts.map(([v,l])=>'<option value="'+v+'"'+(String(val)===v?' selected':'')+'>'+l+'</option>').join('')+'</select>';
  const campo=(id,lbl,html,ajuda)=>'<div class="campo"><label for="'+id+'">'+lbl+'</label>'+html+(ajuda?'<p class="nota">'+ajuda+'</p>':'')+'</div>';
  const pedeTaxa = d.outro || (o && !ehCx(o.tipo));
  return '<div class="alerta-card cart-form"><h3 style="font-size:17px">'+(d.id?'Editar aplicação':'Anotar uma aplicação')+'</h3>'+
    campo('c-of','Onde você colocou?','<select class="txt" id="c-of" data-a-change="cart-oferta"><option value="">Escolha</option>'+ofs.map(x=>'<option value="'+x.id+'"'+(d.escolha===x.id?' selected':'')+'>'+esc(x.inst+' · '+x.nome)+'</option>').join('')+'<option value="outro"'+(d.outro?' selected':'')+'>Outro lugar (não está no Radar)</option></select>')+
    (d.outro ? campo('c-inst','Banco','<input class="txt" id="c-inst" data-bind="app.cartDraft.inst" value="'+esc(d.inst||'')+'" placeholder="Ex.: Banco Inter">')+
      campo('c-nome','Nome','<input class="txt" id="c-nome" data-bind="app.cartDraft.nome" value="'+esc(d.nome||'')+'" placeholder="Ex.: CDB 2 anos">')+
      campo('c-tipo','Tipo',sel('c-tipo','app.cartDraft.tipo',d.tipo,TIPOS.map(([v,l])=>[v,l.replace(/s e /,' / ').replace(/s$/,'')])))+
      campo('c-base','Como rende',sel('c-base','app.cartDraft.base',d.base,[['CDI','% do CDI'],['Pre','Prefixado (% ao ano)'],['IPCA','IPCA + taxa'],['Selic','Selic + taxa']])) : '')+
    (o && ehCx(o.tipo) && temCondicao(o) ? campo('c-cumpre','Os '+fNum(o.pct)+'% do CDI têm uma condição: '+esc(String(o.condicoes||'').split(/\.\s/)[0])+'. Você cumpre?',sel('c-cumpre','app.cartDraft.cumpre',d.cumpre||'',[['','Não sei'],['sim','Sim'],['nao','Não']]),'Se não cumprir (ou não souber), o Radar conta com '+fNum(o.pctDepois)+'% do CDI, que é o que rende sem a condição.') : '')+
    (o && ehCx(o.tipo) ? '<p class="nota">Rende '+esc(taxaAplTxt(o))+(o.limite?' até '+brl0(o.limite)+' (o que passar rende '+fNum(o.pctAcima??100)+'%)':'')+'. Se a taxa mudar no Radar, a carteira acompanha.</p>' : '')+
    (pedeTaxa ? campo('c-taxa','Taxa que você contratou','<input class="txt" id="c-taxa" inputmode="decimal" data-bind="app.cartDraft.taxa" data-num="1" value="'+(d.taxa!=null?String(d.taxa).replace('.',','):'')+'" placeholder="Ex.: 102">','Só o número: 102 se for 102% do CDI, 14 se for 14% ao ano, 7,5 se for IPCA + 7,5%.')+
      campo('c-venc','Vencimento <span style="font-weight:500;color:var(--tinta-2)">(se tiver)</span>','<input class="txt" id="c-venc" type="date" data-bind="app.cartDraft.vencimento" value="'+esc(d.vencimento||'')+'">') : '')+
    (d.outro ? campo('c-ir','Paga IR?',sel('c-ir','app.cartDraft.ir',d.ir,[['sim','Sim'],['nao','Não (LCI, LCA)']])) : '')+
    campo('c-valor','Quanto você colocou?',moneyInput('c-valor','app.cartDraft.valor',d.valor,'0'))+
    campo('c-data','Quando?','<input class="txt" id="c-data" type="date" max="'+hojeISO()+'" data-bind="app.cartDraft.aplicadoEm" value="'+esc(d.aplicadoEm||'')+'">','Se você colocou dinheiro em dias diferentes, anote cada depósito separado. A conta fica mais certinha.')+
    (S.metas.length ? campo('c-meta','É pra alguma meta? <span style="font-weight:500;color:var(--tinta-2)">(opcional)</span>',sel('c-meta','app.cartDraft.metaId',d.metaId||'',[['','Não']].concat(S.metas.map(m=>[m.id,esc(m.nome)]))),'Se escolher uma meta, esse valor passa a contar no quanto você já guardou pra ela.') : '')+
    (S.app.erro?'<p class="erro-msg">'+esc(S.app.erro)+'</p>':'')+
    '<div class="row"><button class="btn btn-pri btn-sm" data-a="cart-salvar">Salvar</button><button class="btn btn-claro btn-sm" data-a="cart-cancelar">Cancelar</button></div>'+
    (d.id?'<button class="btn-txt" style="align-self:flex-start;color:#B4421C" data-a="cart-excluir">Tirei esse dinheiro (apagar da carteira)</button>':'')+'</div>';
}
function salvarCart(){
  const d=S.app.cartDraft, o=d.ofertaId && S.offers.find(x=>x.id===d.ofertaId);
  if(!d.escolha) return void (S.app.erro='Escolha onde você colocou o dinheiro.');
  if(d.outro && !(d.inst||'').trim()) return void (S.app.erro='Coloque o nome do banco.');
  if(d.outro && !(d.nome||'').trim()) return void (S.app.erro='Dê um nome pra aplicação, tipo "CDB 2 anos".');
  const pedeTaxa = d.outro || (o && !ehCx(o.tipo));
  if(pedeTaxa && !(d.taxa>=0) && d.base!=='Selic') return void (S.app.erro='Coloque a taxa, só o número.');
  if(!(d.valor>0)) return void (S.app.erro=d.tira?'Coloque quanto você tirou.':'Coloque quanto você colocou.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d.aplicadoEm||'') || d.aplicadoEm>hojeISO()) return void (S.app.erro=d.tira?'Coloque a data em que você tirou (hoje ou antes).':'Coloque a data em que você colocou o dinheiro (hoje ou antes).');
  const a={id:d.id||crypto.randomUUID(), ofertaId:o?o.id:null, inst:(d.inst||'').trim(), nome:(d.nome||'').trim(), tipo:d.tipo, cor:d.cor||null,
    base:d.base, pct:d.pct, taxaFixa:d.taxaFixa, promoMeses:d.promoMeses||null, pctDepois:d.pctDepois, limite:d.limite, pctAcima:d.pctAcima,
    isentoIR:d.outro ? d.ir==='nao' : !!d.isentoIR, vencimento:d.vencimento||(o&&o.prazoMeses?somaMeses(d.aplicadoEm,o.prazoMeses):o&&o.prazoDias?new Date(Date.parse(d.aplicadoEm+'T12:00:00Z')+o.prazoDias*864e5).toISOString().slice(0,10):null), valor:(d.tira?-1:1)*Math.round(d.valor*100)/100, aplicadoEm:d.aplicadoEm,
    cumpreCondicao: o && temCondicao(o) ? (d.cumpre==='sim' ? true : d.cumpre==='nao' ? false : null) : null, metaId: S.metas.some(x=>x.id===d.metaId) ? d.metaId : null};
  // correção manual continua valendo só se o valor e a data do depósito não mudaram
  const antes=d.id && S.carteira.find(x=>x.id===d.id);
  if(antes && antes.saldoCorrigido!=null && antes.valor===a.valor && antes.aplicadoEm===a.aplicadoEm){ a.saldoCorrigido=antes.saldoCorrigido; a.corrigidoEm=antes.corrigidoEm; }
  if(d.tira){ const g=calcCarteira().gs.find(x=>x.k===chaveCart(a)), jaTinha=antes&&antes.valor<0?-antes.valor:0;
    if(g && d.valor>g.saldo+jaTinha+0.005) return void (S.app.erro='Aqui tem '+brl(g.saldo+jaTinha)+'. Se tirou tudo, toque no cofrinho, depois em Editar no depósito, e apague.'); }
  if(pedeTaxa && !d.tira){ const t=d.taxa||0; if(a.base==='CDI'){ a.pct=t; a.taxaFixa=null; } else { a.taxaFixa=t; a.pct=100; } }
  if(d.outro){ a.promoMeses=null; a.pctDepois=null; a.limite=null; a.pctAcima=null; }
  const i=S.carteira.findIndex(x=>x.id===a.id); if(i>=0) S.carteira[i]=a; else S.carteira.push(a);
  db.salvarAplicacao(a); S.app.cartDraft=null; toast('Anotado na sua carteira.');
}
// Corrige o saldo de um lugar (grupo) pelo que aparece no banco. Se houver vários depósitos, divide na proporção de cada um.
function corrigirSaldo(){
  const v=S.app.cartCorrigirValor, g=calcCarteira().gs.find(x=>x.k===S.app.cartCorrigir);
  if(!g) { S.app.cartCorrigir=null; return; }
  if(!(v>0)) return void (S.app.erro='Coloque o valor que aparece no banco.');
  const hoje=hojeISO(); let resto=Math.round(v*100);
  // divide em centavos e joga a sobra do arredondamento no último, pra soma bater exatamente com o banco
  g.itens.forEach(({a,e},i)=>{
    const parte = g.saldo>0 ? e.saldo/g.saldo : 1/g.itens.length;
    const ap=S.carteira.find(x=>x.id===a.id); if(!ap) return;
    const c = i===g.itens.length-1 ? resto : Math.round(v*parte*100); resto-=c;
    ap.saldoCorrigido=c/100; ap.corrigidoEm=hoje; db.salvarAplicacao(ap);
  });
  S.app.cartCorrigir=null; S.app.cartCorrigirValor=null; S.app.erro=''; toast('Pronto, corrigi o saldo.');
}
function telaCarteira(){
  const topo=cabTab('<h2>Minha carteira</h2>','<small>Anote quanto você colocou em cada lugar. O Radar estima quanto está rendendo.</small>');
  if(!S.conta) return '<div class="pad">'+topo+'<p class="vazio">Guarde aqui quanto você colocou em cada cofrinho, CDB ou Tesouro, e veja quanto está rendendo todo dia.<br><br>Dica: muitos cofrinhos só pagam a taxa maior até R$ 5 mil. Dividir entre vários ajuda a render mais.</p><button class="btn btn-pri" data-a="cart-nova">Criar conta pra montar minha carteira</button></div>';
  if(S.app.cartDraft) return '<div class="pad">'+topo+formCart()+'</div>';
  if(!S.carteira.length) return '<div class="pad">'+topo+'<p class="vazio">Sua carteira está vazia. Anote quanto você colocou em cada cofrinho, CDB ou Tesouro, e o Radar calcula quanto está rendendo todo dia.<br><br>Dica: muitos cofrinhos só pagam a taxa maior até R$ 5 mil. Dividir entre vários ajuda a render mais.</p><button class="btn btn-pri" data-a="cart-nova">+ Anotar uma aplicação</button></div>';
  const {gs, tot}=calcCarteira();
  return '<div class="pad">'+topo+
    '<div class="cart-resumo"><small>Na carteira hoje</small><b class="tot">'+brl(tot.saldo)+'</b>'+
      '<div class="cart-res-linha"><span>Você colocou</span><b>'+brl(tot.valor)+'</b></div>'+
      '<div class="cart-res-linha"><span>Rendeu até agora</span><b class="pos">'+sinal(tot.rendeu)+'</b></div>'+
      '<p class="nota-clara">Isso é uma simulação e pode haver divergências de valor. O que vale de verdade é o valor que está no app do banco.</p></div>'+
    gs.map(cardGrupoCart).join('')+
    '<button class="btn btn-pri" data-a="cart-nova">+ Anotar uma aplicação</button></div>';
}
function telaVoce(){
  const r=RENDAS.find(o=>o.id===S.profile.renda);
  const nm=primeiroNome();
  return '<div class="pad">'+cabTab('<h2>Você'+(nm?', '+esc(nm):'')+'</h2>','<small>Suas metas e sua conta.</small>')+
    '<div class="sec-h"><h2 style="font-size:19px">Minhas metas</h2></div>'+
    (S.metas.length ? S.metas.map(cardMeta).join('') : '<p class="vazio">Nenhuma meta ainda. Dá pra explorar o Radar livre ou criar uma meta quando quiser.</p>')+
    '<button class="btn btn-claro" data-a="ob-start">+ Nova meta</button>'+
    '<div class="sec-h" style="margin-top:6px"><h2 style="font-size:19px">Sua conta</h2></div>'+
    (S.conta
      ? '<div class="resumo-item"><div><small>Conta</small><b>'+esc(S.conta.nome)+'</b><small style="font-weight:500">'+esc(S.conta.email)+'</small></div><button class="btn-txt" data-a="conta-sair">Sair</button></div>'
      : '<div class="resumo-item"><div><small>Conta</small><b>Você está sem conta</b></div><button class="btn-txt" data-a="conta-abrir">Criar conta</button></div>')+
    '<button class="btn-txt" style="align-self:flex-start" data-a="tour-de-novo">Ver o tutorial de novo</button></div>';
}
function telaMain(){
  const t=S.app.tab;
  return t==='seguindo'?telaSeguindo():t==='alertas'?telaAlertas():t==='voce'?telaVoce():t==='carteira'?telaCarteira():telaRadar();
}
function navBar(){
  const unread=S.notifs.filter(n=>!n.read).length, t=S.app.tab;
  const b=(id,l,ic,badge)=>'<button data-a="tab" data-v="'+id+'" aria-current="'+(t===id&&S.app.screen==='main'?'page':'false')+'">'+ic+l+(badge?'<span class="badge">'+badge+'</span>':'')+'</button>';
  return '<nav class="nav">'+b('radar','Explorar',IC.radar)+b('carteira','Carteira',IC.carteira)+b('seguindo','Seguindo',IC.seguindo,S.follows.length||0)+b('alertas','Alertas',IC.sino,unread)+b('voce','Você',IC.voce)+'</nav>';
}
function renderApp(){
  const sc=S.app.screen;
  let corpo, escuro=false, nav=false;
  if(sc==='splash'){ corpo=telaSplash(); escuro=true; }
  else if(sc==='intro'){ corpo=telaIntro(); escuro=true; }
  else if(sc==='ob'){ corpo=telaOnboarding(); }
  else if(sc==='resumo'){ corpo=telaResumo(); }
  else if(sc==='dia'){ corpo=telaDia(); }
  else if(sc==='conta'){ corpo=telaConta(); }
  else if(sc==='alerta'){ corpo=telaAlertaEdit(); }
  else if(sc==='oferta'){ corpo=telaOferta(); escuro=true; nav=true; }
  else { corpo=telaMain(); nav=true; }
  let banner='';
  const n = S.app.banner && S.notifs.find(x=>x.id===S.app.banner);
  if(n) banner='<button class="banner" data-a="abrir-aviso" data-id="'+n.id+'">'+icone(36)+'<span style="min-width:0"><small>RADAR · agora</small><b>'+esc(n.titulo)+'</b><span class="t">'+esc(n.porque)+'</span></span></button>';
  document.documentElement.dataset.tela = escuro ? 'escura' : sc==='dia' ? 'lilas' : 'clara';
  return banner+'<div class="pbody" id="pbody">'+corpo+'</div>'+(nav?navBar():'');
}

// ---------- Render geral ----------
function render(){
  S.clock = Date.now();
  const pb=document.getElementById('pbody'); const scrollApp = pb ? pb.scrollTop : 0; const telaAntes = render._tela;
  let html;
  try { html = renderApp(); }
  catch(err){
    // Rede de segurança: se algo salvo no aparelho quebrar a tela, recomeça do zero em vez de ficar branco
    console.error(err);
    if(render._recomecou) throw err;
    render._recomecou = true;
    const {offers, conta, metas, alerts, follows, notifs, refData} = S;
    S = Object.assign(estadoInicial(), {offers, conta, metas, alerts, follows, notifs, refData});
    S.app.screen = 'main'; S.profile.explorando = true;
    html = renderApp();
  }
  document.getElementById('screen').innerHTML = html;
  const tela = S.app.screen+'|'+S.app.tab+'|'+S.app.offerId+'|'+S.app.step;
  const pb2=document.getElementById('pbody'); if(pb2 && tela===telaAntes) pb2.scrollTop=scrollApp;
  if(S.app.rolarSim){ S.app.rolarSim=false; const si=document.getElementById('s-ini'); if(si){ const bl=si.closest('.bloco'); if(pb2&&bl) pb2.scrollTop=Math.max(0,bl.offsetTop-80); try{ si.focus({preventScroll:true}); }catch(e){} } }
  render._tela = tela;
  desenharTour();
  salvar();
}
render._tela='';

// ---------- Tutorial da primeira vez ----------
const TOUR = [
  ['.grp', 'Prazo da comparação', 'Escolha por quanto tempo quer comparar. Os rendimentos de todos os cards mudam junto.'],
  ['.exp-sim', 'Seus valores', 'Aqui você coloca quanto tem pra começar e quanto guarda por mês. A simulação usa esses números.'],
  ['.exp-tabs', 'Escolha a categoria', 'As opções ficam separadas em abas: Cofrinhos, CDBs e outros (como Tesouro Direto, LCI e LCA) e Contas que rendem. Toque numa aba pra ver só aquela categoria.'],
  ['.btn-filtro', 'Filtrar', 'Filtre por tipo, banco, liquidez diária e proteção do FGC.'],
  ['.oferta', 'Cada card é uma opção', 'Mostra quanto rende no prazo escolhido. Toque pra ver os detalhes, seguir ou anotar na sua carteira.'],
  ['[data-a=tab][data-v=carteira]', 'Carteira', 'Anote onde você colocou dinheiro e acompanhe quanto rendeu, dia a dia.'],
  ['[data-a=tab][data-v=seguindo]', 'Seguindo', 'As ofertas que você segue ficam aqui. Se alguma mudar, você fica sabendo.'],
  ['[data-a=tab][data-v=alertas]', 'Alertas', 'Crie alertas pra saber quando aparecer uma opção que combina com você.'],
  ['[data-a=tab][data-v=voce]', 'Você', 'Suas metas, como uma viagem ou um celular novo, e os dados da sua conta.'],
];
function desenharTour(){
  let el=document.getElementById('tour');
  const ativo = !globalThis.__semTour && !S.app.tourVisto && S.app.screen==='main' && S.app.tab==='radar' && !S.app.banner;
  if(!ativo){ if(el) el.remove(); return; }
  if(!el){ el=document.createElement('div'); el.id='tour'; document.body.appendChild(el); }
  let i=S.app.tourPasso||0, alvo=null;
  while(i<TOUR.length && !(alvo=document.querySelector('#screen '+TOUR[i][0]))) i++;
  if(!alvo){ S.app.tourVisto=true; el.remove(); return; }
  S.app.tourPasso=i;
  const pb=document.getElementById('pbody');
  if(pb && pb.contains(alvo)){ const r0=alvo.getBoundingClientRect(), rp=pb.getBoundingClientRect(); if(r0.top<rp.top+60 || r0.bottom>rp.bottom-200) pb.scrollTop += r0.top-rp.top-90; }
  const r=alvo.getBoundingClientRect(), pad=6, vh=window.innerHeight, vw=window.innerWidth;
  const embaixo = r.top < vh/2;
  const [, tit, txt]=TOUR[i], ult=i===TOUR.length-1;
  const bw=Math.min(320, vw-32), bl=Math.max(16, Math.min(vw-bw-16, r.left+r.width/2-bw/2));
  el.innerHTML='<div class="tour-luz" style="top:'+(r.top-pad)+'px;left:'+(r.left-pad)+'px;width:'+(r.width+pad*2)+'px;height:'+(r.height+pad*2)+'px"></div>'+
    '<div class="tour-bolha" role="dialog" aria-label="'+esc(tit)+'" style="left:'+bl+'px;width:'+bw+'px;'+(embaixo?'top:'+(r.bottom+pad+12)+'px':'bottom:'+(vh-r.top+pad+12)+'px')+'">'+
    '<small>'+(i+1)+' de '+TOUR.length+'</small><b>'+esc(tit)+'</b><p>'+esc(txt)+'</p>'+
    '<div class="row" style="justify-content:space-between"><button class="btn-txt" data-a="tour-pular">'+(ult?'':'Pular')+'</button><button class="btn btn-pri btn-sm" data-a="tour-prox">'+(ult?'Começar':'Próximo')+'</button></div></div>';
}
window.addEventListener('resize', ()=>{ if(document.getElementById('tour')) desenharTour(); });

let toastTimer;
function toast(msg, botao){
  const el=document.getElementById('toast');
  el.innerHTML='<div class="toast" role="status"><span>'+esc(msg)+'</span>'+''+'</div>';
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>{ el.innerHTML=''; }, 6000);
}
let bannerTimer;
function mostrarBanner(id){ S.app.banner=id; clearTimeout(bannerTimer); bannerTimer=setTimeout(()=>{ S.app.banner=null; render(); }, 7000); }

// ---------- Eventos ----------
function setPath(path, val){ const ks=path.split('.'); let o=S; for(let i=0;i<ks.length-1;i++) o=o[ks[i]]; o[ks[ks.length-1]]=val; }
document.addEventListener('input', e=>{
  const el=e.target.closest('[data-bind]'); if(!el) return;
  setPath(el.dataset.bind, el.dataset.num ? num(el.value) : el.value); salvar();
});
document.addEventListener('change', e=>{
  if(e.target.matches('[data-a-change="ordem"]')){ S.app.ordem=e.target.value; render(); return; }
  if(e.target.matches('[data-a-change="prazo-outro"]')){ const m=parseInt(e.target.value,10); if(m>=1 && m<=120){ S.app.prazo=m; render(); } else if(e.target.value) toast('Escolha entre 1 e 120 meses.'); return; }
  if(e.target.matches('[data-a-change="finst"]')){ S.app.fInst=e.target.value; render(); return; }
  if(e.target.matches('[data-a-change="ftipo"]')){ S.app.fTipo=e.target.value; render(); return; }
  if(e.target.matches('[data-a-change="cart-oferta"]')){ const v=e.target.value, d=S.app.cartDraft; const base={valor:d.valor, aplicadoEm:d.aplicadoEm};
    const o=S.offers.find(x=>x.id===v); S.app.cartDraft=Object.assign(o?draftDeOferta(o):Object.assign(novoDraftCart(), {outro:v==='outro', escolha:v}), base); render(); return; }
});
function abrirOferta(id, de){ S.app.voltarPara = de || {screen:'main', tab:S.app.tab}; S.app.offerId=id; S.app.screen='oferta'; }
function obValidar(){
  const p=S.profile, st=S.app.step;
  if(st===0 && !p.objetivo) return 'Escolhe uma opção. Se ainda não sabe, toque em “Ainda não tenho uma meta”.';
  if(st===0 && p.objetivo!=='semmeta' && !(p.metaValor>0)) return 'Coloca o valor que você quer alcançar, mesmo que seja um chute.';
  if(st===1 && !p.metaMeses) return 'Escolhe um prazo. Dá pra mudar depois.';
  if(st===1 && p.metaMeses){ p.metaMeses=Math.max(1,Math.round(p.metaMeses)); }
  if(st===2 && p.guardaMes==null) return 'Coloca um valor mensal, mesmo que seja R$ 0.';
  if(st===3 && !p.precisa) return 'Escolhe uma das opções.';
  return null;
}
function obAvancar(){
  const semMeta = S.profile.objetivo==='semmeta';
  if(S.app.step===0 && !semMeta && !S.profile.metaMeses){ S.app.step=1; return; }
  if(S.app.editRetorno){ S.app.editRetorno=false; S.profile.done=true; S.app.screen='main'; S.app.tab='voce'; if(S.conta) db.salvarPerfil({renda_faixa:S.profile.renda||null}); return; }
  if(S.app.editRetornoResumo && S.app.step===0 && !semMeta){ S.app.step=1; return; }
  if(S.app.editRetornoResumo){ S.app.editRetornoResumo=false; irResumo(); return; }
  if(S.app.step===3 && !S.app.obTemRenda){ irResumo(); return; }
  if(S.app.step<4) S.app.step++; else { irResumo(); }
}
function irResumo(){ if(exigeConta({tipo:'meta'})) return; salvarMeta(); S.app.screen='resumo'; }
function exigeConta(acao){
  if(S.conta) return false;
  S.app.authPend=acao; S.app.authVolta={screen:S.app.screen, tab:S.app.tab, offerId:S.app.offerId, step:S.app.step};
  S.app.authModo='criar'; S.app.authForm={nome:'', email:'', senha:''}; S.app.screen='conta';
  return true;
}
function salvarAlerta(){
  const d=S.app.draft;
  if(!d.nome || !d.nome.trim()) d.nome='Meu alerta';
  if(d.id){ const i=S.alerts.findIndex(x=>x.id===d.id); S.alerts[i]=clone(d); } else { d.id=crypto.randomUUID(); S.alerts.push(clone(d)); }
  db.salvarAlerta(d);
  S.app.draft=null; S.app.screen='main'; S.app.tab='alertas';
  toast('Alerta salvo. Te aviso quando surgir algo assim.');
}
function retomarAcao(){
  const p=S.app.authPend; S.app.authPend=null;
  if(!p){ const v=S.app.authVolta||{screen:'main',tab:'radar'}; Object.assign(S.app,v); return; }
  if(p.tipo==='meta'){ salvarMeta(); S.app.screen='resumo'; }
  else if(p.tipo==='seguir'){ if(!S.follows.includes(p.id)){ S.follows.push(p.id); db.seguir(p.id, true); } S.app.screen='oferta'; S.app.offerId=p.id; toast('Seguindo. Te aviso de qualquer mudança nesta oferta.'); }
  else if(p.tipo==='alerta'){ salvarAlerta(); }
  else if(p.tipo==='carteira'){ S.app.screen='main'; S.app.tab='carteira'; const o=p.id&&S.offers.find(x=>x.id===p.id); S.app.cartDraft = o ? draftDeOferta(o) : novoDraftCart(); }
  else if(p.tipo==='simular'){ S.app.screen='main'; S.app.tab='radar'; S.app.editSim=true; S.app.rolarSim=true; }
}
function salvarMeta(){
  const p=S.profile, obj=OBJETIVOS.find(o=>o.id===p.objetivo)||{label:'Minha meta'};
  const dados={objetivo:p.objetivo, nome:(p.metaNome||'').trim()||obj.label, metaValor:p.metaValor, metaMeses:p.metaMeses, guardaMes:p.guardaMes||0, precisa:p.precisa};
  let m=S.metas.find(x=>x.id===S.app.metaEditId);
  if(m){ if((m.guardado||0)!==(p.guardaAgora||0)){ m.guardado=p.guardaAgora||0; m.atualizadoEm=S.clock; } Object.assign(m,dados); }
  else { m=Object.assign({id:crypto.randomUUID(), criadoEm:S.clock, atualizadoEm:S.clock, guardado:p.guardaAgora||0}, dados); S.metas.push(m); S.app.metaEditId=m.id; }
  S.profile.done=true;
  db.salvarMeta(m); if(S.profile.renda!==undefined) db.salvarPerfil({renda_faixa:S.profile.renda||null});
  return m;
}

document.addEventListener('click', e=>{
  const el=e.target.closest('[data-a]'); if(!el || el.disabled) return;
  const a=el.dataset.a, v=el.dataset.v, id=el.dataset.id;
  S.app.erro=null;
  if(!S.app.hist) S.app.hist=[];
  const antes={screen:S.app.screen, tab:S.app.tab, offerId:S.app.offerId};
  const navKey=()=>S.app.screen+'|'+S.app.tab+'|'+(S.app.screen==='oferta'?S.app.offerId:'');
  const kAntes=navKey();
  const fim=()=>{ if(a!=='voltar' && (antes.screen==='main'||antes.screen==='oferta') && navKey()!==kAntes){ S.app.hist.push(antes); if(S.app.hist.length>30) S.app.hist.shift(); } };
  switch(a){
    case 'voltar': voltarApp(); break;
    case 'go': S.app.screen=el.dataset.s; break;
    case 'explorar': S.profile.explorando=true; S.app.tab='radar'; S.app.contexto=null;
      if(S.app.diaVisto!==fData(S.clock)){ S.app.diaVisto=fData(S.clock); S.app.screen='dia'; } else S.app.screen='main'; break;
    case 'tour-prox': S.app.tourPasso=(S.app.tourPasso||0)+1; if(S.app.tourPasso>=TOUR.length) S.app.tourVisto=true; break;
    case 'tour-pular': S.app.tourVisto=true; break;
    case 'tour-de-novo': S.app.tourVisto=false; S.app.tourPasso=0; S.app.screen='main'; S.app.tab='radar'; break;
    case 'dia-ok': S.app.screen='main'; S.app.tab='radar'; break;
    case 'conta-abrir': S.app.authPend=null; S.app.authVolta={screen:'main', tab:S.app.tab}; S.app.authModo='criar'; S.app.authForm={nome:'',email:'',senha:''}; S.app.screen='conta'; break;
    case 'conta-modo': S.app.authModo=v; break;
    case 'conta-voltar': { const vb=S.app.authVolta||{screen:'main',tab:'radar'}; S.app.authPend=null; Object.assign(S.app, vb); break; }
    case 'conta-criar': {
      const F=S.app.authForm, email=(F.email||'').trim().toLowerCase();
      if(!(F.nome||'').trim()){ S.app.erro='Coloca seu nome.'; break; }
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){ S.app.erro='Esse e-mail parece incompleto. Confere?'; break; }
      if((F.senha||'').length<6){ S.app.erro='A senha precisa ter pelo menos 6 caracteres.'; break; }
      S.app.ocupado=true; render();
      db.criarConta(F.nome.trim(), email, F.senha).then(r=>{
        S.app.ocupado=false;
        if(r.erro){ S.app.erro=r.erro; render(); return; }
        if(r.confirmar){ S.app.authModo='confirmar'; S.app.authEmail=email; render(); return; }
        aposLogin(r.usuario, 'Conta criada. Oi, ');
      });
      return;
    }
    case 'conta-entrar': {
      const F=S.app.authForm, email=(F.email||'').trim().toLowerCase();
      S.app.ocupado=true; render();
      db.entrar(email, F.senha||'').then(r=>{
        S.app.ocupado=false;
        if(r.erro){ S.app.erro=r.erro; render(); return; }
        aposLogin(r.usuario, 'Que bom te ver, ');
      });
      return;
    }
    case 'conta-sair': db.sair().then(()=>{ S.conta=null; S.metas=[]; S.alerts=[]; S.follows=[]; S.notifs=[]; S.carteira=[]; S.simInformado=false; S.app.contexto=null; S.app.screen='main'; S.app.tab='radar'; toast('Você saiu da conta.'); render(); }); return;
    case 'sim-edit': S.app.editSim=true; break;
    case 'nome-edit': S.app.editNome=true; break;
    case 'nome-ok': S.profile.nome=(S.profile.nome||'').trim(); S.app.editNome=false; break;
    case 'sim-ok': S.app.editSim=false; S.simInformado=true; db.salvarPerfil({sim_inicial:S.sim.ini||0, sim_mensal:S.sim.men||0}); break;
    case 'simular-meus': if(exigeConta({tipo:'simular'})) break; S.app.screen='main'; S.app.tab='radar'; S.app.editSim=true; S.app.rolarSim=true; break;
    case 'ctx-meta': if(id){ S.app.contexto=id; S.app.prazo=null; S.app.filtro='tudo'; S.app.screen='main'; S.app.tab='radar'; } break;
    case 'ctx-sair': S.app.contexto=null; S.app.prazo=null; S.app.filtro='tudo'; S.app.fCabe=false; break;
    case 'ver-meta': S.app.screen='main'; S.app.tab='voce'; S.app.destaqueMeta=id; break;
    case 'meta-atualizar': S.app.atualizandoMeta=id; break;
    case 'meta-cancelar': S.app.atualizandoMeta=null; break;
    case 'meta-salvar-guardado': { const m=S.metas.find(x=>x.id===id); const n=num(document.getElementById('u-'+id).value); if(n==null){ S.app.erro='Coloca o total que você já separou, mesmo que seja R$ 0.'; break; } m.guardado=n; m.atualizadoEm=S.clock; db.salvarMeta(m); S.app.atualizandoMeta=null; S.app.destaqueMeta=id; toast('Valor guardado atualizado: '+brl0(n)+' de '+brl0(m.metaValor)+'.'); break; }
    case 'meta-editar': { const m=S.metas.find(x=>x.id===id); Object.assign(S.profile,{objetivo:m.objetivo, metaNome:m.nome, metaValor:m.metaValor, metaMeses:m.metaMeses, guardaAgora:m.guardado, guardaMes:m.guardaMes, precisa:m.precisa}); S.app.metaEditId=id; S.app.obTemRenda=false; S.app.obPedeNome=false; S.app.editRetorno=false; S.app.editRetornoResumo=false; S.app.screen='ob'; S.app.step=0; break; }
    case 'ob-start': Object.assign(S.profile,{objetivo:null, metaNome:'', metaValor:null, metaMeses:null, guardaAgora:null, guardaMes:null, precisa:null}); S.app.metaEditId=null; S.app.obTemRenda = false; /* pergunta da renda saiu (pedido de 02/12) */ S.app.obPedeNome = false; S.app.screen='ob'; S.app.step=0; S.app.editRetorno=false; S.app.editRetornoResumo=false; break;
    case 'ob-back':
      if(S.app.editRetorno){ S.app.editRetorno=false; S.app.screen='main'; S.app.tab='voce'; break; }
      if(S.app.step===2 && S.profile.objetivo==='semmeta') S.app.step=0; else if(S.app.step>0) S.app.step--; else S.app.screen = 'main'; break;
    case 'ob-next': { const err=obValidar(); if(err){ S.app.erro=err; break; } obAvancar(); break; }
    case 'set-obj': { S.profile.objetivo=v; const o=OBJETIVOS.find(x=>x.id===v); if(v==='semmeta'){ S.profile.metaValor=null; S.profile.metaMeses=null; } else if(!S.profile.metaValor) S.profile.metaValor=o.sug; break; }
    case 'set-prazo-meta': S.profile.metaMeses=parseInt(v,10); break;
    case 'set-num': S.profile[el.dataset.k]=parseFloat(v); break;
    case 'set-precisa': S.profile.precisa=v; break;
    case 'set-renda': S.profile.renda=v; break;
    case 'pular-renda': S.profile.renda=null; obAvancar(); break;
    case 'ob-edit': S.app.screen='ob'; S.app.step=parseInt(v,10); S.app.editRetornoResumo=true; break;
    case 'perfil-edit': S.app.screen='ob'; S.app.step=parseInt(v,10); S.app.editRetorno=true; break;
    case 'ir-radar': S.profile.done=true; S.app.screen='main'; S.app.tab='radar'; break;
    case 'novo-alerta':
      S.app.draft = el.dataset.from==='resumo' ? draftPadrao(S.metas.find(x=>x.id===S.app.metaEditId)) : draftPadrao(); S.app.screen='alerta'; break;
    case 'alerta-parecido': { const o=S.offers.find(x=>x.id===id); S.app.draft=Object.assign(draftPadrao(),{nome:'Parecidos com '+o.nome, aporteMax:Math.max(o.min, simBase().men||0) || o.min, prazoMax: prazoMinimo(o), tipos:[o.tipo]}); S.app.screen='alerta'; break; }
    case 'draft-set': S.app.draft[el.dataset.k] = parseInt(v,10); break;
    case 'draft-prazo': S.app.draft.prazoMax = v; break;
    case 'draft-tipo': { const d=S.app.draft; if(v==='todos') d.tipos=[]; else d.tipos = d.tipos.includes(v) ? d.tipos.filter(x=>x!==v) : d.tipos.concat(v); break; }
    case 'draft-toggle': S.app.draft[el.dataset.k] = !S.app.draft[el.dataset.k]; break;
    case 'alerta-salvar': {
      const d=S.app.draft;
      if(!(d.aporteMax>0)){ S.app.erro='Coloca um valor de aporte mínimo, tipo R$ 50.'; break; }
      if(!d.novo && !d.mudanca){ S.app.erro='Marca pelo menos uma opção em “Me avisa quando”.'; break; }
      if(exigeConta({tipo:'alerta'})) break;
      salvarAlerta(); break;
    }
    case 'alerta-cancel': S.app.draft=null; S.app.screen='main'; if(S.app.tab!=='alertas') S.app.tab='radar'; break;
    case 'alerta-editar': S.app.draft=clone(S.alerts.find(x=>x.id===id)); S.app.screen='alerta'; break;
    case 'alerta-pausar': { const al=S.alerts.find(x=>x.id===id); al.ativo=!al.ativo; db.salvarAlerta(al); if(S.app.draft && S.app.draft.id===id){ S.app.draft=null; S.app.screen='main'; S.app.tab='alertas'; } toast(al.ativo?'Alerta retomado.':'Alerta pausado. Não te aviso até você retomar.'); break; }
    case 'meta-excluir': S.app.excluindoMeta=id; break;
    case 'meta-excluir-nao': S.app.excluindoMeta=null; break;
    case 'meta-excluir-ok': { S.metas=S.metas.filter(x=>x.id!==id); S.carteira.forEach(a=>{ if(a.metaId===id) a.metaId=null; }); if(S.app.contexto===id) S.app.contexto=null; S.app.excluindoMeta=null; db.excluirMeta(id); toast('Meta excluída.'); break; }
    case 'alerta-excluir': S.alerts=S.alerts.filter(x=>x.id!==id); db.excluirAlerta(id); S.app.draft=null; S.app.screen='main'; S.app.tab='alertas'; toast('Alerta excluído.'); break;
    case 'tab': S.app.tab=v; S.app.screen='main'; break;
    case 'filtro': S.app.filtro=v; break;
    case 'ordem': S.app.ordem=v; break;
    case 'filtro-abrir': S.app.filtroAberto=!S.app.filtroAberto; break;
    case 'f-fgc': S.app.fFgc=!S.app.fFgc; break;
    case 'f-livre': S.app.fLivre=!S.app.fLivre; break;
    case 'f-cabe': S.app.fCabe=!S.app.fCabe; break;
    case 'f-limpar': S.app.fInst=''; S.app.fFgc=false; S.app.fCabe=false; S.app.fTipo=''; S.app.fLivre=false; break;
    case 'set-prazo': S.app.prazo=parseInt(v,10); break;
    case 'abrir-oferta': abrirOferta(id); break;
    case 'oferta-voltar': { const vp=S.app.voltarPara||{screen:'main',tab:'radar'}; S.app.screen=vp.screen; S.app.tab=vp.tab; break; }
    case 'abrir-aviso': { const n=S.notifs.find(x=>x.id===id); if(!n.read){ n.read=true; db.marcarLido(id); } S.app.banner=null; abrirOferta(n.offerId, {screen:'main', tab:S.app.screen==='main'?S.app.tab:'alertas'}); break; }
    case 'seguir': { if(S.follows.includes(id)){ S.follows=S.follows.filter(x=>x!==id); db.seguir(id, false); } else if(exigeConta({tipo:'seguir', id})) {} else { S.follows.push(id); db.seguir(id, true); toast('Seguindo. Te aviso de qualquer mudança nesta oferta.'); } break; }
    case 'cart-nova': if(exigeConta({tipo:'carteira'})) break; S.app.cartDraft=novoDraftCart(); S.app.tab='carteira'; S.app.screen='main'; break;
    case 'cart-de-oferta': { if(exigeConta({tipo:'carteira', id})) break; const o=S.offers.find(x=>x.id===id); S.app.cartDraft=draftDeOferta(o); S.app.screen='main'; S.app.tab='carteira'; break; }
    case 'cart-editar': { const ap=S.carteira.find(x=>x.id===id); if(ap) S.app.cartDraft=draftDeAplicacao(ap); break; }
    case 'cart-tirar': { const ap=S.carteira.find(x=>x.id===id); if(ap){ const d=draftDeAplicacao(ap); delete d.id; d.tira=true; d.valor=null; d.aplicadoEm=hojeISO(); S.app.cartDraft=d; S.app.erro=''; } break; }
    case 'cart-mais': { const ap=S.carteira.find(x=>x.id===id); if(ap){ const d=draftDeAplicacao(ap); delete d.id; d.valor=null; d.aplicadoEm=hojeISO(); S.app.cartDraft=d; } break; }
    case 'cart-cancelar': S.app.cartDraft=null; break;
    case 'cart-corrigir': { const g=calcCarteira().gs.find(x=>x.k===id); S.app.cartCorrigir=id; S.app.cartCorrigirValor=g?Math.round(g.saldo*100)/100:null; S.app.erro=''; break; }
    case 'cart-corr-cancelar': S.app.cartCorrigir=null; S.app.erro=''; break;
    case 'cart-corr-salvar': corrigirSaldo(); break;
    case 'cart-salvar': salvarCart(); break;
    case 'cart-extrato': S.app.cartExtrato=id||null; break;
    case 'cart-excluir': { const d=S.app.cartDraft; if(d && d.id){ S.carteira=S.carteira.filter(x=>x.id!==d.id); db.excluirAplicacao(d.id); toast('Tirei da sua carteira.'); } S.app.cartDraft=null; break; }
    default: return;
  }
  fim();
  render();
});
function voltarApp(){
  const ap=S.app, sc=ap.screen;
  if(sc==='intro'){ ap.screen='splash'; return; }
  if(sc==='resumo'){ ap.screen='ob'; ap.step=ap.obTemRenda?4:3; return; }
  const cur=sc+'|'+ap.tab+'|'+(sc==='oferta'?ap.offerId:'');
  while(ap.hist && ap.hist.length){
    const h=ap.hist.pop();
    if(h.screen==='oferta' && !S.offers.some(o=>o.id===h.offerId)) continue;
    if(h.screen+'|'+h.tab+'|'+(h.screen==='oferta'?h.offerId:'')===cur) continue;
    ap.screen=h.screen; ap.tab=h.tab; ap.offerId=h.offerId; return;
  }
  if(sc==='oferta'){ ap.screen='main'; return; }
  if(ap.tab!=='radar'){ ap.tab='radar'; return; }
  ap.screen = 'splash';
}
function proximoDaFila(){ const P=S.panel; const f=P.findings.find(x=>x.status==='novo'); if(f){ P.selected=f.id; } }



// ---------- Integração com o banco ----------
function aposLogin(u, saud){
  S.conta = {nome:u.nome, email:u.email};
  S.app.authForm = null;
  db.carregarUsuario().then(d=>{
    Object.assign(S, {metas:d.metas, alerts:d.alertas, follows:d.seguindo, notifs:d.avisos, carteira:d.carteira||[]});
    if(d.perfil){
      if(d.perfil.renda_faixa!==undefined && d.perfil.renda_faixa!==null) S.profile.renda=d.perfil.renda_faixa;
      if(d.perfil.sim_mensal!=null){ S.sim={ini:Number(d.perfil.sim_inicial)||0, men:Number(d.perfil.sim_mensal)||0}; S.simInformado=true; }
    }
    if(saud) toast(saud+primeiroNome()+'!');
    retomarAcao(); render();
  }).catch(err=>{ console.error(err); toast('Não consegui carregar seus dados. Tenta de novo em instantes.'); render(); });
}
async function iniciar(){
  db.aoErro(msg=>toast(msg));
  render();
  try{
    const r = await db.carregarPublico();
    if(r.ref.cdi) CDI = r.ref.cdi.valor; if(r.ref.selic) SELIC = r.ref.selic.valor; if(r.ref.ipca) IPCA = r.ref.ipca.valor;
    S.refData = r.ref.cdi ? r.ref.cdi.data_ref : null;
    S.offers = r.ofertas;
  }catch(err){ console.error(err); toast('Não consegui carregar as ofertas. Confira sua conexão.'); }
  const u = await db.usuarioAtual();
  if(u){ aposLogin(u, null); } else render();
  db.aoMudarSessao(u2=>{ if(!u2 && S.conta){ S.conta=null; S.metas=[]; S.alerts=[]; S.follows=[]; S.notifs=[]; S.carteira=[]; render(); } });
}
iniciar();
