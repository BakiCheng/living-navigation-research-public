// 原地螺旋 v0.1 | node spin-in-place.cjs
// 幾何對照。時間、角速度、觀察位置均為研究者設定。
'use strict';
const assert = require('node:assert/strict');
const tau = 2 * Math.PI;
const base = tau / 8;
const phase = (t, accelerated) => base * (t + (accelerated ? 2 * Math.min(4, Math.max(0,t-2)) : 0));
const point = (u, t, fast) => {
  const a = u - phase(t,fast);
  return [Math.cos(a),Math.sin(a),-u/tau];
};
const distance = (a,b) => Math.hypot(...a.map((x,i)=>x-b[i]));
const samples = Array.from({length:129},(_,i)=>i*tau/64);
const gap = t => Math.max(...samples.map(u => distance(point(u,t,true),point(u,t,false))));
let maxAfter = 0, maxHeightChange = 0, maxRadiusError = 0;
for (let k=0; k<=192; ++k) {
  const t = k/16;
  if(t>=6) maxAfter = Math.max(maxAfter,gap(t));
  for (const u of samples) {
    const [x,y,z] = point(u,t,true);
    maxHeightChange = Math.max(maxHeightChange,Math.abs(z-point(u,0,true)[2]));
    maxRadiusError = Math.max(maxRadiusError,Math.abs(Math.hypot(x,y)-1));
  }
}
// 從 y < 0 看。正前方的同一條垂直射線，取 -pi/2 這一支與螺旋的交會。
const frontZ = t => -(phase(t,true)-tau/4)/tau;
const marker = tau/2; // t=4 時一般組朝右，加速組朝左。窗口只開在 t=4。
const receives = fast => point(marker,4,fast)[0] < -0.99;
const tol = 1e-12;
assert(gap(2)<tol && Math.abs(gap(4)-2)<tol && maxAfter<tol);
assert(maxHeightChange===0 && maxRadiusError<tol);
assert(frontZ(6)<frontZ(2) && !receives(false) && receives(true));
console.log(JSON.stringify({
  model:'fixed axis, two turns, unit radius, height 2',
  baselinePeriod:8, acceleratedInterval:[2,6], speedRatio:3,
  sampledTimes:193, samplesPerCoilPair:129, maxHeightChange, maxRadiusError,
  extraTurnsAt6:(phase(6,true)-phase(6,false))/tau,
  maxDistanceAt4:gap(4), maxDistanceFrom6Through12:maxAfter,
  frontIntersectionZAt2And6:[frontZ(2),frontZ(6)],
  optionalWindowAt4:{baseline:receives(false),accelerated:receives(true)},
  scope:'A geometric example. No learning, memory update or RSI is implemented.'
},null,2));
