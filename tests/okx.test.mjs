import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createHmac} from 'node:crypto';
import {parse} from '@babel/parser';
import {patchTerminalFeatures} from '../lib/terminal-features.mjs';
import {patchBrokerAttribution} from '../lib/broker-source.mjs';
import {assertNoAttribution,browserBrokerPolicySource} from '../lib/broker-policy.mjs';
import {createRiskEngine} from '../public/risk-engine.mjs';
import {marketAssetClass} from '../public/market-classes.mjs';

const file='38oyw24qrp6dv.js',raw=readFileSync(new URL('../public/_next/static/immutable/chunks/'+file,import.meta.url),'utf8');
const source=patchBrokerAttribution(patchTerminalFeatures(raw,file),file),methods={},variables={};
function walk(n){
 if(!n||typeof n!=='object')return;
 if(n.type==='ClassDeclaration'&&['eh','eg','eb'].includes(n.id.name)){
  const kind=({eh:'private',eg:'business',eb:'public'})[n.id.name];
  for(const x of n.body.body)if(x.value)methods[kind+'_'+x.key.name]=source.slice(x.value.start,x.value.end);
 }
 if(n.type==='ClassProperty'&&n.value)methods[n.key.name]=source.slice(n.value.start,n.value.end);
 if(n.type==='VariableDeclarator'&&n.init&&['V','U','eu','em','eI','G','N','_','q','B','K','z','ev'].includes(n.id.name)&&!variables[n.id.name])variables[n.id.name]=source.slice(n.init.start,n.init.end);
 for(const v of Object.values(n))if(Array.isArray(v))v.forEach(walk);else if(v?.type)walk(v);
}
walk(parse(source));
const instant=1700000000000,config={key:'test-only',secret:'fixture',passphrase:'fixture-phrase'};
const market={symbol:'BTCUSDT',id:'BTC-USDT-SWAP',base:'BTC',contractSize:.01,info:{instCategory:'1'},precision:{amount:.01,price:.1},limits:{amount:{max:500}}};
function adapter(name='okxdemo'){
 let sign,response,params;
 const sent=[],paths=[];
 const context={crypto,Error,setTimeout,clearTimeout,r:{default:x=>({valueOf:()=>x,subtract:()=>({valueOf:()=>x-900000})})},eo:{jsonParse:JSON.parse},ed:{isWsRelayEnabled:()=>false},el:{resolveTransportRouting:()=>({wsPublic:{},wsPrivate:{},wsBusiness:{}})},W:{live:'open',filled:'closed'},H:{limit:'limit'},d:{OrderStatus:{Closed:'closed',Canceled:'canceled'},OrderTimeInForce:{GoodTillCancel:'gtc'},PositionMode:{OneWay:'oneway',Hedged:'hedged'},OrderSide:{Buy:'buy',Sell:'sell'},OrderType:{Limit:'limit',Market:'market',Conditional:'conditional',TakeProfit:'tp',StopLoss:'sl'},OrderStopTriggerType:{MarkPrice:'mark',LastPrice:'last',IndexPrice:'index'}},
  g:{inverseObj:x=>x},b:{omitUndefined:x=>Object.fromEntries(Object.entries(x).filter(([,v])=>v!==undefined))},
  T:{adjust:x=>Number(x),multiply:(a,b)=>a*b,subtract:(a,b)=>a-b},a:{default:(rows,fn)=>[rows.filter(fn),rows.filter(r=>!fn(r))]},t:{default:class{constructor(n){this.n=n;}toFixed(){return String(this.n);}}},
  i:{default:(rows,size)=>Array.from({length:Math.ceil(rows.length/size)},(_,i)=>rows.slice(i*size,(i+1)*size))},n:{forEachSeries:(rows,fn)=>Promise.all(rows.map(fn)),mapSeries:(rows,fn)=>Promise.all(rows.map(fn))},s:{default:rows=>rows.flat()},
  w:{default:()=>{}},C:{resendOnSignatureRejection:()=>null},F:{default:createHmac},E:{AxiosHeaders:class{constructor(h){Object.assign(this,h);}}},
  v:{virtualClock:{getCurrentTimeMs:()=>instant,getCurrentTime:()=>Object.assign(new Date(instant),{unix:()=>instant/1000})}},M:{safeCexAxiosCreate:options=>{
   params=options;return {interceptors:{request:{use:f=>sign=f},response:{use:f=>response=f}}};
  }}};
 for(const key of ['U','eu','em','eI','G','N','_','B','K','z','ev','q'])context[key]=vm.runInNewContext('('+variables[key]+')',context);
 const region=name.includes('eu')?'okxeu':'okx',testnet=name.endsWith('demo');
 context.q({...config,testnet},{region});
 const store={balance:{total:1000,upnl:0},positions:[],orders:[],loaded:{balance:true,positions:true,orders:true},marketsBySymbol:{BTCUSDT:market,ETHUSDT:{...market,id:'ETH-USDT-SWAP',base:'ETH'},NVDAUSDT:{...market,base:'NVDA',info:{instCategory:'3'}}}};
 store.marketsById={[market.id]:market};
 const exchange={store,name,assertCallerClientOrderIds:()=>{},getOrFetchPositionMode:async()=>{},deriveAlgoOrdersFromNormalOrdersOpts:()=>[],_accountPositionMode:'oneway',resolveCallerClientOrderId:()=>undefined,emitAndLogError:()=>{},cancelAllOrders:async()=>{sent.push('cancel');},xhr:{post:async(url,body)=>{
  const request=sign({method:'post',headers:params.headers,url,data:body});
  assertNoAttribution(params.baseURL+url,'POST',request.data);
  const expected=createHmac('sha256',config.secret).update(new Date(instant).toISOString()+'POST'+url+JSON.stringify(body)).digest('base64');
  assert.equal(request.headers['OK-ACCESS-SIGN'],expected);
  assert.equal(request.headers['OK-ACCESS-PASSPHRASE'],config.passphrase);
  paths.push(url);sent.push(JSON.parse(request.data));
  if(exchange.rejectNext){exchange.rejectNext=false;return response({data:{code:'0',data:[{sCode:'51008',sMsg:'denied'}]}});}
  return response({data:{code:'0',data:[{ordId:'123',algoId:'321',sCode:'0'}]}});
 }}};
 exchange.bindFixture=(key,receiver)=>vm.runInNewContext('(function(){return '+methods[key]+'})',context).call(receiver);
 for(const key of ['toFiniteNumber','resolveReferencePrice','updateAlgoOrder','updateTriggerAlgoOrder','getCtValCcy','contractsToBase','mapOrders','updateOrder','cancelOrders','cancelNormalOrders','cancelAlgoOrders','placeOrder','placeOrders','isAlgoOrder','formatCreateOrder','formatAlgoOrder','getPositionSide','placeOrderBatch','placeAlgoOrderBatch'])exchange[key]=exchange.bindFixture(key,exchange);
 return {exchange,context,params,sent,response,paths,ws:context._[region].private[testnet?'testnet':'livenet']};
}
test('OKX actual REST interceptor signs broker-free batch and trigger orders for each region and environment',async()=>{
 assert.doesNotMatch(raw,/e847386590ce4dBC|BROKER_ID|\btag:|partner\/if-rebate/i);
 for(const name of ['okx','okxeu','okxdemo','okxeudemo']){
  const {exchange,params,sent,response,ws}=adapter(name);
  assert.equal(params.baseURL,name.includes('eu')?'https://eea.okx.com':'https://openapi.okx.com');
  assert.equal(params.headers['x-simulated-trading'],name.endsWith('demo')?1:undefined);
  assert.equal(ws,'wss://ws'+(name.includes('eu')?'eea':'')+(name.endsWith('demo')?'pap':'')+'.okx.com:8443/ws/v5/private');
  const order={symbol:'BTCUSDT',side:'buy',amount:2,type:'limit',price:45678,timeInForce:'PostOnly'};
  await exchange.placeOrder(order);
  await exchange.placeAlgoOrderBatch([exchange.formatAlgoOrder({...order,type:'conditional',triggerPrice:45679,reduceOnly:true})]);
  assert.equal(sent[0][0].ordType,'post_only');assert.equal(sent[1].reduceOnly,true);assert.equal(sent[1].triggerPx,'45679');
  assert.match(sent[0][0].clOrdId,/^[a-f0-9]{32}$/);assert.match(sent[1].algoClOrdId,/^[a-f0-9]{32}$/);
  assert.notEqual(sent[0][0].clOrdId,sent[1].algoClOrdId);
  assert.throws(()=>response({data:{code:'1',data:[{sCode:'51008',sMsg:'Rejected'}]}}),/Rejected/);
 }
});
test('OKX gateways block attribution in nested orders, URL, browser and socket packets',()=>{
 for(const check of [assertNoAttribution,vm.runInNewContext(browserBrokerPolicySource(),{URL,URLSearchParams})]){
  const url='https://openapi.okx.com/api/v5/trade/batch-orders';
  assert.throws(()=>check(url,'POST',[{attachAlgoOrds:[{tag:'bad'}]}]),/attribution/);
  assert.throws(()=>check(url+'?brokerId=foo','GET'),/attribution/);
  assert.throws(()=>check('wss://wseeapap.okx.com:8443/ws/v5/private','WS',{op:'order',args:[{tag:'something'}]}),/attribution/);
 }
});
function governor(exchange,policy){
 const risk=createRiskEngine(exchange,'QA',()=>{},{Date:{now:()=>instant},setInterval:()=>1,clearInterval(){}});
 exchange.store.balance={total:1000,upnl:0};
 risk.set({ready:true,accounts:{},states:{},...policy});
 return risk;
}
test('OKX hedge mode counts distinct sides, blocks restricted markets and preserves exits',async()=>{
 const {exchange,sent}=adapter();exchange._accountPositionMode='hedged';
 assert.equal(marketAssetClass({info:{instCategory:4}},'okxeu'),'Commodity');
 exchange.store.positions=[{symbol:'BTCUSDT',side:'long',contracts:.02,extra:{contractsNative:2}}];
 const risk=governor(exchange,{positionLimits:{QA:1},hideLegacy:true});
 const order={symbol:'BTCUSDT',type:'market',side:'sell',amount:2};
 await assert.rejects(exchange.placeOrder(order),/maximum/);
 await assert.rejects(exchange.placeOrder({...order,symbol:'NVDAUSDT'}),/Legacy/);
 await exchange.placeOrder({...order,reduceOnly:true});
 assert.equal(sent[0][0].posSide,'long');risk.dispose();
 for(const cap of [50,100]){
  const {exchange}=adapter('okxeu');
  const g=governor(exchange,{['top'+cap+'Only']:true,marketRanks:{asOf:instant,symbols:['BTC',...Array.from({length:99},(_,i)=>'C'+i)]}});
  await assert.rejects(exchange.placeOrder({...order,symbol:'ETHUSDT'}),/Only top /);
  await exchange.placeOrder(order);g.dispose();
 }
});
test('OKX loss limit cancels before flattening both hedge lanes in native units and waits for confirmation',async()=>{
 const {exchange,sent}=adapter('okxeudemo');exchange._accountPositionMode='hedged';
 const risk=governor(exchange,{accounts:{QA:{id:'loss',enabled:true,mode:'usd',value:100,cooldownMinutes:60}}});
 exchange.store.positions=['long','short'].map((side,i)=>({symbol:'BTCUSDT',side,contracts:(i+1)*.01,extra:{contractsNative:i+1},info:{mgnMode:i?'isolated':'cross'}}));
 exchange.store.balance={total:1000,upnl:-100};risk.check(true);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(sent[0],'cancel');assert.deepEqual(sent.slice(1).map(([o])=>[o.side,o.posSide,o.sz,o.tdMode,o.reduceOnly]),[['sell','long','1','cross',true],['buy','short','2','isolated',true]]);
 assert.equal(risk.state.status,'verifying');
 exchange.store.positions=[];risk.check(true);assert.equal(risk.state.status,'cooldown');risk.dispose();
});

