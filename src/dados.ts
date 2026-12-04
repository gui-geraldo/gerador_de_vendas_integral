// Base de demonstração (estática) + funções da chave da NFC-e.
import { readFileSync } from 'node:fs';

export type ItemSeed = [produtoId: string, qtd: number, preco: number];

export interface Produto { id: string; nome: string; marca: string; integral: boolean; categoria: string; sugerido: number }
export interface Loja { id: string; nome: string; bairro: string; cnpjBase: string; gerente: string; cnpj: string }
export interface VendedorSeed { id: string; nome: string; lojaId: string; telefone: string }
export interface NotaHistorico { vendedorId: string; diasAtras: number; hora: string; itens: ItemSeed[] }
export interface CupomDemo { numero: number; lojaId: string; rotulo: string; itens: ItemSeed[] }

interface Seed {
  programa: { periodo: string; metaSemanal: number; campanha: { nome: string; alvo: number; categoria: string; premio: string } };
  produtos: Produto[];
  lojas: Omit<Loja, 'cnpj'>[];
  vendedores: VendedorSeed[];
  historico: NotaHistorico[];
  rupturas: { lojaId: string; texto: string }[];
  conversas: { vendedorId: string; mensagens: [de: 'ia' | 'vendedor', texto: string, diasAtras: number, hora: string][] }[];
  cuponsDemo: CupomDemo[];
}

const seed = JSON.parse(readFileSync(new URL('../data/seed.json', import.meta.url), 'utf8')) as Seed;

export const programa = seed.programa;
export const produtos = seed.produtos;
export const lojas: Loja[] = seed.lojas.map((l) => ({ ...l, cnpj: completarCnpj(l.cnpjBase) }));
export const vendedoresSeed = seed.vendedores;
export const historico = seed.historico;
export const rupturas = seed.rupturas;
export const conversasSeed = seed.conversas;
export const cuponsDemo = seed.cuponsDemo;

export const produto = (id: string) => produtos.find((p) => p.id === id)!;
export const loja = (id: string) => lojas.find((l) => l.id === id)!;

/** CNPJ com os 2 dígitos verificadores, a partir dos 12 primeiros. */
export function completarCnpj(base: string): string {
  const dv = (num: string, pesos: number[]) => {
    const soma = num.split('').reduce((s, d, i) => s + Number(d) * pesos[i], 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = dv(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = dv(base + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return base + d1 + d2;
}

export const formatarCnpj = (c: string) =>
  `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`;

/**
 * Chave de acesso de 44 dígitos no layout da NFC-e (modelo 65), fictícia:
 * UF(2) AAMM(4) CNPJ(14) modelo(2) série(3) número(9) tpEmis(1) código(8) DV(1).
 */
export function chaveDoCupom(c: CupomDemo): string {
  const l = loja(c.lojaId);
  const numero = String(c.numero).padStart(9, '0');
  const sem = `35${'2612'}${l.cnpj}65001${numero}1${String(c.numero * 7919).padStart(8, '0').slice(-8)}`;
  let peso = 2;
  let soma = 0;
  for (let i = sem.length - 1; i >= 0; i--) {
    soma += Number(sem[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const r = soma % 11;
  return sem + (r < 2 ? 0 : 11 - r);
}

/** Texto gravado no QR. Domínio .invalid (reservado): não abre site nenhum de verdade. */
export const textoDoQr = (c: CupomDemo) =>
  `https://nfce.exemplo.invalid/qrcode?p=${chaveDoCupom(c)}|2|1|1|DEMONSTRACAO`;

/** Acha o cupom de demonstração por QR lido, chave de 44 dígitos ou só o número da nota. */
export function acharCupom(texto: string): CupomDemo | null {
  const chave = texto.match(/\d{44}/)?.[0];
  if (chave) return cuponsDemo.find((c) => chaveDoCupom(c) === chave) ?? null;
  const numero = Number(texto.replace(/\D/g, ''));
  return cuponsDemo.find((c) => c.numero === numero) ?? null;
}
