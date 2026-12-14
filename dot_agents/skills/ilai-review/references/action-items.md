# Action items with shared checks

The review artifact's findings, follow-ups and to-dos are one checklist whose checks persist in the artifact's database, so every reader on every machine sees the same state. A banner under the hero counts the must-fixes and turns green ("Good to go") when all are checked. A small copy of that progress sits at the bottom of the table of contents, so it stays in view while the reader scrolls: in the sticky TOC on wide screens, a fixed corner card below 1100px.

## Publish order

1. Publish the page (`publish_files`).
2. Declare its capabilities, which republishes it:
   `declare_capabilities` with `{"db": {"rules": [{"path": "checks", "read": "view", "write": "interact"}]}, "user": {"scopes": ["profile"]}}`.
   `write` can't be `view`: a Viewer never writes shared data, so whoever checks items needs **Contributor** access. Tell Ilai to grant it to the author when he shares the page.
3. A later republish of a page that already declares `db` keeps the declaration; pass `shared_live` once it is shared.
4. Check `db_list` on collection `checks` answers (empty is fine). Never seed it: an unchecked item is an absent doc.

## Who can check

Checking writes the shared database, which needs **Contributor** access or above (Editor, owner). Viewers and Commenters read the checks but can't change them; the page shows them "View only". Agents write through `db_write` as the user running them, so they need the same access.

## Marking an item as an agent

