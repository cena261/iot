import {startPreview} from './preview/checkout-server.mjs';
const preview=await startPreview({port:Number(process.env.PREVIEW_PORT)||1880});
console.log('CHECKOUT_PREVIEW_READY '+preview.url+'/dashboard/checkout');
console.log('Operations: '+preview.url+'/dashboard/operations');
console.log('Local simulation only. Use “Đặt giỏ 5 món” on the preview toolbar.');
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await preview.stop();process.exit(0)});
