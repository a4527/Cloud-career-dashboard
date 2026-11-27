const IDS = {jobs:'NOTION_JOBS_ID',skills:'NOTION_SKILLS_ID',tech:'NOTION_TECH_ID',companies:'NOTION_COMPANIES_ID',interviews:'NOTION_INTERVIEWS_ID',roadmap:'NOTION_ROADMAP_ID'};
async function readDataSource(id,token){
  const all=[];let cursor;
  do{
    const response=await fetch('https://api.notion.com/v1/data_sources/'+encodeURIComponent(id)+'/query',{
      method:'POST',
      headers:{'Authorization':'Bearer '+token,'Notion-Version':'2025-09-03','Content-Type':'application/json'},
      body:JSON.stringify({page_size:100,...(cursor?{start_cursor:cursor}:{})})
    });
    if(!response.ok){const msg=await response.text();throw new Error('Notion '+response.status+': '+msg.slice(0,260))}
    const data=await response.json();all.push(...(data.results||[]));cursor=data.has_more?data.next_cursor:null;
  }while(cursor && all.length<3000);
  return all;
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','public, s-maxage=60, stale-while-revalidate=300');
  if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
  if(!process.env.NOTION_TOKEN)return res.status(503).json({error:'NOTION_TOKEN must be configured'});
  try{
    const entries=await Promise.all(Object.entries(IDS).map(async ([name,key])=>{
      const id=process.env[key];if(!id)return [name,[]];
      const rows=await readDataSource(id,process.env.NOTION_TOKEN);return [name,rows];
    }));
    return res.status(200).json(Object.fromEntries(entries));
  }catch(e){console.error(e);return res.status(502).json({error:'Notion data retrieval failed; check Integration access, API version and data source IDs'});}
}
