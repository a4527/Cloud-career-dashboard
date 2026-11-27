const ID_KEY='NOTION_JOBS_ID';
const txt=p=>!p?'':p.type==='title'||p.type==='rich_text'?(p[p.type]||[]).map(t=>t.plain_text).join(''):p.type==='select'?(p.select?.name||''):'';
const multi=p=>Array.isArray(p?.multi_select)?[...new Set(p.multi_select.map(t=>t.name).filter(Boolean))]:[];
const prop=(o,k)=>o.properties?.[k];
const dateValue=p=>p?.date?.end||p?.date?.start||null;
function kstToday(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
async function queryAll(id,token){let cursor,rows=[];do{const response=await fetch('https://api.notion.com/v1/data_sources/'+encodeURIComponent(id)+'/query',{method:'POST',headers:{Authorization:'Bearer '+token,'Notion-Version':'2025-09-03','Content-Type':'application/json'},body:JSON.stringify({page_size:100,...cursor?{start_cursor:cursor}:{}})});if(!response.ok)throw Error('Notion '+response.status+': '+(await response.text()).slice(0,200));const result=await response.json();rows.push(...(result.results||[]));cursor=result.has_more?result.next_cursor:null}while(cursor&&rows.length<5000);return rows;}
function tally(rows,key){const map=new Map();rows.forEach(j=>(j[key]||[]).forEach(name=>map.set(name,(map.get(name)||0)+1)));return [...map].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ko'));}
// Normalize varied job titles without changing the original Notion properties.
function roleCategory(value){
  const s=(value||'').toLowerCase().replace(/[\s_\-]+/g,'');
  if(/보안|정보보호|개인정보보호|security|secops|devsecops/.test(s))return '보안·DevSecOps';
  if(/devops|sre|site reliability/.test(s))return 'DevOps·SRE';
  if(/technicalarchitect|solutionarchitect|solutionsarchitect|cloudsa|솔루션아키텍트|기술아키텍트|클라우드아키텍트|architect/.test(s)||/(^|[^a-z])sa([^a-z]|$)/.test(value.toLowerCase()))return 'SA & Technical Architect';
  if(/ai플랫폼|mlops|machinelearning|aiinfra|인공지능플랫폼/.test(s))return 'AI 플랫폼·MLOps';
  if(/cloud|클라우드|infra|인프라|platformengineer|플랫폼엔지니어/.test(s))return '클라우드 엔지니어·인프라';
  return '기타 직무';
}
// Count a broad duty group once per job, even when multiple detailed tags match.
const dutyGroups={
  '인프라 설계·구축':['인프라 설계','인프라 구축','클라우드 보안 아키텍처'],
  '인프라·시스템 운영':['인프라 운영','시스템 운영'],
  '자동화·CI/CD':['인프라 자동화','CI/CD 구축','CI/CD 표준화'],
  '모니터링·장애 대응':['모니터링','장애 대응'],
  '보안·컨설팅':['정보보호 컨설팅','DevSecOps 관리체계 구축','보안 솔루션 기술 지원'],
  'AI 플랫폼 운영':['AI 플랫폼 운영']
};
function dutyCategories(duties){
  const result=new Set();
  for(const duty of duties||[]){
    const group=Object.keys(dutyGroups).find(name=>dutyGroups[name].includes(duty));
    result.add(group||'기타 업무');
  }
  return [...result];
}

const techCategories=[
  {name:'클라우드 플랫폼',match:['AWS','Azure','GCP','Google Cloud','Amazon Web Services']},
  {name:'컨테이너·오케스트레이션',match:['Docker','Kubernetes','K8s','EKS','ECS','Helm','OpenShift','Containerd']},
  {name:'IaC·자동화',match:['IaC','Infrastructure as Code','Terraform','Ansible','Pulumi','CloudFormation','CDK','AWS CDK']},
  {name:'버전 관리·CI/CD·GitOps',match:['Git','GitOps','CI/CD','CICD','Continuous Integration','Continuous Delivery','GitHub Actions','GitLab CI','Jenkins','ArgoCD','Argo CD','FluxCD','CodePipeline','CodeBuild','CodeDeploy']},
  {name:'모니터링·관측성',match:['Prometheus','Grafana','CloudWatch','OpenTelemetry','Datadog','ELK','Elastic Stack','Loki','Sentry']},
  {name:'OS·네트워크',match:['Linux','Network','네트워크','Nginx','TCP/IP','VPC','DNS']},
  {name:'프로그래밍',match:['Python','Go','Golang','Java','Bash','Shell','JavaScript','TypeScript','Node.js']},
  {name:'보안·IAM',match:['IAM','DevSecOps','Security','보안','Vault','WAF','Cognito']},
  {name:'데이터·AI 인프라',match:['RDS','PostgreSQL','Redis','MySQL','Kafka','Bedrock','SageMaker','MLOps','MongoDB']}
];
const techAliases={'k8s':'Kubernetes','kubernetes':'Kubernetes','argocd':'Argo CD','argocdgitops':'Argo CD','golang':'Go','googlecloud':'GCP','amazonwebservices':'AWS','awscdk':'AWS CDK','elasticstack':'ELK','nodejs':'Node.js'};
const techKey=s=>String(s||'').toLowerCase().replace(/[^a-z0-9가-힣]/g,'');
const techCategoryIndex=new Map(techCategories.flatMap(g=>g.match.map(t=>[techKey(t),g.name])));
const normalizeTech=s=>techAliases[techKey(s)]||String(s).trim();
function groupSkills(confirmed){
  const buckets=new Map(techCategories.map(g=>[g.name,{name:g.name,count:0,skills:new Map()}]));
  const unknown={name:'기타 기술',count:0,skills:new Map()};
  for(const job of confirmed){
    const required=new Set(job.required.map(normalizeTech)),preferred=new Set(job.preferred.map(normalizeTech)),mentioned=new Set(job.mentioned.map(normalizeTech));
    const names=new Set([...job.stack,...job.required,...job.preferred,...job.mentioned].map(normalizeTech).filter(Boolean));
    const groupsSeen=new Set();
    for(const name of names){
      const groupName=techCategoryIndex.get(techKey(name))||'기타 기술';
      const target=groupName==='기타 기술'?unknown:buckets.get(groupName);
      groupsSeen.add(groupName);
      const entry=target.skills.get(name)||{name,required:0,preferred:0,mentioned:0};
      if(required.has(name))entry.required++;else if(preferred.has(name))entry.preferred++;else entry.mentioned++;
      target.skills.set(name,entry);
    }
    for(const groupName of groupsSeen)(groupName==='기타 기술'?unknown:buckets.get(groupName)).count++;
  }
  const grouped=[...buckets.values(),unknown].filter(g=>g.count>0).map(g=>({
    name:g.name,count:g.count,
    skills:[...g.skills.values()].sort((a,b)=>(b.required+b.preferred+b.mentioned)-(a.required+a.preferred+a.mentioned)||a.name.localeCompare(b.name,'ko'))
  })).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ko'));
  return grouped;
}

function expClass(j) {
  if (j.junior) return '신입 가능';
  const s = (j.experience || '').toLowerCase().replace(/\s/g, '');
  if (!s || s.includes('무관')) return '미확인/무관';
  const m = s.match(/(\d+)(?:년|년차)(이상|~|-)?/);
  if (m) {
    return '경력 ' + m[1] + '년' +
      (m[2] === '이상' || m[2] === '~' || m[2] === '-' ? ' 이상' : '');
  }
  if (s.includes('경력')) return '경력 연차 미상';
  return '미확인/무관';
}
function aggregate(raw){const today=kstToday();const jobs=raw.filter(o=>txt(o.properties?.['기업명']) && txt(o.properties?.['직무'])).map(o=>{const p=o.properties||{};return {junior:p['신입 가능']?.checkbox===true,experience:txt(p['경력 조건']),role:txt(p['직무'])||'미분류',status:txt(p['모집 상태']),verified:txt(p['검증 상태'])==='원문 확인',deadline:dateValue(p['마감일']),duties:multi(p['담당 업무']),traits:multi(p['인재상 키워드']),required:multi(p['필수 역량']),preferred:multi(p['우대 역량']),mentioned:multi(p['기타 언급']),stack:multi(p['기술 스택'])}});
const confirmed=jobs.filter(j=>j.verified);
const active=confirmed.filter(j=>j.status==='모집 중'&&j.deadline&&j.deadline.slice(0,10)>=today);
const experienceOrder=['신입 가능','경력 연차 미상','미확인/무관'];
const map=new Map(experienceOrder.map(k=>[k,0]));jobs.forEach(j=>{const k=expClass(j);map.set(k,(map.get(k)||0)+1)});
const types=jobs.map(j=>({...j,roles:[roleCategory(j.role)]}));
const normalizedDuties=confirmed.map(j=>({...j,duties:dutyCategories(j.duties)}));
const skillGroups=groupSkills(confirmed);
return {asOf:today,totals:{active:active.length,all:jobs.length,verified:confirmed.length,unverified:jobs.length-confirmed.length,activeUnknown:confirmed.filter(j=>j.status==='모집 중'&&!j.deadline).length},experience:[...map].map(([name,count])=>({name,count})),roles:tally(types,'roles'),duties:tally(normalizedDuties,'duties'),skills:skillGroups.flatMap(g=>g.skills),skillGroups,traits:tally(confirmed,'traits'),coverage:{duties:confirmed.filter(j=>j.duties.length).length,traits:confirmed.filter(j=>j.traits.length).length,skills:confirmed.filter(j=>j.stack.length||j.required.length||j.preferred.length||j.mentioned.length).length}};
}
export default async function handler(req,res){res.setHeader('Cache-Control','public, s-maxage=60, stale-while-revalidate=300');if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});if(!process.env.NOTION_TOKEN||!process.env[ID_KEY])return res.status(503).json({error:'Notion environment variables missing'});try{const rows=await queryAll(process.env[ID_KEY],process.env.NOTION_TOKEN);return res.status(200).json(aggregate(rows))}catch(err){console.error(err);return res.status(502).json({error:'Notion API request failed'})}}
