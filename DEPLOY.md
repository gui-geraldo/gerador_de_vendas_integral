# Publicar no servidor Linux (Docker)

## Como fica a segurança
- Só o **Caddy** abre portas no servidor (80 e 443). O protótipo não publica
  porta nenhuma: ele só é alcançado pelo Caddy, por uma rede interna do Docker.
- O Caddy só repassa para o protótipo. Ninguém chega ao servidor por essas
  portas, só às páginas do protótipo.
- O HTTPS é automático (certificado Let's Encrypt).
- **Tela de gestão, cupons e fotos pedem usuário e senha.** Sem senha, só a
  "Minha área" do vendedor (o link do bot já leva a chave dele).
- **Contêineres travados:** usuário sem privilégio, disco somente leitura
  (menos a pasta da demo), sem capacidades extras, limite de memória.
- O bot do Telegram não precisa de porta aberta: é o protótipo que busca as
  mensagens.

## 1. Pré-requisitos
- Docker com o plugin compose (`docker compose version`).
- Portas 80 e 443 livres. Se já houver outro site no servidor (nginx etc.),
  me avise antes: o Caddy não pode disputar essas portas.
- Endereço: com domínio, crie um registro A apontando para o IP do servidor.
  Sem domínio, use `IP-com-tracos.sslip.io` (ex.: `203-0-113-5.sslip.io`),
  que já aponta para o seu IP.

## 2. Baixar o código
```bash
git clone https://github.com/gui-geraldo/gerador_de_vendas_integral.git
cd gerador_de_vendas_integral
cp .env.example .env
chmod 600 .env
```

## 3. Gerar a senha da tela de gestão
```bash
docker run --rm caddy:2 caddy hash-password --plaintext 'SUA-SENHA-FORTE'
```
Copie o resultado (começa com `$2a$`).

## 4. Preencher o .env
```bash
nano .env
```
- `TELEGRAM_BOT_TOKEN` e `AI_API_KEY`: os mesmos do seu computador.
- `DOMINIO`: o domínio ou o `...sslip.io`.
- `GESTOR_USUARIO`: o login (ex.: `gestor`).
- `GESTOR_SENHA_HASH='...'`: o hash do passo 3, **entre aspas simples**.

## 5. Firewall (se usar ufw)
```bash
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
```
Não abra a porta 3000: ela não é usada por fora.

## 6. Subir
**Antes, desligue o protótipo no seu computador.** Dois programas com o
mesmo bot disputam as mensagens.
```bash
docker compose up -d --build
docker compose logs -f app
```
O log deve mostrar `Bot do Telegram: https://t.me/...`. Saia do log com Ctrl+C.

Abra `https://SEU-DOMINIO`: o navegador pede usuário e senha.

## Dia a dia
- Ver o log: `docker compose logs -f app`
- Reiniciar: `docker compose restart app`
- Atualizar o código: `git pull && docker compose up -d --build`
- Zerar a demo: "Zerar demo" na tela, ou `/reset` no bot.
- Desligar tudo: `docker compose down` (a demo fica guardada no volume;
  `docker compose down -v` apaga também).
