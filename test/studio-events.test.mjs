import assert from 'node:assert/strict';
import test from 'node:test';
import { createStudioEvents } from '../desktop/studio-events.mjs';

const start = Date.UTC(2026,11,5,12);
function fixture() {
  const parser = createStudioEvents('thread');
  const push = (type,payload,ms=0) => parser.accept({type,payload,timestamp:new Date(start+ms).toISOString()});
  const event = (type,payload,ms) => push('event_msg',{type,...payload},ms);
  const item = (type,payload,ms) => push('response_item',{type,...payload},ms);
  const request = (key,call,ms) => push('token_usage_record',{
    turn_id:key,thread_id:'thread',response_id:call,model:'gpt-test',
    usage:{total_tokens:110,input_tokens:100,cached_input_tokens:70,output_tokens:10}
  },ms);
  push('session_meta',{id:'thread'});
  return {push,event,item,request,read:parser.snapshot};
}

test('streaming tool pairs survive interleaved state events without recounting completions', () => {
  const {event,item,read} = fixture();
  event('task_started',{turn_id:'a'});
  item('reasoning',{},1);
  assert.equal(read().phase,'thinking');
  item('custom_tool_call',{name:'exec',call_id:'c',status:'completed'},2);
  item('function_call',{name:'wait',call_id:'w'},3);
  item('function_call',{name:'wait',call_id:'w'},4);
  event('item_completed',{item:{type:'CommandExecution',id:'c'}},5);
  item('function_call_output',{call_id:'w'},6);
  item('reasoning',{},7);
  const old = read();
  assert.equal(old.phase,'tool');
  assert.deepEqual(old.turnToolCounts,{exec:1,wait:1});
  item('custom_tool_call_output',{call_id:'c'},8);
  item('custom_tool_call_output',{call_id:'c'},9);
  item('function_call_output',{call_id:'unrelated'},10);
  const done = read();
  assert.equal(done.phase,'working');
  assert.equal(done.tools,2);
  assert.equal(old.recentTools[1].status,'running');
  assert.deepEqual(done.recentTools[1],{at:start+2,name:'exec',doneAt:start+8,durationMs:6,status:'returned',turn:1});
  assert.equal(done.recentTools[0].durationMs,3);
  event('task_complete',{turn_id:'a',duration_ms:50,time_to_first_token_ms:14},50);
  assert.equal(read().phase,'complete');
  assert.deepEqual(read().turnToolCounts,{});
  assert.equal(read().turnTools,0);
  assert.deepEqual(read().toolCounts,{exec:1,wait:1});
});

test('response identities and active context are distinct from cumulative usage', () => {
  const {event,request,read,push} = fixture();
  event('task_started',{turn_id:'first'});
  push('turn_context',{turn_id:'first',model:'gpt-test'},1);
  event('token_count',{info:{total_token_usage:{total_tokens:300},model_context_window:500,
    last_token_usage:{total_tokens:80,input_tokens:70,cached_input_tokens:20,output_tokens:10}}},2);
  request('first','r1',3);
  request('first','r1',4);
  request('first','r2',5);
  push('token_usage_record',{thread_id:'other',response_id:'r3',usage:{total_tokens:500}},6);
  event('task_complete',{turn_id:'first',duration_ms:100,time_to_first_token_ms:5},100);
  const s = read();
  assert.deepEqual([s.turns,s.total,s.input,s.cached,s.output,s.calls],[1,220,200,140,20,2]);
  assert.deepEqual(s.lastTurn,{at:start+100,durationMs:100,ttftMs:5,output:20});
  assert.deepEqual(s.context,{used:80,window:500,input:70,cached:20,output:10,at:start+2});
  assert.equal(s.turnHistory[0].durationMs,100);
  assert.equal(s.turnHistory[0].output,20);
  assert.equal(s.turnHistory[0].calls,2);
  push('compacted',{},102);
  assert.equal(read().context,null);
  event('turn_started',{turn_id:'second'},103);
  event('turn_aborted',{turn_id:'first'},104);
  assert.equal(read().startedAt,start+103);
  event('turn_aborted',{turn_id:'second'},105);
  assert.equal(read().phase,'aborted');
  assert.equal(read().startedAt,0);
});

