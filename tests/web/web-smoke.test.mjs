// Builds the analytics web app and serves it against a throwaway, seeded
// TimescaleDB. The data exists only in this test database.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import pg from 'pg';
import {chromium} from 'playwright';
import {startTestDb,dbScript} from '../helpers/test-db.mjs';
const webRequire=createRequire(new URL('../../web/package.json',import.meta.url));
const bcrypt=webRequire('bcryptjs');
const docker=args=>execFileSync('docker',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const BASE='http://127.0.0.1:3018';

async function seed(url){
 const client=new pg.Client({connectionString:url});
 await client.connect();
 try{
  const orders=[{id:'ORD-TEST-0001',session:'INV-89ABCDEF-00000001',total:1995000,items:[['AIRISM-TEE','Áo thun AIRism',2,249000],['LINEN-SHIRT','Áo sơ mi Linen',1,599000],['CHINO-PANTS','Quần Chino',1,799000],['COTTON-SOCKS','Tất Cotton',1,99000]]},
   {id:'ORD-TEST-0002',session:'INV-89ABCDEF-00000003',total:249000,items:[['AIRISM-TEE','Áo thun AIRism',1,249000]]}];
  for(const o of orders){
   const uid=randomUUID(),qty=o.items.reduce((s,i)=>s+i[2],0);
   await client.query("INSERT INTO tag_reads (time, device_ts, device_id, session_id, cycle, epc, known) VALUES (now() - interval '20 seconds', now(), 'checkout01', $1, 1, 'E2000017221101441890A001', true)",[o.session]);
   await client.query("INSERT INTO orders (order_uid, order_id, device_id, session_id, mode, total_qty, total_vnd, created_at) VALUES ($1, $2, 'checkout01', $3, 'BULK', $4, $5, now())",[uid,o.id,o.session,qty,o.total]);
   for(const [sku,name,q,price] of o.items) await client.query('INSERT INTO order_items (order_uid, sku, name, qty, unit_price_vnd) VALUES ($1, $2, $3, $4, $5)',[uid,sku,name,q,price]);
  }
  for(const ago of [60,40,20]) await client.query("INSERT INTO device_heartbeat (time, device_id, boot_id, connection_id, rssi, uptime_s, fw) VALUES (now() - make_interval(secs => $1), 'checkout01', '89ABCDEF', '13579BDF', -55, $2, 'bulk-v1')",[ago,600-ago]);
  await client.query("INSERT INTO device_events (time, event_id, device_id, event, detail) VALUES (now(), $1, 'checkout01', 'AUTH_PASS', '{}'), (now(), $2, 'checkout01', 'AUTH_FAIL', '{\"reason\":\"bad-mac\"}')",[randomUUID(),randomUUID()]);
 }finally{await client.end();}
}

test('web app redirects to login, then shows Neon analysis data',{timeout:900000},async()=>{
 assert.equal(execFileSync('sh',['-c','lsof -ti tcp:3018 || true'],{encoding:'utf8'}).trim(),'','port 3018 must be free (scripts/web.sh stop)');
 const network=`n18-webtest-${process.pid}-${randomBytes(3).toString('hex')}`,name=`${network}-db`;
 let createdNetwork=false,server=null,browser=null;
 try{
  docker(['network','create',network]);createdNetwork=true;
  const db=await startTestDb({name,network,publish:true});
  for(const command of ['migrate','seed'])dbScript(command,{network,url:db.networkUrl});
  await seed(db.hostUrl);
  execFileSync('npm',['--prefix','web','run','build'],{stdio:'pipe'});
  const password=randomBytes(12).toString('hex');
  server=spawn('web/node_modules/.bin/next',['start','-H','127.0.0.1','-p','3018','web'],{stdio:'ignore',env:{...process.env,NEON_DATABASE_URL:db.hostUrl,DASHBOARD_USER:'test',DASHBOARD_HASH:bcrypt.hashSync(password,4),WEB_SESSION_SECRET:randomBytes(32).toString('hex')}});
  const deadline=Date.now()+60000;
  while(Date.now()<deadline){try{if((await fetch(`${BASE}/login`)).status===200)break;}catch{}await sleep(300);}
  const anonymous=await fetch(`${BASE}/`,{redirect:'manual'});
  assert.ok([302,307].includes(anonymous.status));
  assert.equal(new URL(anonymous.headers.get('location'),BASE).pathname,'/login');
  browser=await chromium.launch();
  const page=await browser.newPage();
  await page.goto(`${BASE}/login`);
  await page.fill('input[name=user]','test');
  await page.fill('input[name=password]',password);
  await page.click('button[type=submit]');
  await page.waitForURL(`${BASE}/`);
  const overview=await page.textContent('body');
  assert.match(overview,/Tổng quan/);
  assert.match(overview,/2\.244\.000 đ từ 2 đơn/);
  await page.goto(`${BASE}/devices`);
  assert.match(await page.textContent('body'),/AUTH_FAIL/);
  await page.goto(`${BASE}/orders`);
  assert.match(await page.textContent('body'),/ORD-TEST-0001/);
 }finally{
  if(browser)await browser.close();
  if(server){server.kill('SIGTERM');await new Promise(r=>server.once('exit',r));}
  try{docker(['rm','-f',name]);}catch{}
  if(createdNetwork)try{docker(['network','rm',network]);}catch{}
 }
});
