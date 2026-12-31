import path from 'node:path';

// Injected into the native adapter. A chart drag must never cancel a sibling
// protection leg or leave the position unprotected while replacing an order.
async function amendProtection(exchange,order,update,types,adjust,endpoint){
 if(order.type===types.Conditional)return exchange.updateTriggerAlgoOrder({order,update});
 const leg=order.type===types.TakeProfit?'Tp':order.type===types.StopLoss?'Sl':null;
 if(!leg)throw Error('This OKX order cannot be amended in place.');
 const market=exchange.store.marketsBySymbol[order.symbol];
 const algoId=String(order.id).replace(/_(?:sl|tp)$/,'');
 if(!market||!/^\d+$/.test(algoId)||order.info?.algoId&&String(order.info.algoId)!==algoId)
  throw Error('Refresh OKX orders before moving this line.');
 const body={instId:market.id,algoId,cxlOnFail:false};
 if('price' in update){
  const price=adjust(Number(update.price),market.precision.price);
  if(!Number.isFinite(price)||price<=0)throw Error('Invalid OKX protection price.');
  const prefix=leg.toLowerCase(),type=order.info?.[prefix+'TriggerPxType'],limit=order.info?.[prefix+'OrdPx'];
  body['new'+leg+'TriggerPx']=String(price);
  body['new'+leg+'OrdPx']=Number(limit)>0?String(limit):'-1';
  if(['mark','last','index'].includes(type))body['new'+leg+'TriggerPxType']=type;
 }
 if('amount' in update&&Number(update.amount)!==Number(order.amount)){
  const size=adjust(Number(update.amount),market.precision.amount);
  if(!Number.isFinite(size)||size<=0||Number(order.info?.closeFraction)>0)throw Error('Cannot resize this OKX protection order.');
  body.newSz=String(size);
 }
 if(!('price' in update)&&!body.newSz)return [order.id];
 const {data}=await exchange.xhr.post(endpoint,body);
 const result=data?.data?.[0];
 if(String(data?.code)!=='0'||String(result?.sCode)!=='0'||String(result?.algoId)!==algoId)
  throw Error(result?.sMsg||data?.msg||'OKX did not confirm the protection amendment. Refresh orders.');
 return [order.id];
}

// Worker-side history for the chart and Closed Positions. The cursor is already
// exclusive, so subtracting another millisecond would skip valid closures.
async function okxClosedRows(exchange,options,endpoint){
 if(exchange.isPublicDataOnly)return [];
 const {symbol,from,to}=options,market=symbol&&exchange.store.marketsBySymbol[symbol];
 if(symbol&&!market)return [];
 const types=market?[exchange.getMarketInstrumentType(market)]:exchange.getInstrumentTypes();
 const results=new Map();
 for(const instType of types){
  let after=to?Number(to)+1:undefined;
  for(let page=0;page<100;page++){
   const params={instType,limit:100};
   if(market)params.instId=market.id;
   if(after)params.after=String(after);
   if(page||instType!==types[0])await new Promise(resolve=>setTimeout(resolve,250));
   const {data}=await exchange.xhr.get(endpoint,{params});
   if(String(data?.code)!=='0'||!Array.isArray(data.data))throw Error(data?.msg||'OKX position history unavailable.');
   let cursor=Infinity;
   for(const row of data.data){
    const time=Number(row.uTime);
    if(!Number.isFinite(time)||time<=0)throw Error('Invalid OKX history timestamp.');
    cursor=Math.min(cursor,time);
    if(time<from||time>to||!['2','3','6'].includes(String(row.type)))continue;
    const m=exchange.store.marketsById[row.instId];
    if(!m||market&&market.id!==row.instId||exchange.getMarketInstrumentType(m)!==instType)continue;
    if(!row.posId||!['long','short'].includes(row.direction)||!Number.isFinite(Number(row.realizedPnl))||row.realizedPnl==null||row.realizedPnl===''||!(+row.closeTotalPos>0&&+row.closeAvgPx>0&&+row.openAvgPx>0&&+row.cTime>0))throw Error('Incomplete OKX closed position.');
    const id=[row.instId,row.posId,row.cTime,row.direction].join(':');
    if(!results.has(id))results.set(id,row);
   }
   if(data.data.length<100||cursor<=from)break;
   if(after&&cursor>=after)throw Error('OKX history cursor did not advance.');
   after=cursor;
  }
 }
 return [...results.values()].sort((a,b)=>Number(b.uTime)-Number(a.uTime));
}
async function okxClosedPnl(exchange,options,mapRow){
 const rows=await exchange.fetchClosedPositionRows(options);
 return rows.slice(0,options.limit??2000).map(row=>{
  const market=exchange.store.marketsById[row.instId];
  const mapped=mapRow(row,market,exchange.contractsToBase.bind(exchange),options.accountName);
  const currency=market.info?.settleCcy||(market.isInverse?market.base:market.quote);
  return {...mapped,id:[row.instId,row.posId,row.cTime,row.direction].join(':'),exchangeName:exchange.name,
   totalSize:mapped.contracts,realizedPnl:Number(row.realizedPnl),unrealizedPnl:0,isOpen:false,settleCurrency:currency,currency};
 });
}

