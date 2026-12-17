import { FastifyInstance } from 'fastify';

const DASHBOARD_HTML = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AI Growth OS — Research Dashboard</title>
<style>
:root{font-family:Inter,system-ui,Segoe UI,sans-serif;color:#172033;background:#f5f7fb}
*{box-sizing:border-box}body{margin:0}.top{background:#14243a;color:white;padding:22px max(20px,calc((100% - 1180px)/2))}
h1{font-size:23px;margin:0 0 5px}.sub{color:#c5d2e2;font-size:13px}
main{max-width:1180px;margin:24px auto;padding:0 18px}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.card,.panel{background:white;border:1px solid #e3e8f0;border-radius:12px;padding:16px;box-shadow:0 2px 8px #18243a08}
.metric{font-size:26px;font-weight:700;margin-top:8px}.muted{color:#64748b;font-size:13px}
.panels{display:grid;grid-template-columns:1fr 1.3fr;gap:14px;margin-top:14px}
h2{font-size:16px;margin:0 0 14px}label{display:block;font-size:13px;font-weight:600;margin:10px 0 5px}
input,select,button{font:inherit;border-radius:8px;padding:10px;border:1px solid #cbd5e1;width:100%}
button{background:#2457d6;color:white;border:0;font-weight:650;cursor:pointer;margin-top:12px}
button.secondary{background:#eaf0ff;color:#2446a5;width:auto;margin:0;padding:7px 10px}
.row{display:flex;gap:8px;align-items:center}.row input{flex:1}
.list{display:grid;gap:8px}.item{border:1px solid #e5eaf1;border-radius:9px;padding:11px}
.item strong{display:block}.status{font-size:12px;color:#53657c;margin-top:4px}
.results{max-height:430px;overflow:auto}.notice{margin:12px 0;padding:10px;border-radius:8px;background:#eef4ff;color:#25427c;font-size:13px}
.error{background:#fff0f0;color:#9c2424}.ok{color:#18734b}
@media(max-width:760px){.grid{grid-template-columns:repeat(2,1fr)}.panels{grid-template-columns:1fr}}
</style></head>
<body><header class="top"><h1>AI Growth OS</h1><div class="sub">Phase 1 · Search & Research Engine</div></header>
<main>
<div class="row"><div style="flex:1"><div class="muted">Local control panel · data stays in your configured database</div></div><button class="secondary" id="refresh">Refresh</button></div>
<div id="notice" class="notice">Connecting to the local research engine…</div>
<section class="grid">
<div class="card"><div class="muted">Engine</div><div class="metric" id="health">—</div></div>
<div class="card"><div class="muted">Enabled providers</div><div class="metric" id="leadCount">—</div></div>
<div class="card"><div class="muted">Research tasks</div><div class="metric" id="taskCount">—</div></div>
<div class="card"><div class="muted">Review queue</div><div class="metric" id="reviewCount">—</div></div>
</section>
<section class="panels">
<div class="panel"><h2>Start research</h2>
<form id="researchForm">
<label for="query">What should we research?</label><input id="query" required maxlength="500" placeholder="e.g. dental clinics">
<label for="location">Location</label><input id="location" required maxlength="200" placeholder="e.g. Bengaluru, India">
<label for="category">Category (optional)</label><input id="category" maxlength="100" placeholder="e.g. healthcare">
<label for="maxLeads">Maximum results</label><input id="maxLeads" type="number" min="1" max="2500" value="50">
<button type="submit">Start research</button></form>
<hr style="border:0;border-top:1px solid #e5eaf1;margin:18px 0">
<h2>API access (optional)</h2><div class="muted">Only needed if you configured API_ACCESS_TOKEN. Stored for this browser tab only.</div>
<div class="row" style="margin-top:8px"><input id="token" type="password" autocomplete="off" placeholder="Bearer token"><button class="secondary" id="saveToken">Use token</button></div>
</div>
<div class="panel"><h2>Research tasks</h2><div id="tasks" class="list results"><div class="muted">Loading…</div></div></div>
</section>
<section class="panels">
<div class="panel"><h2>Search saved results and inspect evidence</h2><form id="searchForm"><div class="row"><input id="search" maxlength="500" placeholder="Search businesses or research results"><button class="secondary" type="submit">Search</button></div></form><div id="leads" class="list results" style="margin-top:12px"></div><div id="evidence" class="list" style="margin-top:12px"></div></div>
<div class="panel"><h2>Provider usage</h2><div id="quotas" class="list"><div class="muted">Loading…</div></div><h2 style="margin-top:20px">Review queue</h2><div id="reviews" class="list results"></div></div>
</section>
</main>
<script>
const $=id=>document.getElementById(id);let token=sessionStorage.getItem('agos_token')||'';let trackedTaskIds=JSON.parse(sessionStorage.getItem('agos_tasks')||'[]');
$('token').value=token;
function headers(){return token?{'Authorization':'Bearer '+token}:{}}
async function api(path,options={}){const response=await fetch(path,{...options,headers:{...headers(),...(options.headers||{})}});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||('Request failed: '+response.status));return data}
function showError(error){$('notice').className='notice error';$('notice').textContent=error.message||String(error)}
function safe(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function safeUrl(value){try{const url=new URL(String(value));return url.protocol==='http:'||url.protocol==='https:'?safe(url.toString()):''}catch{return ''}}
async function refresh(){
try{
const [health,pendingTasks,reviews,quotas]=await Promise.all([api('/health'),api('/research/tasks'),api('/leads/review-queue'),api('/providers/quotas')]);
const trackedTasks=await Promise.all(trackedTaskIds.map(id=>api('/research/tasks/'+encodeURIComponent(id)).catch(()=>null)));
const tasks=[...new Map([...pendingTasks,...trackedTasks.filter(Boolean)].map(t=>[t.id,t])).values()].sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
$('health').textContent=health.status==='ok'?'Online':'Check';$('leadCount').textContent=Array.isArray(quotas)?quotas.length:'0';$('taskCount').textContent=tasks.length;$('reviewCount').textContent=Array.isArray(reviews)?reviews.length:'—';
$('tasks').innerHTML=tasks.length?tasks.map(t=>'<div class="item"><strong>'+safe(t.query)+' · '+safe(t.location)+'</strong><div class="status">Status: '+safe(t.status)+' · Updated: '+safe(t.updated_at||t.created_at)+' · Attempts: '+safe(t.attempt_count||0)+'</div>'+(t.last_error?'<div class="status">'+safe(t.last_error)+'</div>':'')+'</div>').join(''):'<div class="muted">No tracked research tasks yet.</div>';
$('reviews').innerHTML=reviews.length?reviews.slice(0,30).map(l=>'<div class="item"><strong>'+safe(l.name)+'</strong><div class="status">'+safe(l.category)+' · '+safe(l.verification_status)+'</div></div>').join(''):'<div class="muted">Nothing waiting for review.</div>';
$('quotas').innerHTML=Array.isArray(quotas)&&quotas.length?quotas.map(q=>'<div class="item"><strong>'+safe(q.name)+'</strong><div class="status">'+safe(q.usedToday)+' / '+safe(q.dailyLimit)+' used today · Remaining: '+safe(q.remaining)+'</div></div>').join(''):'<div class="muted">No discovery providers are currently enabled. This is expected until free-plan verification is complete.</div>';
$('notice').className='notice';$('notice').textContent='Connected. Research data and provider settings are shown from the local engine.';
}catch(e){showError(e)}
}
async function loadEvidence(id){try{const records=await api('/leads/'+encodeURIComponent(id)+'/evidence');$('evidence').innerHTML='<h2>Evidence record</h2>'+(records.length?records.map(e=>'<div class="item"><strong>'+safe(e.provider)+' · '+(e.crawlSuccess?'Crawl succeeded':'Crawl failed')+'</strong><div class="status">Fetched: '+safe(e.fetchedAt)+' · Page: '+safe(e.pageTitle||'—')+'</div><div class="status">Discovery URL: '+safe(e.discoveryUrl||'—')+'</div><div class="status">Fetched URL: '+safe(e.fetchedUrl||'—')+'</div><div class="status">Content SHA-256: '+safe(e.contentSha256||'—')+'</div><div class="status">Structured entities: '+safe(JSON.stringify(e.structuredEntities||[]))+'</div><div class="status">Field evidence pointers: '+safe(JSON.stringify(e.fieldEvidence||{}))+'</div><div class="status">Extractor version: '+safe(e.extractorVersion||'not recorded')+'</div><div class="status">Security decisions: '+safe(JSON.stringify(e.securityDecisions||{}))+'</div></div>').join(''):'<div class="muted">No crawl evidence is recorded for this result.</div>')}catch(err){showError(err)}}
$('saveToken').onclick=()=>{token=$('token').value.trim();sessionStorage.setItem('agos_token',token);refresh()};
$('refresh').onclick=refresh;
$('researchForm').onsubmit=async e=>{e.preventDefault();try{const result=await api('/research/tasks',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({query:$('query').value.trim(),location:$('location').value.trim(),category:$('category').value.trim()||undefined,maxLeads:Number($('maxLeads').value)})});trackedTaskIds=[result.id,...trackedTaskIds.filter(id=>id!==result.id)].slice(0,25);sessionStorage.setItem('agos_tasks',JSON.stringify(trackedTaskIds));await refresh();$('notice').className='notice';$('notice').textContent='Research task submitted. Task ID: '+result.id+' · Status: '+result.status}catch(err){showError(err)}};
$('searchForm').onsubmit=async e=>{e.preventDefault();try{const data=await api('/leads?limit=100&search='+encodeURIComponent($('search').value.trim()));$('leads').innerHTML=data.length?data.map(l=>'<div class="item"><strong>'+safe(l.name)+'</strong><div class="status">'+safe(l.category)+' · '+safe(l.address)+' · '+safe(l.verification_status)+' · Source: '+safe(l.source||'unknown')+'</div><button class="secondary" type="button" data-evidence="'+safe(l.id)+'">Inspect evidence</button>'+((String(l.source||'').toLowerCase().includes('geoapify')||String(l.metadata?.providerAttribution?.label||'').toLowerCase().includes('geoapify'))?'<div class="status">Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">Geoapify</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a></div>':'')+(safeUrl(l.website)?'<div><a href="'+safeUrl(l.website)+'" target="_blank" rel="noopener noreferrer">Website</a></div>':'')+'</div>').join(''):'<div class="muted">No matching results.</div>';document.querySelectorAll('[data-evidence]').forEach(button=>button.addEventListener('click',()=>loadEvidence(button.getAttribute('data-evidence'))))}catch(err){showError(err)}};
refresh();
</script></body></html>`;

export function registerDashboard(app: FastifyInstance): void {
  app.get('/', async (_request, reply) => {
    return reply.type('text/html; charset=utf-8').header('Cache-Control', 'no-store').send(DASHBOARD_HTML);
  });
}
