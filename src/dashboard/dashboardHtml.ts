export const dashboardHtml = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AI Growth OS — Dashboard</title>
<style>
:root{font-family:Inter,Segoe UI,Arial,sans-serif;color:#172033;background:#f4f6fa;font-synthesis:none}
*{box-sizing:border-box}body{margin:0}header{background:#101b32;color:#fff;padding:22px 28px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
h1{font-size:22px;margin:0}header p{margin:5px 0 0;color:#c5d0e4;font-size:13px}
main{max-width:1400px;margin:0 auto;padding:24px;display:grid;gap:18px}
.panel{background:#fff;border:1px solid #e1e6ef;border-radius:14px;padding:18px;box-shadow:0 2px 8px rgba(20,35,60,.04)}
.panel h2{font-size:16px;margin:0 0 14px}.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.stat{padding:16px;border:1px solid #e6eaf1;border-radius:12px}.stat span{display:block;color:#64748b;font-size:12px}.stat strong{display:block;font-size:26px;margin-top:6px}
.grid{display:grid;grid-template-columns:1.25fr .75fr;gap:18px}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
input,select{border:1px solid #cbd5e1;border-radius:8px;padding:10px 11px;font:inherit;background:#fff;min-width:0}
input:focus,select:focus{outline:2px solid #bfdbfe;border-color:#60a5fa}
button{border:0;border-radius:8px;background:#2458b7;color:#fff;padding:10px 14px;font:inherit;font-weight:600;cursor:pointer}
button:disabled{background:#aab5c7;cursor:not-allowed}
.secondary{background:#e9eef7;color:#23324b}.muted{color:#64748b;font-size:12px}
.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;min-width:760px}th,td{text-align:left;padding:11px 9px;border-bottom:1px solid #edf0f5;font-size:13px;vertical-align:top}th{color:#64748b;font-weight:600;background:#fafbfc}
td a{color:#2458b7;text-decoration:none}.status{display:inline-block;padding:4px 8px;border-radius:20px;background:#edf2f8;color:#334155;font-size:11px}
.status.ok{background:#e7f7ee;color:#166534}.status.blocked{background:#fff1f2;color:#9f1239}.status.warn{background:#fff7e6;color:#92400e}
.providers{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.provider{border:1px solid #e7ebf2;border-radius:9px;padding:10px;font-size:12px;display:flex;justify-content:space-between;gap:8px}
#detail{white-space:normal;overflow-wrap:anywhere}.detail-line{margin:8px 0;font-size:13px}.detail-line b{color:#475569}
.notice{background:#fff8e8;border:1px solid #f2d8a3;color:#7c4a03;padding:12px;border-radius:10px;font-size:13px;line-height:1.45}
#message{min-height:18px;font-size:12px;color:#475569}
@media(max-width:900px){.grid{grid-template-columns:1fr}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:520px){main{padding:12px}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}header{padding:18px}}
</style>
</head>
<body>
<header>
 <div><h1>AI Growth OS</h1><p>Business discovery · AI qualification · Shared CRM</p></div>
 <div class="row"><span id="systemStatus" class="status warn">Checking system…</span><button class="secondary" id="refreshBtn">Refresh</button></div>
</header>
<main>
 <section class="stats">
  <div class="stat"><span>Total leads</span><strong id="totalLeads">—</strong></div>
  <div class="stat"><span>Qualified</span><strong id="qualifiedLeads">—</strong></div>
  <div class="stat"><span>Needs review</span><strong id="reviewLeads">—</strong></div>
  <div class="stat"><span>With website candidate</span><strong id="websiteLeads">—</strong></div>
 </section>
 <section class="panel">
  <h2>System readiness</h2>
  <div id="gateNotice" class="notice">Checking zero-cost provider and model readiness…</div>
  <p class="muted">The dashboard will never bypass the backend zero-cost gate. A key alone does not prove that its account is on a free plan.</p>
  <div class="providers" id="providerList"></div>
 </section>
 <section class="grid">
  <div class="panel">
   <div class="row" style="justify-content:space-between;margin-bottom:12px">
    <h2 style="margin:0">Shared CRM leads</h2>
    <div class="row"><input id="leadSearch" placeholder="Search businesses…" aria-label="Search businesses"><button id="searchBtn">Search</button><button class="secondary" id="clearBtn">Clear</button></div>
   </div>
   <div class="table-wrap">
    <table><thead><tr><th>Business</th><th>Category</th><th>Website</th><th>Public contact candidates</th><th>CRM status</th></tr></thead>
    <tbody id="leadRows"><tr><td colspan="5" class="muted">Loading leads…</td></tr></tbody></table>
   </div>
   <div class="row" style="justify-content:space-between;margin-top:12px"><span id="pageInfo" class="muted"></span><div class="row"><button class="secondary" id="prevBtn">Previous</button><button class="secondary" id="nextBtn">Next</button></div></div>
  </div>
  <aside class="panel">
   <h2>Lead details</h2><div id="detail" class="muted">Select a lead to inspect its source evidence and CRM status.</div>
  </aside>
 </section>
 <section class="panel">
  <h2>Discovery controls</h2>
  <div class="notice">V4 discovery is intentionally paused until the selected search provider's free-plan status and no-charge hard stop are verified. This page will not start a paid or unverified search.</div>
  <div class="row" style="margin-top:12px">
   <input id="city" placeholder="City (for example, Bengaluru)" disabled>
   <input id="categories" placeholder="Business categories (comma separated)" disabled>
   <select id="opportunity" disabled><option>Website development</option><option>SEO improvement</option><option>Both</option></select>
   <button id="startDiscovery" disabled>Start discovery — blocked</button>
  </div>
  <p class="muted">Once the provider gate is legitimately opened and the V4 workflow is tested locally, these controls can be connected to the n8n webhook.</p>
 </section>
 <p id="message"></p>
</main>
<script>
(function(){
 const PAGE_SIZE=50; let offset=0; let selected=null; let currentLeads=[];
 const el=id=>document.getElementById(id);
 const esc=value=>String(value==null?'':value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const safeUrl=value=>{try{const u=new URL(String(value));return (u.protocol==='http:'||u.protocol==='https:')?u.href:''}catch{return ''}};
 const setMessage=text=>{el('message').textContent=text||''};
 async function getJson(url){const response=await fetch(url,{headers:{'Accept':'application/json'}});if(!response.ok)throw new Error('HTTP '+response.status+' for '+url);return response.json()}
 async function loadStats(){const s=await getJson('/dashboard/stats');el('totalLeads').textContent=s.total??0;el('qualifiedLeads').textContent=s.qualified??0;el('reviewLeads').textContent=s.needsReview??0;el('websiteLeads').textContent=s.withWebsite??0}
 async function loadProviders(){
  const data=await getJson('/providers/quotas'); const gate=data.zeroCostGate||{};
  const ready=gate.verified===true&&Array.isArray(gate.eligibleProviders)&&gate.eligibleProviders.length>0&&gate.modelsVerified===true&&Array.isArray(gate.eligibleModels)&&gate.eligibleModels.length>0;
  el('systemStatus').textContent=ready?'Ready for gated tests':'Discovery safely paused';el('systemStatus').className='status '+(ready?'ok':'blocked');
  el('gateNotice').textContent=ready?'The backend reports a verified zero-cost provider and model allowlist. Keep the first test small and supervised.':'Zero-cost gate is closed. '+(gate.reason||'No search provider has been approved yet. AI model allowlist is separate.');
  const providers=Array.isArray(data.providerAvailability)?data.providerAvailability:[];
  el('providerList').innerHTML=providers.map(p=>'<div class="provider"><span>'+esc(p.name)+'</span><span class="status '+(p.enabledByZeroCostAllowlist&&p.locallyAvailable?'ok':'blocked')+'">'+(p.enabledByZeroCostAllowlist&&p.locallyAvailable?'Allowlisted':'Blocked')+'</span></div>').join('')||'<div class="muted">No providers registered.</div>';
 }
 function statusOf(lead){return String(lead.metadata?.crmStatus||lead.metadata?.lifecycleStage||'new')}
 function renderRows(){
  if(!currentLeads.length){el('leadRows').innerHTML='<tr><td colspan="5" class="muted">No leads found.</td></tr>';return}
  el('leadRows').innerHTML=currentLeads.map((lead,index)=>{
   const url=safeUrl(lead.website);const contact=[lead.email,lead.phone].filter(Boolean).map(esc).join('<br>');
   return '<tr><td><a href="#" data-index="'+index+'">'+esc(lead.name)+'</a><div class="muted">'+esc(lead.address||'Address not recorded')+'</div></td><td>'+esc(lead.category)+'</td><td>'+(url?'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">Candidate link</a>':'<span class="muted">Not verified / not found</span>')+'</td><td>'+(contact||'<span class="muted">None recorded</span>')+'</td><td><span class="status">'+esc(statusOf(lead))+'</span></td></tr>';
  }).join('');
  el('leadRows').querySelectorAll('a[data-index]').forEach(a=>a.addEventListener('click',event=>{event.preventDefault();showDetail(currentLeads[Number(a.dataset.index)]);}));
 }
 async function loadLeads(){
  const query=el('leadSearch').value.trim();const url='/leads?limit='+PAGE_SIZE+'&offset='+offset+(query?'&search='+encodeURIComponent(query):'');
  currentLeads=await getJson(url);renderRows();el('pageInfo').textContent='Showing '+(currentLeads.length?offset+1:0)+'–'+(offset+currentLeads.length);
  el('prevBtn').disabled=offset===0;el('nextBtn').disabled=currentLeads.length<PAGE_SIZE;
 }
 function showDetail(lead){
  selected=lead;const website=safeUrl(lead.website);const metadata=lead.metadata||{};
  const evidence=metadata.sourceEvidence||metadata.sourceUrl||'No source URL recorded';
  const status=statusOf(lead);
  el('detail').innerHTML='<div class="detail-line"><b>Business</b><br>'+esc(lead.name)+'</div>'+
   '<div class="detail-line"><b>Address</b><br>'+esc(lead.address||'Not recorded')+'</div>'+
   '<div class="detail-line"><b>Website candidate</b><br>'+(website?'<a href="'+esc(website)+'" target="_blank" rel="noopener noreferrer">'+esc(website)+'</a>':'Not found in current source; absence is not confirmed')+'</div>'+
   '<div class="detail-line"><b>Email candidate</b><br>'+esc(lead.email||'Not found')+'</div>'+
   '<div class="detail-line"><b>Phone candidate</b><br>'+esc(lead.phone||'Not found')+'</div>'+
   '<div class="detail-line"><b>Discovery source</b><br>'+esc(lead.source||'Unknown')+'</div>'+
   '<div class="detail-line"><b>Evidence</b><br>'+(safeUrl(evidence)?'<a href="'+esc(safeUrl(evidence))+'" target="_blank" rel="noopener noreferrer">Open source evidence</a>':esc(evidence))+'</div>'+
   '<div class="detail-line"><b>Outreach eligibility</b><br>'+esc(metadata.outreachEligibility||'blocked')+'</div>'+
   '<div class="detail-line"><b>Consent</b><br>'+esc(metadata.consentStatus||'not recorded')+'</div>'+
   '<div class="detail-line"><b>CRM status</b><br><select id="crmStatus"><option value="new">New</option><option value="qualified">Qualified</option><option value="needs_review">Needs review</option></select> <button id="saveStatus">Save</button></div>'+
   '<p class="muted">Changing CRM status does not verify consent or enable outreach. Communication automation remains separate.</p>';
  el('crmStatus').value=status;
  el('saveStatus').addEventListener('click',saveStatus);
 }
 async function saveStatus(){
  if(!selected)return;const next=el('crmStatus').value;
  try{const response=await fetch('/leads/'+encodeURIComponent(selected.id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({metadata:{crmStatus:next}})});
   if(!response.ok)throw new Error('HTTP '+response.status);selected.metadata=Object.assign({},selected.metadata,{crmStatus:next});setMessage('CRM status updated. Outreach remains blocked until separately verified.');await loadStats();await loadLeads();showDetail(selected);
  }catch(error){setMessage('Could not update status: '+error.message)}
 }
 async function refresh(){try{setMessage('Refreshing…');await Promise.all([loadStats(),loadProviders(),loadLeads()]);setMessage('Dashboard refreshed.')}catch(error){el('systemStatus').textContent='Backend unavailable';el('systemStatus').className='status blocked';setMessage('Could not load dashboard: '+error.message)}}
 el('refreshBtn').addEventListener('click',refresh);
 el('searchBtn').addEventListener('click',()=>{offset=0;loadLeads().catch(e=>setMessage(e.message))});
 el('clearBtn').addEventListener('click',()=>{el('leadSearch').value='';offset=0;loadLeads().catch(e=>setMessage(e.message))});
 el('prevBtn').addEventListener('click',()=>{offset=Math.max(0,offset-PAGE_SIZE);loadLeads().catch(e=>setMessage(e.message))});
 el('nextBtn').addEventListener('click',()=>{offset+=PAGE_SIZE;loadLeads().catch(e=>setMessage(e.message))});
 el('leadSearch').addEventListener('keydown',event=>{if(event.key==='Enter'){offset=0;loadLeads().catch(e=>setMessage(e.message))}});
 refresh();
})();
</script>
</body>
</html>`;
