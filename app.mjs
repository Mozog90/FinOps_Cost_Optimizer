import {calculate,DEFAULTS,OPTIONS} from './finance.mjs';

const money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2});
const number=new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
const elem=id=>document.getElementById(id);
let state={...DEFAULTS};
const numericControls=[
  ['dailyUsers','Daily active users','people',10000000],
  ['monthlyRequests','Monthly API requests','requests',1000000000],
  ['natGb','NAT data processed','GB',10000000],
  ['internetGb','Internet outbound transfer','GB',10000000],
  ['crossAzGb','Cross-AZ volume (one direction)','GB',10000000],
  ['s3Gb','S3 stored data','GB',10000000],
  ['putRequests','S3 PUT requests','requests',1000000000],
  ['getRequests','S3 GET requests','requests',1000000000],
];
const $=n=>money.format(n);
function numericInput([key,label,unit,max]){
  const wrapper=document.createElement('label');wrapper.className='number-field';
  const t=document.createElement('span'); t.textContent=label;
  const field=document.createElement('div');field.className='field-wrap';
  const input=document.createElement('input');input.type='number';input.id=key;input.min='0';input.max=String(max);input.step='1';input.value=state[key];input.setAttribute('aria-label',label);
  input.addEventListener('input',()=>{if(input.value==='')return;state[key]=sanitizeInput(input.value,max);render();});
  input.addEventListener('change',()=>{state[key]=sanitizeInput(input.value,max);input.value=state[key];render();});
  const suffix=document.createElement('span');suffix.textContent=unit;
  field.append(input,suffix);wrapper.append(t,field);return wrapper;
}
function sanitizeInput(v,max){const n=Number(v);return Number.isFinite(n)?Math.min(max,Math.max(0,Math.floor(n))):0;}
function lever(opt){
  const root=document.createElement('label');root.className='lever';
  const check=document.createElement('input');check.type='checkbox';check.checked=state[opt.id];check.id=opt.id;
  check.addEventListener('change',()=>{state[opt.id]=check.checked;render();});
  const copy=document.createElement('span');copy.className='lever-copy';
  const title=document.createElement('strong');title.textContent=opt.title;
  const detail=document.createElement('small');detail.textContent=opt.short;
  copy.append(title,detail);root.append(check,copy);root.title=opt.detail;return root;
}
function render(){
  const result=calculate(state);
  elem('baseline').textContent=$(result.baseline);
  elem('optimized').textContent=$(result.optimized);
  elem('savings').textContent=$((Math.round(result.baseline*100)-Math.round(result.optimized*100))/100);
  elem('percent').textContent=result.percent.toFixed(1)+'%';
  elem('per10kBaseline').textContent=result.unitBaseline===null?'N/A':$(result.unitBaseline);
  elem('per10kOptimized').textContent=result.unitOptimized===null?'N/A':$(result.unitOptimized);
  elem('perUser').textContent=result.costPerDailyUser===null?'N/A':$(result.costPerDailyUser);
  elem('savingsStatus').textContent=result.savings>=0?'Modeled monthly reduction':'Modeled monthly increase';
  elem('savingsStatus').classList.toggle('negative',result.savings<0);
  elem('monthlyAmount').textContent=$(result.optimized)+' / month';
  const max=Math.max(result.baseline,result.optimized,0.001);
  for(const [id,value] of [['baseBar',result.baseline],['optBar',result.optimized]]){
    elem(id).style.width=(value/max*100).toFixed(3)+'%';
  }
  elem('barBaseValue').textContent=$(result.baseline);
  elem('barOptValue').textContent=$(result.optimized);
  const tbody=elem('breakdown');tbody.replaceChildren();
  for(const r of result.rows){
    const row=document.createElement('tr');
    for(const [value,className] of [[r.name,'item-name'],[$(r.baseline),''],[$(r.optimized),''],[$(r.savings),'savings-col']]){
      const td=document.createElement('td');td.textContent=value;if(className)td.className=className;row.append(td);
    }tbody.append(row);
  }
  const breakdown=elem('categoryBreakdown');breakdown.replaceChildren();
  for(const cat of result.categories){
    const card=document.createElement('div');card.className='category';
    const name=document.createElement('div');name.className='category-name';name.textContent=cat.name;
    const values=document.createElement('div');values.className='category-values';values.textContent=`${$(cat.baseline)} → ${$(cat.optimized)}`;
    const track=document.createElement('div');track.className='category-track';
    const fill=document.createElement('div');fill.style.width=(cat.baseline>0?Math.min(100,cat.optimized/cat.baseline*100):0)+'%';fill.className='category-fill';
    track.append(fill);card.append(name,values,track);breakdown.append(card);
  }
  const tags=elem('assumptions');tags.textContent=`S3 endpoint: ${number.format(result.workload.natGb-result.assumptions.natEffectiveGb)} GB NAT data avoided  ·  Lifecycle: ${number.format(result.assumptions.iaGb)} GB in Standard-IA  ·  IA retrieval: ${number.format(result.assumptions.iaRetrievedGb)} GB`;
}
function setup(){
  for(const c of numericControls)elem('workloadFields').append(numericInput(c));
  for(const o of OPTIONS)elem('levers').append(lever(o));
  elem('reset').addEventListener('click',()=>{
    state={...DEFAULTS};
    for(const [key] of numericControls)elem(key).value=state[key];
    for(const o of OPTIONS)elem(o.id).checked=false;
    render();
  });
  render();
}
setup();
