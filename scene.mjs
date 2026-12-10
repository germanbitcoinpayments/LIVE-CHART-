import {demo,market,trend} from './market.mjs';
function escape(value) {
  return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
}
export function scene(width,height,event,heatmap=true) {
  const pad=40, top=145, bottom=height-110, edge=width-pad-64;
  const candles=market.candles.slice(-(width<800?45:80));
  const price=candles.at(-1)?.[3];
  const high=Math.max(...candles.map(c=>c[1]),price*1.004);
  const low=Math.min(...candles.map(c=>c[2]),price*.996);
  const y=p=>bottom-(p-low)/(high-low)*(bottom-top);
  const step=(edge-pad)/Math.max(1,candles.length);
  const [direction,reason]=trend();
  const lines=Array.from({length:7},(_,i)=>{
    const row=top+(bottom-top)*i/6;
    return `<path d="M${pad} ${row}H${edge}" stroke="#253451"/>${price? `<text x="${edge+8}" y="${row+4}" fill="#91a2bc" font-size="12">${Math.round(high-(high-low)*i/6)}</text>`:''}`;
  }).join('');
  const maxDepth=Math.max(1,...market.depth.map(row=>row[1]));
  const depth=heatmap&&price?market.depth.filter(([p])=>p>=low&&p<=high).map(([p,q])=>
    `<rect x="${pad}" y="${y(p)-2}" width="${edge-pad}" height="4" fill="${p<price?'#28cdd0':'#b472ff'}" opacity="${.04+.5*Math.sqrt(q/maxDepth)}"/>`).join(''):'';
  const bars=candles.map(([open,h,l,close],i)=>{
    const x=pad+step*(i+.5),color=close>=open?'#42e5bb':'#ff7395';
    return `<path d="M${x} ${y(h)}V${y(l)}" stroke="${color}" stroke-width="2"/><rect x="${x-step*.32}" y="${Math.min(y(open),y(close))}" width="${step*.64}" height="${Math.max(2,Math.abs(y(open)-y(close)))}" fill="${color}"/>`;
  }).join('');
  let overlay='';
  if (event) {
    const age=(Date.now()-event.at)/5000;
    const color={follow:'#42e5bb',abo:'#b98aff',liquidation:'#ff7395'}[event.kind];
    const label={follow:'Neuer Follow',abo:'Neues Abo',liquidation:'Liquidation'}[event.kind];
    const center=event.price&&price?Math.max(top,Math.min(bottom,y(event.price))):(top+bottom)/2;
    overlay=`<circle cx="${width/2}" cy="${center}" r="${22+age*width*.65}" stroke="${color}" stroke-width="5" fill="none" opacity="${Math.max(0,1-age)}"/><rect x="${pad}" y="${top+18}" width="${Math.min(420,width-2*pad)}" height="56" rx="14" fill="#192743" stroke="${color}"/><text x="${pad+16}" y="${top+53}" font-size="19" fill="${color}">${event.test?'Test · ':''}${label} · ${escape(event.name)}</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#131d39"/><stop offset="1" stop-color="#080e1d"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#bg)"/><g font-family="DejaVu Sans, sans-serif"><text x="${pad}" y="48" font-size="13" fill="#7ce7d3" letter-spacing="3">BTC / USDT · ${demo?'DEMO':'BYBIT PERPETUAL'} · 1 MIN</text><text x="${pad}" y="103" font-size="43" font-weight="bold" fill="#f3f6ff">${price?price.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' $':'—'}</text>${lines}${depth}${bars}${overlay}<text x="${pad}" y="${height-60}" font-size="24" font-weight="bold" fill="#7ce7d3">${direction}</text><text x="${pad}" y="${height-32}" font-size="14" fill="#a3b1cb">${reason}${heatmap?' · Orderbuch-Heatmap':''}</text></g></svg>`;
}
