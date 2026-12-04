// Conversa do vendedor no Telegram: entrada (telefone / CNPJ / nome), cupom, IA.
import { writeFileSync } from 'node:fs';
import { lojas, loja, programa } from './dados.ts';
import { enderecoBase } from './endereco.ts';
import {
  estado, mesmoTelefone, PASTA_FOTOS, registrarMensagem, salvar, soDigitos, tokenDe, vendedorDoChat, zerar,
  type VendedorVivo,
} from './estado.ts';
import { responder } from './ia.ts';
import { lerQrDaImagem } from './qr.ts';
import { progresso, registrarCupom, type ResultadoCupom } from './regras.ts';
import { baixar, digitando, enviar, semTeclado, type TgMensagem } from './telegram.ts';

async function falar(chatId: string, texto: string, extra: Record<string, unknown> = {}) {
  registrarMensagem(chatId, 'ia', texto);
  await enviar(chatId, texto, extra);
}

export async function tratarMensagem(m: TgMensagem) {
  const chatId = String(m.chat.id);
  const texto = (m.text ?? m.caption ?? '').trim();
  const comando = texto.startsWith('/') ? texto.split(/[\s@]/)[0].toLowerCase() : '';

  if (comando === '/reset') {
    zerar();
    await enviar(chatId, 'Demo zerada. Mande "oi" para começar de novo.', semTeclado);
    return;
  }

  const v = vendedorDoChat(chatId);
  if (!v || v.status !== 'ativo') return entrada(chatId, m, v);

  // ── vendedor ativo ──
  const foto = m.photo?.at(-1)?.file_id ?? (m.document?.mime_type?.startsWith('image/') ? m.document.file_id : undefined);
  if (foto) return cupomPorFoto(v, foto, texto);

  if (m.voice) {
    registrarMensagem(chatId, 'vendedor', '[áudio]');
    await falar(chatId, 'Por enquanto eu entendo só texto e foto. Pode escrever?');
    return;
  }
  if (!texto) return;

  if (comando === '/bomdia') return bomDia(v);
  if (comando === '/meta') {
    registrarMensagem(chatId, 'vendedor', texto);
    await falarComIa(v, 'O vendedor pediu para ver a meta e a campanha. Resuma onde ele está e quanto falta.');
    return mandarLinkArea(v);
  }
  if (comando === '/painel') {
    registrarMensagem(chatId, 'vendedor', texto);
    return mandarLinkArea(v);
  }

  // número da nota digitado (reserva quando a foto falha)
  if (/^\d{3,9}$/.test(texto) || /\d{44}/.test(soDigitos(texto))) {
    registrarMensagem(chatId, 'vendedor', texto);
    return resultadoCupom(v, registrarCupom(v, soDigitos(texto)));
  }

  registrarMensagem(chatId, 'vendedor', texto);
  return falarComIa(v);
}

/**
 * Botão "Minha área" com o link da página do vendedor. Se o Telegram recusar
 * o botão (endereço de rede local), manda o link em texto.
 */
async function mandarLinkArea(v: VendedorVivo) {
  const link = `${enderecoBase()}/v/${tokenDe(v)}`;
  const texto = 'Sua área: meta, campanha, ranking e as notas que você mandou.';
  registrarMensagem(v.chatId!, 'ia', `${texto} ${link}`);
  try {
    await enviar(v.chatId!, texto, { reply_markup: { inline_keyboard: [[{ text: 'Abrir minha área', url: link }]] } });
  } catch {
    await enviar(v.chatId!, `${texto}\n${link}`);
  }
}

async function falarComIa(v: VendedorVivo, aviso?: string, reserva?: string) {
  await digitando(v.chatId!);
  const resposta = (await responder(v, aviso)) ?? reserva ?? 'Recebi! Para registrar uma venda, me mande a foto do QR code do cupom.';
  await falar(v.chatId!, resposta);
}

// ── Entrada: contato -> (pré-cadastro? entra) ou CNPJ -> nome -> pendente ──

