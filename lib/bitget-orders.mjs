import path from 'node:path';
import {bitgetPages,bitgetClose} from '../public/journal-bitget-model.mjs';

// Inserted into the existing exchange class. p, f, S, I are its enum,
// precision, ID and endpoint modules, respectively. No user keys leave the
// existing signed transport. Classic and UTA have different side semantics.
function adapter(){
 return class {
  async identify(){
   let result;
   try{result=(await this.xhr.get(I.ACCOUNT_SETTINGS_V3)).data;}
   catch(error){
    if(String(error.response?.data?.code)!=='40084')throw error;
    result=error.response.data;
   }
   if(result?.code==='00000'&&['one_way_mode','hedge_mode'].includes(result.data?.holdMode)){
    this.isUta=true;
    this._accountPositionMode=result.data.holdMode==='hedge_mode'?'hedged':'oneway';
   }else if(String(result?.code)==='40084')this.isUta=false;
   else throw Error(result?.msg||'Could not verify Bitget account type.');
   this._accountTypeDetected=true;
  }
  async verifyRiskPositionMode(symbol){
   this.marketFor({symbol});
   await this.ensureAccountTypeDetected();
   const mode=await this.getOrFetchPositionMode(symbol);
   if(![p.PositionMode.Hedged,p.PositionMode.OneWay].includes(mode))throw Error('Refresh Bitget position mode.');
   this._accountPositionMode=mode===p.PositionMode.Hedged?'hedged':'oneway';
  }
  async cancelRiskEntryOrders(){
   const entries=(await this.fetchOrders()).filter(o=>!o.reduceOnly&&!o.closeOnTrigger);
   if(entries.length)await this.cancelSelected(entries);
  }
  marketFor(order){
   const m=this.store.marketsBySymbol[order.symbol];
   if(!m||m.quote!=='USDT'||m.id!==order.symbol||this.name!=='bitget'||this.isPublicDataOnly)throw Error('Select a connected Bitget USDT perpetual.');
   return m;
  }
  priceFor(m,value){
   const price=f.adjust(Number(value),m.precision.price);
   if(!Number.isFinite(price)||price<=0)throw Error('Invalid Bitget price.');
   return String(price);
  }
  sizeFor(m,value,limit){
   const n=Number(value),step=m.precision.amount,units=n/step;
   const max=Number((limit?m.info.maxOrderQty:m.info.maxMarketOrderQty)||m.limits.amount.max);
   if(!(n>0&&n>=m.limits.amount.min&&n<=max)||!Number.isFinite(units)||Math.abs(units-Math.round(units))>1e-7)
    throw Error('Invalid Bitget quantity. Check base units, order limits and increment.');
   return String(f.adjust(n,step));
  }
  async prepare(order){
   const m=this.marketFor(order),uta=this.usesUtaRouting;
   const {Market,Limit,StopLoss,TakeProfit,Conditional}=p.OrderType;
   const protect=order.type===StopLoss||order.type===TakeProfit,trigger=order.type===Conditional;
   if(![Market,Limit,StopLoss,TakeProfit,Conditional].includes(order.type)||![p.OrderSide.Buy,p.OrderSide.Sell].includes(order.side))
    throw Error('Unsupported Bitget order.');
   if(!m.active||!protect&&!order.reduceOnly&&m.info.symbolStatus==='limit_open')throw Error('Bitget market is unavailable for this order.');
   if(order.close&&!order.reduceOnly&&!protect)throw Error('Bitget exits must be reduce-only.');
   if((trigger||order.reduceOnly)&&!protect&&(order.stopLoss||order.takeProfit))throw Error('Attach stops to a regular Bitget entry.');
   if(trigger&&(order.reduceOnly||order.close))throw Error('Use TP/SL for Bitget conditional exits.');
   const limit=order.type===Limit||trigger&&Number(order.price)>0;
   if(!protect) this.sizeFor(m,order.amount,limit);
   if(limit)this.priceFor(m,order.price);
   if(order.timeInForce&&order.timeInForce!==p.OrderTimeInForce.GoodTillCancel&&
      (order.type!==Limit||![p.OrderTimeInForce.PostOnly,p.OrderTimeInForce.ImmediateOrCancel,p.OrderTimeInForce.FillOrKill].includes(order.timeInForce)))
    throw Error('Unsupported Bitget time in force.');
   for(const key of ['takeProfit','stopLoss'])if(order[key]!=null&&order[key]!=='')this.priceFor(m,order[key]);
   const mode=await this.getOrFetchPositionMode(m.symbol),hedged=mode===p.PositionMode.Hedged;
   const margin=await this.getOrFetchMarginType(m.symbol);
   if(![p.PositionMode.Hedged,p.PositionMode.OneWay].includes(mode)||![p.MarginType.Cross,p.MarginType.Isolated].includes(margin))throw Error('Refresh Bitget positioning settings.');
   this._accountPositionMode=hedged?'hedged':'oneway';
   const marginMode=margin===p.MarginType.Cross?'crossed':'isolated';
   const clientOid=this.resolveCallerClientOrderId(order)??S.uuid().replace(/-/g,'').slice(0,32);
   const base={symbol:m.id,clientOid},classic={...base,productType:this.apiProductType,marginCoin:'USDT'};
   const side=order.side===p.OrderSide.Buy?'buy':'sell';
   const routing=uta?{...base,category:this.apiUtaCategory,marginMode,side,...(hedged?{posSide:(side==='buy')!==protect?'long':'short'}:{})}:classic;
   if(trigger){
    const triggerPrice=this.priceFor(m,order.triggerPrice),qty=this.sizeFor(m,order.amount,limit);
    const last=order.triggerType===p.OrderStopTriggerType.LastPrice,price=limit?this.priceFor(m,order.price):undefined;
    if(uta)return [I.UTA_PLACE_STRATEGY_ORDER,{...routing,type:'trigger',qty,triggerPrice,triggerBy:last?'market':'mark',triggerOrderType:limit?'limit':'market',...(limit?{triggerOrderPrice:price}:{})}];
    return [I.PLACE_TRAILING_STOP_ORDER,{...classic,marginMode,planType:'normal_plan',size:qty,side,...(hedged?{tradeSide:'open'}:{}),
     triggerPrice,triggerType:last?'fill_price':'mark_price',orderType:limit?'limit':'market',...(limit?{price}:{})}];
   }
   if(protect){
    const tp=order.type===TakeProfit,key=tp?'takeProfit':'stopLoss',prefix=tp?'tp':'sl';
    const price=this.priceFor(m,order[key]??order.price),last=order[prefix+'TriggerType']===p.OrderStopTriggerType.LastPrice;
    const full=order.amount===0||order.amount==='0',qty=full?null:this.sizeFor(m,order.amount,false);
    if(uta)return [I.UTA_PLACE_STRATEGY_ORDER,{...routing,type:'tpsl',tpslMode:full?'full':'partial',...(!full?{qty}:{}),...(!hedged?{reduceOnly:'yes'}:{}),
     [key]:price,[prefix+'TriggerBy']:last?'market':'mark',[prefix+'OrderType']:'market'}];
    return [I.PLACE_ALGO_ORDER,{...classic,planType:full?(tp?'pos_profit':'pos_loss'):(tp?'profit_plan':'loss_plan'),
     triggerPrice:price,triggerType:last?'fill_price':'mark_price',holdSide:this.getAlgoOrderSide(order,mode),...(!full?{size:qty}:{})}];
   }
   const formatted=uta?await this.formatUtaCreateOrder({...order,clientOrderId:clientOid}):await this.formatCreateOrder({...order,clientOrderId:clientOid});
   if(formatted.length!==1)throw Error('Bitget order exceeds the native order size limit.');
   const [body]=formatted;
   return uta?[I.UTA_PLACE_ORDER,body]:[I.PLACE_ORDER,{...classic,marginMode,...body}];
  }
  async commitOrder(path,body,expected){
   const {data}=await this.xhr.post(path,body);
   if(data?.code!=='00000')throw Error(data?.msg||'Bitget rejected the order request.');
   this.schedulePrivateStreamWriteCheck();
   const result=data.data;
   const id=result?.successList?.[0]?.orderId??result?.orderId;
   if(result?.failureList?.length||!id||expected&&String(id)!==expected)
    throw Error('Bitget did not confirm the order ID. Check orders before retrying.');
   return String(id);
  }
  async sendOrders(orders){
   this.assertCallerClientOrderIds(orders);
   await this.ensureAccountTypeDetected();
   const pending=[];
   for(const order of orders)pending.push(await this.prepare(order));
   const ids=[];
   for(const [path,body] of pending){
    try{ids.push(await this.commitOrder(path,body));}
    catch(error){if(!ids.length)throw error;throw Error('Bitget confirmed '+ids.length+' orders before an error. Review orders before retrying. '+error.message);}
   }
   return ids;
  }
  async pendingPlans(){
   const uta=this.usesUtaRouting,result=[];
   for(const type of uta?['tpsl','trigger']:['profit_loss','normal_plan','track_plan']){
    let cursor;
    for(let page=0;page<30;page++){
     const params=uta?{category:this.apiUtaCategory,type}:{productType:this.apiProductType,planType:type,limit:'100',...(cursor?{idLessThan:cursor}:{})};
     const {data}=await this.xhr.get(uta?I.UTA_STRATEGY_ORDERS:I.ALGO_ORDERS,{params});
     if(data?.code!=='00000')throw Error(data?.msg||'Bitget strategy orders unavailable.');
     const rows=uta?(data.data?.list??data.data):data.data?.entrustedList;
     if(!Array.isArray(rows))throw Error('Missing Bitget strategy orders.');
     for(const row of rows)result.push(...this.mapOrder({...row,...(uta?{type}:{})}));
     if(uta||rows.length<100)break;
     if(!data.data.endId||data.data.endId===cursor||page===29)throw Error('Incomplete Bitget open orders.');
     cursor=data.data.endId;
    }
   }
   return result;
  }
  displayOrders(row){
   const trigger=row.planType==='normal_plan'||row.type==='trigger',strategy=row.type==='tpsl';
   const orders=this.mapBitgetOrder(strategy?{...row,orderType:undefined,ordType:undefined}:row);
   const close=row.tradeSide==='close'||row.tradeSide?.includes('close_')||String(row.reduceOnly).toLowerCase()==='yes';
   const hedge=row.posMode==='hedge_mode'||row.holdMode==='hedge_mode';
   return orders.filter(o=>!o.id.includes('__')||o.price>0).map(o=>{
    const leg=o.type===p.OrderType.TakeProfit||o.type===p.OrderType.StopLoss;
    if(strategy)o.id=String(row.orderId)+(o.type===p.OrderType.TakeProfit?'__take_profit':'__stop_loss');
    if(trigger){
     o.type=p.OrderType.Conditional;
     o.triggerPrice=o.price=Number(row.triggerPrice);
     o.triggerType=['market','fill_price'].includes(row.triggerBy??row.triggerType)?p.OrderStopTriggerType.LastPrice:p.OrderStopTriggerType.MarkPrice;
    }
    o.reduceOnly=close||leg||o.type===p.OrderType.TrailingStopLoss;
    if(!this.usesUtaRouting&&hedge&&close&&!row.planType)o.side=row.side==='buy'?p.OrderSide.Sell:p.OrderSide.Buy;
    if(row.planType&&!trigger&&['long','short','buy','sell'].includes(row.holdSide))o.side=['long','buy'].includes(row.holdSide)?p.OrderSide.Sell:p.OrderSide.Buy;
    if(hedge)o.positionMode=p.PositionMode.Hedged;
    return o;
   });
  }
  orderIdentity(order){
   const m=this.marketFor(order),row=order.info;
   const [id,leg]=String(order.id).split('__');
   if(!row||String(row.orderId??row.ordId)!==id||!/^\d+$/.test(id)||this.normalizeBitgetSymbol(row.symbol??row.instId)!==m.symbol||
      row.category&&row.category.toUpperCase()!==this.apiUtaCategory||leg&&order.id!==id+(order.type===p.OrderType.TakeProfit?'__take_profit':'__stop_loss'))
    throw Error('Refresh Bitget orders before editing this order.');
   return {m,row,id,leg,uta:this.usesUtaRouting,strategy:!!row.planType||['tpsl','trigger'].includes(row.type)};
  }
  async amendBitget({order,update},remove=false){
   await this.ensureAccountTypeDetected();
   const {m,row,id,leg,uta,strategy}=this.orderIdentity(order),tp=order.type===p.OrderType.TakeProfit;
   const trigger=order.type===p.OrderType.Conditional;
   const resize='amount' in update&&Number(update.amount)!==order.amount&&Number(update.amount)!==order.remaining;
   if(resize&&leg||order.type===p.OrderType.TrailingStopLoss||!leg&&!strategy&&order.type!==p.OrderType.Limit)throw Error('Unsupported Bitget amendment.');
   const body={orderId:id};
   const price=remove?'0':'price' in update?this.priceFor(m,update.price):null;
   const qty=resize?this.sizeFor(m,Number(update.amount)+Number(order.filled||0),!strategy):null;
   if(!price&&!qty)return [order.id];
   let path;
   if(uta){
    path=strategy?'/api/v3/trade/modify-strategy-order':I.UTA_MODIFY_ORDER;
    if(!strategy)Object.assign(body,{category:this.apiUtaCategory,symbol:m.id,autoCancel:'no'});
    if(qty)body.qty=qty;
    else if(strategy&&Number(row.qty)>0&&row.tpslMode!=='full')body.qty=String(row.qty);
    if(price)body[trigger?'triggerPrice':leg?(tp?'takeProfit':'stopLoss'):'price']=price;
    if(leg&&!strategy&&!body.qty)body.qty=String(row.qty);
   }else{
    Object.assign(body,{productType:this.apiProductType,symbol:m.id});
    if(strategy){
     path=trigger?'/api/v2/mix/order/modify-plan-order':I.UPDATE_ALGO_ORDER;
     body.marginCoin='USDT';
     if(trigger){
      if(price)body.newTriggerPrice=price;
      if(qty)body.newSize=qty;
      body.newTriggerType=row.triggerType||'mark_price';
     }else{
      body.triggerPrice=price||this.priceFor(m,order.price);
      body.triggerType=row.triggerType||'mark_price';
      body.size=row.planType.startsWith('pos_')?'':qty||this.sizeFor(m,order.amount,false);
     }
    }else{
     path=I.UPDATE_ORDER;
     body.newClientOid=S.uuid().replace(/-/g,'').slice(0,32);
     if(leg)body[tp?'newPresetStopSurplusPrice':'newPresetStopLossPrice']=price;
     else{
      if(order.filled>0)throw Error('Only unfilled Bitget Classic limits can be amended.');
      body.newPrice=price||this.priceFor(m,order.price);
      body.newSize=qty||this.sizeFor(m,order.amount,true);
     }
    }
   }
   const next=await this.commitOrder(path,body,strategy?id:undefined);
   return [next+(leg?'__'+leg:'')];
  }
  async cancelSelected(orders){
   await this.ensureAccountTypeDetected();
   const ids=new Set(orders.map(o=>o.id)),done=new Set();
   for(const order of orders){
    const {m,row,id,leg,uta,strategy}=this.orderIdentity(order);
    if(done.has(id))continue;
    if(leg&&!strategy){
     if(!ids.has(id))await this.amendBitget({order,update:{}},true);
     continue;
    }
    if(leg&&strategy&&Number(row.takeProfit)>0&&Number(row.stopLoss)>0&&(!ids.has(id+'__stop_loss')||!ids.has(id+'__take_profit')))
     throw Error('This Bitget strategy protects both legs. Cancel both together or adjust the selected price.');
    const route={productType:this.apiProductType,symbol:m.id,marginCoin:'USDT'};
    if(uta)await this.commitOrder(strategy?I.UTA_CANCEL_STRATEGY_ORDER:I.UTA_CANCEL_ORDER,{orderId:id,...(!strategy?{category:this.apiUtaCategory}:{})},id);
    else if(strategy)await this.commitOrder(I.CANCEL_ALGO_ORDER,{...route,orderIdList:[{orderId:id}],planType:row.planType},id);
    else await this.commitOrder('/api/v2/mix/order/cancel-order',{...route,orderId:id},id);
    done.add(id);
   }
  }
  async closedBitget(options){
   if(this.isPublicDataOnly)return [];
   await this.ensureAccountTypeDetected();
   const end=options.to??Date.now(),start=options.from??end-30*86400000;
   const rows=await bitgetPages(async(path,params)=>{
    const {data}=await this.xhr.get(path,{params});
    if(data?.code!=='00000')throw Error(data?.msg||'Bitget history unavailable.');
    return data.data;
   },this.usesUtaRouting,'positions',start,end,options.symbol);
   return rows.map(bitgetClose).map(t=>({id:t.id,account:options.accountName,exchangeName:this.name,isOpen:false,
    symbol:t.symbol,side:t.side==='Long'?p.PositionSide.Long:p.PositionSide.Short,entryPrice:t.entry,exitPrice:t.exit,contracts:t.qty,totalSize:t.qty,
    time:t.openedAt,closedTime:t.closedAt,settleCurrency:'USDT',currency:'USDT',realizedPnl:t.net,unrealizedPnl:0,fees:t.fees}))
    .sort((a,b)=>b.closedTime-a.closedTime).slice(0,options.limit??2000);
  }
 };
}

