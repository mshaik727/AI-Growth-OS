import { FastifyInstance, FastifyRequest } from 'fastify';
import { getDatabase, LeadDatabase } from '../db';
import { ProviderRegistry, DiscoveryResult } from '../providers';
import { GooglePlacesProvider } from '../providers/GooglePlacesProvider';
import { GeoapifyProvider } from '../providers/GeoapifyProvider';
import { OpenStreetMapProvider } from '../providers/OpenStreetMapProvider';
import { BrightDataSerpProvider } from '../providers/BrightDataSerpProvider';
import { LangSearchProvider } from '../providers/LangSearchProvider';
import { BrightDataWebScraperProvider } from '../providers/BrightDataWebScraperProvider';
import { LocationIqProvider } from '../providers/LocationIqProvider';
import { TavilyProvider } from '../providers/TavilyProvider';
import { SerpApiProvider } from '../providers/SerpApiProvider';
import { CrawlerService } from '../services/CrawlerService';
import { ContentExtractor } from '../services/ContentExtractor';
import { OpenRouterService } from '../services/OpenRouterService';
import { AiGateway } from '../services/AiGateway';
import { OpenRouterAiAdapter } from '../services/AiProviderAdapters';
import { createRuntimeAiGateway } from '../services/AiGatewayRuntime';
import { ResearchOrchestrationService, ResearchResult } from '../services/ResearchOrchestrationService';
import { Lead, LeadInput, LeadModel, normalizeLeadSource, MetadataValidationError } from '../models/Lead';
import { randomUUID } from 'crypto';

