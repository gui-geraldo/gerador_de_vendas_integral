// Ensaio automático da demo: Telegram simulado (nada sai para o Telegram de
// verdade), IA real (OpenAI) e QR lido de "fotos" geradas dos cupons.
//   node --env-file=.env scripts/simular-demo.ts
import QRCode from 'qrcode';
import sharp from 'sharp';
import { cuponsDemo, formatarCnpj, lojas, textoDoQr } from '../src/dados.ts';

const fetchReal = globalThis.fetch;
let fotoDaVez: Buffer = Buffer.alloc(0);
const falas: string[] = [];

globalThis.fetch = (async (entrada: string | URL | Request, init?: RequestInit) => {
  const url = String(entrada);
  if (!url.startsWith('https://api.telegram.org/')) return fetchReal(entrada, init);
  if (url.includes('/file/bot')) return new Response(fotoDaVez);
  const metodo = url.split('/').pop();
  const corpo = init?.body ? JSON.parse(String(init.body)) : {};
  if (metodo === 'sendMessage') falas.push(corpo.text);
  const result = metodo === 'getFile' ? { file_path: 'photos/teste.jpg' } : true;
  return new Response(JSON.stringify({ ok: true, result }));
}) as typeof fetch;

const { tratarMensagem } = await import('../src/bot.ts');
const { zerar, estado, salvar } = await import('../src/estado.ts');
const { avisarAprovado } = await import('../src/bot.ts');

/** "Foto de celular": QR do cupom pequeno, girado e com fundo, em JPEG. */
async function fotoDoCupom(i: number): Promise<Buffer> {
  const qr = await QRCode.toBuffer(textoDoQr(cuponsDemo[i]), { width: 380, margin: 2 });
  const girado = await sharp(qr).rotate(7, { background: '#ffffff' }).toBuffer();
  return sharp({ create: { width: 1280, height: 960, channels: 3, background: '#d8d2c4' } })
    .composite([{ input: girado, left: 420, top: 250 }])
    .jpeg({ quality: 70 })
    .toBuffer();
}

let id = 1;
async function vendedorDiz(chat: number, o: { text?: string; foto?: number; contato?: string }) {
  falas.length = 0;
  const m: Record<string, unknown> = { message_id: id++, chat: { id: chat }, from: { id: chat, first_name: 'Teste' } };
  if (o.text) m.text = o.text;
  if (o.contato) m.contact = { phone_number: o.contato };
  if (o.foto !== undefined) { fotoDaVez = await fotoDoCupom(o.foto); m.photo = [{ file_id: 'f', width: 1280, height: 960 }]; }
  await tratarMensagem(m as never);
  const rotulo = o.text ?? (o.contato ? `[contato ${o.contato}]` : `[foto do cupom ${o.foto! + 1}]`);
  console.log(`\nVENDEDOR: ${rotulo}`);
  for (const f of falas) console.log(`BOT: ${f}`);
}

zerar();
console.log('=== 1) Vendedor pré-cadastrado pelo gerente (Suplementos Forte) ===');
estado.vendedores.push({ id: 'vvTeste', nome: 'Carlos Souza', telefone: '(11) 98888-7777', lojaId: 'L1', status: 'pre', criadoEm: new Date().toISOString() });
salvar();
await vendedorDiz(111, { text: '/start' });
await vendedorDiz(111, { text: '11 98888-7777' });
for (const i of [0, 1, 2, 3, 4]) await vendedorDiz(111, { foto: i });
await vendedorDiz(111, { foto: 0 });
await vendedorDiz(111, { text: 'quanto falta pra minha meta?' });
await vendedorDiz(111, { text: 'creatina pode tomar todo dia?' });
await vendedorDiz(111, { text: '/bomdia' });

console.log('\n=== 2) Vendedor sem pré-cadastro: CNPJ -> nome -> aprovação ===');
await vendedorDiz(222, { text: 'oi' });
await vendedorDiz(222, { text: 'meu numero' });
await vendedorDiz(222, { text: '(11) 97777-6666' });
await vendedorDiz(222, { text: '23.456.789/0001-00' });
await vendedorDiz(222, { text: formatarCnpj(lojas[1].cnpj) });
await vendedorDiz(222, { text: 'Marina Alves' });
await vendedorDiz(222, { text: 'já liberou?' });
falas.length = 0;
const pend = estado.vendedores.find((v) => v.status === 'pendente')!;
pend.status = 'ativo';
await avisarAprovado(pend);
console.log(`\n[gerente aprovou]\nBOT: ${falas.join('\nBOT: ')}`);

console.log('\n=== Minha área (servidor) ===');
const { iniciarServidor } = await import('../src/servidor.ts');
const srv = iniciarServidor(3999, () => 'teste');
const carlos = estado.vendedores.find((v) => v.nome === 'Carlos Souza')!;
const area = await (await fetchReal(`http://localhost:3999/api/vendedor/${carlos.token}`)).json();
console.log(JSON.stringify({
  meta: area.meta, campanha: area.campanha, posicao: area.posicao,
  notas: area.notas.map((n: { numero: string; contou: number }) => `${n.numero}:+${n.contou}`),
}));
console.log('página /v:', (await fetchReal(`http://localhost:3999/v/${carlos.token}`)).status,
  '| token errado:', (await fetchReal('http://localhost:3999/api/vendedor/xyz')).status);
const painelG = await (await fetchReal('http://localhost:3999/api/painel?visao=loja:L1')).json();
console.log('link no gestor:', painelG.vendedores.filter((v: { area?: string }) => v.area).map((v: { nome: string; area: string }) => `${v.nome} ${v.area}`).join(', '));
srv.close();

console.log('\n=== Resumo ===');
console.log(`notas registradas: ${estado.notas.map((n) => n.numero).join(', ')}`);
console.log(`vendedores: ${estado.vendedores.map((v) => `${v.nome} (${v.status})`).join(', ')}`);
zerar();
