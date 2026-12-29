import path from 'node:path';

// Native quantities are contracts. Only convert to base for the display, fills and PnL history.
function methods(){
 return class {
  checkedMarket(order,protection=false){
   const market=this.store.marketsBySymbol[order.symbol];
   if(!market||!market.active||market.info.settleCurrency!=='USDT')throw Error('Unknown or inactive BloFin contract');
   if(![p.OrderSide.Buy,p.OrderSide.Sell].includes(order.side))throw Error('Missing BloFin order side');
   if(!protection&&!order.reduceOnly&&market.info.apiPermission!=='full')throw Error('BloFin only allows exits on this market.');
   return market;
  }
  nativeSize(market,size,limit=false){
   const step=market.precision.amount,n=Number(size),units=n/step;
   const max=Number(limit?market.info.maxLimitSize:market.info.maxMarketSize);
   if(!Number.isFinite(units)||!(n>0&&n>=Number(market.info.minSize)&&n<=max)||Math.abs(units-Math.round(units))>1e-7)
    throw Error('Invalid BloFin size. Check contract limits and lot size.');
   return String(v.adjust(n,step));
  }
  checkedPrice(market,value){
   const price=v.adjust(Number(value),market.precision.price);
   if(!Number.isFinite(price)||price<=0)throw Error('Invalid BloFin price');
   return String(price);
  }
  async orderBase(order,market){
   const clientOrderId=this.resolveCallerClientOrderId(order)??P.uuid().replace(/-/g,'').slice(0,32);
   if(!/^[a-zA-Z0-9]{1,32}$/.test(clientOrderId))throw Error('Invalid BloFin client order ID');
   const marginMode=await this.getOrFetchMarginType(order.symbol);
   const positionSide=await this.getPositionSide(order);
   if(!['cross','isolated'].includes(marginMode)||!['net','long','short'].includes(positionSide))throw Error('Refresh BloFin account settings.');
   return {instId:market.id,clientOrderId,marginMode,positionSide,side:order.side===p.OrderSide.Buy?'buy':'sell'};
  }
  protectionFields(market,order){
   const result={};
   for(const [key,price] of [['tp',order.takeProfit],['sl',order.stopLoss]]){
    if(price==null||price==='')continue;
    result[key+'TriggerPrice']=this.checkedPrice(market,price);
    result[key+'OrderPrice']='-1';
    result[key+'TriggerPriceType']=this.toBlofinTriggerType(order[key+'TriggerType']);
   }
   return result;
  }
  async normal(order){
   const market=this.checkedMarket(order),limit=order.type===p.OrderType.Limit;
   if(!limit&&order.type!==p.OrderType.Market)throw Error('Unsupported BloFin order type');
   const body=await this.orderBase(order,market);
   body.size=this.nativeSize(market,order.amount,limit);
   body.orderType=limit?'limit':'market';
   if(limit)body.price=this.checkedPrice(market,order.price);
   if(order.timeInForce&&order.timeInForce!==p.OrderTimeInForce.GoodTillCancel){
    const tif=[['PostOnly','post_only'],['ImmediateOrCancel','ioc'],['FillOrKill','fok']].find(([k])=>order.timeInForce===p.OrderTimeInForce[k]);
    if(!limit||!tif)throw Error('Unsupported BloFin time in force');
    body.orderType=tif[1];
   }
   if(order.close&&!order.reduceOnly)throw Error('BloFin exits must be reduce-only');
   if(order.reduceOnly&&body.positionSide==='net')body.reduceOnly='true';
   const fields=this.protectionFields(market,order);
   if(order.reduceOnly&&Object.keys(fields).length)throw Error('Cannot attach stops to a BloFin closing order.');
   // Single TP/SL pair, as used by both order and batch-orders. Never mix with split levels.
   return [{...body,...fields}];
  }
  async protection(order){
   const market=this.checkedMarket(order,true);
   if(![p.OrderType.StopLoss,p.OrderType.TakeProfit].includes(order.type))throw Error('Unsupported BloFin protection type');
   const body=await this.orderBase({...order,reduceOnly:true},market);
   body.size=Number(order.amount)===0&&order.amount!=null&&order.amount!==''?'-1':this.nativeSize(market,order.amount);
   if(body.positionSide==='net')body.reduceOnly='true';
   const key=order.type===p.OrderType.StopLoss?'stopLoss':'takeProfit';
   if(!(order[key]??order.price))throw Error('Missing BloFin stop price');
   return {...body,...this.protectionFields(market,{...order,[key]:order[key]??order.price})};
  }
  async confirmed(path,body,key,expected){
   const {data}=await this.xhr.post('/api/v1/trade/'+path,body);
   const row=Array.isArray(data?.data)?data.data[0]:data?.data;
   if(String(data?.code)!=='0'||String(row?.code)!=='0'||!row?.[key]||(expected&&String(row[key])!==expected))
    throw Error(row?.msg||data?.msg||'BloFin did not confirm the order. Refresh orders.');
   return String(row[key]);
  }
  async amend({order,update},remove=false){
   const info=order.info,market=this.store.marketsBySymbol[order.symbol],id=String(order.id).split('__')[0];
   const leg=order.type===p.OrderType.TakeProfit?'Tp':order.type===p.OrderType.StopLoss?'Sl':null;
   const trigger=order.type===p.OrderType.Conditional;
   const [kind,key]=trigger?['algo','algoId']:leg&&info?.tpslId?['tpsl','tpslId']:['order','orderId'];
   if(!market||!info||info.instId!==market.id||!/^\d+$/.test(id)||String(info[key])!==id||
    (trigger&&info.orderType!=='trigger')||(!leg&&!trigger&&order.type!==p.OrderType.Limit)||
    (leg&&order.id!==id+(leg==='Tp'?'__take_profit':'__stop_loss')))throw Error('Refresh BloFin orders before moving this line.');
   const body={instId:market.id,[key]:id};
   if(trigger)body.orderType='trigger';
   if('price' in update||remove){
    const field=leg?'new'+leg+'TriggerPrice':trigger?'newTriggerPrice':'newPrice';
    body[field]=remove?'0':this.checkedPrice(market,update.price);
   }
   if('amount' in update&&Number(update.amount)!==Number(order.extra?.remainingNative??order.amount)){
    if(leg&&(kind==='order'||Number(info.size)===-1||Number(info.slTriggerPrice)>0&&Number(info.tpTriggerPrice)>0))
     throw Error('Cannot resize a shared BloFin protection order.');
    body.newSize=this.nativeSize(market,Number(update.amount)+Number(info.filledSize||0),kind==='order');
   }
   if(!Object.keys(body).some(k=>k.startsWith('new')))return [order.id];
   await this.confirmed('amend-'+kind,body,key,id);
   return [order.id];
  }
  async cancelSelected(orders){
   const regular=[],triggers=[],stops=new Map(),ids=new Set(orders.map(order=>order.id));
   for(const order of orders){
    const [id,leg]=String(order.id).split('__');
    if(!leg){(order.type===p.OrderType.Conditional?triggers:regular).push(order);continue;}
    if(!order.info?.tpslId){
     if(!ids.has(id))await this.amend({order,update:{}},true);
     continue;
    }
    const other=leg==='take_profit'?'stop_loss':'take_profit';
    const sibling=id+'__'+other;
    if(!ids.has(sibling)&&(Number(order.info[other==='stop_loss'?'slTriggerPrice':'tpTriggerPrice'])>0||this.store.orders.some(o=>o.id===sibling)))
     await this.amend({order,update:{}},true);
    else stops.set(id,order);
   }
   if(regular.length)await this.cancelNormalOrders(regular);
   if(stops.size)await this.cancelAlgoOrders([...stops.values()]);
   if(triggers.length)await this.cancelTriggerOrders(triggers);
  }
  async sendProtections(rows){
   const ids=[];
   for(const row of rows){
    const existing=new Set(this.store.orders.filter(o=>row.size==='-1'&&o.info?.instId===row.instId&&o.info?.tpslId&&String(o.info.size)==='-1'&&o.info.positionSide===row.positionSide&&o.info.side===row.side&&o.status===p.OrderStatus.Open).map(o=>String(o.info.tpslId)));
    if(existing.size>1)throw Error('Select the BloFin protection order to amend.');
    if(!existing.size){ids.push(await this.confirmed('order-tpsl',row,'tpslId'));continue;}
    const [tpslId]=existing,body={instId:row.instId,tpslId};
    for(const k of Object.keys(row))if(/^(tp|sl)(TriggerPrice(Type)?|OrderPrice)$/.test(k))body['new'+k[0].toUpperCase()+k.slice(1)]=row[k];
    ids.push(await this.confirmed('amend-tpsl',body,'tpslId',tpslId));
   }
   return ids;
  }
  async sendBatch(rows){
   const ids=[];
   for(let i=0;i<rows.length;i+=20){
    const batch=rows.slice(i,i+20);
    if(batch.length===1){ids.push(await this.confirmed('order',batch[0],'orderId'));continue;}
    const {data}=await this.xhr.post('/api/v1/trade/batch-orders',batch);
    const sent=new Map((Array.isArray(data?.data)?data.data:[]).map(r=>[r.clientOrderId,r]));
    for(const row of batch){
     const result=sent.get(row.clientOrderId);
     if(String(data?.code)!=='0'||String(result?.code)!=='0'||!result.orderId)throw Error('Check BloFin open orders before retrying. '+(result?.msg||data?.msg||'Incomplete batch response.'));
     ids.push(String(result.orderId));
    }
   }
   return ids;
  }
  async closedRows(options){
   if(this.isPublicDataOnly)return [];
   const instId=options.symbol?this.store.marketsBySymbol[options.symbol]?.id:undefined;
   if(options.symbol&&!instId)return [];
   const result=new Map();
   for(const state of ['closed','liquidated','adl']){
    let after;
    for(let page=0;page<100;page++){
     const {data}=await this.xhr.get('/api/v1/account/positions-history',{params:O.omitUndefined({instId,state,begin:options.from,end:options.to,limit:100,after})});
     if(String(data?.code)!=='0'||!Array.isArray(data.data))throw Error(data?.msg||'BloFin history unavailable');
     for(const row of data.data){
      if(row.state&&row.state!==state||!this.store.marketsById[row.instId]||instId&&row.instId!==instId)continue;
      if(!row.historyId||!Number.isFinite(parseFloat(row.realizedPnl))||!(row.closePositions>0&&row.updateTime>0&&row.closeAveragePrice>0&&row.openAveragePrice>0))throw Error('Incomplete BloFin closed position');
      result.set(String(row.historyId),row);
     }
     if(data.data.length<100)break;
     const next=T.oldestCursorId(data.data,'historyId');
     if(!next||next===after||page===99)throw Error('Incomplete BloFin history. Shorten the date range.');
     after=next;
    }
   }
   return [...result.values()].sort((a,b)=>Number(b.updateTime)-Number(a.updateTime));
  }
  async closedPnl(options){
   return (await this.closedRows(options)).map(row=>{
    const market=this.store.marketsById[row.instId],qty=v.multiply(Number(row.closePositions),market.contractSize);
    const side=row.positionSide==='net'?({buy:'long',sell:'short'})[row.side]:row.positionSide;
    if(!['long','short'].includes(side))throw Error('Missing BloFin position direction');
    const mapped=ef({...row,positionSide:side,closePositions:qty},()=>market.symbol,options.accountName||'');
    if(!mapped)throw Error('Missing BloFin position time');
    return {...mapped,id:String(row.historyId),exchangeName:this.name,totalSize:qty,realizedPnl:Number(row.realizedPnl),
     unrealizedPnl:0,isOpen:false,settleCurrency:market.quote,currency:market.quote};
   });
  }
 };
}

