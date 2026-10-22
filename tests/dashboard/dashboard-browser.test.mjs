import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {liveDevice} from '../helpers/live-device.mjs';
import {EPCS,UNKNOWN} from '../helpers/bulk-fixtures.mjs';
async function until(predicate){for(let i=0;i<100;i++){if(await predicate())return;await new Promise(r=>setTimeout(r,100));}throw new Error('UI condition timed out');}
test('browser: customer checkout, unknown recovery, operations mode confirmation and mobile layout',async()=>{
 const browser=await chromium.launch({headless:true}),context=await browser.newContext({httpCredentials:{username:process.env.DASHBOARD_USER,password:process.env.DASHBOARD_PASS}});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));const d=await liveDevice();
 try{
 await page.goto(process.env.TEST_BASE_URL+'/dashboard/checkout');const pay=page.getByTestId('customer-checkout');await page.getByRole('heading',{name:'Đặt giỏ hàng. Thanh toán thật gọn.'}).waitFor();assert.equal(await pay.count(),0);
 await d.basket();await until(()=>pay.isEnabled());assert.match(await page.getByTestId('customer-total').innerText(),/1\.995\.000/);assert.ok(!(await page.locator('.n18-checkout').innerText()).includes(EPCS[0]));
 const done=d.client.waitFor(`${d.base}/checkout`,p=>p.status==='SUCCESS');await pay.click();await page.getByTestId('payment-qr').click();await page.getByTestId('payment-start').click();const order=await done;await until(async()=>(await page.getByTestId('customer-order-id').innerText())===order.orderId);
 await page.getByRole('button',{name:/^Hoàn tất/}).click();await page.getByRole('heading',{name:'Đặt giỏ hàng. Thanh toán thật gọn.'}).waitFor();
 await d.basket([EPCS[0],UNKNOWN]);await until(async()=>(await page.locator('.n18-checkout').innerText()).includes('Có sản phẩm chưa nhận diện được'));assert.equal(await pay.count(),0);
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.goto(process.env.TEST_BASE_URL+'/dashboard/operations');await page.getByTestId('operations-mode').waitFor();await until(async()=>(await page.getByTestId('operations-mode').innerText())==='BULK');
 await page.getByRole('button',{name:'Chuyển LEGACY',exact:true}).click();assert.equal(await page.getByTestId('operations-mode').innerText(),'BULK');
 const mode=d.client.waitFor(`${d.base}/mode`,p=>p.mode==='LEGACY');await page.getByRole('button',{name:'Xác nhận đổi chế độ',exact:true}).click();d.mode=await mode;await d.ack();await until(async()=>(await page.getByTestId('operations-mode').innerText())==='LEGACY');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
 await page.getByRole('button',{name:'Chuyển BULK',exact:true}).click();const back=d.client.waitFor(`${d.base}/mode`,p=>p.mode==='BULK');await page.getByRole('button',{name:'Xác nhận đổi chế độ',exact:true}).click();d.mode=await back;await d.ack();
 }finally{await d.end();await browser.close();}
});
