import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import {patchTerminalFeatures} from '../lib/terminal-features.mjs';
import {patchBrokerAttribution} from '../lib/broker-source.mjs';
import {assertNoAttribution} from '../lib/broker-policy.mjs';
import {createRiskEngine} from '../public/risk-engine.mjs';
import {marketAssetClass} from '../public/market-classes.mjs';

const file='3fq808l6x10bt.js',raw=readFileSync(new URL('../public/_next/static/immutable/chunks/'+file,import.meta.url),'utf8');
const source=patchBrokerAttribution(patchTerminalFeatures(raw,file),file);
const instant=1710000000000,symbol='BTCUSDT',order={symbol,side:'buy',amount:.01,type:'market'};
const market={symbol,id:symbol,base:'BTC',quote:'USDT',active:true,info:{symbolStatus:'normal',symbolType:'crypto',maxMarketOrderQty:'1',maxOrderQty:'5'},
 precision:{price:.1,amount:.001},limits:{amount:{min:.001,max:5},leverage:{min:1,max:100}}};
const clean=x=>JSON.parse(JSON.stringify(x));
function fixture(uta=true,hedge=false,testnet=false){
 const sent=[],frames=[],urls=[],calls=[],opts={testnet,secret:'fixture',key:'fake-key',passphrase:'example'};
 const state={holdMode:hedge?'hedge_mode':'one_way_mode',data:{},mode:uta?'00000':'40084'};
 class BaseWebSocket{
  constructor(parent){this.parent=parent;this.store=parent.store;}
  createWebsocket(url){urls.push(url);return {addEventListener(){}};}
  sendWithLog(s){frames.push(JSON.parse(s));}
  send(s){this.sendWithLog(s);}
  cleanupMessageHandlerStats(){}recordMessageHandlerStats(){}trackLastReceived(){}emitWsDiagnosticReceive(){}
 }
 class BaseExchange{
  constructor(){this.options=opts;this.name='bitget';this.store={positions:[],orders:[],balance:{total:500,upnl:0},loaded:{orders:true,positions:true,balance:true,markets:true},
   marketsBySymbol:{BTCUSDT:market,NVDAUSDT:{...market,id:'NVDAUSDT',symbol:'NVDAUSDT',base:'NVDA',info:{symbolType:'stock'}}},marketsById:{BTCUSDT:market},markets:[market],tickersBySymbol:{}};}
  createXhrWithSecondaryKey(o,f){return f(o,this);}
  resolveCallerClientOrderId(o){return o.clientOrderId;}
  assertSingleNativeClientOrderId(){}assertCallerClientOrderIds(){}emitAndLogError(){}
  async getOrFetchPositionsForSymbol(s){return this.store.positions.filter(o=>o.symbol===s);}
 }
 function client(options){
  let sign,check;
  assert.equal(options.baseURL,'https://api.bitget.com');
  assert.equal(options.headers.paptrading,testnet?'1':undefined);
  const request=async(method,url,params,data)=>{
   const req=sign({method,url,params,data,headers:options.headers});
   const path=url+(params?'?'+new URLSearchParams(params):'');
   assert.doesNotMatch(JSON.stringify(req),/channel-api-code|broker|partnerId|affiliate/i);
   if(url.includes('/market/'))assert.equal(req.headers['ACCESS-KEY'],undefined);
   else assert.equal(req.headers['ACCESS-SIGN'],createHmac('sha256',opts.secret).update(instant+method.toUpperCase()+path+(req.data??'')).digest('base64'));
   assertNoAttribution(options.baseURL+path,method,req.data);
   calls.push(path);
   let response=state.data[url]??{code:'00000',data:{list:[],entrustedList:[]}};
   if(url.endsWith('/account/settings'))response={code:state.mode,data:{holdMode:state.holdMode,symbolConfigList:[{symbol,marginMode:'crossed',leverage:'10'}]}};
   if(url.endsWith('/account/account'))response={code:'00000',data:{posMode:state.holdMode,marginMode:'crossed',crossedMarginLeverage:'10'}};
   if(method==='POST'){
    const body=JSON.parse(req.data);
    sent.push([url,body]);
    response=state.receipt??{code:'00000',data:body.orderIdList?{successList:body.orderIdList}:{orderId:body.orderId??'91'}};
   }
   return check({config:req,data:response});
  };
  return {interceptors:{request:{use:f=>sign=f},response:{use:f=>check=f}},get:(u,o)=>request('GET',u,o?.params),post:(u,b)=>request('POST',u,null,b)};
 }
 const util={BaseExchange,BaseWebSocket,jsonParse:JSON.parse,resolveTransportRouting:()=>({wsPrivate:{},wsPublic:{}}),v:(o,k)=>o[k],
  patternClientOrderIdRule:()=>null,uuid:()=>crypto.randomUUID(),safeCexAxiosCreate:client,resendOnSignatureRejection:()=>null,
  adjust:(x,p)=>+(Math.round(x/p)*p).toFixed(10),subtract:(x,y)=>x-y,multiply:(x,y)=>x*y,createPositionId:(s,d)=>s+d,
  omitUndefined:o=>Object.fromEntries(Object.entries(o).filter(([,x])=>x!==undefined)),inverseObj:o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[v,k])),
  mapSeries:(rows,fn)=>Promise.all(rows.map(fn)),virtualClock:{getCurrentTimeMs:()=>instant,getCurrentTime:()=>({unix:()=>instant/1000})},
  AxiosHeaders:class{constructor(h){Object.assign(this,h);}},default:()=>{},
  OrderStatus:{Open:'open',Closed:'closed',Canceled:'canceled'},OrderType:{Market:'market',Limit:'limit',TakeProfit:'tp',StopLoss:'sl',TrailingStopLoss:'trail',Conditional:'conditional'},
  OrderSide:{Buy:'buy',Sell:'sell'},OrderTimeInForce:{GoodTillCancel:'gtc',PostOnly:'post',FillOrKill:'fok',ImmediateOrCancel:'ioc'},OrderStopTriggerType:{MarkPrice:'mark',LastPrice:'last'},
  PositionSide:{Long:'long',Short:'short'},MarginType:{Cross:'cross',Isolated:'isolated'},PositionMode:{OneWay:'oneway',Hedged:'hedged'},timeframeToSeconds:{'1m':60}};
 const modules={483165:{default:(length,fn)=>Array.from({length},fn)},380269:{default:createHmac},644169:{default:{stringify:q=>new URLSearchParams(q).toString()}},272810:{default:a=>a.flat()},822315:{default:n=>({valueOf:()=>n??instant,subtract:()=>({valueOf:()=>instant-60000})})}};
 const env={setTimeout,clearTimeout},exports={};
 vm.runInNewContext(source,env);
 env.TURBOPACK[0].at(-1)({i:id=>modules[id]??util,s:arr=>{for(let i=0;i<arr.length;i+=3)exports[arr[i]]=arr[i+2];}});
 const x=new exports.BitgetExchange(null,opts);
 x.schedulePrivateStreamWriteCheck=()=>{};
 return {x,state,sent,calls,urls,frames};
}
test('Bitget routes signed orders and sockets to the same verified account and environment without attribution',async()=>{
 assert.doesNotMatch(raw+source,/broker_id|x-channel-api-code|inviterId/i);
 for(const uta of [false,true])for(const demo of [false,true])for(const hedge of [false,true]){
  const {x,sent,urls,frames}=fixture(uta,hedge,demo);
  assert.deepEqual(clean(await x.placeOrder(order)),['91']);
  await x.placeOrder({...order,side:'sell',reduceOnly:true});
  const [path,body]=sent[1];
  assert.equal(path,uta?'/api/v3/trade/place-order':'/api/v2/mix/order/place-order');
  assert.equal(body.side,hedge&&!uta?'buy':'sell');
  assert.equal(body.marginMode,'crossed');assert.equal(body.qty??body.size,'0.01');
  if(hedge)assert.equal(body.posSide??body.tradeSide,uta?'long':'close');
  else assert.equal(body.reduceOnly,uta?'yes':'YES');
  x.privateWebsocket.connectAndSubscribe();x.publicWebsocket.connectAndSubscribe();
  const host='wss://'+(demo?'wspap':'ws')+'.bitget.com/';
  assert.deepEqual(urls,[host+(uta?'v3':'v2')+'/ws/private',host+'v2/ws/public']);
  await x.privateWebsocket.auth();const login=frames[0].args[0];
  assert.equal(login.sign,createHmac('sha256','fixture').update(login.timestamp+'GET/user/verify').digest('base64'));
 }
});
test('Bitget blocks unknown routing, invalid quantities, unsupported orders and incomplete receipts',async()=>{
 const {x,state,sent}=fixture();state.mode='40009';
 await assert.rejects(x.placeOrder(order));state.mode='00000';
 for(const invalid of [{amount:0},{amount:5},{amount:.0009},{type:'other'},{type:'limit',price:0},{side:'other'},{close:true},{type:'sl',price:-1}]){
  await assert.rejects(x.placeOrders([order,{...order,...invalid}]));
 }
 assert.equal(sent.length,0);
 state.receipt={code:'00000',data:{clientOid:'99'}};await assert.rejects(x.placeOrder(order),/confirm/);
 state.receipt={code:'40017',msg:'bad quantity'};await assert.rejects(x.placeOrder(order),/bad quantity/);
});
test('Bitget attached and standalone TP/SL, conditional, post-only and scaled orders use native writes and amendments',async()=>{
 for(const uta of [true,false]){
  const {x,state,sent}=fixture(uta,true);
  await x.placeOrders([100,110].map(price=>({...order,type:'limit',price,stopLoss:90,takeProfit:120,timeInForce:'post'})));
  assert.equal(sent[0][1].timeInForce??sent[0][1].force,'post_only');
  assert.equal(sent[1][1].stopLoss??sent[1][1].presetStopLossPrice,'90');
  for(const type of ['sl','tp'])await x.placeOrder({...order,type,price:type==='sl'?95:115,side:'sell',reduceOnly:true});
  assert.equal(sent[2][1].holdSide??sent[2][1].posSide,'long');
  await x.placeOrder({...order,type:'conditional',triggerPrice:123});
  assert.equal(sent[4][1].triggerPrice,'123');
  const [limit,sl,tp]=x.mapOrder({...sent[0][1],orderId:'123',status:'live'});
  assert.equal(sl.reduceOnly,true);assert.equal(tp.price,120);
  for(const row of [limit,sl,tp])await x.updateOrder({order:row,update:{price:row.price+1}});
  await x.cancelOrders([sl]);assert.equal(sent.at(-1)[1][uta?'stopLoss':'newPresetStopLossPrice'],'0');
  const [stop]=x.mapOrder({...sent[2][1],orderId:'456',status:'pending'});
  await x.updateOrder({order:stop,update:{price:93}});
  assert.equal(sent.at(-1)[1][uta?'stopLoss':'triggerPrice'],'93');
  assert.equal(sent.filter(([url])=>url.includes('cancel')).length,0);
  state.receipt={code:'40017',msg:'rejected'};
  await assert.rejects(x.updateOrder({order:stop,update:{price:94}}),/rejected/);
  assert.equal(sent.length,11);
  state.receipt=null;await x.cancelOrders([stop]);assert.match(sent.at(-1)[0],/cancel-(strategy|plan)-order/);
 }
});
test('Bitget Risk enforces entry restrictions, reserves hedge lanes and leaves exits available in base units',async()=>{
 const {x,sent}=fixture(true,true);
 const risk=createRiskEngine(x,'QA',()=>{},{Date:{now:()=>instant},setInterval:()=>1,clearInterval(){}});
 const set=policy=>risk.set({ready:true,accounts:{},states:{},...policy});
 x.store.positions=[{symbol,contracts:.01,side:'long',positionMode:'hedged',marginType:'cross'}];
 set({positionLimits:{QA:1},hideLegacy:true});
 assert.equal(marketAssetClass(x.store.marketsBySymbol.NVDAUSDT,'bitget'),'Stock');
 await assert.rejects(x.placeOrder({...order,side:'sell'}),/maximum/);
 await assert.rejects(x.placeOrder({...order,symbol:'NVDAUSDT'}),/Legacy/);
 await x.placeOrder({...order,side:'sell',reduceOnly:true});
 for(const cap of [50,100]){
  set({['top'+cap+'Only']:true,marketRanks:{asOf:instant,symbols:Array.from({length:100},(_,i)=>'C'+i)}});
  await assert.rejects(x.placeOrder(order),/Only top /);
 }
 set({accounts:{QA:{id:'loss',enabled:true,mode:'usd',value:100,cooldownMinutes:60}}});
 x.store.balance={total:500,upnl:0};risk.check(true);assert.equal(risk.state.status,'armed');
 x.store.balance={total:500,upnl:-110};risk.check(true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(sent.length,2);assert.equal(sent[1][1].posSide,'long');assert.equal(sent[1][1].qty,'0.01');
 assert.equal(risk.state.status,'verifying');risk.dispose();
});
test('Bitget flat accounts enforce hedge slots before the first batch and preserve protective exits on Risk cancellation',async()=>{
 for(const uta of [true,false]){
  const {x,sent}=fixture(uta,true);
  const risk=createRiskEngine(x,'QA',()=>{},{Date:{now:()=>instant},setInterval:()=>1,clearInterval(){}});
  risk.set({ready:true,accounts:{},states:{},positionLimits:{QA:1}});
  await assert.rejects(x.placeOrders([order,{...order,side:'sell'}]),/maximum/);
  assert.equal(sent.length,0);
  x.fetchOrders=async()=>[{id:'1'},{id:'2',reduceOnly:true},{id:'3',closeOnTrigger:true}];
  x.cancelSelected=async rows=>assert.deepEqual(clean(rows),[{id:'1'}]);
  await x.cancelRiskEntryOrders();
  risk.dispose();
 }
});
test('Bitget chart history and live candles use seconds, quote volume and ordered updates',async()=>{
 const {x,state,frames}=fixture();
 const row=[instant,'100','104','99','102','.5','51'],older=[instant-60000,...row.slice(1)];
 state.data['/api/v2/mix/market/candles']={code:'00000',data:[row,older,['bad']]};
 const candles=await x.fetchOHLCV({symbol,interval:'1m'});
 assert.equal(candles[0].timestamp,instant/1000-60);assert.equal(candles[1].volume,51);
 const ws=x.publicWebsocket;ws.isConnected=true;
 const got=[],off=x.listenOHLCV({symbol,interval:'1m'},c=>got.push(c));
 const send=rows=>ws.onMessage({data:JSON.stringify({action:'update',arg:{channel:'candle1m',instId:symbol},data:rows})});
 send([older,row]);send([row]);send([older]);send([[instant,100,105,99,104,1,104]]);
 assert.equal(got.length,2);assert.equal(got[1].close,104);off();assert.equal(frames.at(-1).op,'unsubscribe');
});