async function entrada(chatId: string, m: TgMensagem, v?: VendedorVivo) {
  const texto = (m.text ?? '').trim();
  registrarMensagem(chatId, 'vendedor', m.contact ? `[telefone] ${m.contact.phone_number}` : texto || '[mensagem]');

  if (v?.status === 'pendente') {
    await falar(chatId, `Seu cadastro na ${loja(v.lojaId).nome} está aguardando a aprovação do gerente. Assim que ele aprovar, eu te aviso aqui.`);
    return;
  }

  const chat = (estado.chats[chatId] ??= { etapa: 'contato', nomeTelegram: m.from?.first_name });

  // Telefone digitado (no WhatsApp ele já vem com a mensagem; aqui o vendedor digita).
  // Se mandar o contato pelo Telegram, também serve.
  const digitado = chat.etapa === 'contato' && soDigitos(texto).length >= 10 && soDigitos(texto).length <= 13 ? texto : '';
  if (m.contact || digitado) {
    const telefone = m.contact?.phone_number ?? digitado;
    const pre = estado.vendedores.find((x) => x.status === 'pre' && mesmoTelefone(x.telefone, telefone));
    if (pre) {
      pre.status = 'ativo';
      pre.chatId = chatId;
      delete estado.chats[chatId];
      salvar();
      const l = loja(pre.lojaId);
      const c = programa.campanha;
      await falar(
        chatId,
        `Oi, ${pre.nome.split(' ')[0]}! Achei seu cadastro: você está na ${l.nome} (${l.bairro}).\n\n` +
          `Meta da semana: ${programa.metaSemanal} produtos Integralmedica.\n` +
          `${c.nome}: ${c.alvo} creatinas = ${c.premio}.\n\n` +
          'A cada venda, me mande a foto do QR code do cupom fiscal que eu registro.',
        semTeclado,
      );
      await mandarLinkArea(pre);
      return;
    }
    chat.telefone = telefone;
    chat.etapa = 'cnpj';
    salvar();
    await falar(chatId, 'Não achei seu telefone entre os vendedores pré-cadastrados. Sem problema: qual o CNPJ da loja onde você trabalha?', semTeclado);
    return;
  }

  if (chat.etapa === 'cnpj') {
    const cnpj = soDigitos(texto);
    const l = lojas.find((x) => x.cnpj === cnpj);
    if (!l) {
      await falar(chatId, cnpj.length === 14
        ? 'Não achei esse CNPJ entre as lojas do programa. Confere os números?'
        : 'Me manda o CNPJ da loja, só os números (14 dígitos).');
      return;
    }
    chat.lojaId = l.id;
    chat.etapa = 'nome';
    salvar();
    await falar(chatId, `Achei: ${l.nome}, ${l.bairro}. Qual o seu nome completo?`);
    return;
  }

  if (chat.etapa === 'nome' && texto.length >= 3 && !texto.startsWith('/')) {
    const novo: VendedorVivo = {
      id: `vv${Date.now()}`, nome: texto, telefone: chat.telefone ?? '', lojaId: chat.lojaId!,
      status: 'pendente', chatId, criadoEm: new Date().toISOString(),
    };
    estado.vendedores.push(novo);
    delete estado.chats[chatId];
    salvar();
    await falar(chatId, `Pronto, ${texto.split(' ')[0]}! Pedi a aprovação para o gerente da ${loja(novo.lojaId).nome}. Te aviso aqui quando liberar.`);
    return;
  }

  // começo (ou qualquer outra coisa antes do telefone)
  const jaPediu = chat.etapa === 'contato' && estado.mensagens.some((x) => x.chatId === chatId && x.de === 'ia');
  chat.etapa = 'contato';
  salvar();
  await falar(
    chatId,
    jaPediu
      ? 'Me manda seu telefone com DDD, só os números. Ex.: 11 98888-7777'
      : 'Oi! Aqui é o assistente de vendas da Integralmedica. Para começar, qual o seu telefone com DDD?',
  );
}

