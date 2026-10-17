// Applies db/migrations to a throwaway TimescaleDB and checks seed + verify + idempotency.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {startTestDb,dbScript} from '../helpers/test-db.mjs';
const docker=args=>execFileSync('docker',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
test('db.sh migrates, seeds and verifies a local TimescaleDB idempotently',{timeout:180000},async()=>{
 const network=`n18-dbtest-${process.pid}-${randomBytes(3).toString('hex')}`,name=`${network}-db`;
 let createdNetwork=false;
 try{
  docker(['network','create',network]);createdNetwork=true;
  const db=await startTestDb({name,network});
  const opts={network,url:db.networkUrl};
  const migrated=dbScript('migrate',opts);
  assert.match(migrated,/^DB_TARGET=local$/m);assert.match(migrated,/^DB_MIGRATED\|version=001_init\.sql$/m);assert.match(migrated,/^DB_MIGRATE_OK$/m);
  const seeded=dbScript('seed',opts);assert.match(seeded,/^DB_TARGET=local$/m);assert.match(seeded,/^DB_SEED_OK$/m);
  assert.match(dbScript('seed',opts),/^DB_SEED_OK$/m);
  const verified=dbScript('verify',opts);assert.match(verified,/^DB_TARGET=local$/m);assert.match(verified,/^DB_VERIFY_OK$/m);
  const again=dbScript('migrate',opts);assert.doesNotMatch(again,/DB_MIGRATED\|/);assert.match(again,/^DB_MIGRATE_OK$/m);
 }finally{
  try{docker(['rm','-f',name]);}catch{}
  if(createdNetwork)try{docker(['network','rm',network]);}catch{}
 }
});
