// Records every message of the demo device and the middleware status topic as
// JSONL ({rxMs, topic, retain, payload}) until SIGTERM/SIGINT or maxSeconds.
// Usage: node --env-file=.env tests/e2e/capture-mqtt.mjs <out.jsonl> [maxSeconds]
import { createWriteStream } from 'node:fs';
import { connectTester } from '../helpers/mqtt-client.mjs';

const [outPath, maxSecondsArg] = process.argv.slice(2);
if (!outPath) {
  console.error('usage: node --env-file=.env tests/e2e/capture-mqtt.mjs <out.jsonl> [maxSeconds]');
  process.exit(2);
}
const deviceId = process.env.DEVICE_ID || 'checkout01';
// A safety limit so a capture left behind by a killed runner still exits.
const maxSeconds = Number(maxSecondsArg) || 900;
const out = createWriteStream(outPath, { flags: 'w' });

const tester = await connectTester([`smartcheckout/${deviceId}/#`, 'smartcheckout/sys/middleware/status'], {
  onMessage(message) {
    out.write(`${JSON.stringify({ rxMs: message.at, topic: message.topic, retain: message.retain, payload: message.payload })}\n`);
  },
  // A capture that silently lost its connection would make the run look broken.
  onClose() {
    console.error('CAPTURE_CONNECTION_LOST');
    out.end(() => process.exit(1));
  },
});
console.log('CAPTURE_READY');

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await tester.end();
  out.end(() => process.exit(0));
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
setTimeout(stop, maxSeconds * 1000).unref();
