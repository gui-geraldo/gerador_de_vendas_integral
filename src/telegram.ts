// Bot API do Telegram. Adaptado de auto_agendador/apps/api/src/channels/telegram
// (telegram.gateway.ts + workers/telegram-poller.main.ts), sem Nest/Supabase:
// um bot só, token no .env, long polling (não precisa de endereço público).

const TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? '';
const API = `https://api.telegram.org/bot${TOKEN}`;
const POLL_TIMEOUT = 25; // segundos (long poll)

export interface TgMensagem {
  message_id: number;
  date?: number;
  text?: string;
  caption?: string;
  photo?: { file_id: string; width: number; height: number }[];
  document?: { file_id: string; mime_type?: string };
  voice?: { file_id: string };
  contact?: { phone_number: string; first_name?: string; user_id?: number };
  chat: { id: number };
  from?: { id: number; first_name?: string; last_name?: string };
}

export const temToken = () => /^\d+:[\w-]+$/.test(TOKEN);

async function chamar<T>(metodo: string, corpo?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${API}/${metodo}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo ?? {}),
  });
  const json = (await res.json()) as { ok: boolean; result?: T; description?: string };
  if (!json.ok) throw new Error(`${metodo}: ${json.description ?? res.status}`);
  return json.result as T;
}

export async function quemSouEu(): Promise<string> {
  const me = await chamar<{ username: string }>('getMe');
  return me.username;
}

export async function prepararBot() {
  // Sem webhook: se algum dia tiver um, o long polling não recebe nada.
  await chamar('deleteWebhook', { drop_pending_updates: true });
  await chamar('setMyCommands', {
    commands: [
      { command: 'meta', description: 'Ver meta e campanha' },
      { command: 'painel', description: 'Abrir minha área' },
      { command: 'bomdia', description: 'Demo: mensagem diária da IA' },
      { command: 'reset', description: 'Demo: zerar tudo' },
    ],
  });
}

export async function enviar(chatId: string, texto: string, extra: Record<string, unknown> = {}) {
  await chamar('sendMessage', { chat_id: chatId, text: texto, ...extra });
}

export const digitando = (chatId: string) =>
  chamar('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});

/** Teclado com o botão "compartilhar contato" do Telegram. */
export const tecladoContato = {
  reply_markup: {
    keyboard: [[{ text: 'Compartilhar meu telefone', request_contact: true }]],
    resize_keyboard: true,
    one_time_keyboard: true,
  },
};
export const semTeclado = { reply_markup: { remove_keyboard: true } };

/** Baixa um arquivo do Telegram (getFile + download). */
export async function baixar(fileId: string): Promise<Buffer> {
  const info = await chamar<{ file_path: string }>('getFile', { file_id: fileId });
  const res = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${info.file_path}`);
  if (!res.ok) throw new Error(`download ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Laço de getUpdates. Processa uma mensagem por vez (suficiente para a demo). */
export async function escutar(tratar: (m: TgMensagem) => Promise<void>) {
  let offset = 0;
  for (;;) {
    let updates: { update_id: number; message?: TgMensagem }[] = [];
    try {
      updates = await chamar('getUpdates', { timeout: POLL_TIMEOUT, offset, allowed_updates: ['message'] });
    } catch (err) {
      console.warn(`getUpdates falhou: ${(err as Error).message}`);
      await new Promise((r) => setTimeout(r, 3000));
      continue;
    }
    for (const u of updates) {
      offset = u.update_id + 1;
      if (!u.message?.chat?.id) continue;
      await tratar(u.message).catch((e) => console.error(`erro ao tratar mensagem: ${(e as Error).stack}`));
    }
  }
}
