// Sobe tudo: bot do Telegram (vendedor) + tela de gestão (web).
//   npm start
import { tratarMensagem } from './bot.ts';
import { enderecoBase, PORTA } from './endereco.ts';
import { temChaveIa } from './ia.ts';
import { iniciarServidor } from './servidor.ts';
import { escutar, prepararBot, quemSouEu, temToken } from './telegram.ts';

let botUsuario = '';

iniciarServidor(PORTA, () => botUsuario);

console.log('\nProtótipo: Agente Instigador de Vendas');
console.log(`  Tela de gestão:  http://localhost:${PORTA}`);
console.log(`  No celular (mesma rede Wi-Fi):  ${enderecoBase()}`);
console.log(`  Cupons para imprimir:  http://localhost:${PORTA}/cupons`);
if (!temChaveIa()) console.log('  AVISO: AI_API_KEY vazia no .env; o bot responde só com textos fixos.');

if (!temToken()) {
  console.log('  AVISO: TELEGRAM_BOT_TOKEN vazio ou inválido no .env; bot desligado.\n');
} else {
  try {
    botUsuario = await quemSouEu();
    await prepararBot();
    console.log(`  Bot do Telegram:  https://t.me/${botUsuario}\n`);
    void escutar(tratarMensagem);
  } catch (err) {
    console.error(`  Bot não subiu: ${(err as Error).message}\n`);
  }
}
