// Durable Vercel adapter. The local receiver and Vercel use the same simulator,
// reference vectors, normalization, nearest-neighbor search and vote rules.
import { createHash, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import config from "../../exhibit/receivers.json" with { type: "json" };
import { buildModel, classify, simulate, simulationConfig } from "../../exhibit/model.mjs";

const sim = simulationConfig(config);
const models = buildModel(config);
for (const [id, r] of Object.entries(sim)) {
  if (r.space === "kiosk") models[id] = models[r.neighbors[0]];
}
const prefix = "bapgil:exhibit:v1:" + (process.env.VERCEL_ENV || "local");
const sessionKey = prefix + ":sessions";
const sourceKey = prefix + ":visitorSource";
const countKeys = ["panelViews", "adminLogins"].map(name => prefix + ":" + name);
const minute = 60000;
const publicUrl = "https://adventure-design05.vercel.app/category/1";
const receivers = s => s.mode === "device" ? config : sim;
const fail = (code,msg) => {throw Object.assign(new Error(msg),{code});};
function check(req,key) {
  const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  const hash=v=>createHash("sha256").update(v).digest();
  if(!key || !token || !timingSafeEqual(hash(token),hash(key)))fail(401,"인증 필요");
}
async function redis(command) {
  const url=process.env.UPSTASH_REDIS_REST_URL || process.env.UPSTASH_REDIS_REST_KV_REST_API_URL;
  const token=process.env.UPSTASH_REDIS_REST_TOKEN || process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN;
  if(!url || !token)fail(503,"전시 저장소 설정 필요");
  const response=await fetch(url,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(command),signal:AbortSignal.timeout(7000)});
  if(!response.ok)fail(503,"전시 저장소 연결 지연");
  const {result,error}=await response.json();
  if(error)fail(503,"전시 저장소 요청 실패");
  return result;
}
function initial(now) {
  return {mode:"simulation",running:false,interval:60,k:5,anchor:Math.floor(now/minute)*minute-minute,
    next:null,step:0,bias:{},offline:{},received:0,classified:0,lastReceived:null,logs:[],latest:{},raw:{},history:{},pending:{}};
}
function log(s,msg,at){s.logs.unshift({msg,at});s.logs.length=Math.min(25,s.logs.length);}
function ingest(s,rows,at){
  const zones=receivers(s);
  const times=new Set();
  for(const row of rows){
    const {receiverId:id,windowStart:t,R,M,H,durationSec}=row;
    if(!Object.hasOwn(zones,id)||durationSec!==60||!Number.isSafeInteger(t)||t%minute!==0||
      ![R,M,H].every(Number.isFinite)||R<=0||R>10000||M< -127||M>20||H<0||H>1)fail(422,"측정값 오류");
    if(s.mode==="device" && (t+minute>at+2000||t+minute<at-5*minute))fail(422,"측정 구간 오류");
    const raw={receiverId:id,windowStart:t,durationSec,R,M,H};
    const batch=s.pending[t]??={};
    if(batch[id]){
      if(JSON.stringify(batch[id].raw)!==JSON.stringify(raw))fail(409,"중복 구간 충돌");
      continue;
    }
    batch[id]={raw,done:false};
    if(!s.raw[id]||s.raw[id].raw.windowStart<=t)s.raw[id]={raw,at};
    s.received++;s.lastReceived=at;times.add(t);
  }
  for(const t of times){
    const batch=s.pending[t];
    for(const [id,entry] of Object.entries(batch)){
      const peers=zones[id].neighbors;
      if(entry.done||!peers.every(n=>batch[n]))continue;
      const neighborH=peers.map(n=>({id:n,H:batch[n].raw.H}));
      const meanH=neighborH.reduce((sum,n)=>sum+n.H,0)/peers.length;
      const {R,M,H}=entry.raw;
      const r={...classify(models[id],[R,M,H,H-meanH],s.k),neighborH,meanH,t,at};
      r.nearest.forEach(n=>n.xy=models[id].project(n.z));
      if(!s.latest[id]||s.latest[id].t<=t)s.latest[id]=r;
      const h=s.history[id]??=[];
      h.push({t,vector:r.vector});h.sort((a,b)=>a.t-b.t);if(h.length>240)h.shift();
      entry.done=true;s.classified++;
    }
    log(s,"구간 "+new Date(t).toISOString()+" · 수신 "+Object.keys(batch).length+"/"+Object.keys(zones).length,at);
  }
  for(const t of Object.keys(s.pending))if(s.mode==="simulation" || Number(t)<at-6*minute)delete s.pending[t];
}
function tick(s,at){
  if(s.mode!=="simulation")fail(409,"실측 모드");
  ingest(s,simulate(sim,s.step,72031,s.bias,s.offline,s.anchor+s.step*minute),at);
  s.step++;s.next=s.running?at+s.interval*1000:null;
}
function control(s,{action,value,id},now){
  if(action==="tick")tick(s,now);
  else if(action==="reset" || action==="mode"){
    const mode=action==="reset"?s.mode:value;
    if(!["simulation","device"].includes(mode))fail(422,"모드 오류");
    return {...initial(now),mode,k:s.k,interval:s.interval};
  }else if(action==="k"&&Number.isInteger(value)&&value>=1&&value<=31)s.k=value;
  else if(action==="interval"&&Number.isInteger(value)&&value>=1&&value<=300){s.interval=value;s.next=s.running?now+1000*value:null;}
  else if(s.mode==="simulation"&&["start","stop"].includes(action)){s.running=action==="start";s.next=s.running?now:null;}
  else if(s.mode==="simulation"&&Object.hasOwn(sim,id)&&action==="bias"&&Number.isFinite(value)&&Math.abs(value)<=1)s.bias[id]=value;
  else if(s.mode==="simulation"&&Object.hasOwn(sim,id)&&action==="offline"&&typeof value==="boolean")s.offline[id]=value;
  else fail(422,"제어값 오류");
  log(s,"관리자 · "+action,now);return s;
}
function snapshot(s,now,admin){
  const zones=Object.entries(receivers(s)).map(([id,{hall,space}])=>{
    const r=s.latest[id],last=s.raw[id];
    return {id,hall,space,connected:!!last && now-last.at<=Math.max(90,s.interval*1.5)*1000&&!s.offline[id],
      delayed:!r||!!s.offline[id]||last?.raw.windowStart>r.t||(s.mode==="device"?now-r.t-minute>90000:now-r.at>Math.max(10,s.interval*1.5)*1000 || r.t<s.anchor+(s.step-1)*minute),
      latest:r?{t:r.t,at:r.at,label:r.label,votes:r.votes}:null,...(admin&&{result:r,raw:last?.raw,history:s.history[id]||[],plot:models[id].plot,mean:models[id].mean,sd:models[id].sd})};
  });
  return {mode:s.mode,running:s.running,interval:s.interval,serverTime:now,zones,...(admin&&{
    k:s.k,step:s.step,next:s.mode==="device"?(Math.floor(now/minute)+1)*minute:s.next,referenceSize:6000,publicUrl,offline:s.offline,bias:s.bias,
    received:s.received,classified:s.classified,lastReceived:s.lastReceived,logs:s.logs})};
}
const commit=`if (redis.call('get',KEYS[1]) or '0')~=ARGV[1] then return 0 end
redis.call('incr',KEYS[1]);redis.call('set',KEYS[2],ARGV[2]);redis.call('set',KEYS[3],ARGV[3]);return 1`;
const heartbeat=`redis.call('zremrangebyscore',KEYS[1],'-inf',ARGV[1]-95000)
if ARGV[2]~='' then redis.call('zadd',KEYS[1],ARGV[1],ARGV[2]) end
redis.call('expire',KEYS[1],120);return redis.call('zcard',KEYS[1])`;
export default async function handler(req,res){
  res.setHeader("cache-control","private, no-store");
  try{
    const action=new URL(req.url,"https://localhost").pathname.split("/").pop();
    const panel = ["panel", "panel-login", "panel-qr"].includes(action);
    const admin = ["admin", "admin-simulation", "simulation-control", "admin-login", "control", "qr"].includes(action);
    if(!panel && !admin && !["status","measurements"].includes(action)) fail(404,"경로 없음");
    const post = ["control","simulation-control","admin-login","panel-login","measurements"].includes(action);
    if(req.method !== (post ? "POST" : "GET")) fail(405,"메서드 오류");
    if(action !== "status") check(req,panel ? process.env.EXHIBIT_PANEL_KEY : admin ? process.env.EXHIBIT_ADMIN_KEY : process.env.EXHIBIT_SENSOR_KEY);
    if(action.endsWith("-login")){
      await redis(["INCR",countKeys[panel ? 0 : 1]]);
      return res.json({ok:true});
    }
    if(action === "qr" || action === "panel-qr"){
      res.setHeader("content-type","image/svg+xml");
      return res.end(await QRCode.toString(publicUrl,{type:"svg",margin:4}));
    }
    let data=req.body;
    if(post){
      if(typeof data==="string"){try{data=JSON.parse(data);}catch{fail(400,"JSON 오류");}}
      if(!data||typeof data!=="object"||Array.isArray(data))fail(400,"JSON 객체 필요");
    }
    // Import the previous single stream once, preserving its source and counters.
    let source = await redis(["GET",sourceKey]);
    if(!source){
      const saved = await redis(["GET",prefix+":state"]);
      const previous = saved && JSON.parse(saved).mode === "device" ? "device" : "simulation";
      const migrate = `local current=redis.call('get',KEYS[1])
if current then return current end
for i=2,4 do local value=redis.call('get',KEYS[i]); if value then redis.call('set',KEYS[i+3],value) end end
redis.call('set',KEYS[1],ARGV[1]);return ARGV[1]`;
      const names = ["version","state","public"];
      source = await redis(["EVAL",migrate,7,sourceKey,...names.map(n=>prefix+":"+n),...names.map(n=>prefix+":"+previous+":"+n),previous]);
    }
    if(action === "control" && data.action === "source"){
      if(!["device","simulation"].includes(data.value)) fail(422,"표시 대상 오류");
      await redis(["SET",sourceKey,data.value]);
      return res.json({ok:true});
    }
    if(action === "control" && data.action !== "k") fail(403,"실측 설정만 변경할 수 있습니다");
    if(action === "simulation-control" && !["k","interval","tick","reset","start","stop","bias","offline"].includes(data.action)) fail(403,"시연 설정만 변경할 수 있습니다");
    const mode = action === "status" ? source : (panel || action === "admin-simulation" || action === "simulation-control") ? "simulation" : "device";
    const keys = ["version","state","public"].map(name => prefix + ":" + mode + ":" + name);
    const now=Date.now();
    const session=req.headers["x-exhibit-session"];
    let sessions=0;
    if(admin || panel || (action==="status"&&typeof session==="string"&&/^[\w-]{12,64}$/.test(session)))
      sessions=await redis(["EVAL",heartbeat,1,sessionKey,now,action==="status"?session:""]);
    if(action==="status"){
      const cached=JSON.parse(await redis(["GET",keys[2]]));
      if(cached&&(!cached.next||cached.next>now)&&now-cached.saved<5000)return res.json({...cached.view,serverTime:now});
    }
    for(let attempt=0;attempt<6;attempt++){
      const [version,raw]=await redis(["MGET",keys[0],keys[1]]);
      let s=raw?JSON.parse(raw):{...initial(now),mode},changed=!raw;
      // Request-driven catch-up while a viewer or monitor is present. After a
      // long idle period resume the scenario instead of flooding the datastore.
      for(let i=0;s.running&&s.next<=now&&i<8;i++){
        const at=s.next<now-8*s.interval*1000?now:s.next;tick(s,at);changed=true;
      }
      if(action==="control" || action==="simulation-control"){s=control(s,data,now);changed=true;}
      if(action==="measurements"){if(s.mode!=="device")fail(409,"실측 모드에서 수신 가능");ingest(s,[data],now);changed=true;}
      const view=snapshot(s,now,false);
      if(changed && !await redis(["EVAL",commit,3,...keys.slice(0,3),version||"0",JSON.stringify(s),JSON.stringify({saved:now,next:s.next,view})]))continue;
      if(action==="status")return res.json(view);
      if(action==="panel")return res.json({...view,publicUrl,zones:snapshot(s,now,true).zones});
      if(action==="admin" || action==="admin-simulation"){
        const counts = admin ? await redis(["MGET",...countKeys]) : [];
        return res.json({...snapshot(s,now,true),sessions,source,...(admin && {panelViews:Number(counts[0]),adminLogins:Number(counts[1])})});
      }
      return res.json({ok:true,accepted:true});
    }
    fail(503,"동시 갱신 중 · 다시 시도하세요");
  }catch(e){res.status(e.code>=400&&e.code<=599?e.code:500).json({error:e.code>=400&&e.code<=599?e.message:"전시 요청 처리 오류"});}
}
