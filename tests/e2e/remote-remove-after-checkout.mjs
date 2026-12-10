import { connectTester } from '../helpers/mqtt-client.mjs';

const deviceId = process.env.DEVICE_ID || 'checkout01';
const base = `smartcheckout/${deviceId}`;
const maxMs = (Number(process.argv[2]) || 600) * 1000;
let tester;

try {
  tester = await connectTester([`${base}/#`]);
  console.log('REMOTE_REMOVE_READY');
  await tester.waitFor(`${base}/checkout`, () => true, maxMs);
  const checkoutIndex = tester.messages.findIndex((m) => m.topic === `${base}/checkout` && !m.retain);
  await tester.waitFor(
    `${base}/cart`,
    (cart) => cart.totalQty === 1 && cart.items.some((item) => item.sku === 'SP001'),
    maxMs,
    { since: checkoutIndex + 1 },
  );
  await tester.publish(`${base}/request`, { action: 'remove', sku: 'SP001' });
  console.log('REMOTE_REMOVE_SENT');
  await tester.end();
} catch (error) {
  console.error(`REMOTE_REMOVE_FAIL|${error.message}`);
  if (tester) await tester.end();
  process.exit(1);
}
