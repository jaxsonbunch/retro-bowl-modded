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

## Players online and expected wait

`/presence` counts the games that have the online screens open, and averages how
long the last 10 Quick Matches waited. The game hides both until the Worker with
this route is deployed.

## The 800 GB cap

`CAP_GB` in `wrangler.toml`. Once TURN data for the month reaches it, or if usage
cannot be checked, no new relay keys are given out. Games already running can
keep using the relay until their key expires (2 hours), and Cloudflare's usage
numbers lag a little, so the cap sits well below the 1,000 GB free tier.

## Head-to-head checks

Run the input and lobby tests from the repository root with Node.js.

```sh
node --test online/tests/*.test.cjs
```

The optional browser test starts the static site and this Worker on loopback.
It uses two independent Chromium contexts at 844 × 390 with touch enabled.
It needs no Cloudflare secrets or deployment. Install its test tools locally
with a recent Node.js release.

```sh
npm install --no-save --package-lock=false playwright miniflare serve-handler
npx playwright install chromium
node online/tests/browser.cjs
node online/tests/browser.cjs --full
```

Both runs check room codes, cancellations, independent picks, invalid matchups,
ready resets, real WebRTC video, pauses and switching possession. Each quarterback
uses Change Play and spends only their own audible. The checks hold the defensive
stick through the snap and compare all 11 positions, then check the final score,
Quick Match, a second game and a closed tab. The short
run sets up a 7–3 lead with one second left after both sides play.
`--full` plays all four quarters with passes and handoffs and leaves
the score and clock to the game. In the second game it also sets up
a low-power kick to test recovery from a missed field goal.

For manual checks, start the game with `npm start` and run the Worker locally
with `npx wrangler dev --local --port 8788` from `online/`. Open the game in
two separate browser profiles at
`http://localhost:3000/retro-bowl-ultimate/game/?server=http://localhost:8788`.
Adjust the site port if needed. The Worker override only works on localhost
or 127.0.0.1. Both profiles should run the same version of the game.