export function patchBitgetOrders(source,filename){
 if(path.basename(filename)!=='3fq808l6x10bt.js')return source;
 const replace=(a,b,count=1)=>{
  if(source.split(a).length!==count+1)throw Error('Bitget adapter changed at '+a);
  source=source.replaceAll(a,()=>b);
 };
 const section=(a,b,code)=>{
  const i=source.indexOf(a),j=source.indexOf(b,i+1);
  if(i<0||j<i)throw Error('Bitget method changed at '+a);
  source=source.slice(0,i)+code+source.slice(j);
 };
 // Sign exactly the serialized bytes we send. Public market calls never need
 // account headers. Never substitute a live socket or simulated S-coin symbol.
 replace('"ACCESS-KEY":e.key,"ACCESS-PASSPHRASE":e.passphrase,','...e.testnet?{paptrading:"1"}:{},');
 section('if(e.remoteSigner||!e.key||!e.secret)return i;', 'let s=new WeakSet;',`
   if(/^\\/api\\/v[23]\\/(mix\\/)?market\\//.test(t.url))return i;
   if(!e.key||!e.secret||!e.passphrase)throw Error('Missing Bitget credentials');
   const stamp=O.virtualClock.getCurrentTimeMs(),query=t.params?C.default.stringify(t.params):'';
   const body=t.data==null?'':typeof t.data==='string'?t.data:JSON.stringify(t.data);
   const path=t.url+(query?'?'+query:'');
   const signature=(0,E.default)('sha256',e.secret).update(stamp+t.method.toUpperCase()+path+body).digest('base64');
   return {...i,...body?{data:body}:{},headers:new v.AxiosHeaders({...i.headers,'ACCESS-KEY':e.key,'ACCESS-PASSPHRASE':e.passphrase,'ACCESS-SIGN':signature,'ACCESS-TIMESTAMP':stamp})}
 });`);
 replace('if(s.has(e))return e;',`if(s.has(e))return e;
  if(e.data?.code!=='00000'&&!(e.config?.url===I.ACCOUNT_SETTINGS_V3&&String(e.data?.code)==='40084'))
    throw Error(e.data?.msg||'Bitget request failed. Refresh account state.');`);
 replace('this.options.testnet?"susdt-futures":"usdt-futures"','"USDT-FUTURES"');
 replace('this.options.testnet?"SUSDT":"USDT"','"USDT"');
 replace('this.supportsUtaRouting&&!this.options.testnet','this.supportsUtaRouting',2);
 replace('eS=e=>0===parseInt(`\${e??0}`,10)','eS=e=>e==="00000"');
 replace('this.createWebsocket(i?t:e?N:M)','this.createWebsocket(this.parent.options.testnet?(e?N:M).replace("ws.bitget.com","wspap.bitget.com"):i?t:e?N:M)');
 replace('this.createWebsocket(t?e:U)','this.createWebsocket(this.parent.options.testnet?U.replace("ws.bitget.com","wspap.bitget.com"):t?e:U)',2);
 replace('instType:"UTA",topic:"order"','instType:"UTA",topic:"strategy-order"},{instType:"UTA",topic:"order"');
 replace('if(t?.arg?.topic==="order"',`if(t.event==="error"){this.emitAndLogError(t.msg||"Bitget stream failed");return}
  if(t.arg?.instType==="UTA"&&Array.isArray(t.data)&&["order","position","strategy-order"].includes(t.arg.topic)){
   const rows=t.data.filter(row=>!row.category||row.category.toUpperCase()===this.parent.apiUtaCategory);
   if(t.data.length&&!rows.length)return;
   t.data=rows;
   if(t.arg.topic==="strategy-order"){this.hasPendingOrderEvents=true;this.throttledFetchOrders();return}
  }
  if(t?.arg?.topic==="order"`);
 replace('side:"hedge_mode"===t.posMode&&"yes"===t.reduceOnly?"sell"===t.side?"buy":"sell":t.side','side:t.side');
 section('(s||r)&&(this.emitter.emit("fill",','s&&(this.throttledFetchPositions()',`
  if(s||r){
   this.bitgetFilled??=new Map();
   const total=Number(t.baseVolume??t.accBaseVolume??t.cumExecQty),prev=this.bitgetFilled.get(o.id)||0;
   const price=Number(t.fillPrice||t.priceAvg||o.price);
   if(total>prev&&Number.isFinite(total)&&price>0){
    this.bitgetFilled.set(o.id,total);
    if(this.bitgetFilled.size>4096)this.bitgetFilled.delete(this.bitgetFilled.keys().next().value);
    this.emitter.emit("fill",{id:o.id,side:o.side,symbol:o.symbol,price,amount:total-prev});
   }
   this.throttledFetchBalance();
  }`);
 replace('if(e.includes(\'"action":"update"\')&&e.includes(\'"channel":"candle\'))','if(e.includes(\'"channel":"candle\')&&!e.includes(\'"event"\'))');
 section('d=e=>{let i=Array.isArray(e?.data)?e.data[0]:void 0;Array.isArray(i)&&t({timestamp:',',l=()=>',`last=null,d=message=>{
  const row=Array.isArray(message.data)&&message.data.at(-1);
  if(!Array.isArray(row))return;
  const next={timestamp:+row[0]/1000,open:+row[1],high:+row[2],low:+row[3],close:+row[4],volume:+row[6]};
  if(!Object.values(next).every(Number.isFinite)||next.timestamp<=0||next.low<=0||next.high<next.low||last&&next.timestamp<last.timestamp)return;
  if(!last||Object.keys(next).some(k=>next[k]!==last[k]))t(last=next);
 }`);

 replace('volume:parseFloat(e[6])})):[]};listenOHLCV=', 'volume:parseFloat(e[6])})).filter(k=>Object.values(k).every(Number.isFinite)&&k.timestamp>0&&k.low>0&&k.high>=k.low).sort((a,b)=>a.timestamp-b.timestamp):[]};listenOHLCV=');
 section('_detectAccountType=async()=>','ensureAccountTypeDetected=', '_detectAccountType=()=>this.identify();');
 replace('let s=r.data,a="hedge_mode"===s.posMode?',`let s=r.data;
  if(!["hedge_mode","one_way_mode"].includes(s?.posMode)||!["crossed","isolated"].includes(s.marginMode))throw Error("Missing Bitget position settings.");
  this._accountPositionMode=s.posMode==="hedge_mode"?"hedged":"oneway";
  let a="hedge_mode"===s.posMode?`);
 replace('let i=t.data;if(!i)return[];let r="hedge_mode"===i.holdMode?',`let i=t.data;
  if(!["hedge_mode","one_way_mode"].includes(i?.holdMode))throw Error("Missing Bitget UTA position mode.");
  this._accountPositionMode=i.holdMode==="hedge_mode"?"hedged":"oneway";
  let r="hedge_mode"===i.holdMode?`);
 replace('this.usesUtaRouting&&t?await this.xhr.post(I.SET_LEVERAGE_V3','this.usesUtaRouting?await this.xhr.post(I.SET_LEVERAGE_V3');
 replace('leverage:String(a),posSide:i===p.PositionSide.Short?"short":"long"','leverage:String(a),marginMode:s.marginType===p.MarginType.Isolated?"isolated":"crossed",...t?{posSide:i===p.PositionSide.Short?"short":"long"}:{}');
 replace('let{data:{data:e}}=await this.xhr.get(I.ACCOUNT_SPOT);','await this.ensureAccountTypeDetected();let{data:{data:e}}=await this.xhr.get(this.usesUtaRouting?"/api/v3/account/info":I.ACCOUNT_SPOT);');
 replace('if(!r)return this.store.balance;','if(!r)throw Error("Missing Bitget USDT balance.");');
 replace('if(!i)return this.store.balance;','if(!i||![i.accountEquity,i.usdtEquity,i.assets?.find(a=>a.coin==="USDT")?.equity].some(n=>n!=null&&n!==""&&Number.isFinite(Number(n))))throw Error("Missing Bitget Unified balance.");');
 replace('return e.filter(e=>e.quoteCoin===this.apiMarginCoin).map(e=>{',`
  let types=new Map();
  if(e.some(m=>String(m.isRwa).toLowerCase()==="yes")){
   try{const {data}=await this.xhr.get('/api/v3/market/instruments',{params:{category:"USDT-FUTURES"}});
    types=new Map((data.data?.list??data.data).map(m=>[m.symbol,m.symbolType]));}
   catch{this.log("Bitget detailed asset classes unavailable. RWA markets remain subject to the legacy filter.");}
  }
  return e.filter(e=>e.quoteCoin===this.apiMarginCoin&&(!e.symbolType||e.symbolType==="perpetual")&&Number(e.sizeMultiplier)>0&&Number(e.priceEndStep)>0).map(e=>{
   e={...e,contractType:e.symbolType,symbolType:types.get(e.symbol)??(String(e.isRwa).toLowerCase()==="yes"?"rwa":"crypto")};`);
 replace('mark:r,index:parseFloat(t.indexPrice)','mark:parseFloat(t.markPrice)||r,index:parseFloat(t.indexPrice)');
 replace('fundingTime:0,openInterest:0','fundingTime:Number(t.nextFundingTime)||0,openInterest:Number(t.holdingAmount)||0');
 replace('limit:"200"','limit:"100"',3);
 section('fetchOrders=async()=>','fetchNormalOrders=',`
  fetchOrders=async()=>{await this.ensureAccountTypeDetected();return [...await this.fetchNormalOrders(),...await this.pendingPlans()]};
 `);
 section('fetchUtaStrategyOrders=async()=>','fetchOHLCV=','fetchUtaStrategyOrders=()=>this.pendingPlans();');
 section('let e=(await this.fetchNormalOrders()).filter','}this.store.update({...t&&{balance:t}', 'i=await this.fetchOrders()');
 section('cancelAllOrders=async()=>','async resolveSymbolPositioning',`
  cancelAllOrders=async()=>this.cancelSelected(await this.fetchOrders());
  cancelOrders=orders=>this.cancelSelected(orders);
  cancelSymbolOrders=async symbol=>this.cancelSelected((await this.fetchOrders()).filter(o=>o.symbol===symbol));
 `);
 section('placeOrder=async e=>','formatCreateOrder=',`
  placeOrder=order=>this.sendOrders([order]);
  placeOrders=orders=>this.sendOrders(orders);
  updateOrder=change=>this.amendBitget(change);
  fetchClosedPnl=options=>this.closedBitget(options);
 `);
 section('formatUtaStrategyOrder=async e=>','setLeverage=async','');
 replace('mapOrder=e=>{let t=e.size','mapOrder=row=>this.displayOrders(row);mapBitgetOrder=e=>{let t=e.size');
 const proto=adapter().prototype;
 const methods=Object.getOwnPropertyNames(proto).filter(n=>n!=='constructor').map(n=>proto[n].toString()).join('\n');
 replace('class eP extends b.BaseExchange{',bitgetPages.toString()+'\n'+bitgetClose.toString()+'\nclass eP extends b.BaseExchange{\n'+methods+'\n');
 return source;
}
