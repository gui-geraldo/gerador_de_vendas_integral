# Protótipo: Agente Instigador de Vendas

## Ligar
Na pasta do projeto: `npm start`. Aparecem os endereços:
- Tela de gestão: http://localhost:3000 (no celular, o endereço 192.168.x.x, na mesma rede Wi-Fi)
- Cupons para imprimir: http://localhost:3000/cupons
- Bot: https://t.me/Agente_Instigador_de_Vendas_bot

O computador precisa ficar ligado com o programa rodando durante a demo.

## Roteiro da demo
1. Na tela, "Ver como: Gerente · Suplementos Forte" > Vendedores > pré-cadastrar
   quem vai demonstrar, com o telefone do Telegram dele.
2. No celular, abrir o bot, mandar "oi" e digitar o telefone: entra direto e recebe o botão "Abrir minha área".
3. Mandar a foto do QR dos cupons, na ordem:
   1. conta 2 creatinas (o whey de outra marca vai para a cesta)
   2. whey + pré-treino Integral
   3. só outras marcas: não conta para a meta
   4. nota de outra loja: recusada
   5. 3 creatinas: bate a Campanha Creatina
   Mandar o 1 de novo: "nota já registrada".
4. Na tela, aba Vendas: as notas aparecem na hora, com o selo "via Telegram".
5. Abrir a "Minha área" do vendedor (botão no bot, /painel, ou "ver a área dele" na aba Vendedores): meta, campanha, ranking e notas.
6. Perguntar algo no bot ("creatina pode tomar todo dia?") e mandar /bomdia.
7. Trocar para "Plataforma (todas as lojas)": por loja, preço na ponta, ruptura.

Caminho sem pré-cadastro: telefone digitado não cadastrado > bot pede o CNPJ
(Suplementos Forte: 12.345.678/0001-95) e o nome > aparece em
"Aguardando aprovação" na aba Vendedores > Aprovar > o bot avisa.

Se a foto falhar, dá para digitar o número da nota (1201, 1202, 1203, 3310, 1204).

## Zerar entre ensaios
/reset no bot, ou "Zerar demo" no rodapé da tela.

## Ensaio automático (sem Telegram)
`node --env-file=.env scripts/simular-demo.ts` roda o roteiro inteiro com a IA de verdade e zera no fim.

## O que é estático
Lojas, vendedores de exemplo, histórico de vendas, rupturas e conversas de
exemplo vêm de `data/seed.json`. O que acontece na demo fica em
`data/estado.json` (apagado pelo reset).