test('sensitive fields are never inspected and only explicit, sanitized public plan steps are surfaced', () => {
  const {event,item,push,read} = fixture();
  function restricted(type, fields = {}) {
    const payload = {type,...fields};
    for (const key of ['input','arguments','output','command','content','raw_content','summary_text','encrypted_content']) {
      Object.defineProperty(payload,key,{get(){throw Error('unexpected access')}});
    }
    return payload;
  }
  event('task_started',{turn_id:'a'});
  push('response_item',restricted('reasoning'));
  push('response_item',restricted('function_call',{name:'spawn_agent',namespace:'collaboration',call_id:'a'}),3);
  item('function_call',{name:'mcp__PRIVATE',call_id:'b',arguments:'PRIVATE'},4);
  push('response_item',restricted('custom_tool_call_output',{call_id:'b'}),5);
  event('item_completed',{item:restricted('CommandExecution')},6);
  assert.deepEqual(read().plan,[]);
  item('function_call',{name:'update_plan',call_id:'plan',arguments:JSON.stringify({explanation:'PRIVATE',plan:[
    {step:'检查界面布局',status:'completed',notes:'PRIVATE'},
    {step:'测试交互',status:'in_progress'},
    {step:'API_KEY=PRIVATE',status:'pending'},
    {step:'PRIVATE',status:'unsupported'}
  ]})},7);
  assert.deepEqual(read().plan,[]);
  item('function_call_output',{call_id:'plan',output:'Plan updated'},8);
  const s = read();
  assert.deepEqual(s.plan,[{step:'检查界面布局',status:'completed'},{step:'测试交互',status:'in_progress'}]);
  assert.deepEqual(s.toolCounts,{'collaboration.spawn_agent':1,mcp:1,update_plan:1});
  assert.doesNotMatch(JSON.stringify(s),/PRIVATE/);
  item('function_call',{name:'update_plan',call_id:'pending',plan:[{step:'未确认',status:'pending'}]},9);
  event('turn_started',{turn_id:'b'},10);
  item('function_call_output',{call_id:'pending',output:'Plan updated'},11);
  assert.deepEqual(read().plan,[]);
  assert.equal(read().recentTools[0].status,'unknown');
});

test('bounded histories preserve lifetime totals and isolated snapshots', () => {
  const {event,item,request,read} = fixture();
  for (let n=1;n<=30;n++) {
    const turn_id=String(n), t=n*100;
    event('turn_started',{turn_id},t);
    request(turn_id,'r'+n,t+1);
    item('function_call',{name:'exec_command',call_id:'call'+n},t+2);
    item('function_call_output',{call_id:'call'+n},t+3);
    event('turn_complete',{turn_id,duration_ms:50},t+50);
  }
  const s = read();
  assert.deepEqual([s.turns,s.calls,s.tools,s.total],[30,30,30,3300]);
  assert.equal(s.history.length,12);
  assert.equal(s.history[0].at,start+3001);
  assert.equal(s.recentTools.length,20);
  assert.equal(s.turnHistory.length,20);
  assert.equal(s.turnHistory[0].turn,30);
  assert.equal(s.turnHistory.at(-1).turn,11);
  s.history.splice(0);
  assert.equal(read().history.length,12);
});

