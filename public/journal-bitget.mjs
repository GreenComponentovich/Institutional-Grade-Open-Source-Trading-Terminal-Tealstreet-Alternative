import {mergeExecutions,mergeExecutionRanges} from './journal-lifecycle.mjs';
import {mergeTrades} from './journal-model.mjs';
import {bitgetClose,bitgetPages} from './journal-bitget-model.mjs';

const bytes=s=>new TextEncoder().encode(s);
function fill(row){
 const id=String(row.execId??row.tradeId),qty=Number(row.execQty??row.baseVolume),price=Number(row.execPrice??row.price);
 if(!row.orderId||!['buy','sell'].includes(row.side)||![qty,price].every(n=>Number.isFinite(n)&&n>0))throw Error('Incomplete Bitget fill.');
 const detail=row.feeDetail,side=row.side==='buy'?'Buy':'Sell';
 const fee=Array.isArray(detail)&&detail.length&&detail.every(r=>r.feeCoin==='USDT'&&Number.isFinite(Number(r.fee??r.totalFee)))?
   detail.reduce((sum,r)=>sum+Math.abs(Number(r.fee??r.totalFee)),0):null;
 let lane=row.posSide??row.holdSide;
 if(!['long','short'].includes(lane)){
  const action=String(row.tradeSide??'');
  lane=action.endsWith('_long')?'long':action.endsWith('_short')?'short':['open','close'].includes(action)?(action==='open')===(side==='Buy')?'long':'short':'net';
 }
 return {id:'bitget:'+row.symbol+':'+id,execId:id,orderId:String(row.orderId),symbol:row.symbol,category:'linear',
  side,qty,price,time:Number(row.createdTime??row.cTime),fee,closedQty:null,leavesQty:null,sequence:id,lane,
  marginMode:row.marginMode==='crossed'?'cross':row.marginMode};
}

export function bitgetReader(connection,{fetcher=globalThis.fetch.bind(globalThis),now=Date.now,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 const demo=connection.environment==='demo'||connection.testnet||connection.demo;
 if(connection.exchange!=='bitget'||connection.environment&&!['mainnet','demo'].includes(connection.environment)||demo&&connection.environment==='mainnet')
  throw Error('Choose the correct Bitget trading environment.');
 let key,requests=0;
 async function get(endpoint,params,signal){
  const query=new URLSearchParams(params).toString(),path=endpoint+(query?'?'+query:'');
  for(let attempt=0;attempt<3;attempt++){
   signal?.throwIfAborted();
   const headers=demo?{paptrading:'1'}:{};
   if(!endpoint.startsWith('/api/v2/mix/market/')){
    if(!connection.apiKey||!connection.apiSecret||!connection.passphrase)throw Error('Bitget requires an API key, secret and API passphrase.');
    key??=await crypto.subtle.importKey('raw',bytes(connection.apiSecret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const ts=String(now()),sig=await crypto.subtle.sign('HMAC',key,bytes(ts+'GET'+path));
    Object.assign(headers,{'ACCESS-KEY':connection.apiKey,'ACCESS-TIMESTAMP':ts,'ACCESS-PASSPHRASE':connection.passphrase,'ACCESS-SIGN':btoa(String.fromCharCode(...new Uint8Array(sig)))});
   }
   requests++;
   const response=await fetcher('https://api.bitget.com'+path,{method:'GET',headers,cache:'no-store',redirect:'error',signal:AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(20000)])});
   if(response.status===429&&attempt<2){await wait(1200*(attempt+1));continue;}
   const result=await response.json();
   if(endpoint==='/api/v3/account/settings'&&String(result?.code)==='40084')return null;
   if(!response.ok||result?.code!=='00000'||!result.data)throw Error('Bitget '+endpoint+' failed. Check permissions and environment.');
   return result.data;
  }
 }
 async function verify(signal,{requireReadOnly=false}={}){
  const settings=await get('/api/v3/account/settings',{},signal);
  const uta=settings!==null;
  if(uta&&!['hedge_mode','one_way_mode'].includes(settings.holdMode))throw Error('Unable to confirm Bitget account mode.');
  const info=await get(uta?'/api/v3/account/info':'/api/v2/spot/account/info',{},signal);
  const readOnly=/^read[ _-]?only$/i.test(info.permType??'');
  if((requireReadOnly||connection.source==='journal')&&!readOnly)throw Error('Cannot confirm read-only Bitget permissions. Use a verified read-only key or select the saved terminal account.');
  return {readOnly,uta};
 }
 return {verify,
  async sync({start,end,previous=[],previousExecutionData:prior,signal,progress=()=>{}}){
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end<start||prior&&prior.exchange!=='bitget')throw Error('Invalid Bitget history range or provider.');
   const {uta}=await verify(signal),from=Math.max(start,now()-90*86400000+60000);
   if(from>end)throw Error('Bitget imports are limited to the last 90 days.');
   const read=async(path,params)=>{await wait(120);return get(path,params,signal);};
   const rows=(await bitgetPages(read,uta,'positions',from,end)).map(bitgetClose);
   progress({stage:'history',done:1,total:2,records:rows.length,requests});
   const fills=(await bitgetPages(read,uta,'fills',from,end)).map(fill);
   progress({stage:'executions',done:2,total:2,records:rows.length,executions:fills.length,requests});
   const executionData={exchange:'bitget',complete:true,at:now(),start:Math.min(prior?.start??from,from),end:Math.max(prior?.end??end,end),
    ranges:mergeExecutionRanges(prior?.ranges??[],[{start:from,end}]),fills:mergeExecutions(prior?.fills??[],fills),positions:[],adjustments:[]};
   return {trades:mergeTrades(previous,rows),executionData,sync:{at:now(),start:from,end,categories:['linear'],records:rows.length,requests,complete:true,
    executionWarning:start<from?'Bitget limits this import to the last 90 days. Earlier saved trades are retained.':''}};
  },
  async candles(trade,{interval='5',signal}={}){
   const granularity=({'1':'1m','5':'5m','15':'15m','60':'1H','240':'4H',D:'1Dutc'})[interval];
   if(!granularity)throw Error('Invalid Bitget interval.');
   const step=(interval==='D'?1440:Number(interval))*60000;
   const to=Math.min(now(),trade.closedAt+20*step),from=Math.max(to-199*step,(trade.openedAt??trade.closedAt)-20*step);
   const rows=await get('/api/v2/mix/market/history-candles',{symbol:trade.symbol,granularity,productType:'USDT-FUTURES',endTime:to,limit:'200'},signal);
   const candles=new Map();
   for(const r of rows){
    const candle={time:+r[0],open:+r[1],high:+r[2],low:+r[3],close:+r[4],volume:+r[6]};
    if(candle.time>=from&&candle.time<=to&&Object.values(candle).every(Number.isFinite))candles.set(candle.time,candle);
   }
   return [...candles.values()].sort((a,b)=>a.time-b.time);
  }
 };
}
