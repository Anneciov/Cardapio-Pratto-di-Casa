# Cardápio Pratto di Casa

Página do cardápio do dia para os clientes. Ela lê o cardápio publicado pelo sistema do restaurante
(`cardapio-hoje.json` no Supabase Storage) — não precisa editar este arquivo para mudar os pratos.

Teste sem dados reais: abra `index.html?demo=1`.

## Homologação (testar antes de publicar)

- **Produção**: branch `main` → https://cardapio-pratto-di-casa.vercel.app, banco Supabase `avqytrvpmomtxehjzosq` (dados reais).
- **Homologação**: branch `homologacao` → endereço de preview da Vercel, banco Supabase `esnwhdvqkndnqloebmqb` (`pratto-homologacao`, dados de teste).
- O site escolhe o banco pelo endereço: só `cardapio-pratto-di-casa.vercel.app` usa o banco real. Em homologação aparece a faixa laranja "HOMOLOGAÇÃO" e o WhatsApp do restaurante fica desligado.
- Fluxo: alterar e enviar para `homologacao` → testar no endereço de preview → juntar em `main` para publicar.
- Mudança no banco: aplicar primeiro no projeto de homologação e só depois no de produção.
