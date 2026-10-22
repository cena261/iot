import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const templates=createRequire(import.meta.url)('../middleware/node-red/data/lib/dashboard-templates.cjs');
const path=new URL('../middleware/node-red/data/flows.json',import.meta.url);
const flows=JSON.parse(readFileSync(path,'utf8'));
let changed=false;
for(const [id,key] of [['tpl_customer','customerTemplate'],['tpl_operations','operationsTemplate']]){
 const node=flows.find(n=>n.id===id);
 if(node.format!==templates[key]){node.format=templates[key];changed=true;}
}
if(process.argv.includes('--check')){
 if(changed)throw new Error('Dashboard templates differ from flows.json; run npm run dashboard:sync');
 console.log('Dashboard templates match flows.json');
}else if(changed){writeFileSync(path,JSON.stringify(flows,null,2)+'\n');console.log('Synced Dashboard templates into flows.json');}
