/* AD371 FinOps scenario model — us-east-1, USD, 730h/month. */
export const RATES = Object.freeze({
  hours: 730,
  ec2T3Xlarge: 0.1664,
  ec2T3Large: 0.0832,
  ec2EbsGp3Gb: 0.08,
  rdsM5LargeMultiAZ: 0.356,
  rdsGp3MultiAZGb: 0.23,
  natHourly: 0.045,
  natPerGb: 0.045,
  internetEgressPerGb: 0.09,
  internetFreeGb: 100,
  crossAzPerGbEachDirection: 0.01,
  s3StandardPerGb: 0.023,
  s3IAPerGb: 0.0125,
  s3PutPer1000: 0.005,
  s3GetPer1000: 0.0004,
  s3IAGetPer1000: 0.01,
  s3IARetrievalPerGb: 0.01,
});

export const DEFAULTS = Object.freeze({
  dailyUsers: 50000,
  monthlyRequests: 15000000,
  natGb: 3072,
  internetGb: 2048,
  crossAzGb: 512,
  s3Gb: 5120,
  putRequests: 500000,
  getRequests: 2000000,
  rightSize: false,
  savingsPlan: false,
  s3Endpoint: false,
  storageLifecycle: false,
  egressReduction: false,
});

export const OPTIONS = [
  { id:'rightSize', title:'Right-size the 4 EC2 instances', short:'t3.xlarge → t3.large', detail:'Requires CPU, memory, and peak-load validation; still keep instances across two AZs.' },
  { id:'savingsPlan', title:'Model a 1-year Compute Savings Plan', short:'20% assumed savings', detail:'Illustrative 20% compute-only discount, not a vendor quote. The commitment creates usage risk.' },
  { id:'s3Endpoint', title:'Route S3 traffic through a gateway endpoint', short:'40% assumed NAT traffic avoided', detail:'S3 gateway endpoints have no hourly charge; NAT gateway hourly cost remains. Validate S3 traffic share.' },
  { id:'storageLifecycle', title:'Tier older S3 objects to Standard-IA', short:'30% eligible storage', detail:'Includes modeled IA GET and retrieval costs; requires 30-day retention and object-size review.' },
  { id:'egressReduction', title:'Compress and cache repeat responses', short:'20% less internet data', detail:'Assumes same request volume at lower bytes. No CDN is deployed or silently treated as free.' },
];

export function boundedNumber(raw, upper=10000000) {
  const n=Number(raw);
  return Number.isFinite(n) ? Math.min(upper,Math.max(0,n)) : 0;
}

const get=(o,k)=>boundedNumber(o[k]);
const entry=(key,name,category,baseline,optimized=baseline)=>({key,name,category,baseline,optimized,savings:baseline-optimized});
const sum=(rows,field)=>rows.reduce((acc,x)=>acc+x[field],0);

export function calculate(data={}) {
  const p={...DEFAULTS,...data};
  const dailyUsers=get(p,'dailyUsers');
  const monthlyRequests=get(p,'monthlyRequests');
  const natGb=get(p,'natGb');
  const internetGb=get(p,'internetGb');
  const crossAzGb=get(p,'crossAzGb');
  const s3Gb=get(p,'s3Gb');
  const putRequests=get(p,'putRequests');
  const getRequests=get(p,'getRequests');
  const active = k => p[k] === true;

  const ec2Baseline = 4*RATES.hours*RATES.ec2T3Xlarge;
  const ec2Optimized = 4*RATES.hours*(active('rightSize')?RATES.ec2T3Large:RATES.ec2T3Xlarge)*(active('savingsPlan')?0.8:1);
  const natEffectiveGb = natGb*(active('s3Endpoint')?0.6:1);
  const internetEffectiveGb = internetGb*(active('egressReduction')?0.8:1);
  const egressCharge = gb => Math.max(0,gb-RATES.internetFreeGb)*RATES.internetEgressPerGb;
  const iaGb = active('storageLifecycle')?s3Gb*0.3:0;
  const standardGb = s3Gb-iaGb;
  const iaGets = active('storageLifecycle')?getRequests*0.01:0;
  const iaRetrievedGb = iaGb>0 && iaGets>0 ? Math.min(50,iaGb*0.1) : 0;
  const rows=[
    entry('compute','4 × EC2 instances','Compute',ec2Baseline,ec2Optimized),
    entry('ebs','EC2 gp3 volumes (4 × 30 GB)','Compute',120*RATES.ec2EbsGp3Gb),
    entry('db','RDS PostgreSQL Multi-AZ db.m5.large','Database',RATES.hours*RATES.rdsM5LargeMultiAZ),
    entry('dbStorage','RDS Multi-AZ gp3 (500 GB)','Database',500*RATES.rdsGp3MultiAZGb),
    entry('natHours','2 NAT gateways (hourly)','Networking',2*RATES.hours*RATES.natHourly),
    entry('natData','NAT data processing','Networking',natGb*RATES.natPerGb,natEffectiveGb*RATES.natPerGb),
    entry('egress','Internet egress (first 100 GB free)','Networking',egressCharge(internetGb),egressCharge(internetEffectiveGb)),
    entry('crossAz','Cross-AZ (two directions)','Networking',crossAzGb*2*RATES.crossAzPerGbEachDirection),
    entry('s3Storage','S3 object storage','Storage',s3Gb*RATES.s3StandardPerGb,standardGb*RATES.s3StandardPerGb+iaGb*RATES.s3IAPerGb),
    entry('s3Put','S3 PUT requests','Storage',(putRequests/1000)*RATES.s3PutPer1000),
    entry('s3Get','S3 GET requests','Storage',(getRequests/1000)*RATES.s3GetPer1000,((getRequests-iaGets)/1000)*RATES.s3GetPer1000+(iaGets/1000)*RATES.s3IAGetPer1000),
    entry('s3Retrieval','S3 Standard-IA retrieval','Storage',0,iaRetrievedGb*RATES.s3IARetrievalPerGb),
  ];
  const baseline=sum(rows,'baseline');
  const optimized=sum(rows,'optimized');
  const savings=baseline-optimized;
  const percent=baseline>0?savings/baseline*100:0;
  const categories=['Compute','Database','Networking','Storage'].map(name=>({name,baseline:sum(rows.filter(x=>x.category===name),'baseline'),optimized:sum(rows.filter(x=>x.category===name),'optimized')}));
  return {
    rows,categories,baseline,optimized,savings,percent,
    unitBaseline:monthlyRequests>0?baseline/monthlyRequests*10000:null,
    unitOptimized:monthlyRequests>0?optimized/monthlyRequests*10000:null,
    costPerDailyUser:dailyUsers>0?optimized/dailyUsers:null,
    workload:{dailyUsers,monthlyRequests,natGb,internetGb,crossAzGb,s3Gb,putRequests,getRequests},
    assumptions:{iaGb,iaRetrievedGb,iaGets,natEffectiveGb,internetEffectiveGb}
  };
}
