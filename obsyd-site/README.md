# Obsyd — the wallet for Elysium

Static site + one Vercel function. No build step.

```
index.html     landing page + the wallet tool (connect, balances, send, receive, pay links, activity)
api/rpc.js     Elysium JSON-RPC relay: keeps your Alchemy key on the server, allows only wallet calls
lib/           ethers v6, QR code generator
assets/        logo, icon, fonts
vercel.json    function + security headers
```

## Deploy on Vercel

1. Push this folder to GitHub, then on vercel.com: **Add New → Project → Import**. Framework preset: **Other**, no build command.
2. Get an Alchemy key: dashboard.alchemy.com → create an app → network **Elysium Mainnet**.
3. Vercel → Project → **Settings → Environment Variables**: add `ALCHEMY_KEY` = your key. Redeploy.
   (Optional: `ELYSIUM_RPC` = any full Elysium RPC URL, which overrides Alchemy.)
4. Point obsyd.online at the project (Settings → Domains).

The key is only read on the server (`process.env.ALCHEMY_KEY`). Never put it in index.html.

## Network

Elysium mainnet · chain ID 99901 (0x1863d) · gas token HYPE (18 decimals) · settles to HyperEVM.
When Kinetiq publishes the mainnet explorer, set `CHAIN.explorer` at the top of the script in index.html to get clickable transaction links.

## What the wallet does

- Connects any browser wallet (EIP-6963 discovery: Rabby, MetaMask, OKX, Coinbase…), adds/switches to Elysium in one click.
- Shows the HYPE balance (with USD price from the Hyperliquid API) and any ERC-20 the user adds by contract address.
- Sends HYPE or tokens: address + balance checks, gas estimate, a review screen, then the user's own wallet signs. Waits for the receipt.
- Receive: address, QR code, copy. Pay links: `?pay=0x…&amount=…&token=0x…` open the wallet with the payment pre-filled; the payer still reviews and signs.
- Activity: transfers sent from Obsyd (stored in the browser) + incoming transfers when the RPC supports `alchemy_getAssetTransfers`.

Non-custodial: Obsyd never sees or stores keys. Elysium is a public chain; transfers are visible on-chain.
