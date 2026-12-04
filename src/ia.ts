// IA da conversa com o vendedor (OpenAI, Chat Completions). Formato da chamada
// vindo de auto_agendador/apps/api/src/ai/openai-llm.client.ts, bem mais simples:
// sem ferramentas. Os dados do vendedor vão prontos no prompt, e quem
// registra a nota é o programa (a IA só redige a resposta).
import { loja, produtos, programa } from './dados.ts';
import { estado, type VendedorVivo } from './estado.ts';
import { progresso, ranking } from './regras.ts';

const MODELO = process.env.AI_MODEL || 'gpt-4.1-mini';

export const temChaveIa = () => Boolean(process.env.AI_API_KEY);

function contexto(v: VendedorVivo): string {
  const l = loja(v.lojaId);
  const p = progresso(v.id);
  const c = programa.campanha;
  const rk = ranking(v.lojaId)
    .map((r, i) => `${i + 1}. ${r.nome}: ${r.unidades} produtos, ${r.creatinas} creatinas`)
    .join('\n');
  const catalogo = produtos
    .filter((x) => x.integral)
    .map((x) => `- ${x.nome}, preço sugerido R$ ${x.sugerido.toFixed(2).replace('.', ',')}`)
    .join('\n');
  return `Vendedor: ${v.nome}, da loja ${l.nome} (${l.bairro}). Gerente: ${l.gerente}.
Meta da semana: ${programa.metaSemanal} produtos Integralmedica. Ele está em ${p.unidades}.
${c.nome}: vender ${c.alvo} creatinas Integralmedica ganha ${c.premio}. Ele está em ${p.creatinas} de ${c.alvo}.
Notas registradas: ${p.notas}.

Ranking da loja (produtos Integralmedica ${programa.periodo}):
${rk}

Catálogo Integralmedica da demonstração:
${catalogo}`;
}

const SISTEMA = `Você é o assistente de vendas da Integralmedica no Telegram, falando com vendedores de lojas de suplementos.
Seu papel: incentivar o vendedor a vender mais produtos Integralmedica, mostrar meta e campanha, e tirar dúvidas simples de produto e de uso.

Regras:
- Português do Brasil, tom de colega animado e direto. Mensagens curtas: no máximo 3 frases, sem listas longas, sem markdown.
- Não use emoji. Não termine toda mensagem com pergunta: pergunte só de vez em quando.
- Ao comentar uma nota registrada, diga o que contou e quanto falta para a campanha e para a meta.
- Para registrar uma venda, o vendedor manda a FOTO do QR code do cupom fiscal (ou digita o número da nota). Você nunca registra venda por conta própria nem inventa números: use só os dados abaixo.
- Dúvida de saúde séria (doença, remédio, gestante): diga para procurar médico ou nutricionista.
- Isto é um protótipo de demonstração; se perguntarem, diga que os dados são fictícios.`;

type Papel = 'user' | 'assistant';

/** Últimas mensagens do chat no formato da Messages API (alternando papéis, começando pelo usuário). */
function historico(chatId: string): { role: Papel; content: string }[] {
  const msgs = estado.mensagens.filter((m) => m.chatId === chatId).slice(-16);
  const saida: { role: Papel; content: string }[] = [];
  for (const m of msgs) {
    const role: Papel = m.de === 'vendedor' ? 'user' : 'assistant';
    const texto = m.foto ? `[foto do cupom] ${m.texto}`.trim() : m.texto;
    const ultima = saida.at(-1);
    if (ultima && ultima.role === role) ultima.content += `\n${texto}`;
    else saida.push({ role, content: texto });
  }
  while (saida[0]?.role === 'assistant') saida.shift();
  return saida;
}

/**
 * Gera a resposta da IA. `aviso` é um fato do sistema (ex.: resultado da
 * nota) que entra como a última fala, para a IA comentar.
 */
export async function responder(v: VendedorVivo, aviso?: string): Promise<string | null> {
  if (!temChaveIa()) return null;
  const mensagens = historico(v.chatId!);
  if (aviso) {
    const texto = `(Aviso automático do sistema, não é o vendedor falando) ${aviso}`;
    const ultima = mensagens.at(-1);
    if (ultima?.role === 'user') ultima.content += `\n${texto}`;
    else mensagens.push({ role: 'user', content: texto });
  }
  if (!mensagens.length) return null;
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.AI_API_KEY}` },
      body: JSON.stringify({
        model: MODELO,
        max_tokens: 400,
        messages: [{ role: 'system', content: `${SISTEMA}

Dados atuais:
${contexto(v)}` }, ...mensagens],
      }),
    });
    if (!res.ok) {
      console.error(`IA falhou (${res.status}): ${(await res.text()).slice(0, 300)}`);
      return null;
    }
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return json.choices?.[0]?.message?.content?.trim() || null;
  } catch (err) {
    console.error(`IA falhou: ${(err as Error).message}`);
    return null;
  }
}
