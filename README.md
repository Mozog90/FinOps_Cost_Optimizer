# AD371 Week 09 — FinOps Cost Optimizer

A static, responsive AWS infrastructure cost calculator. It models a baseline retail API workload and lets a user test five cost-saving ideas without deploying or billing any AWS resources. **All numbers are modeled estimates, not an AWS quote or actual measured usage.**

## Run locally

From the project folder in **Windows PowerShell**, run:

```powershell
py -m http.server 8000
```

Then open **http://localhost:8000**. If `py` is unavailable, use `python -m http.server 8000`. No installation, API key, AWS account, or build step is required. For automated calculations, install Node.js if needed and run `npm test` (10 built-in Node tests; no npm packages to download).

## Host it with GitHub Pages

Publish the contents of this folder at the root of a **new repository**; then select **Settings → Pages → Deploy from a branch → main → /(root) → Save**. The resulting `https://<username>.github.io/<repo>/` URL is the **live demo URL** required by the assignment. This project does not provision cloud infrastructure. Confirm the published page works before submitting its URL.

## Architecture and baseline workload

This is a **cost model** of a proposed AWS web application, not a running AWS architecture. The dashboard itself is client-side HTML/CSS/JavaScript and can be hosted as a static website.

```mermaid
flowchart TD
  U[50,000 daily users<br>15M monthly API requests] --> IG[Internet / API edge]
  IG --> A[EC2 web/API fleet<br>4 t3.xlarge across 2 AZs]
  A --> DB[(RDS PostgreSQL Multi-AZ<br>500 GB gp3)]
  A --> S3[(S3 Standard<br>5 TB)]
  A --> NAT[2 NAT gateways<br>3 TB monthly processing]
  A --- AZ[Cross-AZ traffic<br>512 GB one-way]
  IG --- E[Internet outbound data<br>2 TB per month]
```

**Region and accounting:** AWS US East (N. Virginia / `us-east-1`); Linux EC2 On-Demand, 730 hours/month, 1 GB modeled as 1024-based GB; US dollars. Application CPU averages ~18% in the example; this is only a signal to *consider* right-sizing, not evidence that t3.large can survive peak load. The model assumes 4 EC2 instances spread across two AZs; 2 NAT gateways (one per AZ); RDS PostgreSQL **Multi-AZ with one standby**; 500 GB RDS gp3 at **2,000 IOPS** (within provisioned base assumption); 120 GB total EC2 gp3; 5,120 GB S3; 500,000 S3 PUTs, 2,000,000 GETs; 3,072 GB NAT data processing; 2,048 GB internet egress; 512 GB one-way cross-AZ movement (billed as two directional transfer legs).

### Bill of materials — baseline

| Line item | Math | USD/month |
| --- | --- | ---: |
| EC2 fleet | `4 × 730 × $0.1664` | $485.89 |
| EC2 gp3 volumes | `120 GB × $0.08` | $9.60 |
| RDS PostgreSQL db.m5.large Multi-AZ | `730 × $0.356` | $259.88 |
| RDS Multi-AZ gp3 | `500 GB × $0.23` | $115.00 |
| NAT gateway fixed hours | `2 × 730 × $0.045` | $65.70 |
| NAT data processing | `3,072 GB × $0.045` | $138.24 |
| Internet egress | `(2,048 - 100 free GB) × $0.09` | $175.32 |
| Cross-AZ data transfer | `512 GB × 2 directions × $0.01` | $10.24 |
| S3 Standard storage | `5,120 GB × $0.023` | $117.76 |
| S3 PUT requests | `500,000 / 1,000 × $0.005` | $2.50 |
| S3 GET requests | `2,000,000 / 1,000 × $0.0004` | $0.80 |
| **Total** | **Sum of line items** | **$1,380.93** |

S3 Standard-IA retrieval starts at $0 in the baseline and appears only when lifecycle tiering is turned on.

### Cost optimization strategies

Savings below are **isolated** estimates when only that one lever is enabled; combined savings are different because discounts are applied sequentially. Shares and the 20% Savings Plan discount are **scenario assumptions**, not live rate quotes.

