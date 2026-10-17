// Real Node-RED + Mosquitto in a dedicated Docker network, temp context and
// loopback-only ports. No production .env, broker or Telegram is used.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,cpSync,writeFileSync,readFileSync,chmodSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {startTestDb,dbScript,dbExec} from './test-db.mjs';
import mqtt from 'mqtt';
const docker=(args,options={})=>execFileSync('docker',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],...options}).trim();
export async function startStack() {
 const suffix=`${process.pid}-${randomBytes(3).toString('hex')}`,network=`n18-test-${suffix}`,broker=`${network}-mqtt`,app=`${network}-app`,dbName=`${network}-db`;
 const root=mkdtempSync(join(tmpdir(),'n18-isolated-')),data=join(root,'data');mkdirSync(data);chmodSync(root,0o755);chmodSync(data,0o777);
 const password=randomBytes(20).toString('hex'),user='test-dashboard',deviceSecret=randomBytes(32).toString('hex');
 let createdNetwork=false;
 const stop=async()=>{for(const name of [app,broker,dbName])try{docker(['rm','-f',name])}catch{}if(createdNetwork)try{docker(['network','rm',network])}catch{}rmSync(root,{recursive:true,force:true});};
 try {
  for(const file of ['settings.js','products.json','catalog.json','tag-registry.json','lib'])cpSync(resolve('middleware/node-red/data',file),join(data,file),{recursive:true});
  const flows=JSON.parse(readFileSync('middleware/node-red/data/flows.json','utf8'));
  Object.assign(flows.find(n=>n.id==='cfg_hivemq'),{broker,port:'1883',usetls:false,tls:'',clientid:`test-${suffix}`});
  flows.find(n=>n.id==='file_events').filename='/data/logs/events.jsonl';
  writeFileSync(join(data,'flows.json'),JSON.stringify(flows));writeFileSync(join(data,'flows_cred.json'),'{}');
  writeFileSync(join(root,'mosquitto.conf'),'listener 1883\nallow_anonymous true\npersistence false\n');
  const hash=docker(['run','--rm','--network','none','--entrypoint','node','-e','TEST_PASSWORD','n18-node-red:local','-p','require("bcryptjs").hashSync(process.env.TEST_PASSWORD,4)'],{env:{...process.env,TEST_PASSWORD:password}});
  docker(['network','create',network]);createdNetwork=true;
  const db=await startTestDb({name:dbName,network});
  for(const command of ['migrate','seed'])dbScript(command,{network,url:db.networkUrl});
  docker(['run','-d','--name',broker,'--network',network,'-p','127.0.0.1::1883','-v',`${join(root,'mosquitto.conf')}:/mosquitto/config/mosquitto.conf:ro`,'eclipse-mosquitto:2.0.22']);
  const variables={NODE_RED_ADMIN_USER:'test-admin',NODE_RED_ADMIN_HASH:hash,DASHBOARD_USER:user,DASHBOARD_HASH:hash,DEVICE_ID:'checkout01',NODE_RED_INSTANCE:`test-${suffix}`,NODE_RED_CLIENT_ID:`test-${suffix}`,HIVEMQ_HOST:broker,HIVEMQ_NODERED_USER:'',HIVEMQ_NODERED_PASS:'',CART_IDLE_TIMEOUT_S:'30',TELEGRAM_BOT_TOKEN:'',TELEGRAM_CHAT_ID:'',CHECKOUT_SUCCESS_HOLD_MS:'2000',TZ:'Asia/Ho_Chi_Minh',NEON_DATABASE_URL:db.networkUrl,DB_WRITER_MAX_BACKOFF_MS:'3000',DEVICE_AUTH_SECRET:deviceSecret,DEVICE_REGISTRY_REFRESH_MS:'1000'};
  docker(['run','-d','--name',app,'--network',network,'-p','127.0.0.1::1880','-v',`${data}:/data`,...Object.keys(variables).flatMap(key=>['-e',key]),'n18-node-red:local'],{env:{...process.env,...variables}});
  const port=name=>docker(['inspect','--format',`{{(index (index .NetworkSettings.Ports "${name==='app'?'1880':'1883'}/tcp") 0).HostPort}}`,name==='app'?app:broker]);
  const base=`http://127.0.0.1:${port('app')}`,mqttUrl=`mqtt://127.0.0.1:${port('broker')}`;
  // Ready means HTTP auth is up AND the runtime has bootstrapped on the broker
  // (it publishes the retained mode topic). Slow hosts need more than 30 s.
  const deadline=Date.now()+(Number(process.env.TEST_STACK_READY_MS)||90000);
  let last='no response',httpReady=false;
  while(!httpReady&&Date.now()<deadline){try{const status=(await fetch(base+'/dashboard/checkout')).status;httpReady=status===401;last=`http ${status}`;}catch(error){last=error.cause?.code||error.message;}if(!httpReady)await new Promise(r=>setTimeout(r,200));}
  const mqttReady=httpReady&&await new Promise(resolve=>{
   const client=mqtt.connect(mqttUrl,{clientId:`ready-${suffix}`,reconnectPeriod:500,connectTimeout:5000});
   const done=ok=>{clearTimeout(timer);client.end(true);resolve(ok);};
   const timer=setTimeout(()=>{last='no retained mode on broker';done(false);},Math.max(0,deadline-Date.now()));
   client.on('connect',()=>client.subscribe('smartcheckout/+/mode'));
   client.on('message',()=>done(true));
  });
  if(!mqttReady)throw new Error(`Isolated Node-RED did not become ready (${last})\n${docker(['logs','--tail','20',app])}`);
  return {base,mqttUrl,user,password,data,stop,logs:()=>docker(['logs',app]),env:{TEST_BASE_URL:base,TEST_MQTT_URL:mqttUrl,TEST_EVENTS_LOG:join(data,'logs/events.jsonl'),DASHBOARD_USER:user,DASHBOARD_PASS:password,TEST_STACK_ISOLATED:'1',TEST_DB_CONTAINER:dbName,TEST_APP_CONTAINER:app,TEST_DEVICE_AUTH_SECRET:deviceSecret}};
 } catch(error){try{console.error(docker(['logs',app]));}catch{}await stop();throw error;}
}
// Queries the stack's TimescaleDB through docker exec, so no host port is needed.
export const dbQuery=sql=>dbExec(process.env.TEST_DB_CONTAINER,sql);
