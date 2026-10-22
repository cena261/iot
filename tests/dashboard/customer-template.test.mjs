import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {customerTemplate}=require('../../middleware/node-red/data/lib/dashboard-templates.cjs');
// The real Vue compiler/runtime executes the production template. Network and
// browser messaging are replaced only at the Node-RED boundary.
test('customer kiosk walks review, method, pending and receipt without sending checkout directly',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  const vue=await readFile(require.resolve('vue/dist/vue.global.prod.js'),'utf8');
  const markup=customerTemplate.slice(customerTemplate.indexOf('<template>')+10,customerTemplate.indexOf('<script>')).replace(/<\/template>\s*$/,'');
  const script=customerTemplate.match(/<script>([\s\S]*?)<\/script>/)[1].replace('export default','return');
  const styles=[...customerTemplate.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(x=>x[1]).join('\n');
  await page.setContent('<div id="app"></div>');
  await page.addScriptTag({content:vue});
  await page.evaluate(({markup,script,styles})=>{
   const style=document.createElement('style');style.textContent=styles;document.head.append(style);
   window.sent=[];
   const component=new Function(script)();component.template=new DOMParser().parseFromString('<template>'+markup+'</template>','text/html').querySelector('template').innerHTML;
   const data=component.data;
   component.data=()=>({...data?.(),msg:{payload:{customer:{state:'READY_TO_PAY',canCheckout:true,total:1995000,totalQty:5,items:[{sku:'AIRISM-TEE',name:'Áo thun AIRism',qty:2,price:249000,subtotal:498000}]},tokens:{payment_open:'open-token'}}}});
   component.methods.send=message=>window.sent.push(message);
   window.vm=Vue.createApp(component).mount('#app');
  },{markup,script,styles});
  await page.getByRole('button',{name:/Tiếp tục thanh toán/}).click();
  assert.equal((await page.evaluate(()=>window.sent))[0].payload.action,'payment_open');
  await page.evaluate(()=>{window.vm.msg={payload:{customer:{state:'READY_TO_PAY',canCheckout:true,total:1995000,totalQty:5,items:[],payment:{phase:'METHOD'}},tokens:{payment_qr:'qr-token',payment_card:'card-token',payment_cancel:'cancel-token'}}};});
  await page.getByRole('button',{name:/QR mô phỏng/}).click();
  assert.equal((await page.evaluate(()=>window.sent))[1].payload.action,'payment_qr');
  await page.evaluate(()=>{window.vm.msg.payload.customer.payment={phase:'PENDING',method:'qr'};window.vm.msg.payload.tokens={};});
  await page.getByText('Đang xử lý thanh toán',{exact:true}).waitFor();
  assert.equal((await page.evaluate(()=>window.sent)).length,2);
  await page.evaluate(()=>{window.vm.msg={payload:{customer:{state:'SUCCESS',receipt:{orderId:'ORD-DEMO-0001',total:1995000,totalQty:5,items:[{name:'Áo thun AIRism',qty:2,subtotal:498000}],payment:{method:'qr'},ts:'2026-10-22T10:00:00Z'}},tokens:{payment_finish:'finish-token'}}};});
  await page.getByTestId('customer-order-id').waitFor();
  assert.match(await page.getByTestId('customer-order-id').innerText(),/ORD-DEMO-0001/);
  for(const size of [{width:1366,height:768},{width:1024,height:768},{width:390,height:844}]){
   await page.setViewportSize(size);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
 }finally{await browser.close();}
});