export function patchOkxOrders(source,filename){
 const file=path.basename(filename);
 if(file==='27sxjtkqju47w.js'){
  const target='o=async e=>{let{exchange:t,account:o,symbol:i}=e,a=new URLSearchParams({exchange:String(t),account:o});';
  if(source.split(target).length!==2)throw Error('OKX chart fills reader changed');
  return source.replace(target,'okxAccount=name=>e.i(670643).exchangeAccountController.getExchange(name),o=async e=>{if(["okx","okxeu","okxdemo","okxeudemo","blofin","bitget"].includes(e.exchange)){const direct=okxAccount(e.account);if(!direct||direct.name!==e.exchange||direct.isPublicDataOnly||!e.symbol)return [];return direct.fetchHistoricalFills({symbol:e.symbol,limit:100})}'+target.slice('o=async e=>{'.length));
 }
 if(file!=='38oyw24qrp6dv.js')return source;
 const rows=source.indexOf('fetchClosedPositionRows=async'),historical=source.indexOf('fetchHistoricalPositions=async',rows);
 const pnl=source.indexOf('fetchClosedPnl=async',historical),income=source.indexOf('fetchIncomeHistoryRange=async',pnl);
 if(rows<0||historical<=rows||pnl<=historical||income<=pnl||!source.slice(pnl,income).includes('V(i,s,this.contractsToBase.bind(this)'))throw Error('OKX history adapter changed');
 source=source.slice(0,rows)+'fetchClosedPositionRows=options=>('+okxClosedRows.toString()+')(this,options,B.POSITIONS_HISTORY);'+source.slice(historical,pnl)+'fetchClosedPnl=options=>('+okxClosedPnl.toString()+')(this,options,V);'+source.slice(income);
 const start=source.indexOf('updateAlgoOrder=async'),end=source.indexOf('updateTriggerAlgoOrder=async',start);
 if(start<0||end<start||!source.slice(start,end).includes('this.cancelAlgoOrders(r)'))throw Error('OKX order adapter changed');
 const replace=(from,to,count=1)=>{
  if(source.split(from).length!==count+1)throw Error('OKX adapter changed at '+from);
  source=source.replaceAll(from,to);
 };
 source=source.slice(0,start)+'updateAlgoOrder=({order,update})=>('+amendProtection.toString()+')(this,order,update,d.OrderType,T.adjust,B.UPDATE_ALGO_ORDER);'+source.slice(end);
 // The gateway already wraps native OKX URLs. Do not retry a paper or European
 // subscription through a global production proxy.
 replace('t=this.directFallback.resolveUrl(e.tunnelled?', 't=this.parent.options.testnet||this.parent.region==="okxeu"?this.endpoint:this.directFallback.resolveUrl(e.tunnelled?',2);
 replace('r=this.directFallback.resolveUrl(t,e.fallback)','r=this.parent.options.testnet||this.parent.region==="okxeu"?t:this.directFallback.resolveUrl(t,e.fallback)');
 replace('if(r&&"0"!==r){let t=Error','if(r&&"0"!==r||Array.isArray(e.data?.data)&&e.data.data.some(row=>row?.sCode!=null&&String(row.sCode)!=="0")){let t=Error');
 // The depth chart, order book and DOM all convert native contracts at the
 // display price. Applying lot size or contract value here converts them twice.
 replace('(0,T.multiply)(parseFloat(r),i.precision.amount)','parseFloat(r)');
 replace('(0,T.multiply)(a,i.precision.amount)','a');
 replace('o.asks=o.asks.filter(e=>e.price>=s),o.bids=o.bids.filter(e=>e.price<=s),','');
 // Rejected edits must propagate to the chart's rollback handler.
 const a=source.indexOf('updateOrder=async'),b=source.indexOf('updateAlgoOrder=',a);
 const amend=source.slice(a,b);
 if(!amend.includes('B.UPDATE_ORDER')||!amend.includes('catch(e){return this.emitAndLogError'))throw Error('OKX limit amend handler changed');
 source=source.slice(0,a)+amend.replace(/catch\(e\)\{return this.emitAndLogError\([^}]+\}/,'catch(e){throw e}')+source.slice(b);
 return source;
}
