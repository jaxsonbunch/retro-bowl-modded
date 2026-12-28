# Online play server

Introduces two players by a 4-letter code and hands out a TURN relay for
networks that block direct connections. The game data goes player to player.

## Setup (once, all in the browser)

1. Sign in at dash.cloudflare.com.
2. Workers & Pages > Create > Import a repository. Pick `retro-bowl-modded`.
3. Name it `rbu-online`, set the root directory to `online`, keep the deploy
   command `npx wrangler deploy`, and deploy.
4. Open the new Worker > Settings > Variables and Secrets. Add these four, each
   with type **Secret**:

   | Name | Value |
   |---|---|
   | `TURN_KEY_ID` | the TURN key's ID |
   | `TURN_KEY_TOKEN` | the TURN key's API token (starts with `k1`) |
   | `ANALYTICS_TOKEN` | the Account Analytics API token (starts with `cfut_`) |
   | `ACCOUNT_ID` | your Account ID, shown on the Workers & Pages overview |

5. Copy the Worker's address (ends in `.workers.dev`). The game needs it.
6. To check: open `<address>/ice` in a browser. It should mention
   `turn.cloudflare.com`. If it only shows `stun`, one of the four is wrong.

Never put the tokens in a file in this repo.

## The 800 GB cap

`CAP_GB` in `wrangler.toml`. Once TURN data for the month reaches it, or if usage
cannot be checked, no new relay keys are given out. Games already running can
keep using the relay until their key expires (2 hours), and Cloudflare's usage
numbers lag a little, so the cap sits well below the 1,000 GB free tier.
