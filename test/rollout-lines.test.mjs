import {strict as assert} from 'node:assert';
import test from 'node:test';
import {readRolloutLines} from '../desktop/rollout-lines.mjs';

test('large UTF-8 JSON rows, empty chunks, CRLF and final partial bytes', async () => {
  const row=JSON.stringify({text:'中😀\u2028\u2029'.repeat(100000)});
  const tail='{"value":"待';
  const buf=Buffer.from(row+'\r\n\n{}\n'+tail);
  function* chunks(){
    for(let i=0;i<buf.length;i+=251) yield buf.subarray(i,i+251);
  }
  const seen=[];
  const trailing=await readRolloutLines(chunks(),r=>seen.push(r),{final:false});
  assert.equal(trailing,Buffer.byteLength(tail));
  assert.equal(seen.length,2);
  assert.equal(seen[0],row+'\r');
  assert.equal(seen[1],'{}');
});
test('archive emits final row without LF, preserving a split UTF-8 character', async () => {
  const seen=[];
  const buf=Buffer.from('"对话"\n"用户"');
  const tail=await readRolloutLines([...buf].map(b=>Buffer.from([b])),r=>seen.push(JSON.parse(r)));
  assert.equal(tail,0);
  assert.deepEqual(seen,['对话','用户']);
});
