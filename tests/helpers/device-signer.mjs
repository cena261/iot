// Test-side device signing, built on the production Node-RED auth library so
// fixtures and middleware can never disagree about the wire format.
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
export const deviceAuth=require('../../middleware/node-red/data/lib/device-auth.cjs');
export const signPayload=(keyBuf,obj)=>deviceAuth.signBody(keyBuf,JSON.stringify(obj));
export function authRequest({deviceId,bootId,connectionId,secretHex,ts}){
 const p={schema:1,deviceId,bootId,connectionId,ts,nonce:deviceAuth.newNonce()};
 const payload={...p,mac:deviceAuth.authMac(secretHex,p)};
 return {payload,nonce:p.nonce};
}
export const sessionKeyFrom=(secretHex,req,result)=>deviceAuth.deriveSessionKey(secretHex,req.payload??req,result.serverNonce);
