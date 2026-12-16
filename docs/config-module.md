# Configuração (`/configuracao`)

Uma única página, owner-only: **Stripe · SportsEvents**.

Só existe **uma conta Stripe — SportsEvents** (`acct_1UGyfc4pTyJz1twL`, override
`STRIPE_EXPECTED_ACCOUNT_ID`), igual para loja (store.padel1.app), Padel1 e
SportsEvents.

## UI

- Estado global **OK / Problema** (com lista de problemas).
- Uma linha por destino — SportsEvents (site/hub), Padel1, Loja — com OK /
  Problema / Não verificado.
- Formulário: chave pública, chave secreta, webhook SportsEvents+Loja, webhook
  Padel1. Campos vazios mantêm o valor actual; valores nunca são mostrados.
- Sem secrets Boost, sem contas duplicadas, sem intents/env Netlify.

## Verificações

- SportsEvents: `app_settings` (`stripe_publishable_key`, `stripe_secret_key`);
  a chave secreta é validada em `GET /v1/account` e tem de ser a conta esperada.
- Padel1: `platform_stripe_config` tem de ter as mesmas pk/sk e webhook.
- Loja: secrets Edge `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` no projecto
  SE (precisa `SUPABASE_ACCESS_TOKEN` no Netlify do admin; sem ele aparece
  "Não verificado").

## Guardar

`saveStripeAccount` recusa chaves de outra conta, e escreve em SE
`app_settings`, Padel1 `platform_stripe_config` e Edge secrets SE. Pk/sk são
sempre actualizadas juntas.

Rotas antigas (`/configuracao/boost|padel1|sportsevents`, `/produtos/boost/stripe`,
`/produtos/sportsevents/definicoes`) redireccionam para `/configuracao`. Planos
Padel1 continuam em `/produtos/padel1/configuracoes` (sem Stripe).
