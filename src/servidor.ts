// Servidor da tela de gestão (web) + página dos cupons para imprimir.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import QRCode from 'qrcode';
import { cuponsDemo, chaveDoCupom, formatarCnpj, loja, produto, textoDoQr } from './dados.ts';
import { estado, PASTA_FOTOS, salvar, soDigitos, zerar } from './estado.ts';
import { areaVendedor, painel, vendedorPorToken } from './regras.ts';
import { avisarAprovado } from './bot.ts';

const WEB = new URL('../web/', import.meta.url);
const TIPOS: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', jpg: 'image/jpeg' };

function json(res: ServerResponse, status: number, corpo: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(corpo));
}

async function lerCorpo(req: IncomingMessage): Promise<Record<string, string>> {
  let s = '';
  for await (const parte of req) s += parte;
  try { return JSON.parse(s || '{}'); } catch { return {}; }
}

const brl = (n: number) => n.toFixed(2).replace('.', ',');

async function paginaCupons(): Promise<string> {
  const cupons = await Promise.all(cuponsDemo.map(async (c, i) => {
    const l = loja(c.lojaId);
    const svg = await QRCode.toString(textoDoQr(c), { type: 'svg', margin: 1, width: 200 });
    const total = c.itens.reduce((s, [, q, p]) => s + q * p, 0);
    const chave = chaveDoCupom(c).replace(/(\d{4})/g, '$1 ').trim();
    return `<section class="cupom">
      <div class="num">Cupom ${i + 1}</div>
      <div class="aviso">DEMONSTRAÇÃO - SEM VALOR FISCAL</div>
      <strong>${l.nome}</strong><br>${l.bairro}<br>CNPJ ${formatarCnpj(l.cnpj)}
      <hr>NFC-e nº ${c.numero} · série 001<hr>
      <table>${c.itens.map(([pid, q, p]) => `<tr><td>${q}x ${produto(pid).nome}<br><small>${produto(pid).marca}</small></td><td>${brl(q * p)}</td></tr>`).join('')}</table>
      <hr><div class="total">TOTAL R$ ${brl(total)}</div>
      <div class="qr">${svg}</div>
      <small class="chave">${chave}</small>
      <div class="rotulo">${c.rotulo}</div>
    </section>`;
  }));
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Cupons de demonstração</title>
  <style>
    body{font-family:ui-monospace,Consolas,monospace;margin:16px;color:#111}
    h1{font:600 16px system-ui;margin:0 0 4px} p{font:13px system-ui;margin:0 0 16px;color:#555}
    .grade{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
    .cupom{border:1px dashed #888;padding:12px;font-size:11px;line-height:1.35;break-inside:avoid}
    .num{font:700 14px system-ui} .aviso{font-weight:700;border:1px solid #111;text-align:center;margin:6px 0;padding:2px}
    table{width:100%;border-collapse:collapse} td{vertical-align:top;padding:2px 0} td:last-child{text-align:right}
    .total{font-weight:700;text-align:right} .qr svg{display:block;margin:8px auto 4px;width:150px;height:150px}
    .chave{display:block;text-align:center;font-size:8px;word-break:break-all;color:#555}
    .rotulo{margin-top:8px;font:italic 11px system-ui;color:#666;border-top:1px solid #ddd;padding-top:6px}
    @media print{p,.dica{display:none} body{margin:0} .rotulo{display:none}}
  </style></head><body>
  <h1>Cupons de demonstração (5)</h1>
  <p>Imprima esta página (Ctrl+P). A linha em itálico de cada cupom explica o que ele mostra na demo e não sai na impressão.</p>
  <div class="grade">${cupons.join('')}</div></body></html>`;
}

export function iniciarServidor(porta: number, botUsuario: () => string) {
  const servidor = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      const caminho = url.pathname;

      if (req.method === 'GET' && caminho === '/api/painel') {
        return json(res, 200, painel(url.searchParams.get('visao') ?? 'plataforma', botUsuario()));
      }
      // Minha área do vendedor: /v/<token> (página) e /api/vendedor/<token> (dados)
      const area = caminho.match(/^\/(v|api\/vendedor)\/([\w-]+)$/);
      if (req.method === 'GET' && area) {
        const v = vendedorPorToken(area[2]);
        if (area[1] === 'v') {
          res.writeHead(200, { 'content-type': TIPOS.html, 'cache-control': 'no-store' });
          return res.end(readFileSync(new URL('vendedor.html', WEB)));
        }
        if (!v) return json(res, 404, { erro: 'Link inválido ou demo zerada. Peça um link novo no bot com /painel.' });
        return json(res, 200, areaVendedor(v));
      }
      if (req.method === 'POST' && caminho === '/api/vendedores') {
        const c = await lerCorpo(req);
        const nome = (c.nome ?? '').trim();
        const telefone = (c.telefone ?? '').trim();
        if (nome.length < 3 || soDigitos(telefone).length < 8 || !c.lojaId) {
          return json(res, 400, { erro: 'Preencha nome, telefone (com DDD) e loja.' });
        }
        estado.vendedores.push({ id: `vv${Date.now()}`, nome, telefone, lojaId: c.lojaId, status: 'pre', criadoEm: new Date().toISOString() });
        salvar();
        return json(res, 200, { ok: true });
      }
      const aprovar = caminho.match(/^\/api\/vendedores\/([\w]+)\/aprovar$/);
      if (req.method === 'POST' && aprovar) {
        const v = estado.vendedores.find((x) => x.id === aprovar[1]);
        if (!v || v.status !== 'pendente') return json(res, 404, { erro: 'Vendedor não está pendente.' });
        v.status = 'ativo';
        salvar();
        void avisarAprovado(v);
        return json(res, 200, { ok: true });
      }
      if (req.method === 'POST' && caminho === '/api/reset') {
        zerar();
        return json(res, 200, { ok: true });
      }
      if (req.method === 'GET' && caminho === '/cupons') {
        res.writeHead(200, { 'content-type': TIPOS.html });
        return res.end(await paginaCupons());
      }
      const foto = caminho.match(/^\/fotos\/(\d+\.jpg)$/);
      if (req.method === 'GET' && foto) {
        const arq = new URL(foto[1], PASTA_FOTOS);
        if (!existsSync(arq)) return json(res, 404, { erro: 'foto não encontrada' });
        res.writeHead(200, { 'content-type': TIPOS.jpg });
        return res.end(readFileSync(arq));
      }
      const arquivo = caminho === '/' ? 'index.html' : caminho.slice(1);
      if (req.method === 'GET' && /^[\w-]+\.(html|js|css)$/.test(arquivo) && existsSync(new URL(arquivo, WEB))) {
        res.writeHead(200, { 'content-type': TIPOS[arquivo.split('.').pop()!], 'cache-control': 'no-store' });
        return res.end(readFileSync(new URL(arquivo, WEB)));
      }
      json(res, 404, { erro: 'não encontrado' });
    } catch (err) {
      console.error(err);
      json(res, 500, { erro: (err as Error).message });
    }
  });
  servidor.listen(porta, '0.0.0.0');
  return servidor;
}
