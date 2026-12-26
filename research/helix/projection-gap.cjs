// node projection-gap.cjs
// 時間單位、可見區間與候選路徑均為人工設定。u 為走過的圈數，未取餘數。
'use strict';
const assert = require('node:assert/strict');
const tau=2*Math.PI;
const pos=u=>[Math.cos(tau*u),Math.sin(tau*u),u];
const flat=([x,y])=>[x,y];
const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const T=Array.from({length:201},(_,i)=>i/200);
const seen=t=>t<=.25||t>=.75;
const paths={
  steady:t=>t,
  pause:t=>t<=.25?t:t<=.5?.25:t<.75?.25+2*(t-.5):t,
  extraTurn:t=>t+Math.min(1,Math.max(0,2*(t-.25)))
};
const report={};
for (const [name,f] of Object.entries(paths)){
 const err=T.filter(seen).map(t=>dist(flat(pos(f(t))),flat(pos(t))));
 const zz=T.map(t=>pos(f(t))[2]);
 const stops=zz.slice(1).filter((z,i)=>z===zz[i]).length;
 const max=Math.max(...err);
 assert(max<1e-12);
 report[name]={heightAtHalf:f(.5),heightAtEnd:f(1),stationaryTime:stops/200,maxVisibleXYDifference:max};
}
assert.equal(report.pause.stationaryTime,.25);
assert.equal(report.extraTurn.heightAtEnd,2);
assert.equal(report.steady.heightAtEnd,1);
const maxCircleVsHelixXY=Math.max(...T.map(t=>{
 const [x,y,z]=pos(t);
 return dist(flat([x,y,0]),flat([x,y,z]));
}));
assert.equal(maxCircleVsHelixXY,0);
console.log(JSON.stringify({
  samples:T.length,visible:T.filter(seen).length,hidden:'0.25 < t < 0.75',
  maxCircleVsHelixXY,report,
  scope:'Identifiability example only. No learner, stability test, or inferred cognitive state.'
},null,2));
