// Contas da demo: notas (estáticas + registradas), progresso, ranking, registro de cupom.
import {
  acharCupom, conversasSeed, cuponsDemo, formatarCnpj, historico, loja, lojas, produto,
  produtos, programa, rupturas, vendedoresSeed, type ItemSeed,
} from './dados.ts';
import { estado, salvar, tokenDe, type VendedorVivo } from './estado.ts';

export interface NotaVista {
  id: string;
  lojaId: string;
  vendedorId: string;
  vendedorNome: string;
  quando: Date;
  itens: ItemSeed[];
  vivo: boolean;
}

function dataRelativa(diasAtras: number, hora: string): Date {
  const d = new Date();
  d.setDate(d.getDate() - diasAtras);
  const [h, m] = hora.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

const nomeVendedor = (id: string) =>
  vendedoresSeed.find((v) => v.id === id)?.nome ?? estado.vendedores.find((v) => v.id === id)?.nome ?? '?';

export function todasNotas(): NotaVista[] {
  const estaticas = historico.map((n, i) => {
    const v = vendedoresSeed.find((x) => x.id === n.vendedorId)!;
    return {
      id: `h${i}`, lojaId: v.lojaId, vendedorId: v.id, vendedorNome: v.nome,
      quando: dataRelativa(n.diasAtras, n.hora), itens: n.itens, vivo: false,
    };
  });
  const vivas = estado.notas.map((n) => ({
    id: `n${n.numero}`, lojaId: n.lojaId, vendedorId: n.vendedorId, vendedorNome: nomeVendedor(n.vendedorId),
    quando: new Date(n.em), itens: cuponsDemo.find((c) => c.numero === n.numero)!.itens, vivo: true,
  }));
  return [...vivas, ...estaticas].sort((a, b) => b.quando.getTime() - a.quando.getTime());
}

export function progresso(vendedorId: string) {
  let unidades = 0;
  let creatinas = 0;
  let notas = 0;
  for (const n of todasNotas().filter((x) => x.vendedorId === vendedorId)) {
    notas++;
    for (const [pid, qtd] of n.itens) {
      const p = produto(pid);
      if (!p.integral) continue;
      unidades += qtd;
      if (p.categoria === programa.campanha.categoria) creatinas += qtd;
    }
  }
  return { unidades, creatinas, notas };
}

/** Vendedores da loja (estáticos + vivos ativos), do maior para o menor em produtos Integral. */
export function ranking(lojaId: string) {
  const ids = [
    ...vendedoresSeed.filter((v) => v.lojaId === lojaId).map((v) => ({ id: v.id, nome: v.nome })),
    ...estado.vendedores.filter((v) => v.lojaId === lojaId && v.status === 'ativo').map((v) => ({ id: v.id, nome: v.nome })),
  ];
  return ids.map((v) => ({ ...v, ...progresso(v.id) })).sort((a, b) => b.unidades - a.unidades);
}

export type ResultadoCupom =
  | { ok: false; motivo: 'nao_encontrada' | 'outra_loja' | 'repetida'; numero?: number; lojaDaNota?: string }
  | {
      ok: true; numero: number; integral: { nome: string; qtd: number }[]; outras: { nome: string; qtd: number }[];
      unidades: number; creatinas: number; antesCreatinas: number; bateuCampanha: boolean;
    };

export function registrarCupom(v: VendedorVivo, textoLido: string): ResultadoCupom {
  const cupom = acharCupom(textoLido);
  if (!cupom) return { ok: false, motivo: 'nao_encontrada' };
  if (estado.notas.some((n) => n.numero === cupom.numero)) return { ok: false, motivo: 'repetida', numero: cupom.numero };
  if (cupom.lojaId !== v.lojaId) {
    return { ok: false, motivo: 'outra_loja', numero: cupom.numero, lojaDaNota: loja(cupom.lojaId).nome };
  }
  const antes = progresso(v.id);
  estado.notas.push({ numero: cupom.numero, vendedorId: v.id, lojaId: v.lojaId, em: new Date().toISOString() });
  salvar();
  const depois = progresso(v.id);
  const separar = (integral: boolean) =>
    cupom.itens
      .filter(([pid]) => produto(pid).integral === integral)
      .map(([pid, qtd]) => ({ nome: `${produto(pid).nome} (${produto(pid).marca})`, qtd }));
  const alvo = programa.campanha.alvo;
  return {
    ok: true, numero: cupom.numero, integral: separar(true), outras: separar(false),
    unidades: depois.unidades, creatinas: depois.creatinas, antesCreatinas: antes.creatinas,
    bateuCampanha: antes.creatinas < alvo && depois.creatinas >= alvo,
  };
}

// ── Painel do gestor ─────────────────────────────────────────────

function quandoTexto(d: Date): string {
  const hoje = new Date();
  const hora = d.toTimeString().slice(0, 5);
  const dias = Math.round(
    (new Date(hoje.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000,
  );
  if (dias <= 0) return `hoje ${hora}`;
  if (dias === 1) return `ontem ${hora}`;
  return `há ${dias} dias, ${hora}`;
}

export function painel(visao: string, botUsuario: string) {
  const gerente = visao.startsWith('loja:') ? loja(visao.slice(5)) : null;
  const daVisao = (lojaId: string) => !gerente || gerente.id === lojaId;
  const notas = todasNotas().filter((n) => daVisao(n.lojaId));

  let unidadesIntegral = 0;
  let unidadesTotal = 0;
  for (const n of notas) for (const [pid, qtd] of n.itens) {
    unidadesTotal += qtd;
    if (produto(pid).integral) unidadesIntegral += qtd;
  }

  const vendedoresVivos = estado.vendedores.filter((v) => daVisao(v.lojaId));
  const ultimaDe = (vid: string) => notas.find((n) => n.vendedorId === vid);
  const linhaVendedor = (id: string, nome: string, lojaId: string, telefone: string, status: string, vivo: boolean) => {
    const p = progresso(id);
    const u = ultimaDe(id);
    return { id, nome, loja: loja(lojaId).nome, telefone, status, vivo, ...p, ultima: u ? quandoTexto(u.quando) : '' };
  };

  const precos = produtos.filter((p) => p.integral).map((p) => {
    const vistos = notas.flatMap((n) => n.itens.filter(([pid]) => pid === p.id).map(([, , preco]) => preco));
    if (!vistos.length) return { produto: p.nome, sugerido: p.sugerido, min: null, max: null };
    return { produto: p.nome, sugerido: p.sugerido, min: Math.min(...vistos), max: Math.max(...vistos) };
  });

  const conversas = [
    ...estado.vendedores.filter((v) => v.chatId && daVisao(v.lojaId)).map((v) => ({
      chave: v.id, nome: v.nome, loja: loja(v.lojaId).nome, vivo: true,
      mensagens: estado.mensagens.filter((m) => m.chatId === v.chatId).map((m) => ({
        de: m.de, texto: m.texto, foto: m.foto ?? null, em: quandoTexto(new Date(m.em)), ts: new Date(m.em).getTime(),
      })),
    })),
    ...conversasSeed.filter((c) => daVisao(vendedoresSeed.find((v) => v.id === c.vendedorId)!.lojaId)).map((c) => {
      const v = vendedoresSeed.find((x) => x.id === c.vendedorId)!;
      return {
        chave: v.id, nome: v.nome, loja: loja(v.lojaId).nome, vivo: false,
        mensagens: c.mensagens.map(([de, texto, dias, hora]) => {
          const d = dataRelativa(dias, hora);
          return { de, texto, foto: null, em: quandoTexto(d), ts: d.getTime() };
        }),
      };
    }),
  ].sort((a, b) => (b.mensagens.at(-1)?.ts ?? 0) - (a.mensagens.at(-1)?.ts ?? 0));

  return {
    visao: gerente
      ? { tipo: 'gerente', lojaId: gerente.id, titulo: `${gerente.nome} · ${gerente.bairro}`, pessoa: `Gerente: ${gerente.gerente}` }
      : { tipo: 'plataforma', titulo: 'Todas as lojas', pessoa: 'Dono da plataforma' },
    opcoesVisao: [
      { valor: 'plataforma', texto: 'Plataforma (todas as lojas)' },
      ...lojas.map((l) => ({ valor: `loja:${l.id}`, texto: `Gerente · ${l.nome}` })),
    ],
    lojas: lojas.map((l) => ({ id: l.id, nome: l.nome, cnpj: formatarCnpj(l.cnpj) })),
    bot: botUsuario,
    visaoVendedor: linkVisaoVendedor(gerente?.id),
    programa,
    resumo: {
      unidadesIntegral,
      notas: notas.length,
      participacao: unidadesTotal ? Math.round((unidadesIntegral / unidadesTotal) * 100) : 0,
      vendedores: vendedoresSeed.filter((v) => daVisao(v.lojaId)).length + vendedoresVivos.filter((v) => v.status === 'ativo').length,
    },
    rupturas: rupturas.filter((r) => daVisao(r.lojaId)).map((r) => ({ loja: loja(r.lojaId).nome, texto: r.texto })),
    notas: notas.slice(0, 40).map((n) => ({
      id: n.id, loja: loja(n.lojaId).nome, vendedor: n.vendedorNome, quando: quandoTexto(n.quando), vivo: n.vivo,
      itens: n.itens.map(([pid, qtd, preco]) => ({ nome: produto(pid).nome, marca: produto(pid).marca, integral: produto(pid).integral, qtd, preco })),
      total: n.itens.reduce((s, [, qtd, preco]) => s + qtd * preco, 0),
    })),
    porLoja: gerente ? [] : lojas.map((l) => {
      const ns = notas.filter((n) => n.lojaId === l.id);
      const un = ns.reduce((s, n) => s + n.itens.reduce((t, [pid, q]) => t + (produto(pid).integral ? q : 0), 0), 0);
      const creat = ns.flatMap((n) => n.itens.filter(([pid]) => pid === 'p1').map(([, , p]) => p));
      return { loja: l.nome, notas: ns.length, unidades: un, precoCreatina: creat.length ? Math.max(...creat) : null };
    }),
    precos,
    vendedores: [
      ...vendedoresVivos.map((v) => ({ ...linhaVendedor(v.id, v.nome, v.lojaId, v.telefone, v.status, true), area: v.status === 'ativo' ? `/v/${tokenDe(v)}` : null })),
      ...vendedoresSeed.filter((v) => daVisao(v.lojaId)).map((v) => linhaVendedor(v.id, v.nome, v.lojaId, v.telefone, 'ativo', false)),
    ],
    conversas,
  };
}

// ── Minha área (página do vendedor) ─────────────────────────────

export function areaVendedor(v: VendedorVivo) {
  const l = loja(v.lojaId);
  const p = progresso(v.id);
  const rk = ranking(v.lojaId);
  const c = programa.campanha;
  const notas = todasNotas().filter((n) => n.vendedorId === v.id).map((n) => ({
    numero: n.vivo ? n.id.slice(1) : String(900 + Number(n.id.slice(1))),
    quando: quandoTexto(n.quando),
    itens: n.itens.map(([pid, qtd]) => ({ nome: produto(pid).nome, marca: produto(pid).marca, integral: produto(pid).integral, qtd })),
    contou: n.itens.reduce((s, [pid, qtd]) => s + (produto(pid).integral ? qtd : 0), 0),
  }));
  return {
    nome: v.nome,
    status: v.status,
    loja: `${l.nome} · ${l.bairro}`,
    periodo: programa.periodo,
    meta: { feito: p.unidades, alvo: programa.metaSemanal },
    campanha: { nome: c.nome, feito: Math.min(p.creatinas, c.alvo), alvo: c.alvo, premio: c.premio, batida: p.creatinas >= c.alvo },
    posicao: rk.findIndex((r) => r.id === v.id) + 1,
    ranking: rk.map((r, i) => ({ posicao: i + 1, nome: r.id === v.id ? `${r.nome} (você)` : r.nome, unidades: r.unidades, eu: r.id === v.id })),
    notas,
  };
}

/** Vendedor pelo token do link; os de exemplo (estáticos) abrem pelo próprio id (ex.: /v/v1). */
export function vendedorPorToken(token: string): VendedorVivo | null {
  const vivo = estado.vendedores.find((x) => x.token === token);
  if (vivo) return vivo;
  const ex = vendedoresSeed.find((x) => x.id === token);
  return ex ? { ...ex, status: 'ativo', criadoEm: '' } : null;
}

/** Link do rodapé "Visão do vendedor": o último que usou o bot; sem ninguém, um de exemplo. */
function linkVisaoVendedor(lojaId?: string): string {
  const daLoja = (l: string) => !lojaId || l === lojaId;
  const ultimoChat = [...estado.mensagens].reverse()
    .map((m) => estado.vendedores.find((v) => v.chatId === m.chatId && v.status === 'ativo' && daLoja(v.lojaId)))
    .find(Boolean);
  if (ultimoChat) return `/v/${tokenDe(ultimoChat)}`;
  const vivo = estado.vendedores.find((v) => v.status === 'ativo' && daLoja(v.lojaId));
  if (vivo) return `/v/${tokenDe(vivo)}`;
  return `/v/${vendedoresSeed.find((v) => daLoja(v.lojaId))!.id}`;
}