/** Chamado pela tela do gestor ao aprovar um vendedor pendente. */
export async function avisarAprovado(v: VendedorVivo) {
  if (!v.chatId) return;
  const c = programa.campanha;
  await falar(
    v.chatId,
    `Aprovado! Bem-vindo à ${loja(v.lojaId).nome}.\n\nMeta da semana: ${programa.metaSemanal} produtos Integralmedica. ` +
      `${c.nome}: ${c.alvo} creatinas = ${c.premio}.\n\nA cada venda, me mande a foto do QR code do cupom.`,
  ).catch((e) => console.error(`aviso de aprovação falhou: ${(e as Error).message}`));
  await mandarLinkArea(v).catch(() => {});
}

// ── Cupom ──

async function cupomPorFoto(v: VendedorVivo, fileId: string, legenda: string) {
  const chatId = v.chatId!;
  await digitando(chatId);
  let nomeFoto: string | undefined;
  let lido: string | null = null;
  try {
    const bytes = await baixar(fileId);
    nomeFoto = `${Date.now()}.jpg`;
    writeFileSync(new URL(nomeFoto, PASTA_FOTOS), bytes);
    lido = await lerQrDaImagem(bytes);
  } catch (e) {
    console.error(`foto falhou: ${(e as Error).message}`);
  }
  registrarMensagem(chatId, 'vendedor', legenda, nomeFoto ?? 'erro');
  if (!lido) {
    await falar(chatId, 'Não consegui ler o QR code dessa foto. Tenta outra mais de perto e com o QR inteiro, ou digita o número da nota.');
    return;
  }
  await resultadoCupom(v, registrarCupom(v, lido));
}

async function resultadoCupom(v: VendedorVivo, r: ResultadoCupom) {
  const c = programa.campanha;
  if (!r.ok) {
    const fixo = {
      nao_encontrada: 'Não achei essa nota. Confere se é um dos cupons da demonstração.',
      repetida: `A nota ${r.numero} já foi registrada antes. Cada nota conta uma vez só.`,
      outra_loja: `A nota ${r.numero} é da ${r.lojaDaNota}, não da sua loja. Só contam as vendas da ${loja(v.lojaId).nome}.`,
    }[r.motivo];
    await falar(v.chatId!, fixo);
    return;
  }
  const lista = (xs: { nome: string; qtd: number }[]) => xs.map((x) => `${x.qtd}x ${x.nome}`).join(', ');
  const p = progresso(v.id);
  const fatos = [
    `Nota ${r.numero} registrada com sucesso.`,
    r.integral.length ? `Produtos Integralmedica que contaram: ${lista(r.integral)}.` : 'A nota não tem nenhum produto Integralmedica, então não conta para a meta.',
    r.outras.length ? `Outras marcas na nota (não contam): ${lista(r.outras)}.` : '',
    `Meta: ${p.unidades} de ${programa.metaSemanal}. ${c.nome}: ${Math.min(p.creatinas, c.alvo)} de ${c.alvo}.`,
    r.bateuCampanha ? `Ele ACABOU DE BATER a ${c.nome} e ganhou ${c.premio}. Comemore!` : '',
  ].filter(Boolean).join(' ');

  const reserva = r.bateuCampanha
    ? `Nota ${r.numero} registrada. Você bateu a ${c.nome}: ${c.premio} é seu!`
    : `Nota ${r.numero} registrada. Meta: ${p.unidades} de ${programa.metaSemanal}. ${c.nome}: ${Math.min(p.creatinas, c.alvo)} de ${c.alvo}.`;
  await falarComIa(v, fatos, reserva);
}

async function bomDia(v: VendedorVivo) {
  registrarMensagem(v.chatId!, 'vendedor', '/bomdia');
  await falarComIa(
    v,
    'Simule a mensagem automática de bom dia que o sistema manda todo dia às 8h: cumprimente pelo nome, diga onde ele está na meta e na campanha, ' +
      'a posição no ranking da loja, e dê uma dica prática de venda para hoje. Escreva como se fosse a primeira mensagem do dia.',
  );
}
