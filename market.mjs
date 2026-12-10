export const market = { candles: [], depth: [], updated: 0 };
export const demo = process.env.MARKET_MODE === 'demo';
export function trend() {
  if (market.candles.length < 21 || Date.now() - market.updated > 90000) return ['—', 'Feed wartet auf aktuelle Daten'];
  const closes = market.candles.slice(0, -1).map(c => c[3]);
  const average = n => closes.slice(-n).reduce((a,b) => a+b,0)/n;
  const delta = (average(5)/average(20)-1)*100;
  return [delta > 0.1 ? '↗ Aufwärts' : delta < -0.1 ? '↘ Abwärts' : '→ Seitwärts', 'SMA 5 / 20 · Abstand ' + delta.toFixed(2) + ' %'];
}
export function startMarket(alert) {
  if (demo) {
    let price = 68240;
    function tick() {
      const open = price;
      price += (Math.random() - .46) * 90;
      market.candles.push([open, Math.max(open,price)+15, Math.min(open,price)-12,price]);
      market.candles = market.candles.slice(-80);
      market.depth = Array.from({length:36}, (_,i) => [price+(i-18)*32, 1+Math.random()*12]);
      market.updated = Date.now();
    }
    for (let i=0;i<80;i++) tick();
    setInterval(tick, 2200);
    return;
  }
  async function poll() {
    try {
      const get = async path => {
        const response = await fetch('https://api.bybit.com/v5/market/'+path, {signal:AbortSignal.timeout(8000)});
        if (!response.ok) throw Error();
        const body = await response.json();
        if (body.retCode !== 0) throw Error();
        return body.result;
      };
      const [bars, book] = await Promise.all([get('kline?category=linear&symbol=BTCUSDT&interval=1&limit=80'),get('orderbook?category=linear&symbol=BTCUSDT&limit=50')]);
      market.candles = bars.list.reverse().map(row => row.slice(1,5).map(Number));
      market.depth = [...book.a,...book.b].map(row => row.map(Number));
      market.updated = Number(bars.list.at(-1)[0]) + 60000;
    } catch { /* The last snapshot expires automatically. */ }
    setTimeout(poll, 4500);
  }
  poll();
  function connect() {
    const ws = new WebSocket('wss://stream.bybit.com/v5/public/linear');
    const ping = setInterval(() => { if(ws.readyState===1) ws.send('{"op":"ping"}'); }, 18000);
    ws.onopen = () => ws.send('{"op":"subscribe","args":["allLiquidation.BTCUSDT"]}');
    ws.onmessage = event => {
      const packet = JSON.parse(event.data);
      for (const item of packet.data ?? []) {
        const value = Number(item.v)*Number(item.p);
        if (value >= 10000) alert('liquidation', '$'+Math.round(value).toLocaleString('de-DE'),Number(item.p));
      }
    };
    ws.onclose = () => {clearInterval(ping);setTimeout(connect,5000);};
    ws.onerror = () => ws.close();
  }
  connect();
}