When an agent fixes or answers an item (the author's agent addressing review comments, or you re-checking a push), it reads `db_list` on `checks`, then writes `db_write` `checks/<id>` with `{"done": true, "note": "Fixed in <sha or PR>: what changed", "by": "agent:<name>", "at": <epoch ms>}`. Mark only what the head proves: the note names the commit that fixed it.

## Page parts

- `ITEMS`: one entry per finding card (`id` = the card's element id: `m1`, `q2`, `f3`, `n1`) and per extra to-do (`d1`…). `g` is one of `Must-fix`, `Question`, `Follow-up`, `Nit`, `To-do`; `b` is when it must be done (`Merge`, `Wiring`, `GA`). Only `Must-fix` items count toward the banner.
- The `Action items` section (`#todo`) holds `<p id="track-note">` and `<div id="todo-list">`; the script renders one table per group and adds a checkbox to each finding card's `<h3>`, both bound to the same doc `checks/<id>` (`{done, note, by: user id or "agent:<name>", at: ms}`).
- The banner names every open item, must-fixes first, then the other groups. Each id is an `<a href="#<id>">` to its card, so the banner is the way into the findings.
- The hero holds the banner: `<div class="status" id="status" role="status"><b id="status-t"></b><span class="bar"><i id="status-bar"></i></span><span id="status-s"></span></div>`.
- The TOC holds the mini bar as its last child: `<a class="tocbar" id="tocbar" href="#todo"><b id="tocbar-t"></b><br><span id="tocbar-a"></span><span class="bar"><i id="tocbar-bar"></i></span></a>`; the section-highlight observer skips it (`#toc a:not(.tocbar)`).
- Each item has a **resolution** text field; a box can be checked only once its resolution is filled (a commit, PR or answer). The resolution shows under the finding card's heading. A doc is `{done, note, by, at}`.
- Under the track note sits a `<details>` telling agents how to mark an item (keep it verbatim):
  `<details class="small"><summary>For agents: mark an item</summary><p>Write the artifact’s database with <code>db_write</code> on this artifact’s slug, document <code>checks/&lt;id&gt;</code> (<code>m1</code>, <code>q2</code>, <code>f3</code>, <code>n1</code>, <code>d1</code>), data <code>{"done": true, "note": "Fixed in &lt;sha or PR&gt;: what changed", "by": "agent:&lt;name&gt;", "at": &lt;epoch ms&gt;}</code>. An item is complete only with a non-empty <code>note</code>. Read the current state with <code>db_list</code> on <code>checks</code> first.</p></details>`
- Names come from `user.profiles(ids)` at render; store only ids.

## CSS

```css
.status{display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px;margin:22px 0 0;padding:14px 16px;background:#0a2f37;border:1px solid #1f5d68}
.status b{font:700 20px "Inter Tight",sans-serif}.status .bar{flex:1 1 180px;height:10px;background:#1f5d68}.status .bar i{display:block;height:100%;background:var(--coral);width:0}
.status a{color:#fff;font-weight:700;text-decoration-color:#ff9c87}.status a:hover{color:#ffcfc4}.status.go{background:#1f7a4d;border-color:#2e9a63}.status.go .bar i{background:#e6f5c8}
.ck{width:22px;height:22px;accent-color:#1f7a4d;cursor:pointer;flex:none;margin:0}
.card h3 label{display:flex;gap:10px;align-items:flex-start;cursor:pointer}
.card.done{opacity:.62}.card.done h3{text-decoration:line-through;text-decoration-color:var(--mute)}
.todo td:first-child{width:44px}.todo tr.done td:not(:first-child){color:var(--mute)}.todo tr.done a{text-decoration-line:line-through}
.todo .by{font-size:12px;color:var(--mute);text-decoration:none;display:block}
#track-note{margin:6px 0 0}
.nt{display:block;width:100%;margin:8px 0 2px;padding:8px 10px;font:inherit;font-size:16px;background:var(--bg);color:var(--ink);border:1px solid var(--rule)}.nt:focus{outline:2px solid var(--coral);outline-offset:1px}
.res{margin:-4px 0 12px;padding:8px 12px;background:light-dark(#e7f4ec,#14301f);border-left:3px solid #1f7a4d;font-size:15px}
.tocbar{display:block;margin:16px 0 0 10px;padding:10px 0 0;border-top:1px solid var(--rule);font-size:13px;color:var(--mute);text-decoration:none}
.tocbar b{color:var(--ink)}.tocbar .bar{display:block;height:6px;background:var(--rule);margin-top:6px}.tocbar .bar i{display:block;height:100%;width:0;background:var(--coral)}
.tocbar.go b{color:light-dark(#1f7a4d,#7fd3a5)}.tocbar.go .bar i{background:#1f7a4d}
@media(max-width:1099px){.tocbar{position:fixed;z-index:5;right:12px;bottom:12px;margin:0;width:200px;padding:10px 12px;border:1px solid var(--rule);background:var(--card);box-shadow:0 4px 14px rgba(0,0,0,.18)}}
```

## Script (inside the page's last `<script>{ … }</script>` block)

```js
const ITEMS=[
{id:'m1',g:'Must-fix',pr:'#101',b:'Merge',t:'Retry the write after the ack, not before'},
{id:'q1',g:'Question',pr:'#102',b:'Merge',t:'Why a second flag instead of the existing one?'},
{id:'f1',g:'Follow-up',pr:'#101',b:'GA',t:'Ticket the cleanup job'},
{id:'d1',g:'To-do',pr:'Stack',b:'Merge',t:'Paste the end-to-end run result'}];
const state={},esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
let db=null,me=null,users=null,canWrite=false,names={};
const groups=['Must-fix','Question','Follow-up','Nit','To-do'],tagOf={'Must-fix':'t-m','Question':'t-q','Follow-up':'t-f','Nit':'t-n','To-do':'t-ok'};
document.getElementById('todo-list').innerHTML=groups.map(g=>`<h3>${g}s</h3><table class="todo stack"><thead><tr><th>Done</th><th>Item and resolution</th><th>PR</th><th>Before</th></tr></thead><tbody>${ITEMS.filter(i=>i.g===g).map(i=>`<tr id="row-${i.id}"><td><input type="checkbox" class="ck" data-id="${i.id}" aria-label="${i.id.toUpperCase()} done" disabled></td><td><span class="tag ${tagOf[g]}">${i.id.toUpperCase()}</span>${document.getElementById(i.id)?`<a href="#${i.id}">${esc(i.t)}</a>`:esc(i.t)}<input class="nt" data-id="${i.id}" type="text" maxlength="500" placeholder="Resolution: commit, PR or answer (needed to check)" aria-label="${i.id.toUpperCase()} resolution" disabled><span class="by" data-by="${i.id}"></span></td><td>${esc(i.pr)}</td><td>${i.b}</td></tr>`).join('')}</tbody></table>`).join('');
for(const i of ITEMS){const c=document.getElementById(i.id);const h=c&&c.querySelector('h3');if(h){h.innerHTML=`<label><input type="checkbox" class="ck" data-id="${i.id}" aria-label="${i.id.toUpperCase()} done" disabled><span>${h.innerHTML}</span></label>`;h.insertAdjacentHTML('afterend',`<p class="res" data-res="${i.id}" hidden></p>`)}}
const note=document.getElementById('track-note');
const who=by=>!by?'someone':String(by).startsWith('agent:')?`agent ${String(by).slice(6)||''}`.trim():(names[by]||'someone');
function paint(){const must=ITEMS.filter(i=>i.g==='Must-fix'),done=must.filter(i=>state[i.id]?.done);
for(const el of document.querySelectorAll('.ck')){el.checked=!!state[el.dataset.id]?.done;el.disabled=!canWrite}
for(const el of document.querySelectorAll('.nt')){el.disabled=!canWrite;if(document.activeElement!==el)el.value=state[el.dataset.id]?.note||''}
for(const i of ITEMS){const st=state[i.id],v=!!st?.done;document.getElementById('row-'+i.id)?.classList.toggle('done',v);document.getElementById(i.id)?.classList.toggle('done',v);
const by=document.querySelector(`[data-by="${i.id}"]`);if(by)by.textContent=v?`Checked by ${who(st.by)}${st.at?' · '+new Date(st.at).toLocaleDateString(undefined,{month:'short',day:'numeric'}):''}`:'';
const r=document.querySelector(`[data-res="${i.id}"]`);if(r){r.hidden=!st?.note;r.textContent=st?.note?`Resolution: ${st.note}`:''}}
const stEl=document.getElementById('status'),go=done.length===must.length,open=must.filter(i=>!state[i.id]?.done).map(i=>i.id.toUpperCase());
stEl.classList.toggle('go',go);document.getElementById('status-bar').style.width=(100*done.length/must.length)+'%';
document.getElementById('status-t').textContent=go?'Good to go: every must-fix is checked':`Must-fix ${done.length} / ${must.length} done`;
const all=ITEMS.filter(i=>state[i.id]?.done).length,tb=document.getElementById('tocbar');tb.classList.toggle('go',go);document.getElementById('tocbar-bar').style.width=(100*done.length/must.length)+'%';document.getElementById('tocbar-t').textContent=go?'Good to go':`Must-fix ${done.length} / ${must.length}`;document.getElementById('tocbar-a').textContent=`${all} / ${ITEMS.length} items checked`;
const lk=i=>`<a href="#${i.id}">${i.id.toUpperCase()}</a>`,rest=ITEMS.filter(i=>i.g!=='Must-fix'&&!state[i.id]?.done);
document.getElementById('status-s').innerHTML=(go?`All ${must.length} must-fixes checked`:`Must-fix open: ${must.filter(i=>!state[i.id]?.done).map(lk).join(', ')}`)+(rest.length?` · Other open: ${rest.map(lk).join(', ')}`:'')}
paint();
async function save(id,next){const prev=state[id];state[id]=next;paint();
try{await db.collection('checks').doc(id).set(next)}catch(err){state[id]=prev;paint();note.textContent='Could not save. You need Contributor access to this page.'}}
document.addEventListener('change',e=>{const el=e.target;if(!db||!canWrite)return;const id=el.dataset?.id;if(!id)return;const cur=state[id]||{};
if(el.classList.contains('nt')){const t=el.value.trim();if(t===(cur.note||''))return;if(!t&&cur.done){el.value=cur.note;return}save(id,{done:!!cur.done,note:t,by:me,at:Date.now()});return}
if(!el.classList.contains('ck'))return;
if(el.checked&&!(cur.note||'').trim()){const row=document.querySelector(`.nt[data-id="${id}"]`);const typed=row?.value.trim();if(!typed){el.checked=false;row?.scrollIntoView({block:'center'});row?.focus();note.textContent=`Write how ${id.toUpperCase()} was resolved before checking it.`;return}
save(id,{done:true,note:typed,by:me,at:Date.now()});return}
save(id,{done:el.checked,note:cur.note||'',by:me,at:Date.now()})});
(async()=>{const t=setTimeout(()=>{note.textContent='Shared checks are not loading in this view.'},10000);
db=await claude.use('db');users=await claude.use('user');
if(!db){clearTimeout(t);note.textContent='Sign in to claude.ai to see and change the shared checks.';return}
me=users?await users.id():null;const w=users?await users.can('data.write'):null;canWrite=w!==false;
db.collection('checks').onSnapshot(async snap=>{clearTimeout(t);for(const d of snap.docs){const v=d.data();state[d.id]={done:!!v.done,note:typeof v.note==='string'?v.note:'',by:v.by,at:v.at}}
const ids=[...new Set(Object.values(state).map(v=>v.by).filter(b=>b&&!String(b).startsWith('agent:')))];if(users&&ids.length){const ps=await users.profiles(ids);for(const id of ids)names[id]=ps[id]?.name||''}
note.textContent=canWrite?'Checks save for everyone who opens this page. Write the resolution, then check the box.':'View only: ask Ilai for Contributor access to check items.';paint()},()=>{clearTimeout(t);note.textContent='Shared checks could not load.'})})();
```

Before publishing, render the page with a stubbed `window.claude` (a `db` whose `onSnapshot` returns two checked docs) to check the banner and the struck rows before publishing.
