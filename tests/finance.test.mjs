import test from 'node:test';
import assert from 'node:assert/strict';
import {calculate,DEFAULTS,boundedNumber} from '../finance.mjs';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);

test('baseline sums exact line items and matches all levers off',()=>{
 const r=calculate();close(r.baseline,r.rows.reduce((n,item)=>n+item.baseline,0));close(r.baseline,r.optimized);close(r.savings,0);close(r.percent,0);
});
test('compute right-sizing reduces compute only',()=>{
 const b=calculate();const r=calculate({rightSize:true});close(b.baseline-r.optimized,4*730*(0.1664-0.0832));
});
test('Savings Plan discount applies once, after right-sizing',()=>{
 const r=calculate({rightSize:true,savingsPlan:true});const ec2=r.rows.find(x=>x.key==='compute');close(ec2.optimized,4*730*0.0832*0.8);
});
test('NAT endpoint reduces processing, not NAT gateway hourly charge or internet egress',()=>{
 const b=calculate();const r=calculate({s3Endpoint:true});close(r.rows.find(x=>x.key==='natHours').optimized,b.rows.find(x=>x.key==='natHours').baseline);close(r.rows.find(x=>x.key==='egress').optimized,b.rows.find(x=>x.key==='egress').baseline);close(r.rows.find(x=>x.key==='natData').optimized,3072*0.6*0.045);
});
test('storage lifecycle includes retrieval and IA GET costs',()=>{
 const r=calculate({storageLifecycle:true});assert.ok(r.rows.find(x=>x.key==='s3Retrieval').optimized>0);assert.ok(r.rows.find(x=>x.key==='s3Get').optimized>r.rows.find(x=>x.key==='s3Get').baseline);
});
test('savings identity holds for every toggle combination',()=>{
 const flags=['rightSize','savingsPlan','s3Endpoint','storageLifecycle','egressReduction'];
 for(let mask=0;mask<32;mask++){const state={};flags.forEach((k,i)=>state[k]=Boolean(mask&(1<<i)));const r=calculate(state);close(r.optimized+r.savings,r.baseline);assert.ok(Number.isFinite(r.percent));}
});
test('zero workload does not become NaN and handles missing denominators',()=>{
 const r=calculate({dailyUsers:0,monthlyRequests:0,natGb:0,internetGb:0,crossAzGb:0,s3Gb:0,putRequests:0,getRequests:0,storageLifecycle:true});
 assert.equal(r.unitBaseline,null);assert.equal(r.unitOptimized,null);assert.equal(r.costPerDailyUser,null);
 for(const v of [r.baseline,r.optimized,r.savings,r.percent,...r.rows.map(x=>x.optimized)])assert.ok(Number.isFinite(v));
});
test('negative, giant and malformed values remain finite',()=>{
 for(const p of [{natGb:-50,internetGb:-100,s3Gb:-3},{dailyUsers:10000000,monthlyRequests:1000000000,natGb:10000000,s3Gb:10000000},{natGb:Infinity,internetGb:NaN,s3Gb:'nope',putRequests:'-20'}]){
  const r=calculate(p);for(const v of [r.baseline,r.optimized,r.savings,r.percent])assert.ok(Number.isFinite(v));
 }
 assert.equal(boundedNumber(-7),0);assert.equal(boundedNumber('garbage'),0);assert.equal(boundedNumber(20000000),10000000);
});
test('reset to defaults reproduces original amounts',()=>{
 const changed={...DEFAULTS,rightSize:true,s3Endpoint:true,monthlyRequests:0};assert.notEqual(calculate(changed).optimized,calculate().optimized);
 close(calculate({...DEFAULTS}).optimized,calculate().baseline);
});
test('egress-free threshold prevents charging first 100GB',()=>{
 for(const internetGb of [0,1,99,100])close(calculate({internetGb}).rows.find(x=>x.key==='egress').baseline,0);
 close(calculate({internetGb:200}).rows.find(x=>x.key==='egress').baseline,9);
});
