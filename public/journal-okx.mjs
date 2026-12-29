import {mergeExecutions,mergeExecutionRanges} from './journal-lifecycle.mjs';
import {mergeTrades} from './journal-model.mjs';
import {okxClose,okxFill} from './journal-okx-model.mjs';
const DAY=86400000;
const endpoints=new Set(['account/config','account/positions-history','trade/fills-history','public/instruments','market/history-candles','public/time']);
const bytes=s=>new TextEncoder().encode(s);
export function okxReader(connection,{fetcher=globalThis.fetch.bind(globalThis),now=Date.now,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 const exchange=String(connection.exchange).toLowerCase(),eu=exchange.startsWith('okxeu');
 if(!/^okx(?:eu)?(?:demo)?$/.test(exchange))throw Error('Invalid OKX region.');
 const demo=exchange.endsWith('demo')||connection.environment==='demo'||connection.testnet||connection.demo;
 if(connection.environment&&!['mainnet','demo'].includes(connection.environment)||demo&&connection.environment==='mainnet')throw Error('Choose the correct OKX trading environment.');
 const host=eu?'https://eea.okx.com':'https://openapi.okx.com';
 let offset=0,key,requests=0;
 async function get(endpoint,params,signal){
  if(!endpoints.has(endpoint))throw Error('Unsupported OKX Journal request.');
  const qs=new URLSearchParams(params).toString(),path='/api/v5/'+endpoint+(qs?'?'+qs:'');
  for(let attempt=0;attempt<3;attempt++){
   signal?.throwIfAborted();
   const headers=demo?{'x-simulated-trading':'1'}:{};
   if(/^(account|trade)\//.test(endpoint)){
    if(!connection.apiKey||!connection.apiSecret||!connection.passphrase)throw Error('OKX requires an API key, secret and API passphrase.');
    key??=await crypto.subtle.importKey('raw',bytes(connection.apiSecret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const ts=new Date(now()+offset).toISOString();
    const sig=await crypto.subtle.sign('HMAC',key,bytes(ts+'GET'+path));
    Object.assign(headers,{'OK-ACCESS-KEY':connection.apiKey,'OK-ACCESS-TIMESTAMP':ts,'OK-ACCESS-PASSPHRASE':connection.passphrase,'OK-ACCESS-SIGN':btoa(String.fromCharCode(...new Uint8Array(sig)))});
   }
   requests++;
   const response=await fetcher(host+path,{method:'GET',headers,cache:'no-store',redirect:'error',signal:AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(20000)])});
   const result=await response.json();
   if((response.status===429||result.code==='50011')&&attempt<2){await wait(1200*(attempt+1));continue;}
   if(!response.ok||result.code!=='0'||!Array.isArray(result.data))throw Error('OKX '+endpoint+' failed ('+String(result.code??response.status)+'). Check API permissions, region and demo mode.');
   return result.data;
  }
 }
 return {
  async verify(signal,{requireReadOnly=false}={}){
   const before=now(),[clock]=await get('public/time',{},signal);
   if(!(Number(clock?.ts)>0))throw Error('OKX time unavailable.');
   offset=Number(clock.ts)-(before+now())/2;
   const [config]=await get('account/config',{},signal);
   const perms=String(config?.perm??'').split(',').map(p=>p.trim().toLowerCase());
   if(!perms.includes('read'))throw Error('OKX key requires Read permission.');
   const readOnly=perms.length===1;
   if((requireReadOnly||connection.source==='journal')&&!readOnly)throw Error('Use a read-only OKX key for a dedicated Journal connection.');
   return {readOnly};
  },
  async sync({start,end,previous=[],previousExecutionData:prior,signal,progress=()=>{}}){
   if(!Number.isFinite(start)||!Number.isFinite(end)||end<start||prior&&prior.exchange!=='okx')throw Error('Invalid OKX import range or provider.');
   const requested=start;
   start=Math.max(start,end-89*DAY);
   const incoming=[],executions=[],types=eu?['SWAP','FUTURES']:['SWAP'];
   let excluded=0,done=0;
   for(const instType of types){
    const catalogue=await get('public/instruments',{instType},signal);
    const markets=new Map(catalogue.filter(m=>instType==='SWAP'||m.ruleType==='xperp').map(m=>[m.instId,m]));
    if(!markets.size&&instType==='FUTURES')continue;
    if(!markets.size)throw Error('OKX market details unavailable.');
    for(const fills of [false,true]){
     let after;
     const seen=new Set();
     for(;;){
      const params={instType,limit:'100',...(after?{after}:{}),...(fills?{begin:String(start),end:String(end)}:{})};
      const rows=await get(fills?'trade/fills-history':'account/positions-history',params,signal);
      let oldest=Infinity;
      for(const row of rows){
       const time=Number(fills?row.fillTime||row.ts:row.uTime);
       if(!Number.isSafeInteger(time)||time<=0)throw Error('Invalid OKX history timestamp.');
       oldest=Math.min(oldest,time);
       if(time<start||time>end)continue;
       const instrument=markets.get(row.instId);
       if(!instrument){excluded++;continue;}
       if(fills)executions.push(okxFill(row,instrument));
       else{
        const close=okxClose(row,instrument);
        if(close)incoming.push(close);else excluded++;
       }
      }
      progress({stage:fills?'executions':'history',done,total:types.length*2,records:incoming.length,executions:executions.length,requests});
      if(rows.length<100||!fills&&oldest<=start)break;
      const cursor=fills?String(rows.at(-1).billId):String(oldest);
      if(!/^\d+$/.test(cursor)||seen.has(cursor)||seen.size>=500)throw Error('OKX history could not be paged safely. Previous history retained.');
      after=cursor;seen.add(cursor);await wait(fills?220:250);
     }
     done++;
    }
   }
   const trades=mergeTrades(previous,incoming);
   const executionData={exchange:'okx',complete:true,at:now(),start:Math.min(prior?.start??start,start),end,
    ranges:mergeExecutionRanges(prior?.ranges??[],[{start,end}]),fills:mergeExecutions(prior?.fills??[],executions),positions:[],adjustments:[]};
   const executionWarning=(requested<start?'OKX imports up to 89 days. Older cached trades are retained. ':'')+(excluded?excluded+' partial closes or unavailable instrument records excluded.':'');
   return {trades,executionData,sync:{at:now(),start,end,categories:['linear','inverse'],records:incoming.length,excluded,requests,complete:true,executionWarning}};
  },
  async candles(trade,{interval='5',signal}={}){
   const bar=({'1':'1m','5':'5m','15':'15m','60':'1H','240':'4H',D:'1Dutc'})[interval];
   if(!bar)throw Error('Invalid OKX interval.');
   const step=(interval==='D'?1440:Number(interval))*60000;
   const from=Math.max(trade.closedAt-979*step,(trade.openedAt??trade.closedAt)-20*step);
   const values=new Map();
   let cursor=trade.closedAt+20*step;
   while(cursor>from&&values.size<1000){
    const rows=await get('market/history-candles',{instId:trade.symbol,bar,after:String(cursor),limit:'100'},signal);
    if(!rows.length)break;
    const next=Math.min(...rows.map(r=>Number(r[0])));
    if(!(next<cursor))throw Error('Incomplete OKX candle response.');
    for(const r of rows){
     const candle={time:+r[0],open:+r[1],high:+r[2],low:+r[3],close:+r[4],volume:+r[5]};
     if(candle.time>=from&&Object.values(candle).every(Number.isFinite))values.set(candle.time,candle);
    }
    cursor=next;
    if(rows.length<100)break;
   }
   return [...values.values()].sort((a,b)=>a.time-b.time).slice(-1000);
  }
 };
}
