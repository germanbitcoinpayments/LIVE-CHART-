const retention=32*60000;
const tapes=new Map();
export function recordTrades(symbol,rows,observed) {
  const valid=rows.map(row=>({id:row.execId,t:Number(row.time),p:Number(row.price),q:Number(row.size),side:row.side}))
    .filter(x=>x.id&&x.t>0&&x.p>0&&x.q>0&&['Buy','Sell'].includes(x.side)).sort((a,b)=>a.t-b.t);
  if(!valid.length)return;
  const previous=tapes.get(symbol);
  const known=new Set(previous?.trades.map(x=>x.id));
  const overlap=valid.some(x=>known.has(x.id));
  const trades=overlap?[...previous.trades,...valid.filter(x=>!known.has(x.id))]:valid;
  tapes.set(symbol,{observed,start:overlap?previous.start:valid[0].t,trades:trades.filter(x=>x.t>=observed-retention).sort((a,b)=>a.t-b.t)});
}
function summary(trades) {
  let buy=0,sell=0,weighted=0,quantity=0,largest=0;
  for(const x of trades){
    const value=x.p*x.q;
    if(x.side==='Buy')buy+=value;else sell+=value;
    weighted+=value;
    quantity+=x.q;
    largest=Math.max(value,largest);
  }
  const volume=buy+sell;
  return {buy,sell,volume,cvd:buy-sell,imbalance:volume?(buy-sell)/volume:0,vwap:quantity?weighted/quantity:null,largest,count:trades.length};
}
const burstFloor={BTCUSDT:750000,ETHUSDT:350000,SOLUSDT:150000};
export function detectBurst(symbol,at,tape){
  const floor=burstFloor[symbol], start=at-15000, baselineStart=start-60000;
  if(!floor||!tape||tape.start>baselineStart||Math.abs(at-tape.observed)>18000)return null;
  const recent=summary(tape.trades.filter(x=>x.t>start&&x.t<=at));
  const baseline=summary(tape.trades.filter(x=>x.t>baselineStart&&x.t<=start));
  if(!baseline.volume||recent.count<25)return null;
  const side=recent.buy>=recent.sell?'buy':'sell';
  const amount=recent[side],share=amount/recent.volume,ratio=recent.volume/(baseline.volume/4);
  if(amount<floor||share<.72||ratio<2.5)return null;
  return {side,amount,share,ratio,seconds:15};
}
export function analyze(symbol,now,window,signals,history) {
  const tape=tapes.get(symbol), since=now.at-window;
  const usable=tape&&Math.abs(now.at-tape.observed)<18000;
  const covered=Boolean(usable&&tape.start<=since);
  const previousCovered=Boolean(usable&&tape.start<=since-window);
  const trades=usable?tape.trades.filter(x=>x.t>since&&x.t<=now.at):[];
  const flow=summary(trades);
  const reference=previousCovered?summary(tape.trades.filter(x=>x.t>since-window&&x.t<=since)):null;
  const volumeRatio=reference?.volume?flow.volume/reference.volume:null;
  const move=trades.length>1?(trades.at(-1).p/trades[0].p-1)*100:null;
  const baseline=history.findLast(x=>x.at<=since);
  const oi=baseline?.oi>0?(now.oi/baseline.oi-1)*100:null;
  const alerts=[];
  const add=(id,type,title,reason,values,signalId)=>alerts.push({id,type,title,reason,values,signalId});
  const wall=signals.find(x=>x.kind==='stack'&&x.after*x.price>=250000);
  if(wall)add('wall','stack','Große Liquiditätszone','Mindestens 250.000 USDT offene Limitorders in einer Preiszone.',[['Preiszone',wall.price,'USDT'],['Orderwert',wall.after*wall.price,'USDT']],wall.id);
  if(covered&&volumeRatio>=2&&flow.volume>=50000)add('volume','volume','Volumensprung','Mindestens doppelt so viel Umsatz wie im vorherigen gleich langen Fenster.',[['Volumen',flow.volume,'USDT'],['Vergleich',volumeRatio,'×']]);
  if(covered&&flow.largest>=250000)add('large','volume','Großer Einzeltrade','Ein einzelner öffentlicher Trade erreichte mindestens 250.000 USDT.',[['Größter Trade',flow.largest,'USDT']]);
  if(covered&&flow.count>=20&&Math.abs(move)>=.08&&Math.abs(flow.imbalance)>=.12){
    const divergent=Math.sign(move)!==Math.sign(flow.cvd);
    add('price-cvd',divergent?'divergence':'alignment',divergent?'Preis–CVD-Divergenz':'Preis und CVD gleichgerichtet',
      divergent?'Preisänderung und aggressiver Nettofluss zeigen in entgegengesetzte Richtungen.':'Preisänderung und aggressiver Nettofluss bestätigen dieselbe Richtung.',
      [['Preisänderung',move,'%'],['CVD',flow.cvd,'USDT'],['Nettoflussanteil',flow.imbalance*100,'%']]);
  }
  if(oi!==null&&Math.abs(oi)>=.3)add('oi','alignment',oi>0?'Open Interest steigt':'Open Interest fällt',
    'Die Menge offener Kontrakte hat sich im vollständigen Vergleichsfenster um mindestens 0,30 % verändert.',[['Open Interest Δ',oi,'%']]);
  const series=[];
  let cumulative=0, index=0, lastPrice=null;
  for(let bin=1;bin<=24;bin++){
    const end=since+window*bin/24;
    let volume=0;
    while(index<trades.length&&trades[index].t<=end){
      const trade=trades[index++], value=trade.p*trade.q;
      cumulative+=trade.side==='Buy'?value:-value;
      volume+=value;
      lastPrice=trade.p;
    }
    series.push({at:end,cvd:cumulative,price:lastPrice,volume,oi:history.findLast(point=>point.at<=end&&point.at>=since)?.oi??null});
  }
  const heatHistory=history.filter(x=>x.at>=since);
  const samples=heatHistory.filter((_,i)=>i%Math.max(1,Math.ceil(heatHistory.length/30))===0);
  if(samples.at(-1)!==now)samples.push(now);
  return {burst:detectBurst(symbol,now.at,tape),flow:{...flow,covered,available:Boolean(usable),volumeRatio,move,oi,series},alerts,
    heat:samples.map(x=>({at:x.at,bid:x.bid.zones,ask:x.ask.zones,bidEdge:x.bid.edge,askEdge:x.ask.edge}))};
}