| Optimization | Mathematical change | Isolated USD/month saved | Baseline % | Trade-off / SLA impact |
| --- | --- | ---: | ---: | --- |
| Right-size EC2 | Replace `$0.1664/hr` with `$0.0832/hr`, all 4 instances | $242.94 | 17.59% | Must validate memory, p95/p99 latency, credit behavior and peak CPU; keep two AZs. |
| 1-year Compute Savings Plan | Apply an **assumed** 20% discount to the **current optimized EC2 cost only** | $97.18 | 7.04% | Long-term hourly spend commitment; discount must be checked with an actual AWS Pricing Calculator quote. |
| S3 gateway VPC endpoint | Assume **40% of NAT-processed GB** can avoid NAT; NAT hourly charges **stay** | $55.30 | 4.00% | Confirm route tables and actual S3 bytes. Does not remove internet egress charges. |
| S3 Standard-IA lifecycle | Put **30%** of S3 storage in Standard-IA, include modeled IA GET and retrieval fees | $15.44 | 1.12% | Cold data only; 30-day minimum, 128-KB billable minimum and lifecycle transition fees need further validation. |
| Response compression / caching | Assume **20% lower billable internet egress GB** at same API count | $36.86 | 2.67% | Monitor payload sizes, latency, CPU and cache correctness; does not falsely pretend CloudFront is free. |

**All five on together** (using the scenario assumptions): **$981.80 optimized/month; $399.13 savings/month; 28.90% savings.** This leaves the production DB Multi-AZ and both NAT gateways provisioned. The savings model is *not* a guarantee of performance or availability; before production use validate p95 latency, error rates, traffic shape and failure recovery.

## Calculator math and constraints

- **Baseline** = sum of every bill-of-materials baseline line item; it **never changes** when a lever is toggled.
- **Optimized** = sum of recomputed line items after the chosen levers are applied.
- **Savings** = Baseline − Optimized; **Percentage saved** = Savings / Baseline × 100.
- **EC2 optimized** = `4 × 730 × (right-size ? 0.0832 : 0.1664) × (Savings Plan ? 0.80 : 1)`; no discount stacking error.
- **NAT processed** = `NAT_GB × (S3 gateway endpoint ? 0.60 : 1)`; hourly charge for both gateways is unchanged.
- **Internet egress** = `max(0, outbound_GB × (compression ? 0.8 : 1) − 100) × $0.09`. The shared first 100 GB free is assumed unused elsewhere in this account.
- **S3 tiered storage** = `70% × S3_GB × $0.023 + 30% × S3_GB × $0.0125`, plus modeled Standard-IA GET charges (1% of S3 GET requests) and up to 50 GB/month retrieval at `$0.01/GB`, when enabled. Transition request fees and object-size edge cases are not priced; review before migration.
- **Unit cost per 10,000 requests** = `monthly total / monthly API requests × 10,000`; cost per daily user = `optimized monthly / daily active users`. If the divisor is zero the dashboard shows `N/A`, not NaN.
- Inputs are clamped to nonnegative finite numbers. Large values remain bounded, with no automatic scaling of instances; the dashboard intentionally shows how fixed costs remain when traffic is zero. The **Reset** button restores the original inputs and turns all levers off.

**Explicit exclusions:** tax, AWS Support, load balancer capacity/LCUs, advanced monitoring and log ingestion, backup storage over allowances, CPU credit overages, storage lifecycle transition requests, S3 small-object minimums, extra RDS provisioned IOPS/throughput (assumed not needed), application license fees, inter-Region traffic, CDN/service charges, and unusual AWS pricing tiers. These could increase real costs. Use the AWS Pricing Calculator with current region-specific rates before making a purchasing decision.

## AI disclosure, exact prompt, and pricing audit

**Tool used:** OpenAI ChatGPT (GPT-6). The assistant generated the starter dashboard and scenario formulas from the instructor assignment text and this exact user message:

> now this one  
> remember dont do extra shit

The user also attached the complete instructor assignment titled **“FinOps Architecture: Cost Modeling, Waste Analysis, and Optimization Modeling”** on December 10, 2026. That attached assignment is the source of requirements; its *sample student prompt* was not separately submitted to ChatGPT as an actual prompt. We did not invent a back-and-forth of nonexistent user prompts or claim an AI-proposed incorrect price was actually observed.

**Audit record (actual adjustments/checks):**

