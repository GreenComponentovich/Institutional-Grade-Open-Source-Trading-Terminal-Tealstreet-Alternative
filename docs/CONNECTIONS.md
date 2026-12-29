# Connect an exchange

[Back to the README](../README.md) · [Risk controls](RISK.md) · [Connection problems](RECOVERY.md#troubleshooting)

## Choose the least access you need

| Goal | Where to start | Access |
| --- | --- | --- |
| Watch prices, charts, trades or depth | **Trade** | No API key |
| Practice submitting orders | [Browser demo](https://schizo.pro/demo) | Simulated account |
| Import Bybit, OKX or Binance futures history | **Journal → Connections → Connect a read-only key** | Dedicated read-only HMAC key with history access |
| Trade through the desktop app | **API Keys → Add Account** | Account reads and order permissions for the product you use |

For Bybit and Binance, create a separate key for this installation. Keep withdrawal and transfer permissions disabled. Enable trading only if you intend to submit real orders. [Binance explains the permission types and IP restrictions](https://www.binance.com/en/academy/articles/what-are-api-keys-and-security-types).

**A separate Journal key is useful even if you already trade.** The Journal checks dedicated keys for read-only access. Selecting an existing trading connection in the Journal leaves that key’s original permissions intact.

## Where does the desktop app send data?

Schizo Terminal Local starts its own [server](../server.mjs) on `127.0.0.1:4364`. The desktop window and server run on the same computer. You can inspect the [request routing](../public/local-network.js) and [exchange gateway](../lib/gateway.mjs) in this repository.

| Action | What happens |
| --- | --- |
| Save a local profile | The app writes encrypted state to the desktop profile. The [storage code](../lib/store.mjs) shows how it handles the key on each OS. |
| Open a public chart | The data provider receives market data requests. You can request prices without giving the app a trading key. |
| Import account history | The Journal requests private records from the selected exchange. [Supported history readers](../public/journal-providers.mjs) cover Bybit, Binance and OKX. |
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

### OKX

Choose **OKX** for global accounts or **OKX EU** for European accounts. Choose the matching **Demo** variant for simulated trading. These use separate API keys. US and Australian accounts require a different endpoint and are outside this connector's scope.

Enter the API key, secret and OKX API passphrase. Use Read for Journal imports. Only enable Trade for order entry and keep withdrawals disabled. Check the account mode, margin and available contracts before trading. The ticket opens cross-margin swaps and eligible EU X-Perps. Risk uses the exchange contract count to close positions. New orders use independent client IDs without a broker tag.

Start with a Demo key. Check balances and the position side, then compare a completed trade against OKX position history. The Journal imports up to 89 days and keeps earlier imports on this device. [OKX API reference](https://www.okx.com/docs-v5/en/)

### Hyperliquid

Enter the public main wallet address and use a dedicated, authorized **API wallet** for signing. Check the account, network and optional subaccount or owned vault before saving. The main wallet and signing agent have different roles. Never enter a seed phrase or the main wallet’s private key into an API wallet field. See [Hyperliquid’s API wallet guide](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/nonces-and-api-wallets).

### Lighter

Use the **account index**, **API key index** and the matching API signing key for the selected network. The two indices identify different things. The account index selects the trading account and the key index selects its registered key. Keep the wallet recovery phrase and main wallet private key out of the terminal. See [Lighter’s account and key setup example](https://github.com/elliottech/lighter-python/blob/main/examples/system_setup.py).

## Verify before trading

- Check the account name, venue and environment. Compare a balance, open orders and positions with the exchange itself.
- If a panel is stale or missing data, resolve that first. A connected public feed alone cannot verify private account access.
- Review [Daily protection](RISK.md#daily-protection) before arming it. Cancellation and closing require trading permission.
- If a key may have leaked, revoke it at the exchange and check the account there. Removing the saved connection only removes the local copy. Follow the [security guide](../SECURITY.md).
