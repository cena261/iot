// Real Node-RED + Mosquitto in a dedicated Docker network, temp context and
// loopback-only ports. No production .env, broker or Telegram is used.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,cpSync,writeFileSync,readFileSync,chmodSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
const docker=(args,options={})=>execFileSync('docker',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],...options}).trim();
export async function startStack() {
 const suffix=`${process.pid}-${randomBytes(3).toString('hex')}`,network=`n18-test-${suffix}`,broker=`${network}-mqtt`,app=`${network}-app`;
 const root=mkdtempSync(join(tmpdir(),'n18-isolated-')),data=join(root,'data');mkdirSync(data);chmodSync(root,0o755);chmodSync(data,0o777);
 const password=randomBytes(20).toString('hex'),user='test-dashboard';
 let createdNetwork=false;
 const stop=async()=>{for(const name of [app,broker])try{docker(['rm','-f',name])}catch{}if(createdNetwork)try{docker(['network','rm',network])}catch{}rmSync(root,{recursive:true,force:true});};
 try {
  for(const file of ['settings.js','products.json','catalog.json','tag-registry.json','lib'])cpSync(resolve('middleware/node-red/data',file),join(data,file),{recursive:true});
  const flows=JSON.parse(readFileSync('middleware/node-red/data/flows.json','utf8'));
  Object.assign(flows.find(n=>n.id==='cfg_hivemq'),{broker,port:'1883',usetls:false,tls:'',clientid:`test-${suffix}`});
  flows.find(n=>n.id==='file_events').filename='/data/logs/events.jsonl';
  writeFileSync(join(data,'flows.json'),JSON.stringify(flows));writeFileSync(join(data,'flows_cred.json'),'{}');
  writeFileSync(join(root,'mosquitto.conf'),'listener 1883\nallow_anonymous true\npersistence false\n');
  const hash=docker(['run','--rm','--network','none','--entrypoint','node','-e','TEST_PASSWORD','n18-node-red:local','-p','require("bcryptjs").hashSync(process.env.TEST_PASSWORD,4)'],{env:{...process.env,TEST_PASSWORD:password}});
  docker(['network','create',network]);createdNetwork=true;
  docker(['run','-d','--name',broker,'--network',network,'-p','127.0.0.1::1883','-v',`${join(root,'mosquitto.conf')}:/mosquitto/config/mosquitto.conf:ro`,'eclipse-mosquitto:2.0.22']);
  const variables={NODE_RED_ADMIN_USER:'test-admin',NODE_RED_ADMIN_HASH:hash,DASHBOARD_USER:user,DASHBOARD_HASH:hash,DEVICE_ID:'checkout01',NODE_RED_INSTANCE:`test-${suffix}`,NODE_RED_CLIENT_ID:`test-${suffix}`,HIVEMQ_HOST:broker,HIVEMQ_NODERED_USER:'',HIVEMQ_NODERED_PASS:'',CART_IDLE_TIMEOUT_S:'30',TELEGRAM_BOT_TOKEN:'',TELEGRAM_CHAT_ID:'',CHECKOUT_SUCCESS_HOLD_MS:'2000',TZ:'Asia/Ho_Chi_Minh'};
  docker(['run','-d','--name',app,'--network',network,'-p','127.0.0.1::1880','-v',`${data}:/data`,...Object.keys(variables).flatMap(key=>['-e',key]),'n18-node-red:local'],{env:{...process.env,...variables}});
  const port=name=>docker(['inspect','--format',`{{(index (index .NetworkSettings.Ports "${name==='app'?'1880':'1883'}/tcp") 0).HostPort}}`,name==='app'?app:broker]);
  const base=`http://127.0.0.1:${port('app')}`,mqttUrl=`mqtt://127.0.0.1:${port('broker')}`;
  const deadline=Date.now()+30000;
  while(Date.now()<deadline){try{if((await fetch(base+'/dashboard/checkout')).status===401)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  if((await fetch(base+'/dashboard/checkout')).status!==401)throw new Error('Isolated Node-RED did not become ready');
  return {base,mqttUrl,user,password,data,stop,logs:()=>docker(['logs',app]),env:{TEST_BASE_URL:base,TEST_MQTT_URL:mqttUrl,TEST_EVENTS_LOG:join(data,'logs/events.jsonl'),DASHBOARD_USER:user,DASHBOARD_PASS:password,TEST_STACK_ISOLATED:'1'}};
 } catch(error){try{console.error(docker(['logs',app]));}catch{}await stop();throw error;}
}
