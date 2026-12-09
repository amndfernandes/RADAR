// Percorre as telas com o banco de mentira: node tests/e2e-falso.cjs (depois de npm run build:falso)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..', 'dist-falso');
const srv = http.createServer((q, r) => { let f = path.join(raiz, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(raiz, 'index.html');
  r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); r.end(fs.readFileSync(f)); }).listen(4174);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 } }); await p.addInitScript(() => { globalThis.__semTour = true; }); // o tutorial é testado à parte
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/fonts/.test(m.text())) errs.push(m.text()); });
  await p.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
  const c = async s => { await p.click(s); await p.waitForTimeout(80); };
  await p.goto('http://localhost:4174/'); await p.waitForTimeout(300);
  await p.screenshot({ path: '/tmp/e2e-1.png' });
  await c('[data-a=explorar]'); await c('[data-a=dia-ok]');
  console.log('ofertas:', await p.$$eval('.oferta .nm b', e => e.map(x => x.textContent)));
  await c('.oferta [data-a=simular-meus]');
  await p.fill('#c-nome', 'Bia Lima'); await p.fill('#c-email', 'bia@exemplo.com'); await p.fill('#c-senha', '123456'); await c('[data-a=conta-criar]'); await p.waitForTimeout(200);
  await p.fill('#s-ini', '2000'); await p.fill('#s-men', '800'); await c('[data-a=sim-ok]'); await c('[data-a=set-prazo][data-v="6"]');
  console.log('card:', (await p.$eval('.oferta', e => e.innerText)).replace(/\n+/g, ' / ').slice(0, 220));
  await c('[data-a=filtro][data-v=outros]'); await c('[data-a=abrir-oferta][data-id=o3]'); console.log('tesouro:', (await p.$eval('.estim', e => e.innerText)).replace(/\n+/g, ' / ').slice(0, 160));
  await c('[data-a=seguir]'); await c('[data-a=tab][data-v=alertas]'); await c('[data-a=novo-alerta]'); await c('[data-a=draft-prazo][data-v=d1]'); await c('[data-a=alerta-salvar]');
  await c('[data-a=tab][data-v=voce]'); await p.screenshot({ path: '/tmp/e2e-2.png' });
  console.log('gravações:', JSON.stringify(await p.evaluate(() => globalThis.__gravacoes)));
  await c('[data-a=conta-sair]'); await p.waitForTimeout(100); console.log('saiu, conta:', await p.$eval('.resumo-item b', e => e.textContent).catch(()=>'-'));
  console.log('erros:', errs); await b.close(); srv.close();
})();
