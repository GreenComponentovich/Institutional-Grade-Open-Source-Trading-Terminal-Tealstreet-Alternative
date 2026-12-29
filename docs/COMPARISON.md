# Schizo Terminal Local, Tealstreet and Insilico Terminal

If you are looking for a Tealstreet or Insilico Terminal alternative, compare how you manage credentials, follow moving quotes and run scheduled orders when your computer is off.

This comparison covers [Schizo Terminal Local v0.6.6](https://github.com/GreenComponentovich/Institutional-Grade-Open-Source-Trading-Terminal-Tealstreet-Alternative/releases/tag/v0.6.6) and the vendors’ documentation reviewed on 20 December 2026. Schizo Terminal Local is the desktop project in this repository. The hosted Schizo workspace has a separate sign-in.

For an OKX account, start with [product coverage](https://schizo.pro/exchanges/okx). Local distinguishes global and EU connections, live and Demo credentials, and [fully closed derivatives history](JOURNAL.md#okx-positions-and-fills). Compare the exact product and region when evaluating other terminals.

## Moving between computers

**Tealstreet** offers [desktop builds and a web app](https://www.tealstreet.io/download). Its optional [cloud sync for API keys](https://docs.tealstreet.io/docs/connect/cloud-sync) lets you unlock saved exchange connections on multiple devices. Its documentation describes encrypting the keys on your device before upload.

**Schizo Terminal Local** stores each desktop profile on the machine where you created it. To move to another computer, export the Journal, create a new local profile and reconnect your accounts. Copying the Windows profile folder alone can leave the storage key unreadable. [Migration guide](RECOVERY.md#move-to-another-computer)

For a second workstation, decide whether you want synced connections or separate credentials and backups for each machine. Both products offer adjustable layouts. [Tealstreet layout controls](https://docs.tealstreet.io/docs/trade/terminal) · [Schizo desktop workspace](../README.md#workspace-and-market-data)

## Where do I find a limit chaser?

| Terminal | Controls to look for |
| --- | --- |
| [Schizo Terminal Local](../README.md#chaser-orders) | **Quick → Chase Bid** or **Chase Ask** follows the quote with a post-only order. **TWAP → Child order type → Limit chaser** applies chasing to each slice. |
| [Tealstreet](https://docs.tealstreet.io/docs/trade/placing-orders) | Its order guide covers Limit Chasers and the option to use chaser orders with TWAP. |
| [Insilico Terminal](https://docs.insilicoterminal.com/documentation/terminal-cli/chase-orders) | Its command line supports a limit chase with a stopping condition expressed as a price, percentage or dollar amount. |

Check the selected market, how repricing stops and whether an order remains open when the chase ends. A moving limit can fill at a different price from the first quote.

## Running a TWAP with the computer off

Suppose a TWAP splits an order into ten parts. You quit after the third submission. What happens to the other seven?

| Execution method | After the client closes |
| --- | --- |
| [Schizo Terminal Local TWAP](../README.md#chaser-orders) | The desktop stops sending future slices. Check the exchange for any orders already submitted. |
| [Insilico Terminal client-side TWAP](https://docs.insilicoterminal.com/documentation/market/twap) | Insilico documents that closing the terminal ends the client-side process. |
| [Insilico Cortex](https://docs.insilicoterminal.com/documentation/cortex/server-side-execution) | Insilico runs the schedule on its servers, so it can continue after you close the browser or turn off the computer. |

In Schizo, **Limit chaser** changes how each slice follows the bid or ask. The schedule still runs on your machine. A submitted order and a filled order are different states. Check both open orders and fills before resuming.

## Checking your own trading workflow

1. Find your contract type in [Schizo’s exchange table](../README.md#exchange-integrations). Check Spot, derivatives and Journal imports independently.
2. Try the [browser demo](https://schizo.pro/demo) for simulated execution. Use the [desktop Journal walkthrough](JOURNAL.md) to reconcile a closed trade with its fills and fees.
3. Read the [local risk controls](RISK.md) before relying on a position limit or loss threshold. Local monitoring requires a running, connected app.

For comparisons covering **Schizo’s web terminal**, see [Tealstreet and Schizo](https://schizo.pro/compare/tealstreet) and [Insilico Terminal and Schizo](https://schizo.pro/compare/insilico-terminal).

Use the [side-by-side comparison](https://schizo.pro/compare#worksheet) to compare documented workflows and download the table with source links.