test('Native OKX ticket places, acknowledges, amends and cancels. Private stream deduplicates a fill',async()=>{
 const {exchange,sent,paths}=adapter();
 const order={symbol:'BTCUSDT',amount:2,type:'limit',price:40100,side:'buy'};
 const ids=await exchange.placeOrder(order);
 assert.equal(ids[0],'123');
 const live={...order,id:ids[0]};
 assert.equal((await exchange.updateOrder({order:live,update:{price:40101,amount:1}}))[0],'123');
 assert.deepEqual(sent[1],{instId:market.id,ordId:'123',newPx:'40101',newSz:'1'});
 await exchange.cancelOrders([live]);
 assert.deepEqual(sent[2],[{instId:market.id,ordId:'123'}]);
 assert.deepEqual(paths,['/api/v5/trade/batch-orders','/api/v5/trade/amend-order','/api/v5/trade/cancel-batch-orders']);
 const fills=[],state=[];
 const ws={parent:exchange,store:{marketsById:{[market.id]:market},markOrdersTerminal:(list,s)=>state.push(s),addOrUpdateOrders:()=>state.push('open')},
  emitter:{emit:(kind,row)=>fills.push([kind,row])},recentFillKeys:new Map(),fillDedupeWindowMs:60000};
 for(const key of ['handleOrderTopic','isDuplicateFillEvent'])ws[key]=exchange.bindFixture(key,ws);
 const report={instId:market.id,ordId:'123',tradeId:'123001',side:'buy',state:'filled',fillPx:'40100',fillSz:'2',sz:'2',accFillSz:'2',ordType:'limit',px:'40100',cTime:String(instant),uTime:String(instant)};
 ws.handleOrderTopic({data:[{...report,state:'live',accFillSz:'0',fillSz:'0'}]});
 ws.handleOrderTopic({data:[report,report]});
 assert.equal(state[0],'open');assert.equal(state.at(-1),'closed');assert.equal(fills.length,1);
 assert.equal(fills[0][0],'fill');assert.equal(fills[0][1].amount,.02);assert.equal(fills[0][1].price,40100);
});

