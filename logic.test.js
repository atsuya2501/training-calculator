const assert = require('assert');
const fs = require('fs');

const html = fs.readFileSync('index.html', 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const core = script.split('/* ============ UI ============ */')[0];
const storage = new Map();
const localStorage = {
  getItem: key => storage.has(key) ? storage.get(key) : null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key)
};

const run = new Function('localStorage', core + `
  function reset(){ state=defaultState(); localStorage.removeItem('big3state_v1'); }
  function add(lift, top, bo, meta={}){
    return applySession(lift, meta.type||'normal', top, bo,
      meta.date||new Date().toISOString(), null,
      meta.readiness||{recovery:'normal',pain:false}, '',
      meta.prescribed||{top:{w:top&&top.w,reps:top&&top.reps,rpe:8},backoff:{w:bo.w,reps:6,sets:3}});
  }
  return {defaultState,migrate,prescribe,needsDeload,weeklySets,calibrationCount,add,reset,
    getState:()=>state,setState:s=>{state=s},recompute};
`)(localStorage);

run.reset();
assert.equal(run.getState().v, 3);
assert.deepEqual(run.getState().weeklyTargets, {bench:8,squat:4,dead:4});
assert.equal(run.prescribe('bench').backoff.sets, 3, '減量中も一律削減せず3バックオフ');

// 較正中は単発の上振れを無視し、2回続いたときだけ上げる。
run.add('bench',{w:90,reps:3,rpe:7},{w:75,setReps:[6,6,6],rpe:8});
assert.equal(run.getState().lifts.bench.e1rm,102.5);
run.add('bench',{w:90,reps:3,rpe:7},{w:75,setReps:[6,6,6],rpe:8});
assert(run.getState().lifts.bench.e1rm>102.5);
assert.equal(run.weeklySets('bench',Date.now()),8);
assert.equal(run.prescribe('bench').type,'technique','週上限後は技術練習');

// トップを行わなかったセッションではe1RMを更新しない。
run.reset();
const before=run.getState().lifts.bench.e1rm;
run.add('bench',null,{w:75,setReps:[6,6,6],rpe:8});
assert.equal(run.getState().lifts.bench.e1rm,before);

// 70–80% / RPE7–8の範囲外は記録フラグになる。
run.reset();
const bad=run.add('bench',{w:87.5,reps:3,rpe:8},{w:60,setReps:[6,6,6],rpe:6}).ses;
assert(bad.flags.some(x=>x.includes('70%')));
assert(bad.flags.some(x=>x.includes('基準は7–8')));

// 疲労フラグが直近3回中2回ならディロード。
run.reset();
run.add('bench',{w:87.5,reps:3,rpe:8},{w:75,setReps:[6,6,6],rpe:8},{readiness:{recovery:'bad',pain:false}});
run.add('bench',{w:87.5,reps:3,rpe:8},{w:75,setReps:[6,6,6],rpe:8},{readiness:{recovery:'bad',pain:false}});
assert.equal(run.needsDeload('bench'),true);
assert.equal(run.prescribe('bench').type,'deload');

// 痛みはディロードではなく通常処方停止。
run.reset();
run.add('bench',{w:87.5,reps:3,rpe:8},{w:75,setReps:[6,6,6],rpe:8},{readiness:{recovery:'normal',pain:true}});
assert.equal(run.prescribe('bench').type,'stop');

// 全種目が最初から進行対象。各種目は独立して4回較正する。
run.reset();
for(let i=0;i<4;i++) run.add('bench',{w:87.5,reps:3,rpe:8},{w:75,setReps:[6,6,6],rpe:8});
assert.equal(run.calibrationCount('bench'),4);
assert.equal(run.prescribe('squat').type,'normal');

// v2旧データを安全に移行。
const old={v:2,cutMode:true,stage:1,compliant:0,lifts:{bench:{e1rm:100,e1rm0:100},squat:{e1rm:157.5,e1rm0:157.5},dead:{e1rm:154,e1rm0:154}},sessions:[]};
run.migrate(old);
assert.equal(old.v,3);
assert.deepEqual(old.weeklyTargets,{bench:8,squat:4,dead:4});

console.log('BIG3 logic tests: all passed');
