// Endereço da tela na rede local (para os links que o bot manda ao vendedor).
// BASE_URL no .env, se preenchido, vence (ex.: um túnel público no futuro).
import { networkInterfaces } from 'node:os';

export const PORTA = Number(process.env.PORT) || 3000;

export function ipsLocais(): { nome: string; ip: string }[] {
  return Object.entries(networkInterfaces()).flatMap(([nome, lista]) =>
    (lista ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => ({ nome, ip: i.address })),
  );
}

/** Prefere o Wi-Fi; evita link-local (169.254), VirtualBox (192.168.56.x) e redes virtuais. */
export function enderecoBase(): string {
  if (process.env.BASE_URL) return process.env.BASE_URL.replace(/\/$/, '');
  const ips = ipsLocais().filter((x) => !x.ip.startsWith('169.254.') && !x.ip.startsWith('192.168.56.') && !/virtual|vbox|vmware|vethernet|tailscale/i.test(x.nome));
  const escolhido = ips.find((x) => /wi-?fi|wlan|wireless/i.test(x.nome)) ?? ips[0];
  return `http://${escolhido?.ip ?? 'localhost'}:${PORTA}`;
}