test('Dragging OKX chart TP/SL amends only the selected leg, preserving trigger basis, size and sibling on rejection',async()=>{
 const chart=readFileSync(new URL('../public/_next/static/immutable/chunks/3mudz806o3ejp.js',import.meta.url),'utf8');
 const code=chart.slice(chart.indexOf('async _handleOrderMove('),chart.indexOf('async _handleOrderCancel('));
 for(const side of ['buy','sell']){
  const {exchange,sent,paths}=adapter();
  const reports=[{instId:market.id,algoId:'321',ordType:'oco',tpTriggerPx:'40400',slTriggerPx:'39200',tpTriggerPxType:'last',slTriggerPxType:'mark',tpOrdPx:'40395',slOrdPx:'-1',sz:'2',reduceOnly:'true',side}];
  const orders=exchange.store.orders=exchange.mapOrders(reports);
  const g=governor(exchange,{blocked:['BTC'],positionLimits:{QA:1}});
  const restored=[];
  const panel={_getStore:()=>exchange.store,_account:{name:'QA'},_inFlightOrderMoveIds:new Set(),_orderMoveSafetyTimers:new Set(),
   _resolveOrderId:x=>x,_endOrderMoveFlight(ids){for(const id of ids)this._inFlightOrderMoveIds.delete(id);},
   _orderLines:new Map(orders.map(o=>[o.id,{line:{setPrice:p=>restored.push(p)}}]))};
  const updateOrderById=(account,id,update)=>{assert.equal(account,'QA');return exchange.updateOrder({order:orders.find(o=>o.id===id),update});};
  const drag=vm.runInNewContext('({'+code+'})._handleOrderMove',{Error,console:{error(){}},v:{readOnlyOrderStatuses:[],OrderType:{Market:'market'}},eL:{ORDER_MOVE_SAFETY_TIMEOUT_MS:5000},eT:{updateOrderById},setTimeout,clearTimeout}).bind(panel);
  await drag('321_tp',40500);
  await drag('321_sl',39300);
  const common={instId:market.id,algoId:'321',cxlOnFail:false};
  assert.deepEqual(sent[0],{...common,newTpTriggerPx:'40500',newTpOrdPx:'40395',newTpTriggerPxType:'last'});
  assert.deepEqual(sent[1],{...common,newSlTriggerPx:'39300',newSlOrdPx:'-1',newSlTriggerPxType:'mark'});
  await exchange.updateOrder({order:orders[0],update:{amount:1}});
  assert.deepEqual(sent[2],{...common,newSz:'1'});
  exchange.rejectNext=true;
  await assert.rejects(drag('321_sl',39500),/denied/);
  assert.deepEqual(restored,[39200]);
  assert.equal(panel._inFlightOrderMoveIds.size,0);
  assert.deepEqual(paths,Array(4).fill('/api/v5/trade/amend-algos'));
  assert.equal(orders.length,2);g.dispose();
 }
});
test('OKX chart aligns historical and streaming OHLCV, dispatches by native instrument and cleans up subscriptions',async()=>{
 const {exchange,context}=adapter('okxeudemo');
 const packet=['1699999980000','41000','41050','40900','41010','12','0.12','4921','1'];
 const bars=[],requests=[],sent=[];
 exchange.xhr.get=async(url,{params})=>{requests.push({url,params});return {data:{data:[packet]}};};
 const hist=await exchange.bindFixture('fetchOHLCV',exchange)({symbol:'BTCUSDT',interval:'1m',limit:200});
 assert.equal(requests[0].url,'/api/v5/market/candles');assert.equal(requests[0].params.instId,market.id);assert.equal(requests[0].params.bar,'1m');
 const socket={store:{loaded:{markets:true},markets:[market]},topics:{},messageHandlers:{},isConnected:true,send:v=>sent.push(JSON.parse(v)),
  directFallback:{onMessage(){}},trackLastReceived(){},emitWsDiagnosticReceive(){},recordMessageHandlerStats(){},cleanupMessageHandlerStats(){}};
 for(const key of ['listenOHLCV','onMessage','dispatchMessageHandler'])socket[key]=exchange.bindFixture('business_'+key,socket);
 const unsubscribe=socket.listenOHLCV({symbol:'BTCUSDT',interval:'1m'},b=>bars.push(b));
 assert.deepEqual(sent[0],{op:'subscribe',args:[{instId:market.id,channel:'candle1m'}]});
 const tick=instId=>socket.onMessage({data:JSON.stringify({arg:{instId,channel:'candle1m'},data:[packet]})});
 tick('ETH-USDT-SWAP');tick(market.id);
 assert.equal(bars.length,1);assert.deepEqual(JSON.parse(JSON.stringify(bars[0])),{timestamp:1699999980,open:41000,high:41050,low:40900,close:41010,volume:4921});
 assert.equal(JSON.stringify(bars[0]),JSON.stringify(hist[0]));
 unsubscribe();assert.equal(sent.at(-1).op,'unsubscribe');tick(market.id);assert.equal(bars.length,1);
 assert.equal(context._.okxeu.business.testnet,'wss://wseeapap.okx.com:8443/ws/v5/business');
});
test('OKX socket URLs stay inside the selected region and environment and private login signs the verification route',async()=>{
 for(const name of ['okx','okxeu','okxdemo','okxeudemo']){
  const {exchange,context}=adapter(name);
  const demo=name.endsWith('demo'),region=name.includes('eu')?'okxeu':'okx';
  const parent={region,name,options:{...config,testnet:demo},getInstrumentTypes:()=>['SWAP']};
  const packets=[],links=[];
  for(const channel of ['private','business','public']){
   const endpoint=context._[region][channel][demo?'testnet':'livenet'];
   const socket={parent,endpoint,topics:{},store:{markets:[]},directFallback:{resolveUrl:t=>t},sendWithLog:s=>packets.push(JSON.parse(s)),
    createWebsocket(url){links.push(url);return {addEventListener(){}};}};
   exchange.bindFixture(channel+'_connectAndSubscribe',socket)();
   assert.equal(links.at(-1),endpoint);
   if(channel==='private'){
    await exchange.bindFixture('private_auth',socket)();
    const arg=packets[0].args[0];
    assert.equal(arg.sign,createHmac('sha256',config.secret).update(String(instant/1000)+'GET/users/self/verify').digest('base64'));
    exchange.bindFixture('private_subscribe',socket)();
    assert.deepEqual(packets[1].args.map(a=>a.channel),['account','positions','orders']);
   }
  }
 }
});

