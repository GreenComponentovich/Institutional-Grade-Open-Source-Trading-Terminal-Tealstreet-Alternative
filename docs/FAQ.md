# Schizo Terminal Local FAQ

[Download](../README.md#download-schizo-terminal-local) · [Exchange coverage](../README.md#exchange-integrations) · [Compare terminals](COMPARISON.md) · [Troubleshooting](RECOVERY.md#troubleshooting)

## Which version should I open?

| Goal | Open | What to expect |
| --- | --- | --- |
| Practice placing an order | [Browser demo](https://schizo.pro/demo) | Simulated execution without a funded account. |
| Use the hosted terminal | [Schizo Terminal on the web](https://schizo.pro/trade) | The web workspace uses a Schizo sign-in. |
| Run the terminal on my own computer | [Schizo Terminal Local](../README.md#download-schizo-terminal-local) | Install on Windows, macOS or Linux and create a separate local profile. Connected trading accounts can submit real orders. |

## Does Schizo Terminal have a token?

No. You can run the desktop software without buying a token. The [project page](https://schizo.pro/about) identifies the publisher and links to the official channels.

## Do I need a subscription, Auth0 or a VPS?

You can install and run the desktop release without a Schizo subscription, hosted login or rented server. The installer includes the local server. You need Node.js only if you [run from source](../README.md#run-from-source). Exchange trading fees and funding can still apply.

## What can I do without an API key?

With internet access you can follow public prices, charts, the order book, trades and liquidations. The [sample Journal](JOURNAL.md) lets you review example fills and fees. Reading private balances, importing account history and submitting exchange orders require the appropriate account access.

## Can I use it offline?

You can open your local profile, arrange the workspace and review previously imported records. New candles, live feeds, history imports and order updates require connectivity. A saved layout does not include a live connection.

## Can I import trades without granting trading permission?

Yes. Use **Journal → Connections** with a dedicated read-only key for Bybit linear or inverse closes, Binance USDⓈ-M Futures, [BloFin USDT perpetuals](JOURNAL.md#blofin-positions-and-fills) or [fully closed OKX positions](JOURNAL.md#okx-positions-and-fills). Hyperliquid and Lighter support trading but have no Journal history reader in v0.6.7. [Check the connection guide](CONNECTIONS.md#choose-the-least-access-you-need).

## Is OKX Demo the same as the browser demo?

No. The [browser demo](https://schizo.pro/demo) simulates fills without credentials. **OKX Demo** and **OKX EU Demo** connect to the exchange’s simulated environment and need a matching Demo Trading API key, secret and passphrase. [Check the four OKX choices](CONNECTIONS.md#okx).

## What happens to open orders if I quit?

An order already accepted by the exchange can still fill. Quitting stops local monitoring, including Chaser price updates and future TWAP slices. Check outstanding orders and positions at the exchange before restarting a schedule. [Chaser orders](../README.md#chaser-orders) · [Daily protection](RISK.md#daily-protection)

## Can I limit trading to one open position?

Set **Risk → Maximum open positions** to **1** for the selected derivatives account. A pending entry can reserve the slot. The cap still permits adding to an existing position, so it does not cap the amount invested. [Risk controls and limitations](../README.md#risk-controls)

## Where are my settings and API keys stored?

The desktop app keeps its profile on this computer. A sign-in on another machine will not restore it. See [how the local gateway handles requests](CONNECTIONS.md#where-does-the-desktop-app-send-data) and [which files to back up](RECOVERY.md#back-up-a-desktop-profile) before switching devices.

## Which parts are open source?

The original Schizo code is licensed under [AGPL-3.0-only](../LICENSE). Bundled components have their own terms. TradingView Advanced Charts is proprietary and distributed under separate permission. Read [third-party notices](../THIRD-PARTY.md) before redistributing a build.

For general questions, use [GitHub Discussions](https://github.com/GreenComponentovich/Institutional-Grade-Open-Source-Trading-Terminal-Tealstreet-Alternative/discussions). For security reports, follow the [private reporting process](../SECURITY.md).