test('completed actions have independent timing, statuses and counts without inspecting tool content', () => {
  const {event,item,read} = fixture();
  event('task_started',{turn_id:'a'});
  item('custom_tool_call',{name:'exec',call_id:'c'},1);
  const emit = (type, fields, ms) => {
    const metadata = {type,...fields};
    for (const key of ['command','arguments','aggregated_output','result','output','content','path','query','summary_text']) {
      Object.defineProperty(metadata,key,{get(){throw Error('body was inspected')}});
    }
    event('item_completed',{item:metadata},ms);
  };
  emit('CommandExecution',{status:'completed',exit_code:0,duration:{secs:2,nanos:45700000}},2);
  emit('McpToolCall',{status:'failed',duration:{secs:0,nanos:5500000}},3);
  emit('ImageView',{},6);
  emit('Extension',{},4);
  emit('Reasoning',{},7);
  emit('CommandExecution',{status:'completed',exit_code:1},8);
  const s = read();
  assert.equal(s.tools,1);
  assert.equal(s.phase,'tool');
  assert.equal(s.recentTools[0].status,'running');
  assert.deepEqual(s.recentActions,[
    {at:start+8,name:'exec_command',turn:1,status:'failed',durationMs:null},
    {at:start+6,name:'view_image',turn:1,status:'completed',durationMs:null},
    {at:start+4,name:'extension',turn:1,status:'completed',durationMs:null},
    {at:start+3,name:'mcp',turn:1,status:'failed',durationMs:6},
    {at:start+2,name:'exec_command',turn:1,status:'completed',durationMs:2046}
  ]);
  for(let i=0;i<25;i++) emit('FileChange',{status:'completed'},100+i);
  assert.equal(read().recentActions.length,20);
  assert.equal(read().recentActions[0].at,start+124);
  assert.equal(read().recentActions.at(-1).at,start+105);
});

test('hosted results are terminal while client calls await their separate outputs', () => {
  const {event,item,read}=fixture();
  event('task_started',{turn_id:'t'});
  const types=['web_search_call','file_search_call','image_generation_call','code_interpreter_call','mcp_call','tool_search_call'];
  types.forEach((type,i)=>item(type,{id:'h'+i,execution:'server',status:'completed'},i+1));
  assert.equal(read().phase,'working');
  assert.equal(read().tools,types.length);
  assert(read().recentTools.every(t=>t.status==='completed' && t.durationMs===null));
  item('function_call',{name:'exec_command',call_id:'client',status:'completed'},8);
  item('web_search_call',{id:'search',status:'in_progress'},9);
  item('web_search_call',{id:'search',status:'completed'},13);
  item('web_search_call',{id:'search',status:'completed'},14);
  assert.equal(read().phase,'tool');
  assert.equal(read().tools,types.length+2);
  assert.equal(read().recentTools[0].durationMs,4);
  assert.equal(read().recentTools[1].status,'running');
  item('function_call_output',{call_id:'client'},17);
  item('image_generation_call',{id:'image',status:'cancelled'},18);
  item('web_search_call',{id:'failed',status:'failed'},19);
  assert.equal(read().phase,'working');
  event('task_complete',{turn_id:'t'},20);
  assert.deepEqual(read().recentTools.slice(0,2).map(t=>t.status),['failed','aborted']);
  assert(read().recentTools.slice(2).every(t=>t.status===(t.name==='exec_command'?'returned':'completed')));
});

test('plan proposals stay private until acknowledged and failures keep the last confirmed plan', () => {
  const {event,item,read} = fixture();
  event('task_started',{turn_id:'turn'});
  const old = [{step:'Existing task',status:'in_progress'}];
  event('update_plan',{plan:old},1);
  const rejected = [
    [{output:'unsupported call: update_plan'},'failed'],
    [{output:'Error: unsupported call: update_plan',status:'completed'},'failed'],
    [{is_error:true,output:'Plan updated'},'failed'],
    [{output:{success:false,error:'PRIVATE'}},'failed'],
    [{output:'{"error":"PRIVATE"}'},'failed'],
    [{status:'denied'},'failed'],
    [{status:'aborted'},'aborted'],
    [{output:'PRIVATE'},'returned'],
    [{},'returned']
  ];
  for (const [i,[output,status]] of rejected.entries()) {
    const call_id='p'+i;
    item('function_call',{name:'update_plan',call_id,namespace:'functions',status:'completed',
      arguments:JSON.stringify({plan:[{step:'PRIVATE',status:'completed'}]})},2*i+2);
    assert.deepEqual(read().plan,old);
    assert.doesNotMatch(JSON.stringify(read()),/PRIVATE/);
    item('function_call_output',{call_id,...output},2*i+3);
    assert.deepEqual(read().plan,old);
    assert.equal(read().recentTools[0].status,status);
    assert.doesNotMatch(JSON.stringify(read()),/PRIVATE/);
  }
  event('update_plan',{status:'failed',plan:[]},30);
  assert.deepEqual(read().plan,old);
});