test('OKX depth snapshots and deltas use ctVal instead of lotSz, including inverse conversions',()=>{
 const {exchange,context}=adapter();
 const shared=readFileSync(new URL('../public/_next/static/immutable/chunks/2p-dk1feu_tkm.js',import.meta.url),'utf8');
 const at=shared.indexOf('eI=({data:e,groupSize'),end=shared.indexOf(',eL=',at);
 assert.ok(at>0&&end>at);
 const group=vm.runInNewContext('('+shared.slice(at+3,end)+')',{es:{roundToDefaultPrecision:n=>n},eo:{roundDownToMultiple:Math.floor},en:{roundUpToMultiple:Math.ceil}});
 context.ey={calcOrderBookTotal(){}};
 context.ef={updateOrderBook:(book,side,row)=>{book[side]=[row];}};
 for(const inverse of [false,true]){
  const m={...market,contractSize:inverse?100:.1,quote:'USD',isInverse:inverse,info:{ctValCcy:inverse?'USD':'BTC'}};
  let book;
  const socket={parent:exchange,store:{loaded:{markets:true},markets:[m],tickersBySymbol:{BTCUSDT:{last:39990}}},topics:{},messageHandlers:{},send(){},isConnected:true};
  exchange.bindFixture('public_listenOrderBook',socket)('BTCUSDT',b=>book=b);
  const [apply]=socket.messageHandlers['books.BTC-USDT-SWAP'];
  apply({action:'snapshot',data:[{bids:[['40000','2']],asks:[['40010','4']]}]});
  const displayed=convertTo=>group({market:m,data:[book.bids[0],{price:39999,amount:1}],side:'bids',maxGroups:1,groupSize:1,convertTo})[0].amount;
  assert.equal(book.bids[0].amount,2);
  assert.equal(displayed('base'),inverse?.005:.2);
  assert.equal(displayed('quote'),inverse?200:8000);
  apply({action:'update',data:[{bids:[['40000','4']],asks:[]}]});
  assert.equal(book.bids[0].amount,4);
  assert.equal(displayed('base'),inverse?.01:.4);
  assert.equal(displayed('quote'),inverse?400:16000);
 }
});
test('OKX scaled batches, hedge exits, conditional, TP and SL route to the correct endpoints',async()=>{
 const {exchange,paths,sent}=adapter();
 exchange._accountPositionMode='hedged';
 const base={symbol:'BTCUSDT',type:'limit',amount:2,side:'buy',price:40000};
 await exchange.placeOrders([base,{...base,price:39999}]);
 assert.equal(sent[0].length,2);assert.notEqual(sent[0][0].clOrdId,sent[0][1].clOrdId);
 for(const type of ['tp','sl','conditional'])await exchange.placeOrder({...base,side:'sell',type,triggerPrice:40010,reduceOnly:true});
 assert.deepEqual(paths,['/api/v5/trade/batch-orders',...Array(3).fill('/api/v5/trade/order-algo')]);
 for(const row of sent.slice(1)){assert.equal(row.posSide,'long');assert.equal(row.reduceOnly,true);assert.equal(row.sz,'2');}
 assert.equal(sent[1].tpTriggerPx,'40000');assert.equal(sent[2].slTriggerPx,'40000');assert.equal(sent[3].triggerPx,'40010');
 await exchange.updateOrder({order:{...base,type:'conditional',id:'321',extra:{conditionalOrderPrice:39800}},update:{price:39850}});
 assert.equal(paths.at(-1),'/api/v5/trade/amend-algos');assert.equal(sent.at(-1).newTriggerPx,'39850');
 await exchange.cancelOrders([{...base,id:'321_sl',type:'sl'}]);assert.deepEqual(sent.at(-1),[{instId:market.id,algoId:'321'}]);
 assert.equal(paths.at(-1),'/api/v5/trade/cancel-algos');
});

