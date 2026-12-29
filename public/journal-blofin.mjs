import {mergeExecutions,mergeExecutionRanges} from './journal-lifecycle.mjs';
import {mergeTrades} from './journal-model.mjs';

const bytes=s=>new TextEncoder().encode(s);
const endpoints=new Set(['user/query-apikey','account/positions-history','trade/fills-history','market/instruments','market/candles']);
const positive=x=>Number.isFinite(Number(x))&&+x>0;
const amount=x=>x!=null&&String(x).trim()!==''&&Number.isFinite(Number(x));
const kinds={closed:'Closed position',liquidated:'Liquidation',adl:'ADL'};

function close(row,m,state){
 const lane=row.positionSide==='net'?({buy:'long',sell:'short'})[row.side]:row.positionSide;
 if(!['long','short'].includes(lane)||!row.historyId||!amount(row.realizedPnl)||!['openAveragePrice','closeAveragePrice','closePositions','createTime','updateTime'].every(k=>positive(row[k]))||+row.createTime>+row.updateTime)
  throw Error('Incomplete BloFin closed position. Previous import retained.');
 const qty=+row.closePositions*+m.contractValue,entry=+row.openAveragePrice,exit=+row.closeAveragePrice;
 return {id:'blofin:'+row.historyId,exchange:'blofin',category:'linear',symbol:row.instId,side:lane==='long'?'Long':'Short',currency:'USDT',
  orderId:String(row.positionId||row.historyId),openedAt:+row.createTime,closedAt:+row.updateTime,marginMode:row.marginMode,entry,exit,qty,
  net:+row.realizedPnl,fees:amount(row.fee)?+row.fee:null,entryValue:qty*entry,exitValue:qty*exit,
  leverage:positive(row.leverage)?+row.leverage:null,kind:kinds[state]};
}
function fill(row,m){
 if(!row.tradeId||!row.orderId||!['buy','sell'].includes(row.side)||!positive(row.fillSize)||!positive(row.fillPrice)||!positive(row.ts))
  throw Error('Incomplete BloFin fill.');
 return {id:'blofin:'+row.instId+':'+row.tradeId,execId:String(row.tradeId),orderId:String(row.orderId),symbol:row.instId,category:'linear',
  side:row.side==='buy'?'Buy':'Sell',qty:+row.fillSize*+m.contractValue,price:+row.fillPrice,time:+row.ts,
  fee:amount(row.fee)?+row.fee:null,closedQty:null,leavesQty:null,sequence:String(row.tradeId),lane:row.positionSide||'net',marginMode:row.marginMode};
}
export function blofinReader(connection,{fetcher=globalThis.fetch.bind(globalThis),now=Date.now,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 const demo=connection.environment==='demo'||connection.testnet||connection.demo;
 if(connection.exchange!=='blofin'||connection.environment&&!['mainnet','demo'].includes(connection.environment)||demo&&connection.environment==='mainnet')
  throw Error('Choose the correct BloFin trading environment.');
 const host=demo?'https://demo-trading-openapi.blofin.com':'https://openapi.blofin.com';
 let key,requests=0;
 async function get(endpoint,params,signal){
  if(!endpoints.has(endpoint))throw Error('Unsupported BloFin Journal request.');
  const qs=new URLSearchParams(params).toString(),path='/api/v1/'+endpoint+(qs?'?'+qs:'');
  for(let attempt=0;attempt<3;attempt++){
   signal?.throwIfAborted();
   const headers={};
   if(!endpoint.startsWith('market/')){
    if(!connection.apiKey||!connection.apiSecret||!connection.passphrase)throw Error('BloFin requires an API key, secret and API passphrase.');
    key??=await crypto.subtle.importKey('raw',bytes(connection.apiSecret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const ts=String(now()),nonce=crypto.randomUUID();
    const sig=await crypto.subtle.sign('HMAC',key,bytes(path+'GET'+ts+nonce));
    const hex=Array.from(new Uint8Array(sig),b=>b.toString(16).padStart(2,'0')).join('');
    Object.assign(headers,{'ACCESS-KEY':connection.apiKey,'ACCESS-TIMESTAMP':ts,'ACCESS-NONCE':nonce,'ACCESS-PASSPHRASE':connection.passphrase,'ACCESS-SIGN':btoa(hex)});
   }
   requests++;
   const response=await fetcher(host+path,{method:'GET',headers,cache:'no-store',redirect:'error',signal:AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(20000)])});
   if(response.status===429&&attempt<2){await wait(1200*(attempt+1));continue;}
   const result=await response.json();
   if(!response.ok||String(result?.code)!=='0'||(endpoint!=='user/query-apikey'&&!Array.isArray(result.data)))throw Error('BloFin '+endpoint+' failed. Check API permissions and environment.');
   return result.data;
  }
 }
 async function verify(signal,{requireReadOnly=false}={}){
  const config=await get('user/query-apikey',{},signal);
  if(!['0','1'].includes(String(config?.readOnly)))throw Error('Cannot confirm BloFin permissions.');
  const readOnly=String(config.readOnly)==='1';
  if((requireReadOnly||connection.source==='journal')&&!readOnly)throw Error('Use a read-only BloFin key for a dedicated Journal connection.');
  return {readOnly};
 }
 return {verify,
  async sync({start,end,previous=[],previousExecutionData:prior,signal,progress=()=>{}}){
   if(!Number.isFinite(start)||!Number.isFinite(end)||end<start||prior&&prior.exchange!=='blofin')throw Error('Invalid BloFin import range or provider.');
   if(connection.source==='journal')await verify(signal);
   const catalogue=await get('market/instruments',{},signal);
   const markets=new Map(catalogue.filter(m=>m.instType==='SWAP'&&m.contractType==='linear'&&m.settleCurrency==='USDT'&&m.quoteCurrency==='USDT').map(m=>[m.instId,m]));
   if(!markets.size)throw Error('BloFin market details unavailable.');
   const incoming=new Map(),executions=[];
   let excluded=0,done=0;
   for(const state of [...Object.keys(kinds),null]){
    let after;
    const seen=new Set();
    for(;;){
     const params={...(state?{state}:{}),limit:'100',begin:String(start),end:String(end),...(after?{after}:{})};
     const rows=await get(state?'account/positions-history':'trade/fills-history',params,signal);
     for(const row of rows){
      if(state&&row.state&&row.state!==state)continue;
      const time=Number(state?row.updateTime:row.ts);
      if(!Number.isSafeInteger(time)||time<=0)throw Error('Invalid BloFin history timestamp.');
      if(time<start||time>end)continue;
      const market=markets.get(row.instId);
      if(!market){excluded++;continue;}
      if(!positive(market.contractValue))throw Error('Invalid BloFin contract value.');
      if(state){
       const trade=close(row,market,state);
       if(!incoming.has(trade.id))incoming.set(trade.id,trade);
      }else executions.push(fill(row,market));
     }
     progress({stage:state?'history':'executions',done,total:4,records:incoming.size,executions:executions.length,requests});
     if(rows.length<100)break;
     const cursor=String(rows.at(-1)[state?'historyId':'tradeId']);
     if(!/^\d+$/.test(cursor)||seen.has(cursor)||seen.size>=500)throw Error('BloFin history could not be paged safely. Previous history retained.');
     after=cursor;seen.add(cursor);await wait(250);
    }
    done++;
   }
   const trades=mergeTrades(previous,[...incoming.values()]);
   const executionData={exchange:'blofin',complete:true,at:now(),start:Math.min(prior?.start??start,start),end,
    ranges:mergeExecutionRanges(prior?.ranges??[],[{start,end}]),fills:mergeExecutions(prior?.fills??[],executions),positions:[],adjustments:[]};
   const executionWarning=excluded?excluded+' records outside the available BloFin USDT catalogue were excluded.':'';
   return {trades,executionData,sync:{at:now(),start,end,categories:['linear'],records:incoming.size,excluded,requests,complete:true,executionWarning}};
  },
  async candles(trade,{interval='5',signal}={}){
   const bar=({'1':'1m','5':'5m','15':'15m','60':'1H','240':'4H',D:'1D'})[interval];
   if(!bar)throw Error('Invalid BloFin interval.');
   const step=(interval==='D'?1440:Number(interval))*60000;
   const from=Math.max(trade.closedAt-979*step,(trade.openedAt??trade.closedAt)-20*step),to=trade.closedAt+20*step;
   const rows=await get('market/candles',{instId:trade.symbol,bar,before:String(from),after:String(to),limit:'1000'},signal);
   const candles=new Map();
   for(const r of rows){
    const candle={time:+r[0],open:+r[1],high:+r[2],low:+r[3],close:+r[4],volume:+r[7]};
    if(candle.time>=from&&candle.time<=to&&Object.values(candle).every(Number.isFinite))candles.set(candle.time,candle);
   }
   return [...candles.values()].sort((a,b)=>a.time-b.time);
  }
 };
}