1. **Avoided a made-up price list.** Used AWS EC2 published t3.xlarge `$0.1664/hr` and t3.large `$0.0832/hr`; AWS VPC published NAT `$0.045/hr` and `$0.045/GB`; AWS S3 storage/request pricing; AWS EC2 data transfer pricing and free-tier transfer allowance. RDS exact class and gp3 unit-price values were cross-checked against *published AWS Price List-derived listings* and AWS's official RDS service-pricing rules. This model is labeled **price snapshot/estimate**, not a certified live AWS Calculator export.
2. **Added hidden line items** the simple prompt might miss: NAT gateway **hourly + processed GB**, two AZs of NAT, bidirectional inter-AZ costs, separate RDS Multi-AZ gp3 cost, EC2 EBS gp3, S3 operation fees and egress that is not eliminated by a VPC endpoint.
3. **Corrected dangerous “optimization” logic**: kept the Multi-AZ database, avoided Spot on a stateful primary DB, kept two NAT gateways for AZ resilience, and treated right-sizing as conditional on performance tests.
4. **Avoided false Savings Plan math** by applying the illustrative **20% only to current EC2 spend**, **after** right-sizing, and not double counting the discounts.
5. **Accounted for IA retrieval and request charges** rather than simply marking all archived bytes as cheaper free-access storage. Explicitly identified unmodeled transition fees.

### Pricing sources (checked December 10, 2026)

- [AWS EC2 instance rates: T3 t3.xlarge and t3.large](https://docs.aws.amazon.com/prescriptive-guidance/latest/optimize-costs-microsoft-workloads/right-size-selection.html) — `$0.1664/hr`, `$0.0832/hr` in us-east-1.
- [Amazon VPC pricing (NAT gateway)](https://aws.amazon.com/vpc/pricing/) — `$0.045/hr` and `$0.045/GB` in us-east-1.
- [AWS S3 pricing](https://aws.amazon.com/s3/pricing/) — `S3 Standard $0.023/GB`, PUT `$0.005/1000`, GET `$0.0004/1000`, IA class and retrieval charges.
- [AWS EC2 data transfer pricing](https://aws.amazon.com/ec2/pricing/on-demand/) — first 100 GB monthly internet egress free (shared allowance), subsequent `$0.09/GB` initial tier, inter-AZ `$0.01/GB` each directional transfer leg.
- [AWS RDS PostgreSQL pricing](https://aws.amazon.com/rds/postgresql/pricing/) and [RDS Multi-AZ billing](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_OnDemandDBInstances.html) — standby and storage are not free.
- [AWS Price List-derived RDS Multi-AZ db.m5.large listing](https://beamreach.ai/docs/aws-usage-types/rds/multi-azusage-instance-type.html) — `$0.356/hr`, us-east-1, checked Dec 2, 2026 (secondary replication of AWS price list).
- [AWS Price List-derived RDS gp3 Multi-AZ storage listing](https://clowdey.ai/aws-bill/rds/rds-multi-az-gp3-storage/) — `$0.23/GB-month`, us-east-1, checked Nov 2026 (secondary replication of AWS price list).
- [S3 gateway endpoint documentation](https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html) — no additional charge for S3 gateway endpoints.
- [AWS Compute Savings Plans](https://aws.amazon.com/savingsplans/compute-pricing/) — requires a commitment; the specific **20%** here is an assumption, not AWS-verified discount.

## QA test summary

Automated, via `npm test` in the creation environment: **10 passed, 0 failed**. Coverage: baseline sum; right-sizing; compounded discount; NAT endpoint not removing fixed NAT or internet transfer; IA retrieval costs; savings identity across **all 32 combinations** of five toggles; zero traffic and zero denominators; malformed, negative, and very large inputs; reset-to-baseline calculation; 100-GB internet transfer threshold.

**Browser QA to run on your own computer:** With Chrome DevTools open, confirm the dashboard updates without refresh; inspect Console and Network (no runtime errors or missing assets); set traffic to zero, negative values, 10,000,000 daily users, then Reset; check desktop 1920×1080 and a 375px/320px mobile viewport. Record the *actual* results and don't mark a test passed until observed.

## Submission

This assignment **does require** a public Live Demo URL, a GitHub repo URL, and a **5–7 minute webcam + screen recording**, with timestamps. The links cannot be supplied until you publish and record. No video script is included in this project.
