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

## Publicação (Cloudflare Workers)
É um site estático servido pelo Cloudflare Workers (veja o `wrangler.toml`). Com o repositório conectado ao Cloudflare, cada `git push` na branch `main` publica a versão nova automaticamente.

```bash
npm install
npm run dev      # testa em http://localhost:8787
npm run deploy   # publica no Cloudflare
```

Fan-made, sem ligação com a Rockstar Games. Feito por [@gtsnathan](https://github.com/gtsnathan).
