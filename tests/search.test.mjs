import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {__test} from '../index.js';
const {MemoryService,normalizeLimits,memoryToolDefinition,buildMemoryPrompt}=__test;

test('search recalls omitted Chinese and normalized English text and honors external edits',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'memory-search-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'memories.json');
  const service=new MemoryService(file,normalizeLimits({}));
  const tool=memoryToolDefinition(service);
  const search=query=>tool.execute({action:'search',query});
  const {memory}=await service.addMemory('偏好深烘咖啡 Espresso',{source:'auto'});
  for(let i=0;i<26;i++) await service.addMemory('主题'+i+'阅读'.repeat(45));
  const prompt=buildMemoryPrompt(service);
  assert.ok(!prompt.includes('咖啡'));
  assert.ok(prompt.split('Saved memories:\n')[1].length<=2000);
  for(const query of ['深烘咖啡','ＥＳＰＲＥＳＳＯ','深烘的咖啡']){
    assert.equal((await search(query)).memories[0].id,memory.id);
  }
  assert.equal((await search('主题')).memories.length,5);
  await assert.rejects(search('  '));
  const other=new MemoryService(file,normalizeLimits({}));
  await other.deleteMemory(memory.id);
  assert.equal((await search('咖啡')).memories.length,0);
  await other.setSettings({enabled:false});
  await assert.rejects(search('主题'),e=>e.code==='disabled');
});
test('prompt includes at most 25 short entries',()=>{
  const memories=Array.from({length:80},(_,i)=>({id:String(i),content:'short',updatedAt:i}));
  const prompt=buildMemoryPrompt({promptSnapshot:()=>({enabled:true,memories,maxChars:6000})});
  assert.equal(prompt.match(/^- \[/gm).length,25);
});
