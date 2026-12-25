"use strict";
const REPO = "wugpt2026-altman/MyDynamicHomepage";
const BRANCH = "main";
const API = "https://api.github.com/repos/" + REPO + "/contents/links.json";
const $ = id => document.getElementById(id);
const copy = x => JSON.parse(JSON.stringify(x));
let data = null, sha = null, token = "", busy = false, selected = "all", editingId = null, conflict = false;
const validId = x => typeof x === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(x);
const newId = () => crypto.randomUUID();
function cleanText(x,max,required=false) {
  if (typeof x !== "string" || x.length > max || (required && !x.trim())) throw new Error("数据字段无效或过长。");
  return x.trim();
}
function cleanURL(input,allowBare=false) {
  let value=cleanText(input,2048,true);
  if (allowBare && !/^[a-z][a-z0-9+.-]*:/i.test(value)) value="https://"+value;
  let u; try {u=new URL(value);} catch {throw new Error("请输入有效网址，例如 https://example.com。");}
  if(!["https:","http:"].includes(u.protocol)||!u.hostname||u.username||u.password) throw new Error("仅允许不含用户名或密码的 HTTP / HTTPS 网址。");
  if(u.href.length>2048) throw new Error("网址过长。");
  return u.href;
}
function validate(raw) {
  if(!raw||raw.version!==1||!Array.isArray(raw.categories)||!Array.isArray(raw.links)||raw.categories.length>200||raw.links.length>3000)
    throw new Error("JSON 格式不正确（需要 version: 1、categories 和 links），或数量超出限制。");
  const categories=[], links=[], catIds=new Set(), catNames=new Set(), ids=new Set();
  for(const c of raw.categories){
    if(!c||!validId(c.id)||catIds.has(c.id)||["all","pinned"].includes(c.id)) throw new Error("分类 ID 无效或重复。");
    const name=cleanText(c.name,60,true);
    if(catNames.has(name)) throw new Error("分类名称重复。");
    catIds.add(c.id);catNames.add(name);categories.push({id:c.id,name});
  }
  for(const l of raw.links){
    if(!l||!validId(l.id)||ids.has(l.id)||!catIds.has(l.category)||typeof l.pinned!=="boolean") throw new Error("网址 ID、分类或置顶状态无效。");
    ids.add(l.id);
    links.push({id:l.id,name:cleanText(l.name,120,true),url:cleanURL(l.url),category:l.category,pinned:l.pinned,note:cleanText(l.note??"",500)});
  }
  return {version:1,categories,links};
}
function encodeUTF8(value){
  const bytes=new TextEncoder().encode(value);
  let bin="";for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(bin);
}
function decodeUTF8(value){
  return new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(atob(value.replace(/\s/g,"")),c=>c.charCodeAt(0)));
}
function status(msg,error=false){$("status").textContent=msg;$("status").classList.toggle("error",error);}
function el(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
function button(label,fn,cls){const b=el("button",label,cls);b.type="button";b.addEventListener("click",fn);return b;}
function errorText(e){return e instanceof Error?e.message:"操作失败，请重试。";}
function syncControls(){
  const canEdit=Boolean(token&&data&&sha&&!conflict);
  $("unlock").hidden=Boolean(token);$("lock").hidden=!token;
  for(const id of ["add","manage","import"])$(id).hidden=!canEdit;
  $("export").disabled=!data||busy;
  document.querySelectorAll("button").forEach(b=>{if(busy){if(!b.disabled)b.dataset.wasEnabled="1";b.disabled=true;}else if(b.dataset.wasEnabled){b.disabled=false;delete b.dataset.wasEnabled;}});
  $("export").disabled=!data||busy;
}
function setBusy(value){busy=value;syncControls();}
async function request(url,credential="",method="GET",body){
  const headers={Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"};
  if(credential)headers.Authorization="Bearer "+credential;
  if(body)headers["Content-Type"]="application/json";
  const res=await fetch(url,{method,headers,body:body?JSON.stringify(body):undefined,cache:"no-store",redirect:"error",credentials:"omit",signal:AbortSignal.timeout(20000)});
  if(!res.ok){
    let msg="GitHub API 返回 "+res.status;
    if(res.status===401)msg="Token 无效或已过期，请重新创建或输入。";
    if(res.status===403)msg="GitHub 拒绝请求：可能是权限不足或 API 频率限制。";
    if(res.status===404)msg="找不到链接文件，或 Token 未获得指定仓库权限。";
    if(res.status===409||res.status===422)msg="保存冲突或 GitHub 拒绝更新，请刷新数据后再操作。";
    const e=new Error(msg);e.status=res.status;throw e;
  }
  return res.json();
}
async function readRemote(credential=""){
  const f=await request(API+"?ref="+encodeURIComponent(BRANCH),credential);
  if(f.type!=="file"||f.encoding!=="base64"||typeof f.sha!=="string"||!f.content)throw new Error("无法读取 JSON 文件，文件可能过大。");
  return {data:validate(JSON.parse(decodeUTF8(f.content))),sha:f.sha};
}
async function load(){
  if(busy)return;setBusy(true);status("正在同步 GitHub…");
  try{
    const latest=await readRemote(token);data=latest.data;sha=latest.sha;conflict=false;status(token?"编辑模式 · 已同步 GitHub":"浏览模式 · 已同步 GitHub");
  }catch(e){
    if(!token){
      try{const res=await fetch("./links.json",{cache:"no-store"});if(!res.ok)throw new Error("静态数据不可用");data=validate(await res.json());sha=null;status("显示部署快照 · API 暂不可用，可能不是最新版",true);}
      catch{status(data?"同步失败 · 保留上次已读取数据":"读取失败，请点击刷新重试。",true);}
    }else{status(errorText(e)+" 请退出编辑或刷新。",true);}
  }finally{setBusy(false);render();}
}
async function connect(credential){
  if(busy)return;
  $("authError").textContent="";
  if(!/^github_pat_[a-zA-Z0-9_]+$/.test(credential)){ $("authError").textContent="请输入 Fine-grained personal access token（github_pat_ 开头）。";return;}
  setBusy(true);
  try{
    const user=await request("https://api.github.com/user",credential);
    if(String(user.login).toLowerCase()!==REPO.split("/")[0].toLowerCase())throw new Error("此 Token 不属于本仓库所有者。");
    const latest=await readRemote(credential);token=credential;data=latest.data;sha=latest.sha;conflict=false;
    $("token").value="";$("auth").close();status("编辑模式 · 已连接 GitHub（写入权限将在保存时验证）");
  }catch(e){$("authError").textContent=errorText(e);}
  finally{$("token").value="";setBusy(false);render();}
}
function disconnect(){if(busy)return;token="";sha=null;conflict=false;closeDialogs();render();load();}
function closeDialogs(){for(const d of document.querySelectorAll("dialog"))if(d.open)d.close();}
function readableState(){return Boolean(token&&sha&&!busy&&!conflict);}
async function persist(draft,message,errorId){
  if(!readableState())return false;
  setBusy(true);status("正在保存至 GitHub…");if(errorId)$(errorId).textContent="";
  try{
    const checked=validate(draft);const json=JSON.stringify(checked,null,2)+"\n";
    if(new TextEncoder().encode(json).length>800000)throw new Error("数据过大（上限 800 KB），请拆分收藏。");
    const r=await request(API,token,"PUT",{message,content:encodeUTF8(json),sha,branch:BRANCH});
    if(!r.content?.sha)throw new Error("保存结果未确认，请刷新检查。");
    data=checked;sha=r.content.sha;status("已保存到 GitHub · "+new Date().toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit"}));return true;
  }catch(e){
    if(e.status===409||e.status===422){conflict=true;sha=null;}
    const msg=errorText(e)+(conflict?" 本次修改未覆盖云端数据。关闭编辑窗口，点击刷新，再重新修改。":" 如遇网络中断，请先刷新确认是否已保存。");
    status(msg,true);if(errorId)$(errorId).textContent=msg;return false;
  }finally{setBusy(false);render();}
}
function matches(l,q){return !q||(l.name+" "+l.url+" "+l.note).toLocaleLowerCase().includes(q);}
function render(){
  syncControls();const nav=$("categories"),host=$("bookmarks");nav.replaceChildren();host.replaceChildren();
  if(!data){$("count").textContent="";host.append(el("div","暂无数据，请刷新重试。","empty"));return;}
  if(!["all","pinned"].includes(selected)&&!data.categories.some(c=>c.id===selected))selected="all";
  const q=$("search").value.trim().toLocaleLowerCase(), filtered=data.links.filter(l=>matches(l,q));
  const tabs=[{id:"all",name:"全部网址",count:data.links.length},{id:"pinned",name:"★ 常用网址",count:data.links.filter(l=>l.pinned).length},...data.categories.map(c=>({...c,count:data.links.filter(l=>l.category===c.id).length}))];
  for(const t of tabs){const b=button("",()=>{selected=t.id;render();},"navitem");b.append(el("span",t.name),el("small",String(t.count)));b.setAttribute("aria-current",String(t.id===selected));nav.append(b);}
  const showing=filtered.filter(l=>selected==="all"||(selected==="pinned"?l.pinned:l.category===selected));
  $("count").textContent=showing.length+" / "+data.links.length+" 个网址";
  const groups=[];
  if(selected==="all"){
    const pins=showing.filter(l=>l.pinned);if(pins.length)groups.push({name:"★ 常用网址",items:pins});
    for(const c of data.categories){const items=showing.filter(l=>l.category===c.id&&!l.pinned);if(items.length)groups.push({name:c.name,items});}
  }else{
    const name=selected==="pinned"?"★ 常用网址":data.categories.find(c=>c.id===selected)?.name||"网址";
    const items=[...showing].sort((a,b)=>Number(b.pinned)-Number(a.pinned));
    if(items.length)groups.push({name,items});
  }
  if(!groups.length)host.append(el("div",q?"没有匹配的网址。":"这里还没有网址。"+(token?" 点击「添加网址」开始。":""),"empty"));
  for(const group of groups){
    const section=el("section",undefined,"section");section.append(el("h2",group.name));const cards=el("div",undefined,"cards");
    for(const l of group.items){
      const card=el("article",undefined,"bookmark");const a=el("a");a.href=l.url;a.target="_blank";a.rel="noopener noreferrer";a.title=l.url;
      const monogram=el("span",Array.from(l.name.trim())[0].toUpperCase(),"monogram");monogram.setAttribute("aria-hidden","true");
      const detail=el("span",undefined,"detail");detail.append(el("span",l.name,"name"),el("span",new URL(l.url).hostname,"domain"));a.append(monogram,detail);card.append(a);
      if(l.note)card.append(el("p",l.note,"note"));
      if(readableState()){
        const tools=el("div",undefined,"cardtools");
        tools.append(button(l.pinned?"取消置顶":"置顶",()=>togglePin(l.id)),button("↑",()=>moveLink(l.id,-1)),button("↓",()=>moveLink(l.id,1)),button("编辑",()=>openEditor(l.id)));
        card.append(tools);
      }
      cards.append(card);
    }
    section.append(cards);host.append(section);
  }
  if($("categoryDialog").open)renderCategories();
}
function openEditor(id=null){
  if(!readableState())return;
  if(!data.categories.length){$("categoryDialog").showModal();renderCategories();return;}
  editingId=id;const l=id?data.links.find(x=>x.id===id):null;
  $("editorTitle").textContent=l?"编辑网址":"添加网址";$("linkName").value=l?.name||"";$("linkUrl").value=l?.url||"";$("linkNote").value=l?.note||"";$("linkPinned").checked=l?.pinned||false;
  $("linkCategory").replaceChildren();for(const c of data.categories){const opt=el("option",c.name);opt.value=c.id;$("linkCategory").append(opt);}
  $("linkCategory").value=l?.category||(data.categories.some(c=>c.id===selected)?selected:data.categories[0].id);
  $("deleteLink").hidden=!l;$("editError").textContent="";$("editor").showModal();$("linkName").focus();
}
async function submitLink(){
  if(!readableState())return;
  try{
    const l={id:editingId||newId(),name:cleanText($("linkName").value,120,true),url:cleanURL($("linkUrl").value,true),category:$("linkCategory").value,pinned:$("linkPinned").checked,note:cleanText($("linkNote").value,500)};
    const draft=copy(data);const index=draft.links.findIndex(x=>x.id===editingId);
    if(editingId&&index<0)throw new Error("网址已经不存在。");
    if(index>=0)draft.links[index]=l;else draft.links.push(l);
    if(await persist(draft,editingId?"Update bookmark":"Add bookmark","editError")){$("editor").close();if(!editingId&&selected!=="all"&&selected!=="pinned")selected=l.category;render();}
  }catch(e){$("editError").textContent=errorText(e);}
}
async function deleteLink(){
  if(!readableState()||!editingId||!confirm("确定删除这个网址？"))return;
  const draft=copy(data);draft.links=draft.links.filter(l=>l.id!==editingId);
  if(await persist(draft,"Delete bookmark","editError"))$("editor").close();
}
async function togglePin(id){
  if(!readableState())return;const draft=copy(data), l=draft.links.find(x=>x.id===id);if(!l)return;l.pinned=!l.pinned;await persist(draft,"Toggle pinned bookmark");
}
async function moveLink(id,delta){
  if(!readableState())return;const draft=copy(data),from=draft.links.findIndex(x=>x.id===id);if(from<0)return;const l=draft.links[from];
  const siblings=draft.links.map((x,i)=>({x,i})).filter(({x})=>selected==="pinned"||selected==="all"&&l.pinned?x.pinned:x.category===l.category&&x.pinned===l.pinned).map(({i})=>i);
  const to=siblings[siblings.indexOf(from)+delta];if(to===undefined)return;
  [draft.links[from],draft.links[to]]=[draft.links[to],draft.links[from]];await persist(draft,"Reorder bookmarks");
}
function renderCategories(){
  const box=$("categoryList");box.replaceChildren();
  for(const [i,c] of data.categories.entries()){
    const row=el("div",undefined,"categoryrow");row.append(el("strong",c.name));const up=button("↑",()=>moveCategory(c.id,-1)),down=button("↓",()=>moveCategory(c.id,1));
    up.disabled=i===0||!readableState();down.disabled=i===data.categories.length-1||!readableState();
    const rename=button("改名",()=>renameCategory(c.id)),remove=button("删除",()=>removeCategory(c.id),"danger");
    rename.disabled=remove.disabled=!readableState();row.append(up,down,rename,remove);box.append(row);
  }
}
async function addCategory(){
  if(!readableState())return;
  try{const name=cleanText($("categoryName").value,60,true);const draft=copy(data);draft.categories.push({id:newId(),name});if(await persist(draft,"Add category","categoryError"))$("categoryName").value="";}
  catch(e){$("categoryError").textContent=errorText(e);}
}
async function moveCategory(id,delta){
  if(!readableState())return;const draft=copy(data),i=draft.categories.findIndex(c=>c.id===id),j=i+delta;if(i<0||j<0||j>=draft.categories.length)return;
  [draft.categories[i],draft.categories[j]]=[draft.categories[j],draft.categories[i]];await persist(draft,"Reorder categories","categoryError");
}
async function renameCategory(id){
  if(!readableState())return;const draft=copy(data),c=draft.categories.find(x=>x.id===id);if(!c)return;const name=prompt("新的分类名称",c.name);if(name===null)return;
  try{c.name=cleanText(name,60,true);await persist(draft,"Rename category","categoryError");}catch(e){$("categoryError").textContent=errorText(e);}
}
async function removeCategory(id){
  if(!readableState())return;if(data.links.some(l=>l.category===id)){$("categoryError").textContent="此分类仍有网址，请先移动或删除其中的网址。";return;}
  if(!confirm("确定删除空分类？"))return;const draft=copy(data);draft.categories=draft.categories.filter(c=>c.id!==id);await persist(draft,"Delete category","categoryError");
}
function exportJSON(){
  if(!data)return;const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+"\n"],{type:"application/json"}));const a=el("a");a.href=url;a.download="homepage-links-"+new Date().toISOString().slice(0,10)+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function importJSON(file){
  if(!readableState()||!file)return;
  try{
    if(file.size>800000)throw new Error("备份文件过大。");const draft=validate(JSON.parse(await file.text()));
    if(!confirm("导入将替换现有的全部分类和网址。建议先导出备份。确定导入 "+draft.links.length+" 个网址？"))return;
    await persist(draft,"Import bookmarks backup");
  }catch(e){status(errorText(e),true);}
}
function setTheme(theme){document.documentElement.dataset.theme=theme;try{localStorage.setItem("mydynamic-homepage-theme",theme);}catch{}}
function init(){
  let theme;try{theme=localStorage.getItem("mydynamic-homepage-theme");}catch{}
  setTheme(["light","dark"].includes(theme)?theme:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");
  $("theme").addEventListener("click",()=>setTheme(document.documentElement.dataset.theme==="light"?"dark":"light"));
  $("date").textContent=new Intl.DateTimeFormat("zh-CN",{dateStyle:"full"}).format(new Date());
  $("search").addEventListener("input",render);$("refresh").addEventListener("click",load);
  $("unlock").addEventListener("click",()=>{$("authError").textContent="";$("auth").showModal();$("token").focus();});
  $("lock").addEventListener("click",disconnect);$("add").addEventListener("click",()=>openEditor());$("deleteLink").addEventListener("click",deleteLink);
  $("manage").addEventListener("click",()=>{$("categoryError").textContent="";$("categoryDialog").showModal();renderCategories();});
  $("export").addEventListener("click",exportJSON);$("import").addEventListener("click",()=>$("file").click());
  $("file").addEventListener("change",()=>{const f=$("file").files[0];$("file").value="";importJSON(f);});
  $("authForm").addEventListener("submit",e=>{e.preventDefault();connect($("token").value.trim());});
  $("editForm").addEventListener("submit",e=>{e.preventDefault();submitLink();});
  $("categoryForm").addEventListener("submit",e=>{e.preventDefault();addCategory();});
  document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>{if(!busy)$(b.dataset.close).close();}));
  document.querySelectorAll("dialog").forEach(d=>d.addEventListener("cancel",e=>{if(busy)e.preventDefault();}));
  $("auth").addEventListener("close",()=>{$("token").value="";});
  load();
}
init();