const MAX_LEAD_METADATA_BYTES = 64 * 1024;
const LEAD_STRING_LIMITS: Record<string, number> = {
  name: 200, email: 320, phone: 80, website: 2048, address: 500,
  category: 120, description: 4000, source: 100,
};
const LEAD_FIELDS = new Set([
  'name', 'email', 'phone', 'website', 'address', 'latitude',
  'longitude', 'category', 'description', 'source', 'metadata',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function validateLeadPayload(value: unknown, partial: boolean): string | undefined {
  if (!isPlainObject(value)) return 'Request body must be a JSON object';
  const keys = Object.keys(value);
  if (keys.length === 0) return 'Request body must contain at least one supported field';
  const unsupported = keys.find(key => !LEAD_FIELDS.has(key) || (partial && key === 'source'));
  if (unsupported) return partial && unsupported === 'source'
    ? 'Lead source is immutable after creation'
    : `Unsupported lead field: ${unsupported}`;

  if (!partial && (typeof value.name !== 'string' || !value.name.trim())) {
    return 'Name is required';
  }
  if (!partial && value.category !== undefined && typeof value.category !== 'string') {
    return 'Category must be a string';
  }

  for (const [field, maxLength] of Object.entries(LEAD_STRING_LIMITS)) {
    const fieldValue = value[field];
    if (fieldValue === undefined) continue;
    if (typeof fieldValue !== 'string') return `${field} must be a string`;
    if (fieldValue.length > maxLength) return `${field} exceeds the maximum length of ${maxLength}`;
    if ((field === 'name' || field === 'category') && !fieldValue.trim()) return `${field} cannot be empty`;
  }

  if (typeof value.email === 'string' && value.email.length > 0 &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) {
    return 'Email must be a valid email address';
  }
  if (typeof value.website === 'string' && value.website.length > 0) {
    try {
      const parsed = new URL(value.website);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return 'Website must use HTTP or HTTPS';
    } catch {
      return 'Website must be a valid HTTP or HTTPS URL';
    }
  }
  for (const [field, minimum, maximum] of [
    ['latitude', -90, 90], ['longitude', -180, 180],
  ] as const) {
    const coordinate = value[field];
    if (coordinate === undefined) continue;
    if (typeof coordinate !== 'number' || !Number.isFinite(coordinate) ||
        coordinate < minimum || coordinate > maximum) {
      return `${field} must be a finite number between ${minimum} and ${maximum}`;
    }
  }
  if (value.metadata !== undefined) {
    if (!isPlainObject(value.metadata)) return 'Metadata must be a JSON object';
    let serialized: string;
    try { serialized = JSON.stringify(value.metadata); }
    catch { return 'Metadata must be JSON-serializable'; }
    if (Buffer.byteLength(serialized, 'utf8') > MAX_LEAD_METADATA_BYTES) {
      return 'Metadata exceeds the 64 KB limit';
    }
  }
  return undefined;
}

function parseBoundedInteger(value: unknown, fallback: number, minimum: number, maximum: number): number | undefined {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) return undefined;
  return parsed;
}

const dashboardHtml = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AI Growth OS</title>
<style>
:root{font-family:Segoe UI,Arial,sans-serif;color:#172033;background:#f4f6fa}*{box-sizing:border-box}body{margin:0}header{background:#101b32;color:white;padding:20px 24px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}h1{font-size:22px;margin:0}header p{margin:5px 0;color:#cbd5e1;font-size:13px}main{max-width:1400px;margin:auto;padding:20px;display:grid;gap:16px}.panel{background:white;border:1px solid #e1e6ef;border-radius:12px;padding:16px}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.stat{border:1px solid #e6eaf1;border-radius:10px;padding:14px}.stat span{display:block;color:#64748b;font-size:12px}.stat strong{font-size:25px;display:block;margin-top:6px}.grid{display:grid;grid-template-columns:1.3fr .7fr;gap:16px}.row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}h2{font-size:16px;margin:0 0 12px}input,select{padding:9px;border:1px solid #cbd5e1;border-radius:8px;font:inherit}button{border:0;border-radius:8px;padding:9px 13px;background:#2458b7;color:white;font-weight:600;cursor:pointer}button:disabled{opacity:.45;cursor:not-allowed}.secondary{background:#e9eef7;color:#25334a}.muted{color:#64748b;font-size:12px}.notice{padding:11px;background:#fff7e6;border:1px solid #f2d8a3;border-radius:9px;color:#7c4a03;font-size:13px}.pill{font-size:11px;border-radius:20px;padding:4px 8px;background:#edf2f8}.blocked{background:#fff1f2;color:#9f1239}.ok{background:#e7f7ee;color:#166534}.providers{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}.provider{border:1px solid #e7ebf2;border-radius:8px;padding:9px;font-size:12px;display:flex;justify-content:space-between;gap:6px}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;min-width:700px}th,td{text-align:left;padding:10px;border-bottom:1px solid #edf0f5;font-size:13px}th{color:#64748b;background:#fafbfc}a{color:#2458b7;text-decoration:none}.detail{font-size:13px;line-height:1.6;overflow-wrap:anywhere}.detail b{color:#475569}.control-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:12px 0}.field{display:grid;gap:5px;color:#64748b;font-size:12px}.field input,.field select{width:100%;min-width:0}.preview{white-space:pre-wrap;overflow-wrap:anywhere;background:#101b32;color:#e2e8f0;border-radius:8px;padding:12px;max-height:280px;overflow:auto;font-size:12px}.prompt-preview{background:#f8fafc;border:1px solid #e1e6ef;border-radius:8px;padding:10px;font-size:13px;line-height:1.5}.field-note{font-size:11px;color:#64748b}.control-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.auth-overlay{position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,.88);display:grid;place-items:center;padding:20px}.auth-card{background:#fff;border-radius:14px;padding:24px;width:min(420px,100%);box-shadow:0 20px 70px rgba(0,0,0,.3);display:grid;gap:12px}.auth-card h2{margin:0}.auth-card p{margin:0;line-height:1.5}.auth-card input{width:100%}.auth-error{color:#9f1239;font-size:13px;min-height:18px}.auth-logout{background:#475569}@media(max-width:900px){.grid{grid-template-columns:1fr}.stats{grid-template-columns:repeat(2,1fr)}.providers{grid-template-columns:repeat(2,1fr)}.control-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:520px){.control-grid{grid-template-columns:1fr}}@media(max-width:520px){main{padding:10px}.stats{grid-template-columns:repeat(2,1fr)}}
</style></head><body>
<header><div><h1>AI Growth OS</h1><p>Business discovery · AI qualification · Shared CRM</p></div><div class="row"><span id="system" class="pill">Administrator sign-in required</span><button class="secondary" id="refresh">Refresh</button><button class="auth-logout" id="logout">Sign out</button></div></header>
<div id="authOverlay" class="auth-overlay"><form id="authForm" class="auth-card"><h2>Secure local sign-in</h2><p class="muted">Enter the administrator token stored in your local .env file. It is kept in this browser tab's memory only and is never sent to an external service.</p><label class="field">Administrator token<input id="adminTokenInput" type="password" autocomplete="current-password" required maxlength="512" placeholder="Paste your local token"></label><button id="authButton" type="submit">Sign in securely</button><div id="authError" class="auth-error" role="alert"></div></form></div>
<main>
<section class="stats"><div class="stat"><span>Total leads</span><strong id="total">—</strong></div><div class="stat"><span>Qualified</span><strong id="qualified">—</strong></div><div class="stat"><span>Needs review</span><strong id="review">—</strong></div><div class="stat"><span>With website candidate</span><strong id="websites">—</strong></div></section>
<section class="panel"><h2>System readiness</h2><div id="gate" class="notice">Checking zero-cost gate…</div><p class="muted">API keys alone do not prove a free account. Unverified providers remain blocked.</p><div id="providers" class="providers"></div></section>
<section class="grid"><div class="panel"><div class="row" style="justify-content:space-between"><h2>Shared CRM leads</h2><div class="row"><input id="search" placeholder="Search businesses"><button id="find">Search</button><button class="secondary" id="clear">Clear</button></div></div><div class="table-wrap"><table><thead><tr><th>Business</th><th>Category</th><th>Website</th><th>Contact candidates</th><th>Status</th></tr></thead><tbody id="rows"><tr><td colspan="5">Loading…</td></tr></tbody></table></div><div class="row" style="justify-content:space-between;margin-top:10px"><span id="page" class="muted"></span><div><button class="secondary" id="prev">Previous</button> <button class="secondary" id="next">Next</button></div></div></div>
<aside class="panel"><h2>Lead details</h2><div id="detail" class="muted">Select a lead to inspect evidence and update CRM status.</div></aside></section>
<section class="panel">
<div class="row" style="justify-content:space-between"><h2>Discovery control centre</h2><span id="capacity" class="pill blocked">Search locked</span></div>
<div id="discoveryGate" class="notice">Checking zero-cost provider and model approvals…</div>
<div class="control-grid">
<label class="field">Country<input id="country" list="countrySuggestions" value="India" placeholder="Enter any country"></label>
<label class="field">City<input id="city" list="citySuggestions" value="Bengaluru" placeholder="Enter city"></label>
<label class="field">Search prompt<select id="promptTemplate"><option value="website_and_seo">Website development + SEO opportunities</option><option value="website_development">Website development opportunities</option><option value="seo_improvement">SEO improvement opportunities</option><option value="custom">Custom prompt</option></select></label>
<label class="field">Business categories<input id="categories" list="categorySuggestions" value="dentists" placeholder="dentists, law firms, real estate agencies"><span class="field-note">Separate categories with commas; up to 10. Retail shops are excluded.</span></label>
<label class="field">Opportunity type<select id="opportunity"><option value="website_and_seo">Website + SEO</option><option value="website_development">Website development</option><option value="seo_improvement">SEO improvement</option></select></label>
<label class="field">Lead limit<select id="limit"><option value="1">1 lead (safe test)</option><option value="5" selected>5 leads</option><option value="8">8 leads</option><option value="10">10 leads</option><option value="20">20 leads</option><option value="50">50 leads</option><option value="100">100 leads</option></select></label>
<label class="field" style="grid-column:1/-1">Custom prompt<input id="customPrompt" disabled placeholder="Describe the businesses you want to discover"></label>
</div>
<datalist id="countrySuggestions"><option value="India"><option value="United States"><option value="United Kingdom"><option value="Canada"><option value="Australia"><option value="United Arab Emirates"><option value="Singapore"><option value="Germany"><option value="France"><option value="South Africa"></datalist><datalist id="citySuggestions"><option value="Bengaluru"><option value="Mumbai"><option value="Delhi"><option value="Hyderabad"><option value="Chennai"><option value="Pune"><option value="Kolkata"></datalist>
<datalist id="categorySuggestions"><option value="dentists"><option value="dental clinics"><option value="law firms"><option value="real estate agencies"><option value="accounting firms"><option value="hotels"><option value="fitness centres"><option value="education institutes"><option value="manufacturers"><option value="logistics companies"></datalist>
<div class="field"><span>Prompt preview</span><div id="promptPreview" class="prompt-preview">Select a location and business categories to preview your search.</div></div>
<div class="control-actions"><button class="secondary" id="prepare">Prepare request</button><button id="run" disabled>Start discovery — safely locked</button></div>
<pre id="requestPreview" class="preview" hidden></pre><pre id="runResult" class="preview" hidden></pre>
 <div class="field" style="margin-top:14px"><span>Recent discovery runs</span><div id="runHistory" class="detail muted">Loading run history…</div></div>
<p class="muted"><a href="http://127.0.0.1:5678/executions" target="_blank" rel="noopener noreferrer">Open n8n executions to inspect node-by-node execution highlights</a></p>
<p class="muted">The request includes businesses with and without verified websites. A missing website field is never treated as proof that a business has no website. Starting a run is blocked until the backend confirms the exact zero-cost provider/model allowlists, independently verified account-level quotas and sufficient configured local capacity; the local n8n workflow must also be imported and active.</p>
</section><div id="message" class="muted"></div>
<footer class="muted">Place-data attribution when Geoapify records are displayed: <a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">© Geoapify</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></footer>
</main>
<script>
(function(){
var size=50,offset=0,leads=[],selected=null,gateReady=false,maxSafeLeads=0,adminToken='',adminTokenExpiresAt=0,originalFetch=window.fetch.bind(window);
function el(id){return document.getElementById(id)}
// Attach the token only to same-origin requests. It remains in memory for at most
// eight hours and is never written to browser storage or included in page markup.
window.fetch=function(input,options){
 var init=options||{},headers=new Headers(init.headers||{}),sameOrigin=false;
 try{var target=typeof input==='string'?input:input.url;sameOrigin=new URL(target,location.href).origin===location.origin}catch(error){}
 if(adminToken&&Date.now()<adminTokenExpiresAt&&sameOrigin)headers.set('Authorization','Bearer '+adminToken);
 else if(adminToken&&Date.now()>=adminTokenExpiresAt){showLogin('Your local administrator session expired. Sign in again.')}
 return originalFetch(input,Object.assign({},init,{headers:headers})).then(function(response){
  if(response.status===401&&adminToken){showLogin('Administrator session was rejected. Sign in again.')}
  return response;
 });
};
function showLogin(error){
 adminToken='';
 adminTokenExpiresAt=0;
 el('authOverlay').style.display='grid';
 el('authError').textContent=error||'';
 el('adminTokenInput').value='';
 el('adminTokenInput').focus();
}
el('authForm').addEventListener('submit',async function(event){
 event.preventDefault();
 var candidate=el('adminTokenInput').value;
 el('authButton').disabled=true;
 el('authError').textContent='Checking administrator access…';
 try{
  var response=await originalFetch('/auth/session',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({token:candidate})});
  var result=await response.json();
  if(!response.ok||result.authenticated!==true)throw new Error(result.message||result.error||('HTTP '+response.status));
  adminToken=candidate;
  adminTokenExpiresAt=Date.now()+8*60*60*1000;
  candidate='';
  el('adminTokenInput').value='';
  el('authOverlay').style.display='none';
  el('system').textContent='Administrator authenticated';
  await load();
 }catch(error){
  candidate='';
  showLogin('Sign-in failed: '+error.message);
 }finally{el('authButton').disabled=false}
});
el('logout').addEventListener('click',function(){location.reload()});
function buildRequest(){
 var country=el('country').value.trim(),city=el('city').value.trim();
 var categories=el('categories').value.split(',').map(function(x){return x.trim()}).filter(Boolean).slice(0,10);
 var template=el('promptTemplate').value,opportunity=el('opportunity').value;
 var prompts={website_and_seo:'Find businesses that may benefit from website development and SEO improvements',website_development:'Find businesses that may need a new website or website redevelopment',seo_improvement:'Find businesses with a candidate website that may benefit from SEO improvements'};
 var query=template==='custom'?el('customPrompt').value.trim():(prompts[template]||prompts.website_and_seo);
 return {country:country,city:city,location:[city,country].filter(Boolean).join(', '),query:query,categories:categories,opportunityTypes:[opportunity],limit:Number(el('limit').value)};
}
function updateDiscoveryControls(){
 var r=buildRequest(),valid=Boolean(r.country&&r.city&&r.query&&r.categories.length>0&&r.categories.length<=10);
 var withinQuota=r.limit<=maxSafeLeads;
 el('promptPreview').textContent=(r.query||'Enter a custom prompt')+'. Categories: '+(r.categories.join(', ')||'add at least one category')+'. Location: '+(r.location||'select a city and country')+'. Opportunity: '+r.opportunityTypes[0]+'. Retail shops excluded; businesses with and without verified websites included.';
 el('customPrompt').disabled=el('promptTemplate').value!=='custom';
 el('run').disabled=!(gateReady&&valid&&withinQuota);
 el('run').textContent=!gateReady?'Start discovery — safely locked':(!valid?'Complete search details':(!withinQuota?'Reduce limit to '+maxSafeLeads+' or fewer':'Start discovery'));
 el('capacity').textContent=gateReady?'Maximum batch size: '+maxSafeLeads:'Search locked';
 el('capacity').className='pill '+(gateReady?'ok':'blocked');
}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function url(v){try{var u=new URL(String(v));return u.protocol==='http:'||u.protocol==='https:'?u.href:''}catch(e){return ''}}
function status(l){return String((l.metadata&&l.metadata.crmStatus)||(l.metadata&&l.metadata.lifecycleStage)||'new')}
function message(v){el('message').textContent=v||''}
async function json(path){var r=await fetch(path);if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}
async function loadHistory(){
  var host=el('runHistory');
  try{
   var data=await json('/discovery/runs?limit=10');
   if(!data.runs||!data.runs.length){host.textContent='No discovery runs have been recorded yet.';return}
   host.innerHTML=data.runs.map(function(run){
    var report=run.report||{},discovery=report.discovery||{},counts=report.leadCounts||{},summary=discovery.providerExecutionSummary||{};
    var providers=Number(summary.total||0)+' providers · '+Number(summary.succeeded||0)+' succeeded · '+Number(summary.noResults||0)+' no results · '+Number(summary.failed||0)+' failed · '+Number(summary.unavailable||0)+' unavailable · '+Number(summary.blocked||0)+' blocked';
    var saved=counts.savedAndReadBackVerified??report.crmHandoff?.savedAndReadBackVerified;
    var savedLabel=saved===undefined?'not reported':String(Number(saved));
    return '<div style="border:1px solid #e6eaf1;border-radius:8px;padding:9px;margin-top:7px"><div><b>'+esc(run.status)+'</b> · '+esc(run.createdAt||'')+'</div><div class="muted">Run '+esc(run.id)+'</div><div>'+esc(run.request?.city||'')+', '+esc(run.request?.country||'')+' · Candidates found: '+Number(discovery.raw||0)+' · Accepted: '+Number(discovery.accepted||0)+' · CRM saved/read-back verified: '+savedLabel+'</div><div class="muted">'+esc(providers)+'</div>'+(run.error?'<div class="muted">Reason: '+esc(run.error)+'</div>':'')+'</div>';
   }).join('');
  }catch(error){host.textContent='Run history unavailable: '+error.message}
 }
 async function load(){
 try{
  var values=await Promise.all([json('/dashboard/stats'),json('/providers/quotas'),json('/ai-gateway/status')]);
  var s=values[0],p=values[1],ai=values[2],g=p.zeroCostGate||{};
  el('total').textContent=s.total||0;el('qualified').textContent=s.qualified||0;el('review').textContent=s.needsReview||0;el('websites').textContent=s.withWebsite||0;
  var providersPolicy=g.verified===true&&Array.isArray(g.eligibleProviders)&&g.eligibleProviders.length>0;
  var providerReady=providersPolicy&&(p.providerAvailability||[]).some(function(x){return g.eligibleProviders.some(function(name){return String(name).toLowerCase()===String(x.name).toLowerCase()})&&x.locallyAvailable===true&&x.enabledByZeroCostAllowlist===true});
  var approvals=ai.approvals||[],distinctModels=new Set(approvals.map(function(x){return x.model}));
  var modelsReady=ai.approvedModelCount>=2&&distinctModels.size>=2;
  var accountQuotaReady=modelsReady&&approvals.filter(function(x){return x.enabled}).length>=2&&approvals.every(function(x){return x.enabled&&x.zeroCostVerified&&x.accountQuotaVerified&&x.billingHardStopVerified&&x.commercialUseVerified});
  var quotaValid=modelsReady&&approvals.every(function(x){return Number.isSafeInteger(x.dailyLimit)&&x.dailyLimit>0&&Number.isSafeInteger(x.requestsPerMinute)&&x.requestsPerMinute>0});
  maxSafeLeads=providerReady&&modelsReady&&accountQuotaReady&&quotaValid?8:0;
  gateReady=providerReady&&modelsReady&&accountQuotaReady&&quotaValid&&maxSafeLeads>0;
  el('system').textContent=gateReady?'Ready for gated tests':'Discovery safely paused';el('system').className='pill '+(gateReady?'ok':'blocked');
  var gateText=gateReady?'Backend confirms approved providers and distinct AI models. Quotas are reserved atomically before each AI request.':'Zero-cost gate is closed. '+(ai.zeroCostGate||g.reason||'No provider/model pair has been approved and verified yet.');
  if(providerReady&&modelsReady&&!accountQuotaReady) gateText='Provider account eligibility, quotas, billing hard-stops and commercial terms are not all independently verified.';
  if(!providerReady&&providersPolicy) gateText='An allowlisted discovery provider is not currently locally available. No search request can start.';
  el('gate').textContent=gateText;
  el('discoveryGate').textContent=gateText+' '+(gateReady?'Maximum batch size: '+maxSafeLeads+'.':'No paid fallback is permitted.');
  el('providers').innerHTML=(p.providerAvailability||[]).map(function(x){var allowed=x.enabledByZeroCostAllowlist&&x.locallyAvailable;return '<div class="provider"><span>'+esc(x.name)+'</span><span class="pill '+(allowed?'ok':'blocked')+'">'+(allowed?'Allowlisted':'Blocked')+'</span></div>'}).join('')||'<span class="muted">No providers registered.</span>';
  updateDiscoveryControls();
  await loadLeads();
   await loadHistory();
 }catch(e){el('system').textContent='Backend unavailable';el('system').className='pill blocked';gateReady=false;updateDiscoveryControls();message('Dashboard could not load: '+e.message)}
}
async function loadLeads(){var q=el('search').value.trim(),path='/leads?limit='+size+'&offset='+offset+(q?'&search='+encodeURIComponent(q):'');leads=await json(path);render();el('page').textContent='Showing '+(leads.length?offset+1:0)+'–'+(offset+leads.length);el('prev').disabled=offset===0;el('next').disabled=leads.length<size}
function render(){if(!leads.length){el('rows').innerHTML='<tr><td colspan="5" class="muted">No leads found.</td></tr>';return}
el('rows').innerHTML=leads.map(function(l,i){var w=url(l.website),socials=Array.isArray(l.metadata?.socialProfiles)?l.metadata.socialProfiles:[],contact=[l.email,l.phone].filter(Boolean).map(esc);if(socials.length)contact.push(socials.length+' social profile candidates');return '<tr><td><a href="#" data-i="'+i+'">'+esc(l.name)+'</a><div class="muted">'+esc(l.address||'Address not recorded')+'</div></td><td>'+esc(l.category)+'</td><td>'+(w?'<a target="_blank" rel="noopener noreferrer" href="'+esc(w)+'">Candidate link</a>':'Not verified / not found')+'</td><td>'+(contact.join('<br>')||'None recorded')+'</td><td><span class="pill">'+esc(status(l))+'</span></td></tr>'}).join('');
Array.from(el('rows').querySelectorAll('a[data-i]')).forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();show(leads[Number(a.dataset.i)])})})}
function show(l){selected=l;var m=l.metadata||{},w=url(l.website),e=m.sourceEvidence||m.sourceUrl||'No source URL recorded',socials=Array.isArray(m.socialProfiles)?m.socialProfiles:[],socialHtml=socials.map(function(value){var link=url(value);if(!link)return '';var host='Social profile';try{host=new URL(link).hostname}catch(x){}return '<a target="_blank" rel="noopener noreferrer" href="'+esc(link)+'">'+esc(host)+'</a> (unverified)'}).filter(Boolean).join('<br>');el('detail').innerHTML='<div><b>Business</b><br>'+esc(l.name)+'</div><div><b>Address</b><br>'+esc(l.address||'Not recorded')+'</div><div><b>Website candidate</b><br>'+(w?'<a target="_blank" rel="noopener noreferrer" href="'+esc(w)+'">'+esc(w)+'</a>':'Not found in current source; absence is not confirmed')+'</div><div><b>Email candidate</b><br>'+esc(l.email||'Not found')+'</div><div><b>Phone candidate</b><br>'+esc(l.phone||'Not found')+'</div><div><b>Social profile candidates</b><br>'+(socialHtml||'None recorded')+'</div><div><b>Source</b><br>'+esc(l.source||'Unknown')+'</div><div><b>Evidence</b><br>'+(url(e)?'<a target="_blank" rel="noopener noreferrer" href="'+esc(url(e))+'">Open source</a>':esc(e))+'</div><div><b>Consent</b><br>'+esc(m.consentStatus||'not recorded')+'</div><div><b>Outreach eligibility</b><br>'+esc(m.outreachEligibility||'blocked')+'</div><div style="margin-top:10px"><b>CRM status</b><br><select id="crmStatus"><option value="new">New</option><option value="qualified">Qualified</option><option value="needs_review">Needs review</option></select> <button id="save">Save</button></div><p class="muted">CRM status does not verify contact ownership or consent and does not enable outreach.</p><div style="margin-top:12px"><b>Field-level evidence</b><div id="fieldEvidence" class="muted">Loading evidence…</div></div><div style="margin-top:12px"><b>Contact verification & permission history</b><div id="contactControls" class="muted">Loading audit history…</div></div>';el('crmStatus').value=status(l);el('save').addEventListener('click',save);loadFieldEvidence(l.id);loadContactControls(l.id)}
async function loadContactControls(id){var host=el('contactControls');try{var data=await json('/leads/'+encodeURIComponent(id)+'/contact-controls');var checks=Array.isArray(data.checks)?data.checks:[],events=Array.isArray(data.permissionEvents)?data.permissionEvents:[],audit=Array.isArray(data.policyAudit)?data.policyAudit:[];var html='';if(checks.length){html+='<b>Contact checks</b>'+checks.map(function(item){var source=url(item.evidenceUrl);return '<div style="border-top:1px solid #e6eaf1;padding:7px 0">'+esc(item.channel)+' · '+esc(item.contactValue)+' · '+esc(item.status)+'<div class="muted">Method: '+esc(item.method)+' · By: '+esc(item.checkedBy)+' · At: '+esc(item.checkedAt)+(item.expiresAt?' · Expires: '+esc(item.expiresAt):'')+'</div>'+(source?'<a target="_blank" rel="noopener noreferrer" href="'+esc(source)+'">Verification evidence</a>':'No evidence URL')+'</div>'}).join('')}if(events.length){html+='<b>Permission events</b>'+events.map(function(item){var source=url(item.evidenceUrl);return '<div style="border-top:1px solid #e6eaf1;padding:7px 0">'+esc(item.channel)+' · '+esc(item.eventType)+'<div class="muted">Purpose: '+esc(item.purpose)+' · Recorded by: '+esc(item.recordedBy)+' · At: '+esc(item.occurredAt)+'</div>'+(source?'<a target="_blank" rel="noopener noreferrer" href="'+esc(source)+'">Permission evidence</a>':'No evidence URL')+'</div>'}).join('')}if(audit.length){html+='<b>Outreach policy decisions (all blocked)</b>'+audit.map(function(item){var reasons=Array.isArray(item.reasons)?item.reasons:[];return '<div style="border-top:1px solid #e6eaf1;padding:7px 0">'+esc(item.channel)+' · '+esc(item.purpose)+' · '+(item.eligible?'Eligible':'Blocked')+'<div class="muted">Evaluated: '+esc(item.evaluatedAt)+'</div><div class="muted">'+esc(reasons.join(' · '))+'</div></div>'}).join('')}if(!html)html='No verification, permission or policy events recorded.';host.innerHTML=html+'<p class="muted">'+esc(data.note||'Outreach remains disabled.')+'</p>'}catch(error){host.textContent='Contact controls unavailable: '+error.message}}
async function loadFieldEvidence(id){var host=el('fieldEvidence');try{var data=await json('/leads/'+encodeURIComponent(id)+'/evidence');var rows=Array.isArray(data.evidence)?data.evidence:[];if(!rows.length){host.textContent='No field-level evidence recorded for this lead.';return}host.innerHTML=rows.map(function(item){var source=url(item.sourceUrl);return '<div style="border-top:1px solid #e6eaf1;padding:7px 0"><b>'+esc(item.fieldName)+'</b>: '+esc(item.fieldValue)+'<div class="muted">Provider: '+esc(item.provider)+' · Status: '+esc(item.verificationStatus)+' · Scope: '+esc(item.evidenceScope)+' · Observed: '+esc(item.observedAt)+'</div>'+(source?'<a target="_blank" rel="noopener noreferrer" href="'+esc(source)+'">Open source</a>':'<span class="muted">No source URL recorded</span>')+'</div>'}).join('');host.insertAdjacentHTML('beforeend','<p class="muted">'+esc(data.note||'Discovery evidence is not independent verification.')+'</p>')}catch(error){host.textContent='Evidence unavailable: '+error.message}}

