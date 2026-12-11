import http from 'node:http';
import {readFileSync} from 'node:fs';
import {analyze,recordTrades} from './flow.mjs';

const html=readFileSync(new URL('./index.html',import.meta.url));
const symbols=['BTCUSDT','ETHUSDT','SOLUSDT'];
const data=Object.fromEntries(symbols.map(symbol=>[symbol,[]]));
const demo=process.env.RADAR_DEMO==='1';
const interval=5000;
const steps={BTCUSDT:2,ETHUSDT:.2,SOLUSDT:.02};
async function get(path,symbol,query='') {
  const response=await fetch('https://api.bybit.com/v5/market/'+path+'?category=linear&symbol='+symbol+query,{signal:AbortSignal.timeout(6000)});
  if(!response.ok) throw Error('HTTP '+response.status);
  const payload=await response.json();
  if(payload.retCode!==0) throw Error('Bybit '+payload.retCode);
  return payload.result;
}
function group(rows,step,side) {
  const zones={};
  for(const [p,q] of rows){
    const price=Number(p),size=Number(q);
    if(!(price>0&&size>0))continue;
    const key=Math.floor(price/step);
    zones[key]=(zones[key]??0)+size;
  }
  return {zones,edge:Math[side==='bid'?'min':'max'](...Object.keys(zones).map(Number))};
}
function signal(symbol,kind,key,side,step,before,after,extra={}) {
  return {id:[symbol,kind,side,key,extra.to??''].join(':'),kind,side,price:(key+.5)*step,before,after,...extra};
}
function radar(symbol,minutes) {
  const history=data[symbol], now=history.at(-1), step=steps[symbol];
  if(!now)return {status:'waiting',signals:[]};
  const since=now.at-minutes*60000;
  const before=history.findLast(point=>point.at<=since)??history[0];
  const elapsed=now.at-before.at;
  const signals=[];
  for(const side of ['bid','ask']){
    const current=now[side],previous=before[side], added=[],removed=[];
    const cutoff=side==='bid'?Math.max(current.edge,previous.edge):Math.min(current.edge,previous.edge);
    function withinCoverage(key){return side==='bid'?key>cutoff:key<cutoff;}
    const sizeFloor=15000/now.price;
    const stackFloor=Math.max(sizeFloor*2,...Object.values(current.zones).map(q=>q*.28));
    for(const key of new Set([...Object.keys(current.zones),...Object.keys(previous.zones)].map(Number))){
      if(!withinCoverage(key))continue;
      const a=previous.zones[key]??0,b=current.zones[key]??0,change=b-a;
      if(b>=stackFloor) signals.push(signal(symbol,'stack',key,side,step,a,b,{strength:b}));
      if(elapsed>=4000&&Math.abs(change)>=sizeFloor&&Math.abs(change)>=a*.2) {
        (change>0?added:removed).push({key,a,b,change});
      }
    }
    for(const down of removed){
      const up=added.filter(item=>!item.matched&&Math.abs(item.key-down.key)<=8&&item.change/(-down.change)>=.65&&item.change/(-down.change)<=1.55)
        .sort((a,b)=>Math.abs(a.key-down.key)-Math.abs(b.key-down.key))[0];
      if(!up)continue;
      up.matched=down.matched=true;
      signals.push(signal(symbol,'move',down.key,side,step,down.a,down.b,{to:(up.key+.5)*step,targetBefore:up.a,targetAfter:up.b,strength:Math.min(up.change,-down.change)}));
    }
    for(const item of [...added,...removed]){
      if(!item.matched) signals.push(signal(symbol,item.change>0?'add':'remove',item.key,side,step,item.a,item.b,{strength:Math.abs(item.change)}));
    }
  }
  const depth=Object.fromEntries(['bid','ask'].map(side=>[side,Object.entries(now[side].zones)
    .map(([key,quantity])=>({price:(Number(key)+.5)*step,quantity}))
    .sort((a,b)=>Math.abs(a.price-now.price)-Math.abs(b.price-now.price)).slice(0,8)]));
  const analysis=analyze(symbol,now,minutes*60000,signals,history);
  if(Date.now()-now.at>20000)analysis.alerts=[];
  return {...analysis,depth,status:Date.now()-now.at>20000?'stale':'ready',demo,price:now.price,oi:now.oi,oiBefore:before.oi,at:now.at,elapsed,step,signals:signals.sort((a,b)=>b.strength-a.strength).slice(0,40)};
}
async function collect(symbol,index) {
  try {
    let point;
    const at=Date.now();
    if(demo){
      const base=[68000,3400,140][index],tick=steps[symbol], center=Math.round(base/tick);
      const n=Math.floor(at/interval);
      const getSide=sign=>Array.from({length:42},(_,i)=>{
        const level=i+1,key=center+sign*level;
        const wall=level===12+(n%2)*2?29:0;
        return [((key+.37)*tick).toFixed(4),((1+(Math.sin(level*1.1+n*.19)+1)*3+wall+((level%8===0)?17:0))*68000/base).toFixed(5)];
      });
      point={at,price:base+Math.sin(n*.27)*tick,oi:(33000+Math.sin(n*.13)*140)*68000/base,
        bid:group(getSide(-1),tick,'bid'),ask:group(getSide(1),tick,'ask')};
    }else{
      const [book,ticker]=await Promise.all([get('orderbook',symbol,'&limit=200'),get('tickers',symbol)]);
      const step=steps[symbol];
      const price=Number(ticker.list[0].lastPrice),oi=Number(ticker.list[0].openInterest);
      if(!(price>0&&oi>=0&&book.b.length&&book.a.length))throw Error('Ungültiger Snapshot');
      point={at,price,oi,bid:group(book.b,step,'bid'),ask:group(book.a,step,'ask')};
    }
    const history=data[symbol];
    history.push(point);
    while(history.length>185)history.shift();
  } catch(error) {console.warn(symbol,error.message);}
}
async function collectTrades(symbol,index) {
  try {
    const now=Date.now();
    if(demo){
      const base=[68000,3400,140][index], tick=Math.floor(now/1000);
      const rows=Array.from({length:120},(_,i)=>{
        const id=tick-i;
        return {execId:String(id),time:id*1000,price:base*(1+Math.sin(id/30)*.003),size:(10000+Math.sin(id/8)*8500)/base,side:Math.sin(id/20)>-.2?'Buy':'Sell'};
      });
      recordTrades(symbol,rows,now);
    }else{
      const payload=await get('recent-trade',symbol,'&limit=1000');
      recordTrades(symbol,payload.list,Date.now());
    }
  } catch(error) {console.warn(symbol,'Trades:',error.message);}
}
async function poll() {
  await Promise.all(symbols.map(async(symbol,index)=>{
    await Promise.all([collect(symbol,index),collectTrades(symbol,index)]);
  }));
  setTimeout(poll,interval);
}
poll();
http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='GET'){res.writeHead(405);return res.end();}
  if(url.pathname==='/api/radar'){
    const symbol=url.searchParams.get('symbol')??symbols[0], window=Number(url.searchParams.get('minutes')??1);
    if(!symbols.includes(symbol)||![1,5,15].includes(window)){res.writeHead(400);return res.end();}
    res.setHeader('Content-Type','application/json; charset=utf-8');
    return res.end(JSON.stringify(radar(symbol,window)));
  }
  if(!['/','/radar'].includes(url.pathname)){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end(html);
}).listen(Number(process.env.PORT??3000),process.env.HOST??'127.0.0.1');
