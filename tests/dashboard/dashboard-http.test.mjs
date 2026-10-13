// Dashboard login checks: the page is behind httpNodeAuth, and socket.io
// namespace connects are rejected without the dashboard login.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:1880';
const SOCKET = `${BASE}/dashboard/socket.io/?EIO=4&transport=polling`;
function basic(user, pass) {
  return { Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}` };
}
const AUTH = basic(process.env.DASHBOARD_USER, process.env.DASHBOARD_PASS);
const WRONG_PASS = basic(process.env.DASHBOARD_USER, `${process.env.DASHBOARD_PASS}-wrong`);
const WRONG_USER = basic(`${process.env.DASHBOARD_USER}-wrong`, process.env.DASHBOARD_PASS);

// Opens an engine.io polling session, sends the socket.io namespace connect
// ("40") and returns the next poll body, which carries the connect result.
async function namespaceConnect(headers) {
  const open = await (await fetch(SOCKET, { headers })).text();
  assert.match(open, /^0\{"sid"/, 'engine.io open packet expected');
  const { sid } = JSON.parse(open.slice(1));
  const url = `${SOCKET}&sid=${encodeURIComponent(sid)}`;
  const post = await fetch(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'text/plain;charset=UTF-8' }, body: '40' });
  assert.equal(await post.text(), 'ok');
  return (await fetch(url, { headers })).text();
}

describe('dashboard authentication', () => {
  test('page without login is refused', async () => {
    for(const route of ['/dashboard/checkout','/dashboard/operations']) assert.equal((await fetch(BASE+route)).status,401);
  });

  test('page with login is served', async () => {
    for(const route of ['/dashboard/checkout','/dashboard/operations']) {const response=await fetch(BASE+route,{headers:AUTH});assert.equal(response.status,200);assert.match(await response.text(),/id="app"/);}
  });

  test('socket namespace connect without login is rejected', async () => {
    const reply = await namespaceConnect({});
    assert.match(reply, /44\{"message":"Unauthorized"\}/);
    assert.doesNotMatch(reply, /40\{"sid"/);
  });

  test('socket namespace connect with login is accepted', async () => {
    const reply = await namespaceConnect(AUTH);
    assert.match(reply, /40\{"sid"/);
  });

  test('page with a wrong password or user is refused', async () => {
    for (const headers of [WRONG_PASS, WRONG_USER]) {
      const response = await fetch(`${BASE}/dashboard`, { headers });
      assert.equal(response.status, 401);
    }
  });

  test('socket connect with a wrong password or user is rejected', async () => {
    for (const headers of [WRONG_PASS, WRONG_USER]) {
      const reply = await namespaceConnect(headers);
      assert.match(reply, /44\{"message":"Unauthorized"\}/);
      assert.doesNotMatch(reply, /40\{"sid"/);
    }
  });

  test('socket connect from another website is rejected even with the login', async () => {
    const reply = await namespaceConnect({ ...AUTH, Origin: 'http://evil.example' });
    assert.match(reply, /44\{"message":/);
    assert.doesNotMatch(reply, /40\{"sid"/);
  });
});
