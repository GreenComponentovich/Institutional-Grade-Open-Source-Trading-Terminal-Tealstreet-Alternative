# Review a trade in Schizo Terminal Local

[Download the desktop app](../README.md#download-schizo-terminal-local) · [Exchange coverage](../README.md#exchange-integrations) · [Journal backups](RECOVERY.md#export-and-restore-journal-data)

You can inspect fills, fees and planned risk without connecting an exchange. The Journal in v0.6.5 includes 126 fictional trades across six markets. The dates move with the day you start the sample. The amounts below come from the [sample generator](../public/journal-sample.mjs) and illustrate the calculations.

## Trace a BTCUSDT short from entry to exit

1. Before connecting an account, open **Journal → Explore the journal**. Look for **Sample workspace**.
2. Choose **All history** and filter to **BTCUSDT**. Open the earliest short with an entry of **68,000** and net P&L of **−90 USDT**.
3. Inspect the chart markers. Two sells opened the short in portions of 60% and 40%. Two buys closed 35% and then the remaining 65%. All four fills belong to one position.

| How the result was calculated | USDT |
| --- | ---: |
| Value sold at entry | 1,800.00 |
| Value bought back at exit | 1,887.90 |
| Difference before fees | −87.90 |
| Trading fees | 2.10 |
| **Net P&L** | **−90.00** |

The buyback cost more than the initial sale. The Journal already includes the fee in the net result. Subtracting it again would incorrectly show a loss of 92.10 USDT.

For a second check, enter **60** in **Planned risk for this trade**. The result is **−1.5 R** because the trade lost 90 USDT against a hypothetical 60 USDT plan. This field records your review. It does not place a stop order. Sample reviews are temporary.

## Cross-check a different trade in a spreadsheet

Download the [blank journal and three worked rows](https://schizo.pro/guides/crypto-trading-journal-template). The CSV uses the latest BTCUSDT, ETHUSDT and SOLUSDT trades from the same sample generator. Match on symbol, side and entry value because the dates move.

The **last BTCUSDT short** sold for 2,190.00 USDT. Buying it back cost 2,212.90 USDT. Subtracting 2.10 USDT in fees gives **−25.00 USDT**. Compare the [four simulated fills](https://schizo.pro/features/trading-journal#sample-position) with the single completed row. Use the blank file for manual review. It does not import trades into the app.

## Reconcile the full sample

Clear the symbol, date and search filters and select **All history**. The [Journal summary](../public/journal-model.mjs) uses one result per closed sample trade.

| Metric | Calculation | Result |
| --- | --- | ---: |
| Win rate | 86 wins divided by 126 trades | 68.3% |
| Profit factor | 5,935 USDT of gains divided by 2,404 USDT of losses | 2.47 |
| Net P&L | 5,935 minus 2,404 | 3,531 USDT |

The sample has 40 losses and no breakeven trades. Breakeven trades count in the denominator for win rate. Profit factor compares the amounts won and lost. These fictional results say nothing about expected returns.

## Use your own exchange history

Choose **Exit sample**, then **Journal → Connections → Connect a read-only key**. The desktop Journal imports Bybit linear and inverse closes, Binance USDⓈ-M Futures history and fully closed OKX swaps and eligible EU X-Perps. For a first check, match a single close against the exchange using the symbol, time, settlement currency and reported costs.

[Connection guide](CONNECTIONS.md) · [How to read trading journal P&L](https://schizo.pro/guides/trading-journal-pnl-explained) · [Back to the README](../README.md)
