# Radar

App de renda fixa pra quem está nos primeiros empregos: compara cofrinhos, caixinhas, CDBs, Tesouro Direto e LCIs/LCAs, simula com os valores da pessoa e avisa quando surge uma oferta que combina com ela.

Esta é a **versão online de teste**, feita a partir do protótipo clicável (versão 43, travada).

## Como funciona

- **App** (`index.html`): site que abre no celular e pode ser instalado na tela inicial. Explorar funciona sem conta. Pra salvar meta, seguir oferta, criar alerta ou simular com os próprios valores, a pessoa cria uma conta.
- **Painel de curadoria** (`painel.html`): só para quem tem `curador = true`. Nenhuma oferta aparece no app sem aprovação.
- **Supabase**: login, banco de dados (`supabase/migrations`) e funções agendadas (`supabase/functions`).
- **Taxas de referência**: CDI e Selic atualizados todo dia pela API pública do Banco Central (SGS). Ofertas de bancos entram pela curadoria, sempre com o link da fonte oficial.

## Rodar localmente

```bash
npm install
cp .env.example .env   # preencha com a URL e a chave pública do Supabase
npm run dev
npm test
```

## Aviso

O Radar não guarda dinheiro nem faz aplicações: a pessoa aplica direto na instituição. As estimativas não são garantia de rendimento nem recomendação de investimento.