async function save(){if(!selected)return;var next=el('crmStatus').value;try{var r=await fetch('/leads/'+encodeURIComponent(selected.id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({metadata:{crmStatus:next}})});if(!r.ok)throw new Error('HTTP '+r.status);selected.metadata=Object.assign({},selected.metadata,{crmStatus:next});message('CRM status saved. Outreach remains blocked.');await load()}catch(e){message('Could not save CRM status: '+e.message)}}
el('refresh').onclick=load;
el('find').onclick=function(){offset=0;loadLeads().catch(function(e){message(e.message)})};
el('clear').onclick=function(){el('search').value='';offset=0;loadLeads().catch(function(e){message(e.message)})};
el('prev').onclick=function(){offset=Math.max(0,offset-size);loadLeads().catch(function(e){message(e.message)})};
el('next').onclick=function(){offset+=size;loadLeads().catch(function(e){message(e.message)})};
['country','city','categories','promptTemplate','opportunity','limit','customPrompt'].forEach(function(id){el(id).addEventListener('input',updateDiscoveryControls);el(id).addEventListener('change',updateDiscoveryControls)});
el('prepare').onclick=function(){var payload=buildRequest();el('requestPreview').hidden=false;el('requestPreview').textContent=JSON.stringify(payload,null,2);updateDiscoveryControls();message('Request prepared locally. No provider search has been started.')};
el('run').onclick=async function(){
 var payload=buildRequest();
 if(!gateReady||payload.limit>maxSafeLeads){message('Discovery remains blocked by the zero-cost or quota gate.');return}
 el('run').disabled=true;el('runResult').hidden=false;el('runResult').textContent='Starting the local V4 n8n workflow…';
 try{
  var response=await fetch('/discovery/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  var result=await response.json();
  if(!response.ok) throw new Error(result.error||('HTTP '+response.status));
  el('runResult').textContent=JSON.stringify(result.report??result,null,2);
  message('The local n8n workflow returned a report. Check its execution in n8n for node-level evidence.');
  await load();
 }catch(e){el('runResult').textContent='Run not confirmed: '+e.message;message('Discovery did not complete successfully. '+e.message)}
 finally{updateDiscoveryControls()}
};
showLogin('');
})();
</script></body></html>`;


export interface RouteDependencies {
  registry?: ProviderRegistry;
  openRouterService?: OpenRouterService;
  aiGateway?: AiGateway;
  crawler?: CrawlerService;
  extractor?: ContentExtractor;
  // Explicit dependency injection for deterministic tests only. Production startup
  // does not supply this and therefore remains default-deny.
  zeroCostPolicy?: {
    verified: boolean;
    eligibleProviders: string[];
    modelsVerified: boolean;
    eligibleModels: string[];
    // True only after exact account-level model quotas and hard-stop controls are independently documented.
    quotaVerified: boolean;
    reason?: string;
  };
}

export function registerRoutes(app: FastifyInstance, config: any = {}, dependencies: RouteDependencies = {}) {
  const db = getDatabase();
  const registry = dependencies.registry || new ProviderRegistry();
  const crawler = dependencies.crawler || new CrawlerService();
  const extractor = dependencies.extractor || new ContentExtractor();
  const openRouterService = dependencies.openRouterService || new OpenRouterService(config.OPENROUTER_API_KEY, config.OPENROUTER_BASE_URL);
  // The legacy policy injection exists only for deterministic route tests. Real
  // startup always loads exact approvals from SQLite and has no seeded models.
  const aiGateway = dependencies.aiGateway || (dependencies.zeroCostPolicy
    ? new AiGateway([new OpenRouterAiAdapter(openRouterService)],
        (dependencies.zeroCostPolicy.eligibleModels || []).map((model: string) => ({
          provider: 'openrouter' as const, model, enabled: true, zeroCostVerified: true,
          accountQuotaVerified: true, billingHardStopVerified: true, commercialUseVerified: true,
          dailyLimit: 50, requestsPerMinute: 20,
        })),
        { reserve: async () => true })
    : createRuntimeAiGateway(db, config));

  // Register every adapter so the dashboard can show configured and blocked
  // providers. Missing credentials and zero-cost policy are checked before use.
  // Tests can inject a deterministic registry without constructing live providers.
  if (!dependencies.registry) {
    registry.register(new OpenStreetMapProvider());
    registry.register(new GooglePlacesProvider(config.GOOGLE_PLACES_API_KEY || ''));
    registry.register(new GeoapifyProvider(config.GEOAPIFY_API_KEY || ''));
    registry.register(new BrightDataSerpProvider(config.BRIGHT_DATA_SERP_API_KEY || ''));
    registry.register(new LangSearchProvider(config.LANGSEARCH_API_KEY || ''));
    registry.register(new BrightDataWebScraperProvider(config.BRIGHT_DATA_WEB_SCRAPER_API_KEY || ''));
    registry.register(new LocationIqProvider(config.LOCATIONIQ_API_KEY || ''));
    registry.register(new TavilyProvider(config.TAVILY_API_KEY || ''));
    registry.register(new SerpApiProvider(config.SERPAPI_API_KEY || ''));
  }

  app.get('/health', async (request, reply) => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  });

  app.get('/ai-gateway/status', async () => {
    const approvals = db.getAiModelApprovals();
    const approved = approvals.filter(item =>
      item.enabled && item.zeroCostVerified && item.accountQuotaVerified &&
      item.billingHardStopVerified && item.commercialUseVerified &&
      Number.isSafeInteger(item.dailyLimit) && item.dailyLimit > 0 &&
      Number.isSafeInteger(item.requestsPerMinute) && item.requestsPerMinute > 0
    );
    return {
      status: approved.length > 0 ? 'approval_configured_dispatch_still_policy_gated' : 'blocked_default_deny',
      zeroCostGate: 'CLOSED unless exact provider/model approvals and quotas are independently verified',
      approvedModelCount: approved.length,
      providers: ['freellmapi', 'openrouter', 'google-ai-studio'],
      priority: ['freellmapi', 'openrouter', 'google-ai-studio'],
      approvals: approvals.map(item => ({
        provider: item.provider,
        model: item.model,
        enabled: item.enabled,
        zeroCostVerified: item.zeroCostVerified,
        accountQuotaVerified: item.accountQuotaVerified,
        billingHardStopVerified: item.billingHardStopVerified,
        commercialUseVerified: item.commercialUseVerified,
        dailyLimit: item.dailyLimit,
        requestsPerMinute: item.requestsPerMinute,
      })),
      credentialsExposed: false,
      liveProviderCallsMade: false,
    };
  });

  app.get('/dashboard', async (request, reply) => {
    return reply.type('text/html; charset=utf-8').send(dashboardHtml);
  });

  app.get('/leads', async (request, reply) => {
    const query = request.query as Record<string, unknown>;
    const safeLimit = parseBoundedInteger(query.limit, 50, 1, 100);
    const safeOffset = parseBoundedInteger(query.offset, 0, 0, 1000000);
    if (safeLimit === undefined || safeOffset === undefined) {
      return reply.status(400).send({ error: 'limit must be 1–100 and offset must be 0–1000000; both must be whole numbers' });
    }
    if (query.search !== undefined && (typeof query.search !== 'string' || !query.search.trim() || query.search.length > 200)) {
      return reply.status(400).send({ error: 'search must be a non-empty string of at most 200 characters' });
    }
    if (query.category !== undefined && (typeof query.category !== 'string' || !query.category.trim() || query.category.length > 120)) {
      return reply.status(400).send({ error: 'category must be a non-empty string of at most 120 characters' });
    }
    try {
      if (query.search) return db.searchLeads(query.search as string, safeLimit, safeOffset);
      if (query.category) return db.getLeadsByCategory(query.category as string, safeLimit);
      return db.getAllLeads(safeLimit, safeOffset);
    } catch (error) {
      request.log.warn({ err: error }, 'Lead listing query rejected');
      return reply.status(400).send({ error: 'Invalid lead search query' });
    }
  });

  app.get('/dashboard/stats', async (request, reply) => {
    return db.getLeadStats();
  });

  app.get('/leads/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (typeof id !== 'string' || !id.trim() || id.length > 100) {
      return reply.status(400).send({ error: 'Lead ID is invalid' });
    }
    const lead = db.getLeadById(id);

    if (!lead) {
      return reply.status(404).send({ error: 'Lead not found' });
    }

    return lead;
  });

  app.get('/leads/:id/evidence', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (typeof id !== 'string' || !id.trim() || id.length > 100) {
      return reply.status(400).send({ error: 'Lead ID is invalid' });
    }
    const lead = db.getLeadById(id);
    if (!lead) return reply.status(404).send({ error: 'Lead not found' });
    const query = request.query as Record<string, unknown>;
    const limit = parseBoundedInteger(query.limit, 200, 1, 500);
    if (limit === undefined) return reply.status(400).send({ error: 'limit must be a whole number between 1 and 500' });
    return {
      leadId: id,
      evidence: db.getLeadFieldEvidence(id, limit),
      note: 'Discovered evidence is not independent verification, ownership confirmation, deliverability validation, or permission to contact.',
    };
  });

  app.get('/leads/:id/contact-controls', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (typeof id !== 'string' || !id.trim() || id.length > 100) {
      return reply.status(400).send({ error: 'Lead ID is invalid' });
    }
    if (!db.getLeadById(id)) return reply.status(404).send({ error: 'Lead not found' });
    return { leadId: id, ...db.getLeadContactControls(id) };
  });

  // These write routes are protected by registerAdminAuth's global bearer-token
  // preHandler. The actor is assigned server-side; callers cannot impersonate reviewers.
  app.post('/leads/:id/contact-checks', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (typeof id !== 'string' || !id.trim() || id.length > 100) {
      return reply.status(400).send({ error: 'Lead ID is invalid' });
    }
    const lead = db.getLeadById(id);
    if (!lead) return reply.status(404).send({ error: 'Lead not found' });
    if (!isPlainObject(request.body)) return reply.status(400).send({ error: 'Request body must be a JSON object' });
    const body = request.body as Record<string, unknown>;
    const allowed = new Set(['channel', 'contactValue', 'status', 'method', 'evidenceUrl', 'checkedAt', 'expiresAt', 'notes']);
    const unsupported = Object.keys(body).find(key => !allowed.has(key));
    if (unsupported) return reply.status(400).send({ error: `Unsupported contact-check field: ${unsupported}` });
    if (body.channel !== 'email' && body.channel !== 'phone') return reply.status(400).send({ error: 'channel must be email or phone' });
    if (!['candidate', 'verified', 'rejected', 'stale'].includes(String(body.status))) return reply.status(400).send({ error: 'Invalid contact-check status' });
    if (!['business_website_confirmation', 'email_challenge', 'phone_otp', 'manual_review', 'other'].includes(String(body.method))) return reply.status(400).send({ error: 'Invalid contact-check method' });
    if (typeof body.contactValue !== 'string' || !body.contactValue.trim() || body.contactValue.length > 320) return reply.status(400).send({ error: 'contactValue is required and must be at most 320 characters' });
    for (const field of ['evidenceUrl', 'checkedAt', 'expiresAt', 'notes'] as const) {
      const value = body[field];
      const max = field === 'notes' ? 1000 : 2048;
      if (value !== undefined && (typeof value !== 'string' || value.length > max)) return reply.status(400).send({ error: `${field} must be a string of at most ${max} characters` });
    }
    const saved = db.recordContactCheck({
      leadId: id,
      channel: body.channel,
      contactValue: body.contactValue,
      status: body.status as 'candidate' | 'verified' | 'rejected' | 'stale',
      method: body.method as 'business_website_confirmation' | 'email_challenge' | 'phone_otp' | 'manual_review' | 'other',
      evidenceUrl: body.evidenceUrl as string | undefined,
      checkedBy: 'local_admin',
      checkedAt: body.checkedAt as string | undefined,
      expiresAt: body.expiresAt as string | undefined,
      notes: body.notes as string | undefined,
    });
    if (!saved) return reply.status(400).send({ error: 'Contact check was rejected. Confirm the exact current CRM value, evidence URL, method and timestamps.' });
    return reply.status(201).send({ success: true, leadId: id, contactControls: db.getLeadContactControls(id) });
  });

  app.post('/leads/:id/permission-events', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (typeof id !== 'string' || !id.trim() || id.length > 100) {
      return reply.status(400).send({ error: 'Lead ID is invalid' });
    }
    if (!db.getLeadById(id)) return reply.status(404).send({ error: 'Lead not found' });
    if (!isPlainObject(request.body)) return reply.status(400).send({ error: 'Request body must be a JSON object' });
    const body = request.body as Record<string, unknown>;
    const allowed = new Set(['channel', 'eventType', 'purpose', 'evidenceUrl', 'occurredAt', 'notes']);
    const unsupported = Object.keys(body).find(key => !allowed.has(key));
    if (unsupported) return reply.status(400).send({ error: `Unsupported permission-event field: ${unsupported}` });
    if (!['email', 'phone', 'whatsapp', 'social', 'all'].includes(String(body.channel))) return reply.status(400).send({ error: 'Invalid permission-event channel' });
    if (!['consent_granted', 'consent_withdrawn', 'opt_out', 'complaint', 'do_not_contact'].includes(String(body.eventType))) return reply.status(400).send({ error: 'Invalid permission-event type' });
    if (typeof body.purpose !== 'string' || !body.purpose.trim() || body.purpose.length > 300) return reply.status(400).send({ error: 'purpose is required and must be at most 300 characters' });
    for (const field of ['evidenceUrl', 'occurredAt', 'notes'] as const) {
      const value = body[field];
      const max = field === 'notes' ? 1000 : 2048;
      if (value !== undefined && (typeof value !== 'string' || value.length > max)) return reply.status(400).send({ error: `${field} must be a string of at most ${max} characters` });
    }
    const saved = db.recordPermissionEvent({
      leadId: id,
      channel: body.channel as 'email' | 'phone' | 'whatsapp' | 'social' | 'all',
      eventType: body.eventType as 'consent_granted' | 'consent_withdrawn' | 'opt_out' | 'complaint' | 'do_not_contact',
      purpose: body.purpose,
      evidenceUrl: body.evidenceUrl as string | undefined,
      recordedBy: 'local_admin',
      occurredAt: body.occurredAt as string | undefined,
      notes: body.notes as string | undefined,
    });
    if (!saved) return reply.status(400).send({ error: 'Permission event was rejected. Consent grants require supporting evidence and timestamps must be valid.' });
    return reply.status(201).send({ success: true, leadId: id, contactControls: db.getLeadContactControls(id) });
  });

  app.post('/leads', async (request, reply) => {
    const validationError = validateLeadPayload(request.body, false);
    if (validationError) return reply.status(400).send({ error: validationError });
    const data = request.body as Record<string, any>;

    try {
      const safeMetadata = {
        ...(data.metadata ?? {}),
        consentStatus: 'not_recorded',
        automationEligible: false,
        outreachEligibility: 'blocked',
        outreachEligibilityReason: 'Contact ownership, deliverability and permission have not been verified by an approved workflow.',
      };
      if (Buffer.byteLength(JSON.stringify(safeMetadata), 'utf8') > MAX_LEAD_METADATA_BYTES) {
        return reply.status(400).send({ error: 'Stored lead metadata would exceed the 64 KB limit' });
      }
      const leadInput: LeadInput = {
        name: data.name,
        email: data.email,
        phone: data.phone,
        website: data.website,
        address: data.address,
        latitude: data.latitude,
        longitude: data.longitude,
        category: data.category ?? 'business',
        description: data.description,
        source: data.source ?? 'manual',
        metadata: data.metadata,
      };
      const savedLead = db.addLead(leadInput);
      return { id: savedLead.id, success: true, lead: savedLead };
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      return reply.status(400).send({ error: message });
    }
  });

  app.put('/leads/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (typeof id !== 'string' || !id.trim() || id.length > 100) {
      return reply.status(400).send({ error: 'Lead ID is invalid' });
    }
    const validationError = validateLeadPayload(request.body, true);
    if (validationError) return reply.status(400).send({ error: validationError });
    const data = request.body as Record<string, any>;
    try {
      const existingLead = db.getLeadById(id);
      if (!existingLead) return reply.status(404).send({ error: 'Lead not found' });
      if (data.metadata !== undefined) {
        const safeMergedMetadata = {
          ...existingLead.metadata,
          ...data.metadata,
          consentStatus: 'not_recorded',
          automationEligible: false,
          outreachEligibility: 'blocked',
          outreachEligibilityReason: 'Contact ownership, deliverability and permission have not been verified by an approved workflow.',
        };
        if (Buffer.byteLength(JSON.stringify(safeMergedMetadata), 'utf8') > MAX_LEAD_METADATA_BYTES) {
          return reply.status(400).send({ error: 'Updated lead metadata would exceed the 64 KB limit' });
        }
      }
      const success = db.updateLead(id, data);
      if (!success) {
        const existing = db.getLeadById(id);
        if (!existing) return reply.status(404).send({ error: 'Lead not found' });
        return reply.status(400).send({ error: 'No supported lead fields were updated' });
      }
      return { id, success: true };
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      return reply.status(400).send({ error: message });
    }
  });

  app.delete('/leads/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (typeof id !== 'string' || !id.trim() || id.length > 100) {
      return reply.status(400).send({ error: 'Lead ID is invalid' });
    }
    const success = db.deleteLead(id);

    if (!success) {
      return reply.status(404).send({ error: 'Lead not found' });
    }

    return { id, success: true };
  });

  app.get('/research/tasks', async (request, reply) => {
    const tasks = db.getPendingResearchTasks(50);
    return tasks;
  });

  app.get('/research/tasks/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const task = db.getResearchTask(id);

    if (!task) {
      return reply.status(404).send({ error: 'Research task not found' });
    }

    return task;
  });

  app.post('/research/tasks', async (request, reply) => {
    if (!isPlainObject(request.body)) {
      return reply.status(400).send({ error: 'Request body must be a JSON object' });
    }
    const data = request.body as Record<string, unknown>;
    if (typeof data.query !== 'string' || !data.query.trim() || data.query.length > 200) {
      return reply.status(400).send({ error: 'query must be a non-empty string of at most 200 characters' });
    }
    if (typeof data.location !== 'string' || !data.location.trim() || data.location.length > 200) {
      return reply.status(400).send({ error: 'location must be a non-empty string of at most 200 characters' });
    }
    if (data.category !== undefined && (typeof data.category !== 'string' || !data.category.trim() || data.category.length > 120)) {
      return reply.status(400).send({ error: 'category must be a non-empty string of at most 120 characters' });
    }
    const maxLeads = data.maxLeads === undefined ? 50 : data.maxLeads;
    if (typeof maxLeads !== 'number' || !Number.isInteger(maxLeads) || maxLeads < 1 || maxLeads > 100) {
      return reply.status(400).send({ error: 'maxLeads must be a whole number between 1 and 100' });
    }
    const unsupportedTaskField = Object.keys(data).find(key => !['query', 'location', 'category', 'maxLeads'].includes(key));
    if (unsupportedTaskField) {
      return reply.status(400).send({ error: `Unsupported research task field: ${unsupportedTaskField}` });
    }
    const persistedApprovals = db.getAiModelApprovals().filter(item =>
      item.enabled && item.zeroCostVerified && item.accountQuotaVerified &&
      item.billingHardStopVerified && item.commercialUseVerified &&
      Number.isSafeInteger(item.dailyLimit) && item.dailyLimit > 0 &&
      Number.isSafeInteger(item.requestsPerMinute) && item.requestsPerMinute > 0
    );
    const testApprovalsPresent = Boolean(dependencies.zeroCostPolicy &&
      dependencies.zeroCostPolicy.modelsVerified === true &&
      dependencies.zeroCostPolicy.quotaVerified === true &&
      (dependencies.zeroCostPolicy.eligibleModels?.length || 0) >= 2);
    if (zeroCostPolicy.verified !== true || zeroCostPolicy.eligibleProviders.length === 0 ||
        (persistedApprovals.length < 2 && !testApprovalsPresent)) {
      return reply.status(503).send({ error: 'Blocked by zero-cost policy: discovery providers and at least two independently approved AI models with account-level quotas and billing hard-stops are required.', type: 'zero_cost_gate_blocked' });
    }
    const id = randomUUID();

    const success = db.createResearchTask({
      id,
      query: data.query,
      location: data.location,
      category: data.category as string | undefined,
      maxLeads
    });

    if (!success) {
      return reply.status(500).send({ error: 'Failed to create research task' });
    }

    try {
      await processResearchTask(id, db, registry, aiGateway, extractor, zeroCostPolicy.eligibleProviders);
    } catch (error) {
      console.error('Research task processing error:', error);
    }

    const task = db.getResearchTask(id);
    return { id, success: true, status: task?.status || 'processing' };
  });

  // Zero-cost is a hard policy, not a provider preference. No provider or model is
  // approved until its free terms, card requirement, billing exposure, quota, reset,
  // and hard-stop behavior have been verified and explicitly allowlisted.
  const zeroCostPolicy = dependencies.zeroCostPolicy ?? {
    verified: false,
    eligibleProviders: [] as string[],
    modelsVerified: false,
    eligibleModels: [] as string[],
    quotaVerified: false,
    reason: 'Blocked pending documented zero-cost verification of exact model pricing, account eligibility, card requirements, quota, reset behavior, and hard-stop protections. No model is approved.',
    rules: {
      cardRequired: false,
      paidFallback: false,
      stopBeforeQuotaExhaustion: true,
      unknownTermsAreBlocked: true,
    },
  };

  app.get('/discovery/runs', async (request, reply) => {
    const query = request.query as Record<string, unknown>;
    const limit = parseBoundedInteger(query.limit, 20, 1, 100);
    const offset = parseBoundedInteger(query.offset, 0, 0, 1000000);
    if (limit === undefined || offset === undefined) {
      return reply.status(400).send({ error: 'limit must be 1–100 and offset must be a non-negative whole number' });
    }
    return { runs: db.listDiscoveryRuns(limit, offset) };
  });

  app.get('/discovery/runs/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (typeof id !== 'string' || !id.trim() || id.length > 100) {
      return reply.status(400).send({ error: 'Discovery run ID is invalid' });
    }
    const run = db.getDiscoveryRun(id);
    if (!run) return reply.status(404).send({ error: 'Discovery run not found' });
    return run;
  });

  app.post('/discovery/run', async (request, reply) => {
    if (!isPlainObject(request.body)) {
      return reply.status(400).send({ error: 'Request body must be a JSON object' });
    }
    const data = request.body as Record<string, unknown>;
    const allowedFields = ['country', 'city', 'location', 'query', 'categories', 'opportunityTypes', 'limit'];
    const unsupportedField = Object.keys(data).find(key => !allowedFields.includes(key));
    if (unsupportedField) {
      return reply.status(400).send({ error: `Unsupported discovery field: ${unsupportedField}` });
    }
    if (typeof data.country !== 'string' || !data.country.trim() || data.country.length > 100) {
      return reply.status(400).send({ error: 'country must be a non-empty string of at most 100 characters' });
    }
    if (typeof data.city !== 'string' || !data.city.trim() || data.city.length > 150) {
      return reply.status(400).send({ error: 'city must be a non-empty string of at most 150 characters' });
    }
    const location = typeof data.location === 'string' && data.location.trim()
      ? data.location.trim()
      : `${data.city.trim()}, ${data.country.trim()}`;
    if (location.length > 200) {
      return reply.status(400).send({ error: 'location must be at most 200 characters' });
    }
    const query = data.query === undefined ? 'businesses' : data.query;
    if (typeof query !== 'string' || !query.trim() || query.length > 200) {
      return reply.status(400).send({ error: 'query must be a non-empty string of at most 200 characters' });
    }
    if (!Array.isArray(data.categories) || data.categories.length < 1 || data.categories.length > 10 ||
        data.categories.some(value => typeof value !== 'string' || !value.trim() || value.length > 120)) {
      return reply.status(400).send({ error: 'categories must contain 1–10 non-empty strings of at most 120 characters' });
    }
    const opportunityTypes = data.opportunityTypes === undefined ? ['website_and_seo'] : data.opportunityTypes;
    const allowedOpportunityTypes = new Set(['website_development', 'seo_improvement', 'website_and_seo', 'both']);
    if (!Array.isArray(opportunityTypes) || opportunityTypes.length < 1 || opportunityTypes.length > 4 ||
        opportunityTypes.some(value => typeof value !== 'string' || !allowedOpportunityTypes.has(value))) {
      return reply.status(400).send({ error: 'opportunityTypes contains an unsupported value' });
    }
    const limit = data.limit === undefined ? 8 : data.limit;
    if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      return reply.status(400).send({ error: 'limit must be a whole number between 1 and 100' });
    }

    const persistedApprovals = db.getAiModelApprovals().filter(item =>
      item.enabled && item.zeroCostVerified && item.accountQuotaVerified &&
      item.billingHardStopVerified && item.commercialUseVerified &&
      Number.isSafeInteger(item.dailyLimit) && item.dailyLimit > 0 &&
      Number.isSafeInteger(item.requestsPerMinute) && item.requestsPerMinute > 0
    );
    const approvedModelIds = dependencies.zeroCostPolicy
      ? zeroCostPolicy.eligibleModels
      : persistedApprovals.map(item => item.model);
    const testModelPolicyReady = !dependencies.zeroCostPolicy ||
      (zeroCostPolicy.modelsVerified === true && zeroCostPolicy.quotaVerified === true);
    if (zeroCostPolicy.verified !== true || zeroCostPolicy.eligibleProviders.length === 0 ||
        !testModelPolicyReady || new Set(approvedModelIds).size < 2) {
      return reply.status(503).send({
        error: 'Blocked by zero-cost policy: approved discovery providers and at least two exact, independently verified AI models with account-level quotas are required before a discovery run.',
        type: 'zero_cost_gate_blocked',
      });
    }

    const availableProviders = registry.getProviders(zeroCostPolicy.eligibleProviders);
    if (availableProviders.length === 0) {
      return reply.status(503).send({
        error: 'No allowlisted discovery provider is locally available. No search request was sent.',
        type: 'no_available_provider',
      });
    }

    // The production gateway reserves provider-shared quota atomically immediately
    // before each model dispatch. This legacy preflight is retained only for
    // deterministic route fixtures; it is not the production quota authority.
    const quotaRows = dependencies.zeroCostPolicy
      ? approvedModelIds.map(modelId => ({ modelId, ...openRouterService.getQuotaInfo(modelId) }))
      : [];
    const quotaDataValid = !dependencies.zeroCostPolicy || quotaRows.every(row =>
      Number.isFinite(Number(row.remaining)) && Number.isFinite(Number(row.remainingThisMinute))
    );
    const maxSafeLeads = dependencies.zeroCostPolicy
      ? Math.max(0, Math.min(8, ...quotaRows.map(row => Math.floor(Number(row.remaining) / 2)),
          ...quotaRows.map(row => Math.floor(Number(row.remainingThisMinute) / 2))))
      : limit;
    if (!quotaDataValid || maxSafeLeads < 1 || limit > maxSafeLeads) {
      return reply.status(503).send({
        error: 'The requested lead limit exceeds the currently available local quota capacity. No n8n run was started.',
        type: 'model_quota_capacity_blocked',
        maxSafeLeads,
      });
    }

    const runId = randomUUID();
    const runRequest = {
      country: data.country.trim(), city: data.city.trim(), location, query: query.trim(),
      categories: data.categories.map(value => String(value).trim()), opportunityTypes, limit,
    };
    if (!db.createDiscoveryRun(runId, runRequest)) {
      return reply.status(500).send({ error: 'Could not create discovery run history record. No n8n request was sent.' });
    }

    try {
      const n8nResponse = await fetch('http://127.0.0.1:5678/webhook/ai-growth-os-v4/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({
          ...runRequest,
          workflowRunId: runId,
          zeroCostOnly: true,
          excludeRetail: true,
          includeBusinessesWithAndWithoutWebsites: true,
          humanApprovalRequired: true,
        }),
        signal: AbortSignal.timeout(180000),
      });
      if (!n8nResponse.ok) {
        db.updateDiscoveryRun(runId, 'failed', undefined, 'n8n webhook returned HTTP ' + n8nResponse.status);
        return reply.status(502).send({
          error: n8nResponse.status === 404
            ? 'The V4 n8n webhook is not available. Import the V4 workflow and activate it only after the zero-cost release checks pass.'
            : 'The local n8n discovery request failed. No success is being reported.',
          type: 'n8n_webhook_unavailable',
          n8nStatus: n8nResponse.status,
          runId,
        });
      }
      const report = await n8nResponse.json();
      const runCompleted = report && report.status === 'completed';
      const reportError = runCompleted ? undefined : 'n8n workflow returned non-success status: ' + String(report?.status || 'missing_status');
      const saved = db.updateDiscoveryRun(runId, runCompleted ? 'completed' : 'failed', report, reportError);
      return { success: runCompleted, status: runCompleted ? 'completed' : 'failed', runId, historySaved: saved, workflow: 'AI_Growth_OS_Universal_Business_Discovery_V4', report };
    } catch (error) {
      const message = error instanceof Error && error.name === 'TimeoutError'
        ? 'The local n8n discovery run timed out.'
        : 'The local n8n webhook could not be reached. Confirm n8n is running and V4 is imported/active.';
      db.updateDiscoveryRun(runId, 'failed', undefined, message);
      return reply.status(503).send({ error: message, type: 'n8n_unavailable', runId });
    }
  });

  app.get('/providers/quotas', async (request, reply) => {
    const providerQuotas = registry.getQuotaInfo();
    const modelQuotas = dependencies.zeroCostPolicy
      ? zeroCostPolicy.eligibleModels.map(modelId => ({
          modelId,
          provider: 'openrouter',
          enabled: true,
          zeroCostVerified: true,
          accountQuotaVerified: true,
          billingHardStopVerified: true,
          commercialUseVerified: true,
          ...openRouterService.getQuotaInfo(modelId),
          quotaAuthority: 'test fixture local counters only',
        }))
      : db.getAiModelApprovals().map(item => ({
          modelId: item.model,
          provider: item.provider,
          dailyLimit: item.dailyLimit,
          requestsPerMinute: item.requestsPerMinute,
          enabled: item.enabled,
          approvalEnabled: item.enabled,
          zeroCostVerified: item.zeroCostVerified,
          accountQuotaVerified: item.accountQuotaVerified,
          billingHardStopVerified: item.billingHardStopVerified,
          commercialUseVerified: item.commercialUseVerified,
          quotaAuthority: 'provider-shared local reservation enforced before dispatch',
        }));

    return {
      quotas: providerQuotas,
      quotaAuthority: 'local_adapter_counters_only_not_provider_confirmed_quota',
      providerAvailability: registry.getAllProviders().map(provider => ({
        name: provider.name,
        locallyAvailable: provider.isAvailable(),
        enabledByZeroCostAllowlist: zeroCostPolicy.eligibleProviders.some(name => name.toLowerCase() === provider.name.toLowerCase()),
        quotaAuthority: 'local_throttle_not_provider_confirmed_quota',
      })),
      modelQuotas,
      modelQuotaAuthority: 'provider-shared local reservations; account-level limits require independent evidence',
      modelAccountQuotaVerified: dependencies.zeroCostPolicy
        ? zeroCostPolicy.quotaVerified === true
        : modelQuotas.length > 0 && modelQuotas.every(item =>
        item.enabled && item.zeroCostVerified && item.accountQuotaVerified &&
        item.billingHardStopVerified && item.commercialUseVerified
      ),
      zeroCostGate: zeroCostPolicy,
    };
  });

  app.get('/providers/search', async (request, reply) => {
    const query = request.query as Record<string, unknown>;
    if (typeof query.query !== 'string' || !query.query.trim() || query.query.length > 200) {
      return reply.status(400).send({ error: 'query must be a non-empty string of at most 200 characters' });
    }
    if (query.location !== undefined && (typeof query.location !== 'string' || !query.location.trim() || query.location.length > 200)) {
      return reply.status(400).send({ error: 'location must be a non-empty string of at most 200 characters' });
    }
    if (query.category !== undefined && (typeof query.category !== 'string' || !query.category.trim() || query.category.length > 120)) {
      return reply.status(400).send({ error: 'category must be a non-empty string of at most 120 characters' });
    }
    const limit = parseBoundedInteger(query.limit, 20, 1, 50);
    if (limit === undefined) {
      return reply.status(400).send({ error: 'limit must be a whole number between 1 and 50' });
    }
    if (zeroCostPolicy.verified !== true || zeroCostPolicy.eligibleProviders.length === 0) {
      return reply.status(503).send({ error: 'Blocked by zero-cost policy: no discovery provider is currently verified and allowlisted.', type: 'zero_cost_gate_blocked' });
    }

    const outcome = await registry.searchAllDetailed(query.query, {
      location: query.location as string | undefined,
      category: query.category as string | undefined,
      limit
    }, zeroCostPolicy.eligibleProviders);

    return {
      results: outcome.results,
      providers: outcome.providers,
      quotaAuthority: 'local_adapter_counters_only_not_provider_confirmed_quota',
    };
  });

  app.post('/crawl', async (request, reply) => {
    const data = request.body as { urls?: unknown; options?: Record<string, unknown> };

    if (!Array.isArray(data?.urls) || data.urls.length === 0) {
      return reply.status(400).send({ error: 'A non-empty urls array is required' });
    }
    if (data.urls.length > 10) {
      return reply.status(400).send({ error: 'A maximum of 10 URLs is allowed per crawl request' });
    }
    if (data.urls.some((value) => typeof value !== 'string' || value.length > 2048)) {
      return reply.status(400).send({ error: 'Every URL must be a string no longer than 2048 characters' });
    }

    // Never allow request payloads to relax crawler safety controls. The crawler's
    // constructor remains responsible for private-IP and DNS-rebinding policy.
    const requested = data.options || {};
    const safeOptions = {
      maxPages: Math.min(5, Math.max(1, Number(requested.maxPages) || 3)),
      maxDepth: Math.min(1, Math.max(0, Number(requested.maxDepth) || 1)),
      timeout: Math.min(15000, Math.max(1000, Number(requested.timeout) || 10000)),
      maxResponseSize: Math.min(1024 * 1024, Math.max(64 * 1024, Number(requested.maxResponseSize) || 1024 * 1024)),
      batchSize: Math.min(3, Math.max(1, Number(requested.batchSize) || 2)),
      delay: Math.min(2000, Math.max(250, Number(requested.delay) || 500)),
      // Explicitly discard allowLocalHost and arbitrary browser options supplied by callers.
    };

    const urls = [...new Set(data.urls as string[])];
    const results = await crawler.crawlMultiple(urls, safeOptions);

    return results;
  });

  app.post('/extract', async (request, reply) => {
    const data = request.body as { html?: unknown; url?: unknown };

    if (typeof data?.html !== 'string' || data.html.length === 0) {
      return reply.status(400).send({ error: 'html content required' });
    }
    if (data.html.length > 1024 * 1024) {
      return reply.status(413).send({ error: 'HTML extraction input exceeds the 1 MB limit' });
    }
    if (data.url !== undefined && (typeof data.url !== 'string' || data.url.length > 2048)) {
      return reply.status(400).send({ error: 'url must be a string no longer than 2048 characters' });
    }

    const result = extractor.extract(data.html, data.url as string | undefined);

    return result;
  });

  app.get('/openrouter/models', async (request, reply) => {
    return openRouterService.getAvailableModels();
  });

  app.get('/openrouter/quotas/:model', async (request, reply) => {
    const { model } = request.params as { model: string };
    const quotaInfo = openRouterService.getQuotaInfo(model);
    return quotaInfo;
  });

  app.post('/openrouter/generate', async (request, reply) => {
    if (!db.getAiModelApprovals().some(item => item.enabled && item.zeroCostVerified &&
      item.accountQuotaVerified && item.billingHardStopVerified && item.commercialUseVerified &&
      item.dailyLimit > 0 && item.requestsPerMinute > 0) && !dependencies.zeroCostPolicy) {
      return reply.status(503).send({ error: 'Blocked by zero-cost policy: no exact provider/model approval is stored.', type: 'zero_cost_gate_blocked' });
    }
    const data = request.body as {
      model: string;
      messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
      max_tokens?: number;
      temperature?: number;
      top_p?: number;
    };

    if (!data.model) {
      return reply.status(400).send({ error: 'model parameter required' });
    }

    if (!data.messages || !Array.isArray(data.messages)) {
      return reply.status(400).send({ error: 'messages array required' });
    }
    const persistedModelApproval = db.getAiModelApprovals().some(item =>
      item.model === data.model && item.enabled && item.zeroCostVerified &&
      item.accountQuotaVerified && item.billingHardStopVerified && item.commercialUseVerified &&
      Number.isSafeInteger(item.dailyLimit) && item.dailyLimit > 0 &&
      Number.isSafeInteger(item.requestsPerMinute) && item.requestsPerMinute > 0
    );
    const testModelApproval = Boolean(dependencies.zeroCostPolicy &&
      dependencies.zeroCostPolicy.modelsVerified === true &&
      dependencies.zeroCostPolicy.quotaVerified === true &&
      dependencies.zeroCostPolicy.eligibleModels.includes(data.model));
    if (!persistedModelApproval && !testModelApproval) {
      return reply.status(403).send({ error: 'Requested model is not on the exact persistent zero-cost approval allowlist.', type: 'model_not_allowlisted' });
    }

    try {
      const response = await aiGateway.generate({
        model: data.model,
        messages: data.messages,
        maxTokens: data.max_tokens,
        temperature: data.temperature,
      });
      return {
        id: response.providerRequestId,
        provider: response.provider,
        model: response.model,
        choices: [{ index: 0, message: { role: 'assistant', content: response.content }, finish_reason: 'stop' }],
        usage: response.usage,
        attempts: response.attempts,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      if (message.includes('operator-reset') || message.includes('Quota reservation failed')) {
        return reply.status(503).send({ error: message, type: 'service_unavailable' });
      }
      return reply.status(500).send({ error: message });
    }
  });
}

async function processResearchTask(
  id: string,
  db: LeadDatabase,
  registry: ProviderRegistry,
  aiGateway: AiGateway,
  extractor: ContentExtractor,
  allowedProviderNames: string[]
) {
  db.updateResearchTaskStatus(id, 'processing');

  try {
    const task = db.getResearchTask(id);
    if (!task) {
      console.error(`Research task ${id} not found`);
      db.updateResearchTaskStatus(id, 'failed');
      return;
    }

    // Step 1: Search for leads using provider registry
    const searchOutcome = await registry.searchAllDetailed(task.query, {
      location: task.location,
      category: task.category ?? undefined,
      limit: task.max_leads
    }, allowedProviderNames);
    const searchResult = searchOutcome.results;

    // Step 2: Create orchestration service and run AI analysis
    const orchestrator = new ResearchOrchestrationService(aiGateway, db);

    let researchResult: ResearchResult | null = null;
    let quotaError = false;

    try {
      const abortController = new AbortController();
      const timeout = setTimeout(() => abortController.abort(), 60000);

      try {
        researchResult = await orchestrator.orchestrateResearch({
          taskId: id,
          query: task.query,
          location: task.location,
          leads: searchResult,
          maxLeads: task.max_leads
        }, abortController.signal);
      } finally {
        clearTimeout(timeout);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('Quota reservation failed') || message.includes('Rate limited')) {
        quotaError = true;
        console.warn(`Research task ${id} hit quota limits, falling back to raw search results`);
      } else {
        console.error(`Research task ${id} orchestration error:`, error);
      }
    }

    // Step 3: Persist only candidates that pass the shared CRM model validation.
    // A single malformed provider record must not fail an otherwise useful task.
    const persistedResults: DiscoveryResult[] = [];
    let rejectedLeadCount = 0;
    for (const result of searchResult) {
      try {
        const { source, legacySource } = normalizeLeadSource(
          result.source ?? 'manual'
        );

        const verificationStatus = researchResult?.verification.status ?? 'not_run';
        const analysisStatus = researchResult
          ? (researchResult.verification.status === 'verified'
            ? 'analysis_verified'
            : researchResult.verification.status === 'needs_revision'
              ? 'analysis_needs_revision'
              : 'analysis_verification_failed')
          : (quotaError ? 'analysis_quota_limited' : 'analysis_unavailable');

        const leadInput: LeadInput = {
          name: result.name,
          email: result.email ?? undefined,
          phone: result.phone ?? undefined,
          website: result.website ?? undefined,
          address: result.address ?? undefined,
          latitude: result.latitude ?? undefined,
          longitude: result.longitude ?? undefined,
          category: result.category ?? task.category ?? 'business',
          description: result.description ?? undefined,
          source,
          metadata: {
            ...result.metadata,
            ...(legacySource ? { _legacySource: legacySource } : {}),
            researchProvenance: {
              taskId: id,
              recordStatus: 'discovery_candidate_unverified',
              analysisStatus,
              verificationStatus,
              assessedAt: researchResult?.timestamp.toISOString() ?? null,
              // A verified analysis is not verification of the business identity,
              // contact details, website ownership, or permission to contact.
              businessIdentityVerified: false,
              contactDetailsVerified: false,
              outreachAuthorized: false,
            },
          } as Record<string, unknown>,
        };

        db.addLead(leadInput);
        persistedResults.push(result);
      } catch (error) {
        rejectedLeadCount++;
        const reason = error instanceof Error ? error.message : 'validation failed';
        console.warn(`Research task ${id}: skipped invalid candidate from ${result.source}: ${reason}`);
      }
    }

    // Step 4: Update task with completion status and results
    const finalResults = {
      leads: persistedResults,
      discoveredCandidateCount: searchResult.length,
      persistedLeadCount: persistedResults.length,
      rejectedLeadCount,
      providerOutcomes: searchOutcome.providers,
      analysis: researchResult?.analysis ?? null,
      verification: researchResult?.verification ?? null,
      sources: researchResult?.sources ?? Array.from(new Set(searchResult.map((lead) => lead.source).filter(Boolean))),
      researchStatus: researchResult ? (researchResult.verification.status === 'verified' ? 'verified_analysis' : researchResult.verification.status === 'needs_revision' ? 'analysis_needs_revision' : 'analysis_verification_failed') : (quotaError ? 'quota_limited_raw_results' : 'analysis_unavailable')
    };

    db.updateResearchTaskStatus(id, 'completed', finalResults);

  } catch (error) {
    console.error('Research task error:', error);
    db.updateResearchTaskStatus(id, 'failed');
  }
}