test('confirmed updates remain ordered across concurrent calls and direct events', () => {
  const {event,item,read} = fixture();
  event('task_started',{turn_id:'turn'});
  const proposal = (call_id,t) => item('function_call',{name:'update_plan',call_id,
    plan:[{step:call_id,status:'pending'}]},t);
  proposal('first',1);
  proposal('second',2);
  item('function_call_output',{call_id:'second',status:'success'},3);
  item('function_call_output',{call_id:'first',output:'Plan updated'},4);
  assert.deepEqual(read().plan,[{step:'second',status:'pending'}]);
  proposal('third',5);
  event('update_plan',{plan:[{step:'Fourth',status:'completed'}]},6);
  item('function_call_output',{call_id:'third',output:'Plan updated'},7);
  event('update_plan',{turn_id:'other',plan:[]},8);
  assert.deepEqual(read().plan,[{step:'Fourth',status:'completed'}]);
  item('function_call',{name:'update_plan',call_id:'clear',plan:[]},9);
  item('function_call_output',{call_id:'clear',output:[{type:'input_text',text:'Plan updated'}]},10);
  assert.deepEqual(read().plan,[]);
});

test('tool returns, action failures and command exit headers are independent of output content', () => {
  const {event,item,read} = fixture();
  event('task_started',{turn_id:'turn'});
  const cases = [
    [{output:'Chunk ID: a1\nWall time: 0.002 seconds\nProcess exited with code 71\nOutput:\nPRIVATE'},'failed'],
    [{output:'Process exited with code 0\nOutput:\nProcess exited with code 1\nPRIVATE'},'completed'],
    [{output:'{"metadata":{"exit_code":1},"output":"PRIVATE"}'},'failed'],
    [{exit_code:1,status:'completed'},'failed'],
    [{output:'Command denied by sandbox'},'failed'],
    [{output:'PRIVATE\nProcess exited with code 1'},'returned'],
    [{status:'cancelled'},'aborted'],
    [{success:true},'completed']
  ];
  for (const [i,[output,status]] of cases.entries()) {
    const call_id = 'tool'+i;
    item('function_call',{name:'exec_command',call_id},2*i+1);
    item('function_call_output',{call_id,...output},2*i+2);
    assert.equal(read().recentTools[0].status,status);
  }
  item('function_call',{name:'exec_command',call_id:'one'},20);
  item('function_call',{name:'exec_command',call_id:'two'},21);
  event('item_completed',{item:{type:'CommandExecution',call_id:'one',exit_code:71}},22);
  item('function_call_output',{call_id:'two',exit_code:0},23);
  item('function_call_output',{call_id:'one',status:'completed'},24);
  const state=read();
  assert.deepEqual(state.recentTools.slice(0,2).map(x=>x.status),['completed','failed']);
  assert.equal(state.recentActions[0].status,'failed');
  event('item_completed',{item:{type:'CommandExecution',id:'two',status:'failed'}},25);
  assert.equal(read().recentTools[0].status,'failed');
  assert.equal(state.recentTools[0].status,'completed');
  assert.doesNotMatch(JSON.stringify(state),/PRIVATE/);
});
