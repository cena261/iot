import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const auth=require('../../middleware/node-red/data/lib/device-auth.cjs');
const SECRET='00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
const NOW_S=1791712800;
function request(overrides={}){
 const p={schema:1,deviceId:'checkout01',bootId:'89ABCDEF',connectionId:'13579BDF',ts:NOW_S,nonce:'0123456789abcdef',...overrides};
 return {...p,mac:overrides.mac??auth.authMac(SECRET,p)};
}
const opts=(o={})=>({secretHex:SECRET,allowed:['checkout01'],isDisabled:()=>false,nowS:NOW_S,seen:new Map(),...o});
test('hmacHex matches RFC 4231 test case 2',()=>{
 assert.equal(auth.hmacHex(Buffer.from('Jefe'),'what do ya want for nothing?'),'5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
});
test('signed uplink verifies, keeps the body and puts mac last',()=>{
 const key=auth.deriveSessionKey(SECRET,request(),'fedcba9876543210');
 assert.equal(key.length,32);
 const body=JSON.stringify({deviceId:'checkout01',seq:1});
 const wire=auth.signBody(key,body);
 assert.match(wire,/,"mac":"[0-9a-f]{64}"\}$/);
 assert.equal(wire.slice(0,body.length-1),body.slice(0,-1));
 assert.deepEqual(auth.verifyUplink(key,wire),{ok:true});
 assert.deepEqual(JSON.parse(wire).seq,1);
});
test('mac that is not the last field is rejected as bad-mac-position',()=>{
 const key=auth.deriveSessionKey(SECRET,request(),'fedcba9876543210');
 const wire=auth.signBody(key,JSON.stringify({deviceId:'checkout01',seq:1}));
 const moved=`{"mac":"${JSON.parse(wire).mac}","deviceId":"checkout01","seq":1}`;
 assert.deepEqual(auth.verifyUplink(key,moved),{ok:false,reason:'bad-mac-position'});
 assert.equal(auth.canonicalOf('{"seq":1}').reason,'bad-mac-position');
});
test('one changed byte or a different session key is rejected as bad-mac',()=>{
 const key=auth.deriveSessionKey(SECRET,request(),'fedcba9876543210');
 const wire=auth.signBody(key,JSON.stringify({deviceId:'checkout01',seq:1}));
 assert.deepEqual(auth.verifyUplink(key,wire.replace('"seq":1','"seq":2')),{ok:false,reason:'bad-mac'});
 const other=auth.deriveSessionKey(SECRET,request(),'0000000000000000');
 assert.deepEqual(auth.verifyUplink(other,wire),{ok:false,reason:'bad-mac'});
});
test('auth request checks run in protocol order',()=>{
 assert.deepEqual(auth.checkAuthRequest(request(),opts()),{ok:true});
 const {mac,...noMac}=request();
 assert.equal(auth.checkAuthRequest(noMac,opts()).reason,'bad-request');
 assert.equal(auth.checkAuthRequest(request({schema:2}),opts()).reason,'bad-request');
 assert.equal(auth.checkAuthRequest(request({nonce:'XYZ'}),opts()).reason,'bad-request');
 assert.equal(auth.checkAuthRequest(request({deviceId:'checkout02'}),opts()).reason,'unknown-device');
 assert.equal(auth.checkAuthRequest(request(),opts({isDisabled:id=>id==='checkout01'})).reason,'device-disabled');
 assert.equal(auth.checkAuthRequest(request({ts:NOW_S-61}),opts()).reason,'stale-ts');
 assert.equal(auth.checkAuthRequest(request({ts:NOW_S+61}),opts()).reason,'stale-ts');
 const seen=new Map();
 assert.deepEqual(auth.checkAuthRequest(request(),opts({seen})),{ok:true});
 assert.equal(auth.checkAuthRequest(request(),opts({seen})).reason,'replayed-nonce');
 assert.equal(auth.checkAuthRequest(request({mac:'0'.repeat(64)}),opts()).reason,'bad-mac');
 const wrong='ff'.repeat(32),forged={...request(),mac:auth.authMac(wrong,request())};
 assert.equal(auth.checkAuthRequest(forged,opts()).reason,'bad-mac');
});
test('a nonce is forgotten after 10 minutes and a bad mac does not burn it',()=>{
 const seen=new Map();
 assert.equal(auth.checkAuthRequest(request({mac:'0'.repeat(64)}),opts({seen})).reason,'bad-mac');
 assert.deepEqual(auth.checkAuthRequest(request(),opts({seen})),{ok:true});
 assert.deepEqual(auth.checkAuthRequest(request({ts:NOW_S+601}),opts({seen,nowS:NOW_S+601})),{ok:true});
});
test('resultMac covers PASS with serverNonce and FAIL with reason, including nonce ""',()=>{
 const base={deviceId:'checkout01',bootId:'89ABCDEF',connectionId:'13579BDF',nonce:'0123456789abcdef'};
 const pass=auth.resultMac(SECRET,{...base,result:'PASS',serverNonce:'fedcba9876543210'});
 assert.equal(pass,auth.hmacHex(Buffer.from(SECRET,'hex'),'result|checkout01|89ABCDEF|13579BDF|0123456789abcdef|PASS|fedcba9876543210'));
 const fail=auth.resultMac(SECRET,{...base,nonce:'',result:'FAIL',reason:'reauth-required'});
 assert.equal(fail,auth.hmacHex(Buffer.from(SECRET,'hex'),'result|checkout01|89ABCDEF|13579BDF||FAIL|reauth-required'));
 assert.notEqual(pass,fail);
 assert.match(auth.newNonce(),/^[0-9a-f]{16}$/);
});