function candles(options,emit){
 const bar=ea[options.interval];
 if(!bar)return ()=>{};
 let disposed=false,timer,unsubscribe;
 const start=()=>{
  if(disposed||this.isDisposed)return;
  if(!this.store.loaded.markets||!this.isConnected){timer=setTimeout(start,100);return;}
  const market=this.store.markets.find(m=>m.symbol===options.symbol);
  if(!market)return;
  const arg={channel:'candle'+bar,instId:market.id},key=arg.channel+'.'+arg.instId;
  let last;
  const handle=({data})=>{
   for(const row of Array.isArray(data)?data:[]){
    const [ts,open,high,low,close]=row.map(Number);
    const next={timestamp:ts/1000,open,high,low,close,volume:Number(row[7])};
    if(!Object.values(next).every(Number.isFinite)||next.timestamp<=0||low<=0||high<low||last&&next.timestamp<last.timestamp)continue;
    if(!last||Object.keys(next).some(k=>last[k]!==next[k]))emit(last=next);
   }
  };
  const list=this.messageHandlers[key]??=[];
  list.push(handle);
  unsubscribe=()=>{
   const index=list.indexOf(handle);
   if(index>=0)list.splice(index,1);
   if(list.length)return;
   delete this.topics[key];
   this.cleanupMessageHandlerStats(key);
   if(this.isConnected&&!this.isDisposed)this.send(JSON.stringify({op:'unsubscribe',args:[arg]}));
  };
  if(list.length===1){
   this.topics[key]=[arg];
   this.send(JSON.stringify({op:'subscribe',args:[arg]}));
  }
 };
 start();
 return ()=>{if(disposed)return;disposed=true;clearTimeout(timer);unsubscribe?.();};
}

