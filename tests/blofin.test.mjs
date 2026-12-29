import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import {parse} from '@babel/parser';
import vm from 'node:vm';
import {patchTerminalFeatures} from '../lib/terminal-features.mjs';
import {patchBrokerAttribution} from '../lib/broker-source.mjs';
import {assertNoAttribution,brokerIds} from '../lib/broker-policy.mjs';
import {createRiskEngine} from '../public/risk-engine.mjs';
import {marketAssetClass} from '../public/market-classes.mjs';

const file='0dyn-2epc6cj_.js',raw=readFileSync(new URL('../public/_next/static/immutable/chunks/'+file,import.meta.url),'utf8');
const source=patchBrokerAttribution(patchTerminalFeatures(raw,file),file),vars={},classes={};
function walk(n){
 if(!n||typeof n!=='object')return;
 if(n.type==='ClassDeclaration'){classes[n.id.name]=source.slice(n.start,n.end);return;}
 if(n.type==='VariableDeclarator'&&n.init&&n.id.name&&!(n.id.name in vars))vars[n.id.name]=source.slice(n.init.start,n.init.end);
 for(const x of Object.values(n))walk(x);
}
walk(parse(source));
const instant=1710000000000,order={symbol:'BTCUSDT',side:'buy',amount:2,type:'market'};
const info={instId:'BTC-USDT',instType:'SWAP',contractType:'linear',assetClass:'Crypto',minSize:'0.1',lotSize:'0.1',contractValue:'0.001',settleCurrency:'USDT',quoteCurrency:'USDT',baseCurrency:'BTC',state:'live',tickSize:'0.1',maxMarketSize:20,maxLimitSize:100,apiPermission:'full'};
const market={symbol:'BTCUSDT',base:'BTC',id:info.instId,quote:'USDT',contractSize:.001,active:true,precision:{amount:.1,price:.1},info};
const clean=x=>JSON.parse(JSON.stringify(x));
function adapter(testnet=true){
 let sign,response,baseURL;
 const sent=[],settings={testnet,passphrase:'fixture',secret:'isolated',key:'example'};
 const context={btoa,Error,setTimeout,clearTimeout,TextEncoder,crypto,
  p:{OrderStatus:{Open:'open',Closed:'closed',Canceled:'canceled'},OrderType:{Market:'market',Limit:'limit',StopLoss:'sl',TakeProfit:'tp',Conditional:'conditional'},OrderSide:{Buy:'buy',Sell:'sell'},OrderTimeInForce:{PostOnly:'post',GoodTillCancel:'gtc',ImmediateOrCancel:'ioc',FillOrKill:'fok'},PositionSide:{Long:'long',Short:'short'},PositionMode:{Hedged:'hedged',OneWay:'oneway'},MarginType:{Cross:'cross',Isolated:'isolated'},OrderStopTriggerType:{MarkPrice:'mark',IndexPrice:'index'}},
  c:{sleep:async()=>{}},ev:{ENABLE_RECONNECTING_WEBSOCKET:false},b:{normalizeExecutionPositionSide:s=>s},eP:{resolveTransportRouting:()=>({wsPrivate:{tunnelled:true,host:'relay'}})},eS:{jsonParse:JSON.parse},
  v:{adjust:(n,p)=>+(Math.round(n/p)*p).toFixed(10),multiply:(x,y)=>x*y,subtract:(x,y)=>x-y},m:{createPositionId:(s,d)=>s+d},P:{uuid:()=>crypto.randomUUID()},l:{nanoid:()=>'nonce'},F:{patternClientOrderIdRule:(n,re,r)=>r},
  O:{omitUndefined:x=>Object.fromEntries(Object.entries(x).filter(([,v])=>v!==undefined))},
  s:{default:(rows,f)=>[rows.filter(f),rows.filter(x=>!f(x))]},i:{default:rows=>[rows]},d:{mapSeries:(rows,f)=>Promise.all(rows.map(f)),forEachSeries:(rows,f)=>Promise.all(rows.map(f))},
  t:{default:n=>({valueOf:()=>n??instant,subtract:()=>({valueOf:()=>instant-60000})})},
  I:{virtualClock:{getCurrentTime:()=>instant,getCurrentTimeMs:()=>instant}},M:{default:()=>{}},N:{networkErrorOnRead:()=>null},C:{default:{stringify:obj=>new URLSearchParams(obj).toString()}},L:{default:createHmac},w:{AxiosHeaders:class{constructor(h){Object.assign(this,h);}}},
  A:{safeCexAxiosCreate:opts=>{baseURL=opts.baseURL;return {interceptors:{request:{use:f=>sign=f},response:{use:f=>response=f}}};}},
  k:{BaseExchange:class{createXhrWithSecondaryKey(opts,f){return f(opts,this);}resolveCallerClientOrderId(o){return o.clientOrderId;}assertCallerClientOrderIds(){}emitAndLogError(){}recordAuthFailure(){}recordAuthSuccess(){}}},
 };
 context.eI=context.eL={BaseWebSocket:class{constructor(parent){this.parent=parent;this.store=parent.store;}}};
 for(const name of 'h g _ $ x B W z H D U R j q J G V K Q Y Z X ee et ei er es eo ea en el ed ec ep eh eg eu ef eN eE e_ e$'.split(' '))context[name]=vm.runInNewContext('('+vars[name]+')',context);
 for(const name of ['ek','eA','ex'])context[name]=vm.runInNewContext('('+classes[name]+')',context);
 const exchange=new context.ex(null,settings),store={balance:{total:1000,upnl:0},markets:[market],marketsBySymbol:{BTCUSDT:market,NVDAUSDT:{...market,base:'NVDA',info:{...info,assetClass:'Stocks'}}},marketsById:{[market.id]:market},positions:[],orders:[],fetchedLeverage:{},loaded:{markets:true,balance:true,orders:true,positions:true}};
 Object.assign(exchange,{options:settings,name:'blofin',store,_accountMarginType:'cross',_accountPositionMode:'oneway',cancelAllOrders:async()=>sent.push('cancel')});
 for(const ws of [exchange.privateWebsocket,exchange.publicWebsocket])ws.store=store;
 const client=exchange.xhr;
 client.post=async(url,body)=>{
  const req=sign({method:'post',url,data:body}),h=req.headers;
  assertNoAttribution(baseURL+url,'POST',req.data);
  assert.doesNotMatch(JSON.stringify(req),/brokerId|affiliate|partnerId/i);
  assert.equal(h['ACCESS-SIGN'],btoa(createHmac('sha256',settings.secret).update(url+'POST'+instant+h['ACCESS-NONCE']+JSON.stringify(body)).digest('hex')));
  sent.push([url,clean(body)]);
  const row={orderId:'41',algoId:'42',tpslId:'43',code:'0',...body};
  return {data:{code:'0',data:client.result??(Array.isArray(body)?body.map((r,i)=>({code:'0',orderId:String(50+i),clientOrderId:r.clientOrderId})).reverse():url.endsWith('/order')?[row]:row)}};
 };
 return {exchange,sent,client,sign,response,baseURL};
}
test('BloFin live and Demo sign the correct REST and private WebSocket routes without attribution',async()=>{
 assert.doesNotMatch(raw+source,/brokerId|partnerId/i);
 assert.ok(!brokerIds.some(id=>id.length===16&&raw.includes(id)));
 for(const demo of [false,true]){
  const {exchange,baseURL,sign,response}=adapter(demo),host=demo?'demo-trading-openapi.blofin.com':'openapi.blofin.com';
  assert.equal(baseURL,'https://'+host);
  const ws=exchange.privateWebsocket;
  assert.equal(ws.endpoint,'wss://'+host+'/ws/private');
  let address,login;
  ws.createWebsocket=url=>{address=url;return {addEventListener(){}};};ws.connectAndSubscribe();
  assert.equal(address,demo?ws.endpoint:'relay');
  ws.sendWithLog=msg=>login=JSON.parse(msg).args[0];await ws.auth();
  assert.equal(login.sign,btoa(createHmac('sha256','isolated').update('/users/self/verifyGET'+instant+login.nonce).digest('hex')));
  const url='/api/v1/account/positions',req=sign({url,method:'get',params:{instId:'BTC-USDT'}});
  assert.equal(req.headers['ACCESS-SIGN'],btoa(createHmac('sha256','isolated').update(url+'?instId=BTC-USDTGET'+instant+req.headers['ACCESS-NONCE']).digest('hex')));
  assert.throws(()=>response({config:req,data:{code:'152401',msg:'denied'}}),/denied/);
  assert.ok(!sign({url:'/api/v1/market/instruments'}).headers);
  assert.match(exchange.clientOrderIdRule.mint(),/^[a-f0-9]{32}$/);
  assert.throws(()=>assertNoAttribution(baseURL+url,'POST',[{attachAlgoOrders:[{brokerId:'other'}]}]));
 }
});
test('BloFin market, limit, chaser, attached levels, scaled batches and triggers check every receipt',async()=>{
 const {exchange:x,sent,client}=adapter();
 await x.placeOrder(order);
 assert.equal(sent[0][1].size,'2');
 await x.placeOrder({...order,type:'limit',price:51000,timeInForce:'post',clientOrderId:'chase42',stopLoss:50000,takeProfit:52000});
 const body=sent.at(-1)[1];
 assert.equal(body.orderType,'post_only');assert.equal(body.clientOrderId,'chase42');assert.equal(body.slTriggerPrice,'50000');assert.equal(body.attachAlgoOrders,undefined);
 assert.deepEqual(clean(await x.placeOrders([order,{...order,side:'sell'}])),['50','51']);
 await x.placeOrder({...order,type:'conditional',triggerPrice:52800,takeProfit:53000});
 assert.equal(sent.at(-1)[0],'/api/v1/trade/order-algo');assert.equal(sent.at(-1)[1].attachAlgoOrders[0].tpTriggerPrice,'53000');
 for(const patch of [{amount:0},{amount:1.23},{amount:21},{type:'limit'},{type:'conditional',reduceOnly:true},{clientOrderId:'invalid-id'}])await assert.rejects(x.placeOrder({...order,...patch}));
 assert.equal(sent.length,4);
 client.result={code:'501',msg:'rejected',orderId:'12'};
 await assert.rejects(x.placeOrder(order),/rejected/);
 await assert.rejects(x.placeOrders([order,order]),/Check BloFin/);
});
test('BloFin chart drags amend each order in place, including individual TP and SL removal',async()=>{
 const {exchange:x,sent,client}=adapter();
 const base={instId:info.instId,side:'sell',positionSide:'net',size:'-1',slTriggerPrice:'48000',tpTriggerPrice:'51000',tpslId:'43'};
 const [tp,sl]=x.store.orders=x.mapOrders([base]);
 assert.equal(sl.amount,0);
 await x.updateOrder({order:sl,update:{price:48100}});
 assert.deepEqual(sent[0],['/api/v1/trade/amend-tpsl',{instId:'BTC-USDT',tpslId:'43',newSlTriggerPrice:'48100'}]);
 await x.cancelOrders([tp]);assert.equal(sent[1][1].newTpTriggerPrice,'0');
 await x.placeOrder({...order,type:'tp',side:'sell',amount:0,price:52500});
 assert.equal(sent[2][1].newTpTriggerPrice,'52500');
 const [trigger]=x.mapOrders([{...base,size:'2',tpslId:null,algoId:'42',orderType:'trigger',triggerPrice:'47000'}]);
 await x.updateOrder({order:trigger,update:{price:46900}});
 assert.equal(sent.at(-1)[1].newTriggerPrice,'46900');
 const [limit]=x.mapOrders([{instId:info.instId,orderId:'41',orderCategory:'normal',orderType:'limit',side:'buy',price:'40000',state:'live',size:'2',slTriggerPrice:'39900'}]);
 await x.updateOrder({order:limit,update:{price:40100}});
 assert.equal(sent.at(-1)[1].newPrice,'40100');
 const attached=x.addInlineTpSlFallbackOrders([limit]).at(-1);
 await x.updateOrder({order:attached,update:{price:39600}});
 assert.equal(sent.at(-1)[1].newSlTriggerPrice,'39600');
 client.result={code:'1',msg:'rejected'};
 await assert.rejects(x.updateOrder({order:sl,update:{price:48000}}),/rejected/);
 await assert.rejects(x.updateOrder({order:{...sl,id:'431__stop_loss'},update:{price:5}}),/Refresh/);
 assert.ok(sent.every(([path])=>path.includes('/amend-')));
});
test('BloFin confirmed orders, precision, reduce-only instruments and unsupported account modes',async()=>{
 const {exchange:x,sent,client}=adapter();
 client.get=async()=>({data:{code:'0',data:[info,{...info,state:'suspend'},{...info,settleCurrency:'BTC'}]}});
 const markets=await x.fetchMarkets();assert.equal(markets.length,1);assert.equal(markets[0].limits.amount.min,.1);
 x.store.marketsBySymbol.BTCUSDT={...market,info:{...info,apiPermission:'reduce_only'}};
 await assert.rejects(x.placeOrder(order),/exits/);
 await x.placeOrder({...order,reduceOnly:true});
 assert.equal(sent[0][1].reduceOnly,'true');
 x._accountPositionMode=null;client.get=async()=>({data:{code:'0',data:{positionMode:'long_short_mode',multiPosition:true}}});
 await assert.rejects(x.placeOrder({...order,reduceOnly:true}),/Multi-Position/);
});
test('BloFin history and streaming candles agree, with a single shared feed and no synthetic ticks',async()=>{
 const {exchange:x,client}=adapter(),ws=x.publicWebsocket;
 const bar=[instant,'42100','42200','42000','42150','10','0.01','421.5','0'];
 const opts={symbol:'BTCUSDT',interval:'1m',limit:20};
 let query;client.get=async(path,o)=>{query=o.params;return {data:{data:[bar,[instant-60000,...bar.slice(1)]]}};};
 const history=await x.fetchOHLCV(opts);
 assert.equal(query.limit,20);assert.equal(query.bar,'1m');assert.equal(history[0].timestamp,instant/1000-60);
 const calls=[],bars=[];
 ws.isConnected=true;ws.send=s=>calls.push(JSON.parse(s));ws.cleanupMessageHandlerStats=()=>{};
 const stop=x.listenOHLCV(opts,b=>bars.push(b)),second=x.listenOHLCV(opts,()=>{});
 assert.equal(calls.length,1);assert.equal(calls[0].args[0].channel,'candle1m');
 const event=ws.messageHandlers['candle1m.BTC-USDT'][0];
 event({data:[bar,bar,[instant-1000,...bar.slice(1)]]});
 assert.deepEqual(clean(bars),[clean(history[1])]);
 stop();assert.equal(calls.length,1);second();assert.equal(calls[1].op,'unsubscribe');
});
test('BloFin fill replays, chart executions and closed positions preserve direction, units and PnL',async()=>{
 const {exchange:x,client}=adapter(),ws=x.privateWebsocket;
 const fills=[];ws.emitter={emit:(name,e)=>fills.push(e)};ws.throttledFetchOrders=()=>{};
 x.store.updateOrdersStatus=x.store.addOrUpdateOrders=()=>{};
 for(const n of [1,2,2])ws.handleOrderTopic({data:[{instId:market.id,orderId:'41',orderCategory:'normal',orderType:'market',side:'buy',state:n===1?'partially_filled':'filled',filledSize:n,size:'2',averagePrice:'48101',fillTime:instant}]});
 assert.deepEqual(fills.map(e=>e.amount),[.001,.001]);
 client.get=async()=>({data:{code:'0',data:[{tradeId:'1',orderId:'41',side:'buy',fillSize:'2',fillPrice:'48101',ts:instant,instId:market.id}]}});
 const orders=await x.fetchHistoricalFills({symbol:'BTCUSDT',orderId:'41'});
 assert.equal(orders[0]?.qty,.002);assert.equal(orders[0].timestamp,instant/1000);
 const record={historyId:'1',instId:market.id,positionSide:'net',side:'sell',createTime:instant-1,updateTime:instant,closePositions:'2',openAveragePrice:'48101',closeAveragePrice:'48100',realizedPnl:'0.002'};
 client.get=async()=>({data:{code:'0',data:[record,{...record,state:'partially_closed',historyId:'2'}]}});
 const rows=await x.fetchClosedPnl({accountName:'fixture'});
 assert.equal(rows.length,1);assert.equal(rows[0].side,'short');assert.equal(rows[0].contracts,.002);assert.equal(rows[0].realizedPnl,.002);
 const [trade]=await x.fetchHistoricalPositions({account:'QA'});
 assert.equal(trade.closedSize,.002);assert.equal(trade.side,'short');assert.equal(trade.realizedPnl,.002);
});
test('BloFin checks cancellation results and handles reordered WebSocket login fields',async()=>{
 const {exchange:x,client}=adapter(),ws=x.privateWebsocket;
 const channels=[];ws.trackLastReceived=()=>{};ws.sendWithLog=s=>channels.push(JSON.parse(s).args[0].channel);
 ws.onMessage({data:'{"msg":"","code":"0","event":"login"}'});
 assert.deepEqual(channels,['account','positions','orders','orders-algo']);
 const limit={symbol:'BTCUSDT',type:'limit',id:'500'};
 client.result=[{orderId:'500',code:'501',msg:'rejected'}];
 await assert.rejects(x.cancelOrders([limit]),/rejected/);
 client.result=[];await assert.rejects(x.cancelOrders([limit]),/not confirmed/);
 client.result=[{orderId:'500'}];await x.cancelOrders([limit]);
});
function enforce(x,policy){
 const risk=createRiskEngine(x,'QA',()=>{},{Date:{now:()=>instant},setInterval:()=>1,clearInterval(){}});
 x.store.balance={total:1000,upnl:0};risk.set({ready:true,accounts:{},states:{},...policy});return risk;
}
test('BloFin risk controls reserve hedge sides and enforce legacy and top crypto restrictions without blocking exits',async()=>{
 const {exchange:x,sent}=adapter();
 x._accountPositionMode='hedged';
 assert.equal(marketAssetClass(x.store.marketsBySymbol.NVDAUSDT,'blofin'),'Stock');
 x.store.positions=[{symbol:'BTCUSDT',side:'long',contracts:.002,extra:{contractsNative:2}}];
 const risk=enforce(x,{positionLimits:{QA:1},hideLegacy:true});
 await assert.rejects(x.placeOrder({...order,side:'sell'}),/maximum/);
 await assert.rejects(x.placeOrder({...order,symbol:'NVDAUSDT'}),/Legacy/);
 await x.placeOrder({...order,side:'sell',reduceOnly:true});
 assert.equal(sent[0][1].positionSide,'long');risk.dispose();
 for(const cap of [50,100]){
  const {exchange:y}=adapter();
  const g=enforce(y,{['top'+cap+'Only']:true,marketRanks:{asOf:instant,symbols:Array.from({length:100},(_,i)=>'C'+i)}});
  await assert.rejects(y.placeOrder(order),/Only top /);g.dispose();
 }
});
test('BloFin loss limit closes both hedge lanes in contract units and waits for confirmation',async()=>{
 const {exchange:x,sent}=adapter();x._accountPositionMode='hedged';
 const risk=enforce(x,{accounts:{QA:{id:'loss',enabled:true,mode:'usd',value:100,cooldownMinutes:60}}});
 x.store.positions=x.mapPositions(['long','short'].map((positionSide,i)=>({instId:market.id,positions:i+1,positionSide,marginMode:'isolated',markPrice:'48100',averagePrice:'48120',leverage:5,unrealizedPnl:'-0.023'})));
 assert.equal(x.store.positions[0].unrealizedPnl,-.023);
 x.store.balance={total:1000,upnl:-100};risk.check(true);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(sent[0],'cancel');assert.deepEqual(sent.slice(1).map(([,o])=>[o.side,o.positionSide,o.size,o.marginMode]),[['sell','long','1','isolated'],['buy','short','2','isolated']]);
 assert.equal(risk.state.status,'verifying');risk.dispose();
});
