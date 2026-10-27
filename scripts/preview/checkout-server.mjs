import {createServer} from 'node:http';
import {createServer as createTcpServer} from 'node:net';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createPreviewDevice} from './signed-device.mjs';
const require=createRequire(import.meta.url);
const RED=require('node-red'),express=require('express'),aedes=require('aedes');
const {createRuntime}=require('../../middleware/node-red/data/lib/bulk-orchestration.cjs');
const core=require('../../middleware/node-red/data/lib/checkout-core.cjs');
const templates=require('../../middleware/node-red/data/lib/dashboard-templates.cjs');
const toolbar=String.raw`<template><aside class="preview-controls"><span>DEMO TRÊN MÁY</span><button @click="run('basket')">Đặt giỏ 5 món</button><button @click="run('remove_one')">Lấy bớt 1 món</button><button @click="run('restore')">Khôi phục 5 món</button><button @click="run('empty')">Lấy hết hàng</button><button @click="run('unknown')">Giỏ có thẻ lạ</button><button @click="run('confirm')">Nhấn Confirm</button><button @click="run('disconnect')">Ngắt máy đọc</button><button @click="run('connect')">Kết nối lại</button><small>{{ notice }}</small></aside></template><script>export default {data(){return {notice:''}},methods:{run(action){this.send({payload:action});this.notice='Đã gửi thao tác mô phỏng'}}}</script><style>.preview-controls{font:11px Arial,sans-serif;display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 5.4%;background:#f5f4f0;border-bottom:1px solid #e2e1d9}.preview-controls>span{font-size:9px;letter-spacing:1px;font-weight:bold;margin-right:8px}.preview-controls button{font:10px Arial,sans-serif;border:1px solid #cfcec4;background:white;padding:8px 10px;cursor:pointer;min-height:34px}.preview-controls small{font-size:9px;color:#777}@media(max-width:700px){.preview-controls{padding:10px 20px;gap:6px}.preview-controls>span{width:100%}.preview-controls button{padding:8px;font-size:9px}}</style>`;
const listen=(server,port)=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve)});
export async function startPreview({port=1880,quiet=false,secretHex=randomBytes(32).toString('hex')}={}) {
 const root=fileURLToPath(new URL('../../',import.meta.url));
 const dir=mkdtempSync(join(tmpdir(),'n18-checkout-preview-'));
 const broker=aedes(),tcp=createTcpServer(broker.handle);await listen(tcp,0);
 const mqttPort=tcp.address().port;
 let device=null,server=null,stopped=false;
 async function stop(){
  if(stopped)return;stopped=true;
  if(device)await device.stop();
  await RED.stop();
  if(server){server.closeAllConnections();await new Promise(done=>server.close(done));}
  await new Promise(done=>broker.close(done));await new Promise(done=>tcp.close(done));
  if(!resolve(dir).startsWith(resolve(tmpdir())+'\\')&&!resolve(dir).startsWith(resolve(tmpdir())+'/'))throw new Error('Unsafe preview cleanup path');
  rmSync(dir,{recursive:true,force:true});
 }
 try {
  const flows=JSON.parse(readFileSync(join(root,'middleware/node-red/data/flows.json'),'utf8'));
  Object.assign(flows.find(n=>n.id==='cfg_hivemq'),{broker:'127.0.0.1',port:String(mqttPort),usetls:false,tls:'',clientid:'n18-preview-runtime-'+randomBytes(4).toString('hex')});
  flows.find(n=>n.id==='file_events').filename=join(dir,'events.jsonl');
  flows.find(n=>n.id==='fn_receipt').func="return [null,{deviceId:msg.payload.deviceId,event:'RECEIPT_SKIPPED',fields:{orderId:msg.payload.orderId,reason:'local_preview'}}];";
  flows.find(n=>n.id==='fn_announce').func="if(msg.status?.fill!=='green')return null;return {topic:'smartcheckout/sys/middleware/status',payload:JSON.stringify({online:true,instance:'local-preview'}),qos:1,retain:true};";
  flows.find(n=>n.id==='tpl_customer').format=templates.customerTemplate;
  flows.find(n=>n.id==='tpl_operations').format=templates.operationsTemplate;
  const group=flows.find(n=>n.id==='grp_customer'),tab=flows.find(n=>n.id==='tpl_customer').z;
  group.width=12;flows.find(n=>n.id==='tpl_customer').order=2;
  flows.push({id:'preview_controls',type:'ui-template',z:tab,group:'grp_customer',order:1,width:12,height:0,format:toolbar,storeOutMessages:false,passthru:false,resendOnRefresh:false,templateScope:'local',wires:[['preview_input']]});
  flows.push({id:'preview_input',type:'function',z:tab,name:'local signed device controls',func:"if(!['basket','unknown','remove_one','restore','empty','confirm','disconnect','connect'].includes(msg.payload))return null;global.get('previewDevice').execute(msg.payload).catch(e=>node.warn(e.message));return null;",outputs:1,wires:[[]]});
  writeFileSync(join(dir,'flows.json'),JSON.stringify(flows));writeFileSync(join(dir,'flows_cred.json'),'{}');
  const app=express();server=createServer(app);
  const runtime=createRuntime({deviceIds:['checkout01'],dataDir:join(root,'middleware/node-red/data'),auth:{secretHex,registry:{isDisabled:()=>false,touch(){}}}});
  RED.init(server,{userDir:dir,flowFile:'flows.json',httpNodeRoot:'/',httpAdminRoot:false,disableEditor:true,credentialSecret:false,
   nodesDir:join(root,'node_modules/@flowfuse/node-red-dashboard'),uiPort:port,
   contextStorage:{default:{module:'memory'},memory:{module:'memory'}},
   functionGlobalContext:{checkoutCore:core,bulkRuntime:runtime,previewDevice:{execute:action=>device?device.execute(action):Promise.resolve()}},
   functionExternalModules:false,logging:{console:{level:quiet?'error':'warn',metrics:false,audit:false}},
  });
  app.get('/',(_req,res)=>res.redirect('/dashboard/checkout'));
  app.get('/__preview/state',(_req,res)=>res.json(state()));
  app.post('/__preview/action',express.json(),async(req,res)=>{
   const origin=req.get('origin');
   try{if(origin&&new URL(origin).host!==req.get('host'))return res.sendStatus(403);}catch{return res.sendStatus(403);}
   if(!device||!['basket','unknown','remove_one','restore','empty','confirm','disconnect','connect'].includes(req.body?.action))return res.sendStatus(400);
   try{await device.execute(req.body.action);res.json({ok:true});}catch(e){res.status(409).json({error:e.message});}
  });
  app.use(RED.httpNode);await listen(server,port);await RED.start();
  device=await createPreviewDevice('mqtt://127.0.0.1:'+mqttPort,secretHex);
  const started=Date.now();while(!state().device?.acknowledged){if(Date.now()-started>15000)throw new Error('Preview did not acknowledge signed device');await new Promise(r=>setTimeout(r,50));}
  function state(){const node=RED.nodes.getNode('fn_bulk_dispatch');const g=node?.context().global;return {device:g?.get('deviceStates')?.checkout01||null,orders:g?.get('orders')||[]};}
  return {url:'http://127.0.0.1:'+server.address().port,mqttUrl:'mqtt://127.0.0.1:'+mqttPort,device,state,stop,root:dir};
 }catch(error){await stop();throw error;}
}
