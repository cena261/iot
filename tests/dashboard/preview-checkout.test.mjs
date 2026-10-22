import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {startPreview} from '../../scripts/preview/checkout-server.mjs';

test('actual Node-RED kiosk: signed basket, QR/card success, failure retry and responsive screens',{timeout:90000},async()=>{
 const preview=await startPreview({port:0,quiet:true});
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:768}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(preview.url+'/dashboard/checkout');
  await page.getByText('Đặt giỏ hàng.',{exact:false}).waitFor();
  await preview.device.basket();
  await page.getByTestId('customer-checkout').waitFor();
  assert.match(await page.getByTestId('customer-total').innerText(),/1\.995\.000/);
  assert.equal(preview.state().orders.length,0);
  await page.getByTestId('customer-checkout').click();
  await page.getByTestId('payment-qr').click();
  await page.getByTestId('payment-start').waitFor();
  const qr=page.locator('.co-qr svg');
  const qrBounds=await qr.evaluate(svg=>({size:svg.getBoundingClientRect().width,ink:svg.querySelector('path').getBoundingClientRect().width}));
  assert.ok(qrBounds.ink>qrBounds.size*0.65,'QR fills its frame so it can be scanned');
  assert.equal(preview.state().orders.length,0);
  await page.getByTestId('payment-start').click();
  await page.getByText('Đang xử lý thanh toán',{exact:true}).waitFor();
  await page.reload();
  await page.getByTestId('customer-order-id').waitFor({timeout:15000});
  assert.equal(preview.state().orders.length,1);
  assert.equal(preview.state().orders[0].payment.method,'qr');
  await page.getByRole('button',{name:/^Hoàn tất/}).click();
  await page.getByText('Đặt giỏ hàng.',{exact:false}).waitFor();
  await preview.device.basket();
  const ops=await browser.newPage();await ops.goto(preview.url+'/dashboard/operations');
  await ops.getByRole('button',{name:'Thất bại',exact:true}).click();
  await page.getByTestId('customer-checkout').click();await page.getByTestId('payment-card').click();
  await page.getByTestId('payment-start').click();await page.getByTestId('payment-retry').waitFor({timeout:15000});
  assert.equal(preview.state().orders.length,1);
  await page.getByTestId('payment-retry').click();await page.getByTestId('payment-card').click();
  await page.getByTestId('payment-start').click();await page.getByTestId('customer-order-id').waitFor({timeout:15000});
  assert.equal(preview.state().orders.length,2);assert.equal(preview.state().orders[1].payment.method,'qr');
  assert.equal(preview.state().orders[0].payment.method,'card');
  for(const size of [{width:1366,height:768},{width:1024,height:768},{width:390,height:844}]){
   await page.setViewportSize(size);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await page.getByRole('button',{name:/^Hoàn tất/}).click();
  await preview.device.basket(true);
  await page.getByText('Có sản phẩm chưa nhận diện được.',{exact:false}).waitFor();
  assert.equal(await page.getByTestId('customer-checkout').count(),0);
  await page.getByTestId('customer-restart').click();
  await page.getByText('Đặt giỏ hàng.',{exact:false}).waitFor();
  await preview.device.basket();await page.getByTestId('customer-checkout').waitFor();
  await preview.device.confirm();await page.getByTestId('payment-card').click();
  assert.equal(preview.state().orders.length,2);
  await page.getByTestId('payment-start').click();
  await page.getByText('Đang xử lý thanh toán',{exact:true}).waitFor();
  await preview.device.disconnect();
  await page.getByText('Máy đọc đang mất kết nối.',{exact:false}).waitFor();
  await page.waitForTimeout(3500);await preview.device.connect();
  await page.getByText('Đặt giỏ hàng.',{exact:false}).waitFor();
  assert.equal(preview.state().orders.length,2,'disconnected payment never settles');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();await preview.stop();}
});
