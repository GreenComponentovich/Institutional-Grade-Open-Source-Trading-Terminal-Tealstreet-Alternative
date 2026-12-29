# Schizo Terminal Local release history

[Download the latest stable build](https://github.com/GreenComponentovich/Institutional-Grade-Open-Source-Trading-Terminal-Tealstreet-Alternative/releases/latest) · [Installation and checksums](README.md#download-schizo-terminal-local) · [Back up a profile](docs/RECOVERY.md)

## v0.6.7

- Connect [BloFin](docs/CONNECTIONS.md#blofin) USDT perpetuals with separate live and Demo credentials, chart orders, position limits and read-only Journal imports. No broker ID is sent.
- The automated checks exercise simulated order responses and do not place trades.

## v0.6.6

- Added OKX and OKX EU connections, Demo environments, Risk controls and Journal history.

## [v0.6.5](https://github.com/GreenComponentovich/Institutional-Grade-Open-Source-Trading-Terminal-Tealstreet-Alternative/releases/tag/v0.6.5) - 18 December 2026

- Find the installed version beside **Window**. The **Updates** icon highlights available releases. The app checks at launch and every 12 hours by default. Automatic downloads are optional and installation requires confirmation.
- The updater verifies the signed release manifest and package hash. Windows and AppImage users can select **Install and restart**. On macOS and Debian, complete installation with the system installer.
- The exchange picker shows 27 additional connectors marked **In development**. Four exchanges accept connections in this version. Check [Bybit, Binance, Hyperliquid and Lighter support](README.md#exchange-integrations) by market and Journal import type.

**Upgrading from v0.6.4 or earlier?** Back up the profile, quit the app and install a current build manually once. The in-app updater is included from v0.6.5 onward. Source checkouts still update through Git.

## [v0.6.4](https://github.com/GreenComponentovich/Institutional-Grade-Open-Source-Trading-Terminal-Tealstreet-Alternative/releases/tag/v0.6.4) - 18 December 2026

- The workspace opens at 80% zoom. Native window controls keep their usual size.
- Desktop panels stay side by side in smaller windows and stack in very narrow windows. Dragging and splitting now account for scrollbars.
- Changing themes also works on windows without the native title bar overlay.

## [v0.6.3](https://github.com/GreenComponentovich/Institutional-Grade-Open-Source-Trading-Terminal-Tealstreet-Alternative/releases/tag/v0.6.3) - 17 December 2026

- Desktop packages bundle the local server for Windows x64, macOS on Apple silicon and Intel, and Linux x64. The packaged app needs no separate Node.js installation, hosted login or VPS.

## What the release checks cover

The [packaging workflow](.github/workflows/desktop.yml) builds the installers. A [separate workflow](.github/workflows/verify-downloads.yml) checks published downloads with temporary workspaces. These checks do not exercise live trading. The signed update manifest is separate from Windows publisher signing and macOS notarization. See [the release process](docs/RELEASING.md) for verification details.
