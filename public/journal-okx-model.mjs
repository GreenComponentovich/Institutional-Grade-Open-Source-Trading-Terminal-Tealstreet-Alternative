// A positions-history row is a cumulative snapshot. Only terminal events count
// as completed trades. Never add partial snapshots to the final realized P&L.
const positive=x=>Number.isFinite(Number(x))&&Number(x)>0;
const amount=x=>x!=null&&String(x).trim()!==''&&Number.isFinite(Number(x));
export function okxContract(instrument){
 if(!instrument||!positive(instrument.ctVal)||!['linear','inverse'].includes(instrument.ctType)||!instrument.settleCcy)
  throw Error('OKX contract details are missing. Existing Journal history was preserved.');
 return {category:instrument.ctType,currency:instrument.settleCcy,multiplier:Number(instrument.ctVal)};
}
export function okxClose(row,instrument){
 if(!['2','3','6'].includes(String(row.type)))return null;
 const direction=row.direction||row.posSide;
 if(!['long','short'].includes(direction)||!row.posId||!amount(row.realizedPnl)||!['openAvgPx','closeAvgPx','closeTotalPos','cTime','uTime'].every(k=>positive(row[k]))||+row.cTime>+row.uTime)
  throw Error('Incomplete OKX closed position. Previous import retained.');
 const {category,currency,multiplier}=okxContract(instrument);
 const qty=Number(row.closeTotalPos)*multiplier,entry=Number(row.openAvgPx),exit=Number(row.closeAvgPx);
 const value=price=>category==='inverse'?qty/price:qty*price;
 const symbol=row.instId,side=direction==='long'?'Long':'Short';
 return {id:['okx',symbol,row.posId,row.cTime,direction].join(':'),exchange:'okx',category,symbol,side,currency,
  orderId:String(row.posId),openedAt:+row.cTime,closedAt:+row.uTime,marginMode:row.mgnMode,entry,exit,qty,
  net:Number(row.realizedPnl),fees:amount(row.fee)?-Number(row.fee):null,entryValue:value(entry),exitValue:value(exit),
  leverage:positive(row.lever)?Number(row.lever):null,kind:({'2':'Closed position','3':'Liquidation','6':'ADL'})[row.type]};
}
export function okxFill(row,instrument){
 if(!row.billId||!row.ordId||!['buy','sell'].includes(row.side)||!positive(row.fillSz)||!positive(row.fillPx)||!positive(row.fillTime||row.ts))throw Error('Incomplete OKX fill.');
 const {category,multiplier}=okxContract(instrument);
 return {id:'okx:'+row.billId,execId:String(row.tradeId||row.billId),orderId:String(row.ordId),symbol:row.instId,category,
  side:row.side==='buy'?'Buy':'Sell',qty:multiplier*Number(row.fillSz),price:+row.fillPx,time:Number(row.fillTime||row.ts),
  fee:amount(row.fee)?-Number(row.fee):null,closedQty:null,leavesQty:null,sequence:String(row.billId),
  lane:row.posSide||'net',marginMode:row.mgnMode};
}
export function okxPositionLifecycles(rows,data){
 const bySymbol=new Map();
 for(const f of data.fills){
  if(!bySymbol.has(f.symbol))bySymbol.set(f.symbol,[]);
  bySymbol.get(f.symbol).push(f);
 }
 const completed=rows.map(t=>{
  const fills=(bySymbol.get(t.symbol)??[]).filter(f=>f.time>=t.openedAt&&f.time<=t.closedAt&&
   (f.lane==='net'||f.lane===t.side.toLowerCase())&&(!f.marginMode||!t.marginMode||t.marginMode===f.marginMode));
  const events=fills.map(f=>({id:f.execId,orderId:f.orderId,qty:f.qty,price:f.price,time:f.time,side:f.side,action:(f.side==='Buy')===(t.side==='Long')?'entry':'exit'}));
  // A net-mode reversal can include the next opening leg in the same fill.
  // Suppress ambiguous marker sets instead of attributing the whole fill twice.
  const exact=['entry','exit'].every(a=>Math.abs(events.reduce((n,e)=>n+(e.action===a?e.qty:0),0)-t.qty)<=t.qty*1e-8);
  return {...t,sourceIds:[t.id],executions:exact?events:[],incomplete:false,status:'closed'};
 });
 return {completed,open:[],incomplete:[],unassigned:0,available:true};
}
