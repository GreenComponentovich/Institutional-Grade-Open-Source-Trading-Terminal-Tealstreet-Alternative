import {bitgetReader} from './journal-bitget.mjs';
import {bybitReader} from './journal-bybit.mjs';
import {blofinReader} from './journal-blofin.mjs';
import {okxReader} from './journal-okx.mjs';
import {binanceReader} from './journal-binance.mjs';
import {journalExchange} from './journal-connections.mjs';
export const journalProviderName=connection=>({binance:'Binance',bitget:'Bitget',blofin:'BloFin',okx:'OKX',okxeu:'OKX EU',bybit:'Bybit'})[journalExchange(connection)];
export const journalReader=(connection,options)=>journalExchange(connection)==='bitget'?bitgetReader(connection,options):journalExchange(connection)==='blofin'?blofinReader(connection,options):journalExchange(connection).startsWith('okx')?okxReader(connection,options):journalExchange(connection)==='binance'?binanceReader(connection,options):bybitReader(connection,options);
