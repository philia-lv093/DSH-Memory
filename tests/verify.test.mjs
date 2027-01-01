import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rename,mkdtemp,rm,writeFile,readFile,unlink} from 'node:fs/promises';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
const target=process.env.TEST_PLUGIN || join(import.meta.dirname,'..','index.js');
const {__test:{MemoryService,normalizeLimits}}=await import(pathToFileURL(target));
const make=f=>new MemoryService(f,normalizeLimits({}),{warn(){},info(){}});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
if(process.send){
 if(process.argv[3]==='crash'){
   const f=process.argv[2];
   const service=new MemoryService(f,normalizeLimits({}),{}, {fs:{async rename(from,to){
     if(to===f){process.send('locked');await new Promise(()=>setInterval(()=>{},1000))}
     return rename(from,to)
   }}});
   await service.addMemory('interrupted');
   process.exit(2);
 }
 const s=make(process.argv[2]);
 process.once('message',async prefix=>{
 for(let i=0;i<8;i++)for(let attempt=0;;attempt++){
 try{await s.addMemory(prefix+i);break}
 catch(e){if(attempt>10||!['store_busy','store_conflict','conflict'].includes(e.code))throw e;await wait(40);await s.reload()}
 }
 process.disconnect();
 });process.send('ready');
}else{
function check(name,run){test(name,{timeout:20000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'philia-dsh-'));
 t.after(()=>rm(dir,{force:true,recursive:true,maxRetries:4}));
 const f=join(dir,'memories.json');
 await run(make(f),f,join(dir,'preferences.json'),t);
})}
const stale=(s,base)=>s.applyAutoOperations([{action:'add',content:'User lives in Shanghai.',evidence:'I live in Shanghai.'}],base,{userTexts:['I live in Shanghai.']});
check('positive control: fresh extraction works',async s=>{
 await stale(s,s.captureExtractionBase());assert.equal(s.snapshot().memories.length,1)
});
for(const action of ['restoreBackup','resetCorrupt'])check(action+' respects opt-out',async(s,f)=>{
 await s.addMemory('example');await s.setSettings({autoExtract:false});
 assert.equal(JSON.parse(await readFile(f+'.bak')).settings.autoExtract,true);
 await writeFile(f,'{');const broken=make(f);await broken[action]();
 assert.equal(make(f).snapshot().settings.autoExtract,false);
});
for(const action of ['missing','damaged'])check(action+' preferences after migration',async(s,f,p)=>{
 await s.addMemory('example');await s.setSettings({autoExtract:false});await s.setSettings({autoExtract:true});
 if(action==='missing')await unlink(p);else await writeFile(p,'{');
 assert.equal(make(f).snapshot().settings.autoExtract,false)
});
for(const action of ['clear','delete','edit','external clear','empty clear'])check(action+' rejects stale add',async(s,f)=>{
 const m=action==='empty clear'?null:(await s.addMemory('User lives in Shanghai.')).memory;
 const base=s.captureExtractionBase();
 if(action==='delete')await s.deleteMemory(m.id);
 else if(action==='edit')await s.updateMemory(m.id,'User lives in Beijing.');
 else await (action==='external clear'?make(f):s).clearMemories();
 await stale(s,base);
 assert.deepEqual(make(f).snapshot().memories.map(x=>x.content),action==='edit'?['User lives in Beijing.']:[]);
});
check('killed writer releases lock and preserves previous generation',async(s,f,p,t)=>{
 await s.addMemory('original');
 const c=fork(import.meta.filename,[f,'crash'],{execArgv:[],env:{...process.env,NODE_TEST_CONTEXT:undefined}});
 t.after(()=>{if(c.exitCode===null)c.kill()});
 const exit=once(c,'exit');
 assert.equal((await Promise.race([once(c,'message'),exit]))[0],'locked');
 c.kill();await exit;
 const survivor=make(f);await survivor.addMemory('after crash');
 assert.deepEqual(make(f).snapshot().memories.map(m=>m.content).sort(),['after crash','original'])
});
check('external opt-out blocks stale worker',async(s,f)=>{
 await s.addMemory('example');const base=s.captureExtractionBase();
 await make(f).setSettings({enabled:false});
 await stale(s,base);
 assert.equal(make(f).snapshot().settings.enabled,false);
 assert.equal(make(f).snapshot().memories.length,1);
});
check('another window disables prompt injection immediately',async(s,f)=>{
 await s.addMemory('secret');
 assert.equal(s.promptSnapshot().enabled,true);
 await make(f).setSettings({enabled:false});
 assert.equal(s.promptSnapshot().enabled,false);
});
check('clear of already empty store invalidates other process',async(s,f)=>{
 const base=s.captureExtractionBase();
 await make(f).clearMemories();await stale(s,base);
 assert.equal(make(f).snapshot().memories.length,0)
});
check('off then on cannot revive an earlier job in another process',async(s,f)=>{
 await s.addMemory('example');
 const base=s.captureExtractionBase(),other=make(f);
 await other.setSettings({autoExtract:false});await other.setSettings({autoExtract:true});
 await stale(s,base);assert.equal(make(f).snapshot().memories.length,1)
});
check('two processes retain every acknowledged write',async(s,f,p,t)=>{
 const children=['A','B'].map(()=>fork(import.meta.filename,[f],{execArgv:[],env:{...process.env,NODE_TEST_CONTEXT:undefined}}));
 t.after(()=>children.forEach(c=>{if(c.exitCode===null)c.kill()}));
 await Promise.all(children.map(c=>once(c,'message')));
 const exits=children.map(c=>once(c,'exit'));
 children.forEach((c,i)=>c.send(i?'B':'A'));
 for(const [code] of await Promise.all(exits))assert.equal(code,0);
 assert.equal(new Set(make(f).snapshot().memories.map(m=>m.content)).size,16);
});
}
