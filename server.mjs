import http from 'node:http';
import {spawn} from 'node:child_process';
import {timingSafeEqual} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import sharp from 'sharp';
import {demo,startMarket,trend} from './market.mjs';
import {scene} from './scene.mjs';

const port=Number(process.env.PORT ?? 3000);
const host=process.env.HOST ?? '127.0.0.1';
const password=process.env.ADMIN_PASSWORD;
if (!password && !['127.0.0.1','::1'].includes(host)) throw Error('ADMIN_PASSWORD ist für eine öffentliche Bind-Adresse erforderlich');
const destinations={YouTube:{url:process.env.YOUTUBE_RTMP_URL,width:1280,height:720},TikTok:{url:process.env.TIKTOK_RTMP_URL,width:720,height:1280}};
for (const target of Object.values(destinations)) {
  if(target.url&&!['rtmp:','rtmps:'].includes(new URL(target.url).protocol)) throw Error('Sendeziele benötigen RTMP oder RTMPS');
}
const file=process.env.CONTROL_STATE_FILE ?? 'control-state.json';
let settings={running:false,heatmap:true,music:true,sounds:true};
try {settings={...settings,...JSON.parse(readFileSync(file,'utf8'))};} catch(error) {if(error.code!=='ENOENT') throw error;}
function save(next) {
  writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600});
  renameSync(file+'.tmp',file);
  settings=next;
}
let lastAlert, lastLiquidation=0, lastSound=0;
const events=[];
const alertQueue=[];
const seen=new Map();
function effect(kind,name,price,test=false) {
  const now=Date.now();
  if(kind==='liquidation'&&!test&&now-lastLiquidation<8000) return;
  if(kind==='liquidation'&&!test) lastLiquidation=now;
  const sound=now-lastSound>=1500;
  if(sound) lastSound=now;
  const alert={kind,name,price,test,at:now,sound};
  if(current()) {
    if(alertQueue.length>=20) return;
    alertQueue.push(alert);
  } else show(alert);
}
function show(alert) {
  lastAlert={...alert,at:Date.now()};
  events.unshift(lastAlert);
  events.length=Math.min(events.length,8);
}
const current=()=>lastAlert&&Date.now()-lastAlert.at<5000?lastAlert:null;
setInterval(()=>{if(!current()&&alertQueue.length) show(alertQueue.shift());},100);
const fps=20, sampleRate=48000;
function audio(frame) {
  const buffer=Buffer.alloc(sampleRate/fps*2);
  const event=current();
  const notes=[130.81,164.81,196,261.63,110,130.81,164.81,220,87.31,130.81,174.61,220,98,146.83,196,246.94];
  for(let i=0;i<buffer.length/2;i++) {
    const t=frame/fps+i/sampleRate, beat=Math.floor(t*2), groove=t*2-beat;
    const note=notes[beat%notes.length];
    const bed=settings.music?0.035*Math.sin(t*2*Math.PI*note)*Math.sin(Math.PI*groove)**2:0;
    const age=event?(Date.now()-event.at)/1000:1;
    const tone=settings.sounds&&event?.sound&&age<.65
      ? .13*(1-age/.65)*Math.sin(2*Math.PI*t*(event.kind==='liquidation'?165:660)):0;
    buffer.writeInt16LE(Math.round((bed+tone)*32767),i*2);
  }
  return buffer;
}
function start(target) {
  if(!target.url||target.child||!settings.running) return;
  target.status='Verbindet';
  const child=spawn('ffmpeg',['-hide_banner','-loglevel','error','-progress','pipe:1',
    '-probesize','32','-analyzeduration','0','-thread_queue_size','16','-f','image2pipe','-framerate',String(fps),'-vcodec','png','-i','pipe:0',
    '-probesize','32','-analyzeduration','0','-thread_queue_size','32','-f','s16le','-ar',String(sampleRate),'-ac','1','-i','pipe:3',
    '-c:v','libx264','-preset','veryfast','-tune','zerolatency','-pix_fmt','yuv420p','-g',String(fps*2),
    '-b:v','2500k','-maxrate','3000k','-bufsize','5000k','-c:a','aac','-b:a','96k',
    '-rw_timeout','15000000','-f','flv',target.url],{stdio:['pipe','pipe','ignore','pipe']});
  target.child=child;
  let frame=0, busy=false, progress=Date.now(), outputTime=0;
  child.stdout.on('data',data=>{
    const time=Number(/out_time_us=(\d+)/.exec(String(data))?.[1]);
    if(time>outputTime) {
      progress=Date.now();
      outputTime=time;
      if(settings.running) target.status='Sendet';
    }
  });
  child.on('error',()=>{});
  child.stdin.on('error',()=>{});
  child.stdio[3].on('error',()=>{});
  const timer=setInterval(async ()=>{
    if(Date.now()-progress>25000) {child.kill('SIGKILL');return;}
    if(busy||child.stdin.writableNeedDrain||child.stdio[3].writableNeedDrain||child.exitCode!==null) return;
    busy=true;
    try {
      const png=await sharp(Buffer.from(scene(target.width,target.height,current(),settings.heatmap))).png({compressionLevel:1}).toBuffer();
      if(child.stdin.writable&&child.stdio[3].writable) {
        child.stdin.write(png);
        child.stdio[3].write(audio(frame++));
      }
    } catch {child.kill('SIGKILL');}
    finally {busy=false;}
  },1000/fps);
  child.once('close',()=>{
    clearInterval(timer);
    clearTimeout(target.killTimer);
    target.child=null;
    target.status=settings.running?'Verbindung wird wiederholt':'Bereit';
    if(settings.running) target.retry=setTimeout(()=>start(target),5000);
  });
}
function apply() {
  for(const target of Object.values(destinations)) {
    clearTimeout(target.retry);
    if(settings.running) start(target);
    else if(target.child) {
      target.status='Stoppt';
      target.child.kill('SIGTERM');
      const child=target.child;
      target.killTimer=setTimeout(()=>child.kill('SIGKILL'),3000);
    }
  }
}
function equal(a,b) {
  const left=Buffer.from(a??''),right=Buffer.from(b??'');
  return left.length===right.length&&timingSafeEqual(left,right);
}
const dashboard=readFileSync(new URL('./index.html',import.meta.url));
function json(response,status,payload) {
  response.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  response.end(JSON.stringify(payload));
}
async function body(request) {
  let data='';
  for await (const chunk of request) {
    data+=chunk;
    if(data.length>4096) throw Error('Anfrage zu groß');
  }
  return JSON.parse(data||'{}');
}
const server=http.createServer(async (req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const path=req.url.split('?')[0];
  const hook=path==='/api/events';
  if(hook) {
    const secret=process.env.EVENT_TOKEN;
    if(!secret||!equal(req.headers.authorization,'Bearer '+secret)) return json(res,401,{error:'Event-Token erforderlich'});
  } else if(password&&!equal(req.headers.authorization,'Basic '+Buffer.from('admin:'+password).toString('base64'))) {
    res.setHeader('WWW-Authenticate','Basic realm="Live Chart", charset="UTF-8"');
    return json(res,401,{error:'Admin-Anmeldung erforderlich'});
  }
  try {
    if(req.method==='GET'&&(path==='/'||path==='/admin')) {
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      return res.end(dashboard);
    }
    if(req.method==='GET'&&path==='/scene.svg') {
      res.writeHead(200,{'Content-Type':'image/svg+xml'});
      return res.end(scene(1280,720,current(),settings.heatmap));
    }
    if(req.method==='GET'&&path==='/api/status') return json(res,200,{demo,settings,trend:trend(),events,destinations:Object.fromEntries(Object.entries(destinations).map(([name,target])=>[name,target.url?target.status??'Bereit':'RTMP fehlt']))});
    if(req.method==='POST'&&['/api/control','/api/test','/api/events'].includes(path)) {
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??'')) return json(res,415,{error:'JSON erforderlich'});
      const data=await body(req);
      if(path==='/api/control') {
        if(demo&&data.running===true&&process.env.ALLOW_DEMO_STREAM!=='1') return json(res,409,{error:'Zum Senden den Live-Datenmodus verwenden.'});
        if(data.running===true&&!Object.values(destinations).some(t=>t.url)) return json(res,409,{error:'Auf dem Server ist noch kein RTMP-Ziel eingerichtet.'});
        const next={...settings};
        for(const key of Object.keys(settings)) if(typeof data[key]==='boolean') next[key]=data[key];
        save(next);
        if('running' in data) apply();
      } else {
        const supported=hook?['follow','abo']:['follow','abo','liquidation'];
        if(!supported.includes(data.kind)) return json(res,400,{error:'Unbekannter Effekt'});
        if(hook) {
          if(typeof data.id!=='string'||!data.id||data.id.length>150||typeof data.name!=='string'||!data.name.trim()) return json(res,400,{error:'Event-ID und Name erforderlich'});
          for(const [id,time] of seen) if(Date.now()-time>600000) seen.delete(id);
          if(seen.has(data.id)) return json(res,200,{ok:true,duplicate:true});
          if(seen.size>=5000) return json(res,429,{error:'Zu viele Events'});
          seen.set(data.id,Date.now());
        }
        effect(data.kind,hook?data.name.trim().slice(0,35):'Vorschau',undefined,!hook);
      }
      return json(res,200,{ok:true});
    }
    json(res,404,{error:'Seite nicht gefunden'});
  } catch {json(res,400,{error:'Anfrage konnte nicht verarbeitet werden'});}
});
server.listen(port,host,()=>console.log('Live Chart Studio auf Port '+port));
startMarket(effect);
if (!demo||process.env.ALLOW_DEMO_STREAM==='1') apply();
else settings={...settings,running:false};
