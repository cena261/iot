// Throwaway TimescaleDB container matching Neon's TimescaleDB 2.24 / PG 18.
// Readiness uses TCP: the image's first, temporary server listens on the Unix
// socket only and then restarts.
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
export const TIMESCALE_IMAGE='timescale/timescaledb:2.24.0-pg18';
const docker=(args,options={})=>execFileSync('docker',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],...options}).trim();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function waitForDb(name,timeoutMs=60000){
 const deadline=Date.now()+timeoutMs;
 while(Date.now()<deadline){
  if(docker(['inspect','-f','{{.State.Running}}',name])!=='true')throw new Error(`TimescaleDB ${name} exited`);
  try{docker(['exec',name,'pg_isready','-h','127.0.0.1','-U','postgres']);if(docker(['exec',name,'psql','-h','127.0.0.1','-U','postgres','-Atc','select 1'])==='1')return;}catch{}
  await sleep(500);
 }
 throw new Error(`TimescaleDB ${name} did not become ready`);
}
// Starts the DB on an existing network. publish=true also maps 5432 to a loopback port.
// Throwaway data, so initdb skips fsync and tuning: startup on Docker Desktop is
// I/O-bound and took 25-195 s with the defaults. synchronous_commit stays on, so
// a committed row survives a docker stop/start.
export async function startTestDb({name,network,publish=false}){
 const password=randomBytes(16).toString('hex');
 docker(['run','-d','--name',name,'--network',network,...(publish?['-p','127.0.0.1::5432']:[]),
  '-e',`POSTGRES_PASSWORD=${password}`,'-e','POSTGRES_INITDB_ARGS=--no-sync','-e','NO_TS_TUNE=true','-e','TIMESCALEDB_TELEMETRY=off',
  TIMESCALE_IMAGE,'postgres','-c','fsync=off','-c','full_page_writes=off']);
 const startedAt=Date.now();
 await waitForDb(name,180000);
 if(process.env.TEST_DB_TIMING==='1')console.error(`TEST_DB_READY|ms=${Date.now()-startedAt}`);
 const hostPort=publish?docker(['port',name,'5432']).split('\n')[0].split(':').pop():null;
 return {name,password,networkUrl:`postgres://postgres:${password}@${name}:5432/postgres?sslmode=disable`,hostUrl:hostPort&&`postgres://postgres:${password}@127.0.0.1:${hostPort}/postgres?sslmode=disable`};
}
// Runs scripts/db.sh against a test DB reachable on the given network.
export const dbScript=(command,{network,url})=>execFileSync('scripts/db.sh',[command],{encoding:'utf8',stdio:['ignore','pipe','pipe'],env:{...process.env,DB_DOCKER_NETWORK:network,DB_URL:url}});
export const dbExec=(name,sql)=>docker(['exec',name,'psql','-h','127.0.0.1','-U','postgres','-v','ON_ERROR_STOP=1','-Atc',sql]);
