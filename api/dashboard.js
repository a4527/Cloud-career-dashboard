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
const perTech=new Map();
confirmed.forEach(j=>{const a=new Set(j.required),b=new Set(j.preferred),c=new Set(j.mentioned);const all=new Set([...j.stack,...a,...b,...c]);for(const t of all){let p=perTech.get(t)||{name:t,required:0,preferred:0,mentioned:0};if(a.has(t))p.required++;else if(b.has(t))p.preferred++;else p.mentioned++;perTech.set(t,p)}});
return {asOf:today,totals:{active:active.length,all:jobs.length,verified:confirmed.length,unverified:jobs.length-confirmed.length,activeUnknown:confirmed.filter(j=>j.status==='모집 중'&&!j.deadline).length},experience:[...map].map(([name,count])=>({name,count})),roles:tally(types,'roles'),duties:tally(normalizedDuties,'duties'),skills:[...perTech.values()].sort((a,b)=>(b.required+b.preferred+b.mentioned)-(a.required+a.preferred+a.mentioned)),traits:tally(confirmed,'traits'),coverage:{duties:confirmed.filter(j=>j.duties.length).length,traits:confirmed.filter(j=>j.traits.length).length,skills:confirmed.filter(j=>j.stack.length||j.required.length||j.preferred.length||j.mentioned.length).length}};
}
export default async function handler(req,res){res.setHeader('Cache-Control','public, s-maxage=60, stale-while-revalidate=300');if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});if(!process.env.NOTION_TOKEN||!process.env[ID_KEY])return res.status(503).json({error:'Notion environment variables missing'});try{const rows=await queryAll(process.env[ID_KEY],process.env.NOTION_TOKEN);return res.status(200).json(aggregate(rows))}catch(err){console.error(err);return res.status(502).json({error:'Notion API request failed'})}}
