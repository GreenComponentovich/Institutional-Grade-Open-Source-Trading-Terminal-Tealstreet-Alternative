// Shared by the Journal and the terminal's Closed Positions view. Keep these
// functions self-contained because they also run inside the exchange worker.
export async function bitgetPages(get,uta,kind,start,end,symbol){
 const history=kind==='positions';
 const path=uta?(history?'/api/v3/position/history-position':'/api/v3/trade/fills'):
  (history?'/api/v2/mix/position/history-position':'/api/v2/mix/order/fills');
 const result=new Map();
 for(let to=end;to>=start;){
  const from=Math.max(start,to-30*86400000+1),seen=new Set();
  let cursor;
  for(;;){
   const data=await get(path,{[uta?'category':'productType']:'USDT-FUTURES',...(symbol?{symbol}:{}),
    startTime:String(from),endTime:String(to),limit:'100',...(cursor?{[uta?'cursor':'idLessThan']:cursor}:{})});
   const rows=uta||history?data?.list:data?.fillList;
   if(!Array.isArray(rows))throw Error('Bitget returned incomplete history.');
   for(const row of rows){
    if(row.category&&row.category!=='USDT-FUTURES'||row.marginCoin&&row.marginCoin!=='USDT'||symbol&&row.symbol!==symbol)continue;
    const time=Number(history?row.updatedTime??row.utime??row.uTime:row.createdTime??row.cTime);
    const id=history?row.positionId:row.execId??row.tradeId;
    if(!row.symbol||!id||!Number.isSafeInteger(time)||time<=0)throw Error('Invalid Bitget history record.');
    if(time>=from&&time<=to)result.set(row.symbol+':'+id,row);
   }
   if(!rows.length)break;
   cursor=uta?data.cursor:data.endId;
   if(!cursor&&rows.length<100||!uta&&rows.length<100)break;
   if(!cursor||seen.has(cursor)||seen.size>=500)throw Error('Bitget history could not be paged safely. Previous import retained.');
   seen.add(cursor);
  }
  to=from-1;
 }
 return [...result.values()];
}

export function bitgetClose(row){
 const side=row.posSide??row.holdSide,entry=Number(row.openPriceAvg??row.openAvgPrice),exit=Number(row.closePriceAvg??row.closeAvgPrice);
 const qty=Number(row.closeTotalPos),openedAt=Number(row.createdTime??row.ctime??row.cTime),closedAt=Number(row.updatedTime??row.utime??row.uTime);
 const fee1=row.openFeeTotal??row.openFee,fee2=row.closeFeeTotal??row.closeFee;
 const valid=n=>n!=null&&String(n).trim()!==''&&Number.isFinite(Number(n));
 if(!['long','short'].includes(side)||!row.positionId||!row.symbol||!valid(row.netProfit)||![qty,entry,exit,openedAt,closedAt].every(n=>valid(n)&&n>0)||openedAt>closedAt||
    !['crossed','cross','isolated'].includes(row.marginMode))throw Error('Incomplete Bitget closed position. Previous import retained.');
 return {id:'bitget:'+row.symbol+':'+row.positionId,exchange:'bitget',category:'linear',symbol:row.symbol,side:side==='long'?'Long':'Short',
  currency:'USDT',orderId:String(row.positionId),openedAt,closedAt,marginMode:row.marginMode==='isolated'?'isolated':'cross',entry,exit,qty,
  net:Number(row.netProfit),fees:valid(fee1)&&valid(fee2)?Math.abs(+fee1 + +fee2):null,entryValue:qty*entry,exitValue:qty*exit,
  leverage:valid(row.leverage)&&row.leverage>0?Number(row.leverage):null,kind:'Closed position'};
}
