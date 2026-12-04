// O que muda durante a demo (vendedores criados, notas registradas, mensagens).
// Fica em data/estado.json; /reset apaga.
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

export interface VendedorVivo {
  id: string;
  nome: string;
  telefone: string;
  lojaId: string;
  /** pre = cadastrado pelo gestor, ainda não entrou no bot; pendente = entrou sozinho, espera aprovação */
  status: 'pre' | 'pendente' | 'ativo';
  chatId?: string;
  criadoEm: string;
  /** chave do link da "Minha área" do vendedor (sem login) */
  token?: string;
}
export interface NotaRegistrada { numero: number; vendedorId: string; lojaId: string; em: string }
export interface Mensagem { chatId: string; de: 'vendedor' | 'ia'; texto: string; foto?: string; em: string }
export interface Chat { etapa: 'contato' | 'cnpj' | 'nome'; telefone?: string; lojaId?: string; nomeTelegram?: string }

interface Estado {
  vendedores: VendedorVivo[];
  notas: NotaRegistrada[];
  mensagens: Mensagem[];
  chats: Record<string, Chat>;
}

// ESTADO_DIR (no Docker: volume /app/vivo) separa o que muda da base estática.
const PASTA_ESTADO = process.env.ESTADO_DIR
  ? pathToFileURL((process.env.ESTADO_DIR.endsWith('/') ? process.env.ESTADO_DIR : `${process.env.ESTADO_DIR}/`))
  : new URL('../data/', import.meta.url);
mkdirSync(PASTA_ESTADO, { recursive: true });
const ARQUIVO = new URL('estado.json', PASTA_ESTADO);
export const PASTA_FOTOS = new URL('fotos/', PASTA_ESTADO);

const vazio = (): Estado => ({ vendedores: [], notas: [], mensagens: [], chats: {} });

export const estado: Estado = existsSync(ARQUIVO) ? JSON.parse(readFileSync(ARQUIVO, 'utf8')) : vazio();
mkdirSync(PASTA_FOTOS, { recursive: true });

export function salvar() {
  writeFileSync(ARQUIVO, JSON.stringify(estado, null, 2));
}

export function zerar() {
  Object.assign(estado, vazio());
  rmSync(PASTA_FOTOS, { recursive: true, force: true });
  mkdirSync(PASTA_FOTOS, { recursive: true });
  salvar();
}

export function registrarMensagem(chatId: string, de: Mensagem['de'], texto: string, foto?: string) {
  estado.mensagens.push({ chatId, de, texto, ...(foto ? { foto } : {}), em: new Date().toISOString() });
  salvar();
}

export const soDigitos = (s: string) => s.replace(/\D/g, '');

/** Mesmo telefone se os 9 últimos dígitos batem (ignora +55, DDD com zero, máscara). */
export const mesmoTelefone = (a: string, b: string) => {
  const x = soDigitos(a);
  const y = soDigitos(b);
  return x.length >= 8 && y.length >= 8 && x.slice(-9) === y.slice(-9);
};

export const vendedorDoChat = (chatId: string) => estado.vendedores.find((v) => v.chatId === chatId);

/** Token do link da "Minha área"; cria na primeira vez. */
export function tokenDe(v: VendedorVivo): string {
  if (!v.token) {
    v.token = randomBytes(9).toString('base64url');
    salvar();
  }
  return v.token;
}