export function patchBlofinOrders(source,filename){
 if(path.basename(filename)!=='0dyn-2epc6cj_.js')return source;
 const replace=(a,b,count=1)=>{
  if(source.split(a).length!==count+1)throw Error('BloFin adapter changed at '+a);
  source=source.replaceAll(a,()=>b);
 };
 const section=(a,b,code)=>{
  const i=source.indexOf(a),j=source.indexOf(b,i+1);
  if(i<0||j<i)throw Error('BloFin method changed at '+a);
  source=source.slice(0,i)+code+source.slice(j);
 };
 const proto=methods().prototype;
 replace('class ex extends k.BaseExchange{','class ex extends k.BaseExchange{\n'+Object.getOwnPropertyNames(proto).filter(name=>name!=='constructor').map(name=>proto[name].toString()).join('\n')+'\n');
 replace('e.tunnelled?e.host:this.endpoint','!this.parent.options.testnet&&e.tunnelled?e.host:this.endpoint');
 replace('accountType:"futures"','accountType:"futures",currency:"USDT"',2);
 replace('e_=e=>eE(e)===eN','e_=e=>e.settleCurrency==="USDT"&&e.quoteCurrency==="USDT"&&e.state==="live"&&Number(e.contractValue)>0&&eE(e)===eN');
 // The venue reports contract volume rather than quote turnover. Estimate USDT using the last trade.
 replace('quoteVolume:parseFloat(t.vol24h)','quoteVolume:parseFloat(t.volCurrency24h)*s');
 replace('quoteVolume:parseFloat(e.vol24h)','quoteVolume:parseFloat(e.volCurrency24h)*i');
 replace('let r=this.store.tickersBySymbol[s.symbol],a=r?.last;a&&(o.asks=o.asks.filter(e=>e.price>=a),o.bids=o.bids.filter(e=>e.price<=a)),','');
 replace('min:parseFloat(e.minSize)*i','min:parseFloat(e.minSize)');
 replace('return"0"!==i.code?(this.emitAndLogError(i.msg),p.PositionMode.OneWay):','if(i.code!=="0"||!["net_mode","long_short_mode"].includes(i.data?.positionMode)||String(i.data.multiPosition)==="true")throw Error(i.msg&&i.code!=="0"?i.msg:"Use BloFin one-way or hedge mode with Multi-Position turned off.");return ');
 replace('return"0"!==i.code?(this.emitAndLogError(i.msg),p.MarginType.Cross):','if(i.code!=="0"||!["cross","isolated"].includes(i.data?.marginMode))throw Error("Unable to confirm BloFin margin mode.");return ');
 replace('if(!e.config?.headers?.["ACCESS-SIGN"])return e;', 'if(!e.config?.headers?.["ACCESS-SIGN"]){if(String(e.data?.code)!=="0")throw Error(e.data?.msg||"BloFin market request failed");return e;}');
 replace('return eh.has(i)?t.recordAuthFailure():"0"===i&&t.recordAuthSuccess(),e','if(eh.has(i))t.recordAuthFailure();else if(i==="0")t.recordAuthSuccess();if(String(e.config.method).toLowerCase()==="get"&&i!=="0")throw Error(e.data?.msg||"BloFin request failed");return e');
 section("onMessage=({data:e})=>{","handleOrderTopic=",`onMessage=({data})=>{
   if(this.isDisposed)return;
   this.trackLastReceived();
   if(data==='pong')return this.handlePongEvent();
   const message=eS.jsonParse(data);
   if(!message)return;
   if(message.event==='error'||message.event==='login'&&String(message.code)!=='0'){
    this.emitAndLogError(message.msg||'BloFin private stream rejected the request.');return;
   }
   if(message.event==='login'){
    this.subscribe();
    if(ev.ENABLE_RECONNECTING_WEBSOCKET)this.parent.fetchAndSetPrivateSnapshot();
    return;
   }
   if(!message.data)return;
   switch(message.arg?.channel){
    case 'orders':case 'orders-algo':this.handleOrderTopic(message);break;
    case 'positions':this.handlePositionTopic(message);break;
    case 'account':this.handleAccountTopic(message);break;
   }
  };`);
 section('listenOHLCV=(e,t)=>{','listenOrderBook=','listenOHLCV=('+candles.toString()+').bind(this);');
 replace('after:o.valueOf()}}),i=t.map','after:o.valueOf(),limit:Math.max(1,Math.min(1440,e.limit||1440))}}),i=t.map');
 replace('return i.sort((e,t)=>e.timestamp-t.timestamp),i','return i.filter(r=>Object.values(r).every(Number.isFinite)&&r.timestamp>0&&r.low>0&&r.high>=r.low).sort((e,t)=>e.timestamp-t.timestamp)');
 replace('i&&("filled"===t.state||"canceled"===t.state)&&this.lastFilledSizeByOrderId.delete(i)','if(this.lastFilledSizeByOrderId.size>2048)this.lastFilledSizeByOrderId.delete(this.lastFilledSizeByOrderId.keys().next().value)');
 replace('let r=parseFloat(t.averagePrice);if(Number.isFinite(r)','let r=parseFloat(t.fillPrice||t.averagePrice);if(Number.isFinite(r)');
 replace('t.fillTime||t.uTime||t.cTime','t.fillTime||t.updateTime||t.uTime||t.cTime');
 replace('h=parseFloat(t.size||"0")','h=n&&Number(t.size)===-1?0:parseFloat(t.size||"0")');
 replace('n&&t.tpTriggerPrice&&','n&&Number(t.tpTriggerPrice)>0&&');
 replace('n&&t.slTriggerPrice&&','n&&Number(t.slTriggerPrice)>0&&');
 replace('reduceOnly:"true"===t.reduceOnly','reduceOnly:true===t.reduceOnly||"true"===t.reduceOnly||t.positionSide==="long"&&t.side==="sell"||t.positionSide==="short"&&t.side==="buy"');
 replace('Math.abs((0,v.adjust)(parseFloat(String(n)),i.precision.price))','Math.abs(n)');
 replace('(0,v.adjust)(parseFloat(t.unrealizedPnl),i.precision.price)','parseFloat(t.unrealizedPnl)');
 replace('if(i&&c&&c!==String(i))','if(i&&c!==String(i))');
 section('fetchClosedPositionRows=','fetchHistoricalPositions=','fetchClosedPositionRows=e=>this.closedRows(e);');
 replace('let s=String(e.positionSide??"").toLowerCase();if("long"!==s','let s=e.positionSide==="net"?({buy:"long",sell:"short"})[e.side]:e.positionSide;if("long"!==s');
 replace('c=h(e.realizedPnl)+d','c=h(e.realizedPnl)');
 replace('resolveSettleCurrency:e=>this.store?.marketsById?.[e]?.quote','contractSize:id=>this.store.marketsById[id].contractSize,resolveSettleCurrency:e=>this.store?.marketsById?.[e]?.quote');
 section('fetchClosedPnl=','fetchHistoricalOrders=','fetchClosedPnl=e=>this.closedPnl(e);');
 section('updateOrder=','cancelSymbolOrders=','updateOrder=e=>this.amend(e);cancelOrders=e=>this.cancelSelected(e);');
 // Even a successful batch envelope can contain failed or missing cancellation receipts.
 replace('if(t?.data.code!=="0"){let e=t?.data?.data??[],i=[];',`if(t?.data?.code==="0"){
  for(const item of e){
   const key=item.tpslId?"tpslId":"orderId";
   const row=Array.isArray(t.data.data)&&t.data.data.find(r=>String(r[key])===String(item[key]));
   if(!row||row.code!=null&&String(row.code)!=="0"&&!this.isAlreadyGoneCancelRow(row))
    throw Error(row?.msg||"BloFin cancellation was not confirmed. Refresh orders.");
  }
 }else{let e=t?.data?.data??[],i=[];`,2);
 section('formatTriggerOrder=','addInlineTpSlFallbackOrders=',`
 formatTriggerOrder=async order=>{
  const market=this.checkedMarket(order);
  if(order.reduceOnly||order.close||order.timeInForce&&order.timeInForce!==p.OrderTimeInForce.GoodTillCancel)throw Error('BloFin requires a GTC opening trigger.');
  const body=await this.orderBase(order,market);
  const fields=this.protectionFields(market,order);
  return {...body,size:this.nativeSize(market,order.amount,!!order.price),orderType:'trigger',
   orderPrice:order.price?this.checkedPrice(market,order.price):'-1',triggerPrice:this.checkedPrice(market,order.triggerPrice),
   triggerPriceType:this.toBlofinTriggerType(order.triggerType),...(Object.keys(fields).length?{attachAlgoOrders:[fields]}:{})};
 };
 placeTriggerOrder=e=>this.confirmed('order-algo',e,'algoId');
 formatNormalOrder=e=>this.normal(e);
 formatAlgoOrder=e=>this.protection(e);
 placeOrderBatch=e=>this.sendBatch(e);
 placeAlgoOrderBatch=e=>this.sendProtections(e);
 `);
 return source;
}
