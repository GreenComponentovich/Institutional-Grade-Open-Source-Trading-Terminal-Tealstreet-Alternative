# Connect an exchange

[Back to the README](../README.md) · [Risk controls](RISK.md) · [Connection problems](RECOVERY.md#troubleshooting)

## Choose the least access you need

| Goal | Where to start | Access |
| --- | --- | --- |
| Watch prices, charts, trades or depth | **Trade** | No API key |
| Practice submitting orders | [Browser demo](https://schizo.pro/demo) | Simulated account |
| Import Bybit, OKX, Bitget, BloFin or Binance futures history | **Journal → Connections → Connect a read-only key** | Dedicated read-only HMAC key with history access |
| Trade through the desktop app | **API Keys → Add Account** | Account reads and order permissions for the product you use |

For Bybit, Binance, Bitget, BloFin and OKX, create a separate key for this installation. Keep withdrawal and transfer permissions disabled. Enable trading only if you intend to submit real orders. [Binance explains the permission types and IP restrictions](https://www.binance.com/en/academy/articles/what-are-api-keys-and-security-types).

**A separate Journal key is useful even if you already trade.** The Journal checks dedicated keys for read-only access. Selecting an existing trading connection in the Journal leaves that key’s original permissions intact.

## Where does the desktop app send data?

Schizo Terminal Local starts its own [server](../server.mjs) on `127.0.0.1:4364`. The desktop window and server run on the same computer. You can inspect the [request routing](../public/local-network.js) and [exchange gateway](../lib/gateway.mjs) in this repository.

| Action | What happens |
| --- | --- |
| Save a local profile | The app writes encrypted state to the desktop profile. The [storage code](../lib/store.mjs) shows how it handles the key on each OS. |
| Open a public chart | The data provider receives market data requests. You can request prices without giving the app a trading key. |
| Import account history | The Journal requests private records from the selected exchange. [Supported history readers](../public/journal-providers.mjs) cover Bybit, Binance, Bitget, BloFin and OKX. |
| Submit an exchange order | The local gateway sends an authenticated request through your computer’s network. The exchange decides whether to accept it. |
| Check for an update | The [desktop updater](../electron/desktop-updates.cjs) checks GitHub for a release. You can disable automatic checks in **Updates**. |

**Protect the whole profile directory.** Windows uses [user-bound data protection](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata) for the storage key. On macOS and Linux, the key file sits beside the encrypted state. Someone who obtains both files may be able to read it. Keep [backups and Journal exports](RECOVERY.md) private and out of public issues.

## Set an IP restriction

Where the venue offers an IP allowlist, use the **public outbound IP** of the connection the desktop app uses. Its local server listens on `127.0.0.1`. That loopback address and private network addresses such as `192.168.x.x` are unsuitable for the exchange’s public IP field.

A VPN, another network or a changing ISP address can change the outbound IP. If private requests start failing after a network change, check the exchange’s key settings and your current connection. Public prices can still work while authentication fails. Keep the allowlist narrow.

## Choose your connection

### Bybit

1. Create a system-generated key in [Bybit API Management](https://www.bybit.com/en/help-center/article/How-to-create-your-API-key).
2. Select **Bybit** and match the environment to the key. The combined connection covers linear and inverse contracts.
3. Enable Spot only if needed. This mode uses available balances. Check the Spot permissions and balances separately.
4. Before using order controls, confirm the selected account, settlement asset and symbol. For example, a USDC perpetual and a USDT perpetual can have different identifiers.

### Binance

Select **Futures** for USDⓈ-M contracts. The terminal checks for Standard Futures or Portfolio Margin without changing your account mode. Use the separate **Spot** connection for Spot trading. For Journal history, choose **Binance USD-M Futures**. A Spot-only key cannot supply futures history.

### Bitget

1. Select **API Keys → Add Account → Bitget**. The connector covers USDT perpetuals. It checks whether your key belongs to Classic or Unified (UTA) before routing private requests.
2. Set **Testnet** for Bitget Demo Trading and use a Demo key. Keep it off for live trading. Enter the key, secret and matching API passphrase. Use account and position reads, plus futures order access only if trading. Leave withdrawals off.
3. Check the displayed account balance, position mode, side and base quantity. In hedge mode use Reduce to exit an existing side. Check the exchange after amending a chart line. A combined Unified TP/SL strategy must be cancelled as a pair.
4. In **Journal → Connections**, select the saved account for [closed trades and fills](JOURNAL.md#bitget-positions-and-fills). For a separate key, the app must be able to verify read-only access.

[Bitget Demo API](https://www.bitget.com/docs/classic/demo-trading/rest-api) · [Unified strategy orders](https://www.bitget.com/legacy-docs/uta/strategy/Place-Strategy-Order)

### BloFin

1. Choose **API Keys → BloFin**. The connector covers linear USDT perpetuals. Use one-way or hedge mode with Multi-Position turned off.
2. Select **Testnet** for BloFin Demo Trading and use Demo credentials. Leave it off for live credentials. Save each environment under a different name.
3. Enter the API key, secret and API passphrase. A dedicated [Journal connection](JOURNAL.md#blofin-positions-and-fills) requires read-only permission. Trading needs trading permission. Leave withdrawals disabled.
4. Check the account, symbol, margin mode and size before submitting. The API uses contracts. The position and Journal show base quantity. Check the contract value for each instrument.

The connector amends eligible limit, trigger and protective orders in place. If an amendment or batch fails, check the orders at BloFin before retrying. No broker ID is attached. Tests cover public feeds and simulated private responses. No exchange-side fill is implied.

[API reference](https://docs.blofin.com/index.html) · [Order tests](../tests/blofin.test.mjs)

### OKX

Schizo Terminal Local v0.6.6 supports cross-margin swaps and eligible EU X-Perps. An X-Perp has an expiry date. Check the instrument details before using it. OKX Spot, options, conventional futures and the separate US and Australian endpoints are outside this connection’s scope.

| Account registration | Live key | Demo Trading key |
| --- | --- | --- |
| Global OKX | OKX | OKX Demo |
| OKX Europe | OKX EU | OKX EU Demo |

1. Create a key in the matching OKX environment. Demo Trading has its own keys. Enable Read and add Trade only for order entry and management. Keep withdrawals disabled.
2. In **API Keys → Add Account**, select the entry above. Give it a distinct name and supply the API key, secret and API passphrase you chose when creating the key.
3. Compare a private balance and the position side with the same account in OKX. If only public prices load, check the region, environment, passphrase and IP restrictions.
4. In a split layout, check which account and instrument the selected chart controls. Confirm the size unit in Place Order. Dragging a supported TP/SL line requests an amendment to the selected leg. Check the trigger and both protective levels at OKX before repeating a change.

The connector generates client order IDs without a broker tag. [Risk](RISK.md#position-cap) tracks hedge sides separately. For [Journal imports](JOURNAL.md#okx-positions-and-fills), use a separate read-only key or select an existing saved account. Revoke the key in OKX API management to remove its access.

[OKX setup and troubleshooting](https://schizo.pro/docs/okx) · [OKX API reference](https://www.okx.com/docs-v5/en/) · [OKX Europe on X-Perps](https://www.okx.com/en-eu/help/okx-x-perps-eea-what-are-expiry-perps)

### Hyperliquid

Enter the public main wallet address and use a dedicated, authorized **API wallet** for signing. Check the account, network and optional subaccount or owned vault before saving. The main wallet and signing agent have different roles. Never enter a seed phrase or the main wallet’s private key into an API wallet field. See [Hyperliquid’s API wallet guide](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/nonces-and-api-wallets).

### Lighter

Use the **account index**, **API key index** and the matching API signing key for the selected network. The two indices identify different things. The account index selects the trading account and the key index selects its registered key. Keep the wallet recovery phrase and main wallet private key out of the terminal. See [Lighter’s account and key setup example](https://github.com/elliottech/lighter-python/blob/main/examples/system_setup.py).

## Verify before trading

- Check the account name, venue and environment. Compare a balance, open orders and positions with the exchange itself.
- If a panel is stale or missing data, resolve that first. A connected public feed alone cannot verify private account access.
- Review [Daily protection](RISK.md#daily-protection) before arming it. Cancellation and closing require trading permission.
- If a key may have leaked, revoke it at the exchange and check the account there. Removing the saved connection only removes the local copy. Follow the [security guide](../SECURITY.md).
