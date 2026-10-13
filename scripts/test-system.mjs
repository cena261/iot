import {spawn} from 'node:child_process';
import {startStack} from '../tests/helpers/isolated-stack.mjs';
const stack=await startStack();
let stopping=false;
const cleanup=async()=>{if(!stopping){stopping=true;await stack.stop();}};
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await cleanup();process.exit(1)});
try {
 const args=['--test','--test-reporter=tap','--test-concurrency=1','--test-timeout=30000',...(process.argv.slice(2).length?process.argv.slice(2):['tests/middleware/*.test.mjs','tests/dashboard/*.test.mjs'])];
 const child=spawn(process.execPath,args,{stdio:'inherit',env:{...process.env,...stack.env}});
 process.exitCode=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',code=>resolve(code??1));});
} finally {await cleanup();}
