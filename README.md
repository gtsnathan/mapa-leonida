# Mapa de Leonida — GTA 6

Mapa interativo para completar o GTA 6: cartas colecionáveis, flamingos, WAiNK, meditação, descobertas submarinas, stunt jumps, OVNI/ET, fantasmas e easter eggs. São cerca de 770 pontos, com filtros, busca e progresso salvo no próprio aparelho.

## Recursos
- Zoom e arraste com o dedo ou o mouse, busca por nome, loja ou coleção
- Filtros por categoria e botão "Encontrei" com progresso salvo no navegador
- Opção de esconder o que já foi encontrado
- Botão **+** para marcar pontos próprios
- Backup do progresso (copiar e restaurar em texto)

## Sobre o mapa
A imagem do mapa oficial de Leonida **não vem no repositório**, porque ela é da Rockstar Games. Ao abrir o site, carregue a sua cópia do pôster "The Great State of Leonida" (1652×2262). Ela fica salva só no seu aparelho.

Os locais vêm de guias da comunidade (dez/2026). Cada pino fica no bairro ou na loja citada pelo guia, não na coordenada exata.

## Acesso pago (R$ 9,99 no Pix)
- O mapa só abre para quem pagou. Sem login, o site mostra a página de venda.
- O cliente digita o e-mail e paga o Pix (Mercado Pago). Quando o Pix cai, o acesso abre na hora naquele aparelho.
- Pra entrar de novo, o cliente recebe um código de 6 números no e-mail (Brevo).
- **1 aparelho por vez:** entrar num aparelho novo derruba o anterior. São até 2 trocas a cada 30 dias (`MAX_DEVICE_CHANGES`).
- Tudo fica no banco D1 (`schema.sql`).

### Configurar (uma vez)
1. Criar o banco: Cloudflare → Storage & Databases → D1 → Create → `mapa-leonida-db`. Copiar o **Database ID** para o `wrangler.toml`.
2. Criar as tabelas: no D1, aba **Console**, colar o conteúdo de `schema.sql` e executar.
3. Cadastrar os segredos em Workers → mapa-leonida → Settings → Variables and Secrets:
   - `MP_ACCESS_TOKEN`: Mercado Pago → Suas integrações → credenciais de produção (Access Token `APP_USR-...`)
   - `MP_WEBHOOK_SECRET`: Mercado Pago → Webhooks, com a URL `https://SEU-SITE/api/mp/webhook` e o evento "Pagamentos". Copiar a assinatura secreta.
   - `BREVO_API_KEY` e `MAIL_FROM`: conta grátis na Brevo, com o remetente verificado
   - `ADMIN_TOKEN`: uma senha sua

### Admin
Liberar acesso na mão, tirar acesso ou zerar as trocas de aparelho:
```bash
curl -X POST https://SEU-SITE/api/admin/grant -H "Authorization: Bearer SUA_SENHA" -H "content-type: application/json" -d '{"email":"cliente@email.com"}'
# também: /api/admin/revoke e /api/admin/reset-devices
```

## Publicação (Cloudflare Workers)
É um Worker (`src/index.js`) que serve a página de venda (`src/landing.html`) e o mapa (`src/app.html`). Com o repositório conectado ao Cloudflare, cada `git push` na `main` publica sozinho.

```bash
npm install
npm run dev      # testa em http://localhost:8787
npm run deploy   # publica no Cloudflare
```

Fan-made, sem ligação com a Rockstar Games. Feito por [@gtsnathan](https://github.com/gtsnathan).
