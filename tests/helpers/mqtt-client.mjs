// MQTT test client for black-box tests against HiveMQ Cloud (tester credential).
import { readFileSync } from 'node:fs';
import mqtt from 'mqtt';

const CA_PATH = new URL('../../certs/isrgrootx1.pem', import.meta.url);

function topicMatches(pattern, topic) {
  return pattern instanceof RegExp ? pattern.test(topic) : pattern === topic;
}

function parse(buffer) {
  const text = buffer.toString('utf8');
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// onMessage (optional) sees every message, including retained ones delivered
// on subscribe, because it is attached before subscribing. onClose (optional)
// is called if the connection drops without end() being called.
export async function connectTester(topics, { onMessage, onClose } = {}) {
  const local=process.env.TEST_MQTT_URL;
  if(local&&(!/^mqtt:\/\/127\.0\.0\.1:\d+$/.test(local)||process.env.TEST_STACK_ISOLATED!=='1')) throw new Error('Local MQTT test URL requires isolated stack');
  const client = local ? mqtt.connect(local,{clientId:`n18-local-${process.pid}-${Date.now()}`,clean:true,reconnectPeriod:0,connectTimeout:5000}) : mqtt.connect({
    host: process.env.HIVEMQ_HOST,
    port: Number(process.env.HIVEMQ_PORT || 8883),
    protocol: 'mqtts',
    username: process.env.HIVEMQ_TESTER_USER,
    password: process.env.HIVEMQ_TESTER_PASS,
    ca: readFileSync(CA_PATH),
    clientId: `n18-tester-${process.pid}-${Date.now()}`,
    clean: true,
    reconnectPeriod: 0,
    connectTimeout: 15000,
  });
  await new Promise((resolve, reject) => {
    client.once('connect', resolve);
    client.once('error', reject);
  });

  const messages = [];
  const waiters = new Set();
  client.on('message', (topic, buffer, packet) => {
    const message = { topic, retain: packet.retain === true, payload: parse(buffer), at: Date.now() };
    messages.push(message);
    if (onMessage) onMessage(message);
    for (const waiter of waiters) waiter(message);
  });
  let ending = false;
  if (onClose) client.on('close', () => { if (!ending) onClose(); });
  await client.subscribeAsync(topics, { qos: 1 });

  return {
    messages,

    publish(topic, payload) {
      return client.publishAsync(topic, JSON.stringify(payload), { qos: 1, retain: false });
    },

    // Publishes text exactly as given, e.g. a signed payload whose bytes the MAC covers.
    publishRaw(topic, text) {
      return client.publishAsync(topic, text, { qos: 1, retain: false });
    },

    // Resolves with the first matching message received after `since` (default:
    // now). Retained messages are ignored unless includeRetained is set, so a
    // stale retained value can never satisfy a live expectation.
    waitFor(pattern, predicate = () => true, timeoutMs = 8000, { since = messages.length, includeRetained = false } = {}) {
      const accepts = (message) =>
        topicMatches(pattern, message.topic) && (includeRetained || !message.retain) && predicate(message.payload);
      const earlier = messages.slice(since).find(accepts);
      if (earlier) return Promise.resolve(earlier.payload);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiters.delete(waiter);
          reject(new Error(`timeout waiting for ${pattern} after ${timeoutMs} ms`));
        }, timeoutMs);
        const waiter = (message) => {
          if (!accepts(message)) return;
          clearTimeout(timer);
          waiters.delete(waiter);
          resolve(message.payload);
        };
        waiters.add(waiter);
      });
    },

    // Resolves true when no matching live message arrives within windowMs.
    async expectNone(pattern, predicate = () => true, windowMs = 2000) {
      const since = messages.length;
      await new Promise((resolve) => setTimeout(resolve, windowMs));
      return !messages.slice(since).some((m) => topicMatches(pattern, m.topic) && !m.retain && predicate(m.payload));
    },

    end() {
      ending = true;
      return client.endAsync();
    },
  };
}