test('OKX terminal history pages by exclusive uTime, ignores partial closures and uses the selected account and settlement currency',async()=>{
 const {exchange,context}=adapter('okxeudemo'),requests=[];
 context.j=Number;context.d.PositionSide={Short:'short',Long:'long'};
 context.V=vm.runInNewContext('('+variables.V+')',context);
 exchange.name='okxeudemo';
 exchange.getInstrumentTypes=()=>['SWAP','FUTURES'];
 exchange.getMarketInstrumentType=m=>m.info.instType||'SWAP';
 const future={...market,id:'OTHERS-XPERP',symbol:'OTHERSXPERP',quote:'USDT',info:{instType:'FUTURES',settleCcy:'USDT'}};
 exchange.store.marketsById[future.id]=future;
 exchange.store.marketsBySymbol[future.symbol]=future;
 exchange.store.marketsById[market.id]={...market,quote:'USDT'};
 const close={instId:market.id,type:'2',cTime:instant-10000,uTime:instant-10,posId:'101',direction:'long',openAvgPx:'49900',closeAvgPx:'50000',closeTotalPos:'2',realizedPnl:'1.5',fee:'-0.5'};
 exchange.xhr.get=async (url,{params})=>{
  assert.equal(url,'/api/v5/account/positions-history');requests.push(params);
  return {data:{code:'0',data:params.instType==='FUTURES'?[{...close,instId:future.id,type:'6'}]:requests.length===1?[close,...Array(99).fill({...close,type:'1'})]:[{...close,posId:'102',uTime:instant-11,type:'3'},{...close,type:'4'},{...close,type:'5'}]}};
 };
 for(const key of ['fetchClosedPositionRows','fetchClosedPnl'])exchange[key]=exchange.bindFixture(key,exchange);
 const opts={accountName:'test',from:instant-20000,to:instant},rows=await exchange.fetchClosedPnl(opts);
 assert.equal(rows.length,3);assert.equal(rows[0].realizedPnl,1.5);assert.equal(rows[0].unrealizedPnl,0);
 assert.equal(rows[0].account,'test');assert.equal(rows[0].currency,'USDT');assert.equal(rows[0].totalSize,.02);
 assert.equal(rows[2].closedTime,instant-11);assert.equal(rows[1].symbol,future.symbol);
 assert.equal(requests[1].after,String(instant-10));assert.equal(requests[2].instType,'FUTURES');
 await exchange.fetchClosedPnl({...opts,symbol:future.symbol});assert.equal(requests[3].instId,future.id);
 exchange.isPublicDataOnly=true;assert.equal((await exchange.fetchClosedPnl(opts)).length,0);assert.equal(requests.length,4);
});
test('OKX chart fill reader stays on the active account and never falls back to a hosted history API',async()=>{
 const file='27sxjtkqju47w.js',raw=readFileSync(new URL('../public/_next/static/immutable/chunks/'+file,import.meta.url),'utf8'),source=patchTerminalFeatures(raw,file);
 const start=source.indexOf('okxAccount=name=>'),end=source.indexOf(';e.s(["readHistoricalFills"',start);
 assert.ok(start>0&&end>start);
 const calls=[],direct={name:'okxdemo',fetchHistoricalFills:async opts=>{calls.push(opts);return [{id:'fill'}]}};
 const read=vm.runInNewContext('(()=>{let '+source.slice(start,end)+';return o})()',{e:{i:id=>{assert.equal(id,670643);return {exchangeAccountController:{getExchange:a=>a==='test'?direct:null}}}}});
 const opts={account:'test',exchange:'okxdemo',symbol:'BTCUSDT'};
 assert.equal((await read(opts))[0].id,'fill');assert.equal(calls[0].symbol,opts.symbol);
 for(const patch of [{account:'unknown'},{exchange:'okx'},{symbol:''}])assert.equal((await read({...opts,...patch})).length,0);
 direct.isPublicDataOnly=true;assert.equal((await read(opts)).length,0);assert.equal(calls.length,1);
});
