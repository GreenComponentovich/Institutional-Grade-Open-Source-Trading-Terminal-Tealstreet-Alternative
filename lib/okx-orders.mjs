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

export function patchOkxOrders(source,filename){
 if(path.basename(filename)!=='38oyw24qrp6dv.js')return source;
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
 // OKX book quantities are contracts. Lot size is the minimum increment,
 // not their base value. A stale last trade must not erase valid resting bids.
 replace('(0,T.multiply)(parseFloat(r),i.precision.amount)','this.parent.contractsToBase(parseFloat(r),i,parseFloat(t))');
 replace('(0,T.multiply)(a,i.precision.amount)','this.parent.contractsToBase(a,i,t)');
 replace('o.asks=o.asks.filter(e=>e.price>=s),o.bids=o.bids.filter(e=>e.price<=s),','');
 // Rejected edits must propagate to the chart's rollback handler.
 const a=source.indexOf('updateOrder=async'),b=source.indexOf('updateAlgoOrder=',a);
 const amend=source.slice(a,b);
 if(!amend.includes('B.UPDATE_ORDER')||!amend.includes('catch(e){return this.emitAndLogError'))throw Error('OKX limit amend handler changed');
 source=source.slice(0,a)+amend.replace(/catch\(e\)\{return this.emitAndLogError\([^}]+\}/,'catch(e){throw e}')+source.slice(b);
 return source;
}
