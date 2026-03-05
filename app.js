// app.js - single client-side datastore using localStorage
const DB_KEY = "rixi_library_v1";

function loadDB(){
  const raw = localStorage.getItem(DB_KEY);
  if(raw) return JSON.parse(raw);
  const seed = {books:[], members:[], issues:[]};
  localStorage.setItem(DB_KEY, JSON.stringify(seed));
  return seed;
}

function saveDB(db){ localStorage.setItem(DB_KEY, JSON.stringify(db)); }

function uid(prefix="id"){ return prefix + "_" + Math.random().toString(36).slice(2,9); }

// Data helpers
function addBook(title, author, copies=1){
  const db = loadDB();
  const b = {id: uid("b"), title, author, copies: Number(copies), available: Number(copies), createdAt: Date.now()};
  db.books.push(b); saveDB(db); triggerUpdate();
  return b;
}
function editBook(id, data){ const db=loadDB(); const b=db.books.find(x=>x.id===id); if(!b) return; Object.assign(b,data); saveDB(db); triggerUpdate(); }
function removeBook(id){ const db=loadDB(); db.books=db.books.filter(b=>b.id!==id); // remove related issues
  db.issues=db.issues.filter(i=>i.bookId!==id); saveDB(db); triggerUpdate();
}

function addMember(name, email=""){ const db=loadDB(); const m={id:uid("m"), name, email, createdAt:Date.now()}; db.members.push(m); saveDB(db); triggerUpdate(); return m; }
function editMember(id,data){ const db=loadDB(); const m=db.members.find(x=>x.id===id); if(!m) return; Object.assign(m,data); saveDB(db); triggerUpdate(); }
function removeMember(id){ const db=loadDB(); db.members=db.members.filter(m=>m.id!==id); db.issues=db.issues.filter(i=>i.memberId!==id); saveDB(db); triggerUpdate(); }

function issueBook(bookId, memberId, issuedDate, dueDate){
  const db=loadDB();
  const book = db.books.find(b=>b.id===bookId);
  if(!book || book.available<=0) return null;
  const issue = {id:uid("i"), bookId, memberId, issuedDate:issuedDate||new Date().toISOString().slice(0,10), dueDate:dueDate||"", returned:false};
  db.issues.push(issue);
  book.available -= 1;
  saveDB(db); triggerUpdate();
  return issue;
}

function returnIssue(issueId){
  const db=loadDB();
  const issue = db.issues.find(i=>i.id===issueId); if(!issue) return;
  if(issue.returned) return;
  issue.returned = true; issue.returnedAt = new Date().toISOString();
  const book = db.books.find(b=>b.id===issue.bookId); if(book) book.available += 1;
  saveDB(db); triggerUpdate();
}

function deleteIssue(issueId){
  const db=loadDB();
  const issue = db.issues.find(i=>i.id===issueId); if(!issue) return;
  // if not returned, restore availability
  if(!issue.returned){
    const book = db.books.find(b=>b.id===issue.bookId); if(book) book.available += 1;
  }
  db.issues = db.issues.filter(i=>i.id!==issueId);
  saveDB(db); triggerUpdate();
}

// UI binding and live update events
const listeners = [];
function onUpdate(fn){ listeners.push(fn); }
function triggerUpdate(){ const db=loadDB(); listeners.forEach(f=>f(db)); localStorage.setItem(DB_KEY+"_sync", Date.now()); }

// cross-tab sync
window.addEventListener("storage", (e)=>{ if(e.key===DB_KEY || e.key===DB_KEY+"_sync") { listeners.forEach(f=>f(loadDB())); } });

// Shared renderers
function renderStats(db){
  const totalBooks = db.books.length;
  const totalMembers = db.members.length;
  const activeIssues = db.issues.filter(i=>!i.returned).length;
  const available = db.books.reduce((s,b)=>s+b.available,0);
  const el = (id)=>document.getElementById(id);
  if(el("statBooks")) el("statBooks").textContent = totalBooks;
  if(el("statMembers")) el("statMembers").textContent = totalMembers;
  if(el("statIssues")) el("statIssues").textContent = activeIssues;
  if(el("statAvailable")) el("statAvailable").textContent = available;
}

// page-specific scripts
function mountDashboard(){
  const db = loadDB();
  renderStats(db);
  // recent books
  const tbody = document.querySelector("#recentBooks tbody");
  if(tbody){
    tbody.innerHTML = "";
    db.books.slice().sort((a,b)=>b.createdAt-a.createdAt).slice(0,8).forEach(b=>{
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>${escapeHtml(b.title)}</td><td>${escapeHtml(b.author)}</td><td>${b.available}/${b.copies}</td>`;
      tbody.appendChild(tr);
    });
  }

  // active issues table (shows names)
  const issuesT = document.querySelector("#activeIssues tbody");
  if(issuesT){
    issuesT.innerHTML = "";
    db.issues.filter(i=>!i.returned).forEach(i=>{
      const book = db.books.find(b=>b.id===i.bookId) || {title:"(deleted)"};
      const member = db.members.find(m=>m.id===i.memberId) || {name:"(deleted)"};
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>${escapeHtml(book.title)}</td><td>${escapeHtml(member.name)}</td><td>${i.issuedDate}</td><td>${i.dueDate||"-"}</td><td><button class="btn" data-return="${i.id}">Return</button></td>`;
      issuesT.appendChild(tr);
    });
    issuesT.querySelectorAll("button[data-return]").forEach(btn=>btn.addEventListener("click", ()=>{ returnIssue(btn.dataset.return); }));
  }

  // quick add handlers
  const qAdd = document.getElementById("quickAddBook");
  if(qAdd) qAdd.onclick = ()=>{ const t=document.getElementById("quickTitle").value.trim(); const a=document.getElementById("quickAuthor").value.trim(); if(!t) return alert("Title required"); addBook(t,a||"Unknown",1); document.getElementById("quickTitle").value=""; document.getElementById("quickAuthor").value=""; };
  const qAddM = document.getElementById("quickAddMember");
  if(qAddM) qAddM.onclick = ()=>{ const n=document.getElementById("quickMember").value.trim(); if(!n) return alert("Name required"); addMember(n); document.getElementById("quickMember").value=""; };
}

// Escape helper
function escapeHtml(s){ return String(s||"").replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

function mountBooks(){
  const tbody = document.querySelector("#booksTable tbody");
  function refresh(db){
    renderStats(db);
    if(!tbody) return;
    tbody.innerHTML = "";
    db.books.forEach(b=>{
      const tr=document.createElement("tr");
      tr.innerHTML = `<td>${b.id}</td><td>${escapeHtml(b.title)}</td><td>${escapeHtml(b.author)}</td><td>${b.copies}</td><td>${b.available}</td>
        <td><button class="btn" data-edit="${b.id}">Edit</button> <button class="btn secondary" data-del="${b.id}">Delete</button></td>`;
      tbody.appendChild(tr);
    });
    tbody.querySelectorAll("button[data-edit]").forEach(btn=>btn.onclick=()=>{
      const id=btn.dataset.edit; const newTitle=prompt("New title?"); if(newTitle) editBook(id,{title:newTitle});
    });
    tbody.querySelectorAll("button[data-del]").forEach(btn=>btn.onclick=()=>{ if(confirm("Delete book?")) removeBook(btn.dataset.del); });
  }
  onUpdate(refresh); refresh(loadDB());

  const addBtn = document.getElementById("addBookBtn");
  if(addBtn) addBtn.onclick = ()=>{ const t=document.getElementById("bookTitle").value.trim(); const a=document.getElementById("bookAuthor").value.trim(); const c=document.getElementById("bookCopies").value||1; if(!t) return alert("Title required"); addBook(t,a||"Unknown",c); document.getElementById("bookTitle").value=""; document.getElementById("bookAuthor").value=""; document.getElementById("bookCopies").value=1; };
}

function mountMembers(){
  const tbody = document.querySelector("#membersTable tbody");
  function refresh(db){
    renderStats(db);
    if(!tbody) return;
    tbody.innerHTML = "";
    db.members.forEach(m=>{
      const tr=document.createElement("tr");
      tr.innerHTML = `<td>${m.id}</td><td>${escapeHtml(m.name)}</td><td>${escapeHtml(m.email)}</td>
        <td><button class="btn" data-edit="${m.id}">Edit</button> <button class="btn secondary" data-del="${m.id}">Delete</button></td>`;
      tbody.appendChild(tr);
    });
    tbody.querySelectorAll("button[data-edit]").forEach(btn=>btn.onclick=()=>{
      const id=btn.dataset.edit; const newName=prompt("New name?"); if(newName) editMember(id,{name:newName});
    });
    tbody.querySelectorAll("button[data-del]").forEach(btn=>btn.onclick=()=>{ if(confirm("Delete member?")) removeMember(btn.dataset.del); });
  }
  onUpdate(refresh); refresh(loadDB());

  const addBtn = document.getElementById("addMemberBtn");
  if(addBtn) addBtn.onclick = ()=>{ const n=document.getElementById("memberName").value.trim(); const e=document.getElementById("memberEmail").value.trim(); if(!n) return alert("Name required"); addMember(n,e); document.getElementById("memberName").value=""; document.getElementById("memberEmail").value=""; };
}

function mountIssues(){
  const bookSelect = document.getElementById("issueBookSelect");
  const memberSelect = document.getElementById("issueMemberSelect");
  const issuesTbody = document.querySelector("#issuesTable tbody");
  function refresh(db){
    renderStats(db);
    // populate selects
    if(bookSelect){
      bookSelect.innerHTML = "";
      db.books.filter(b=>b.available>0).forEach(b=>{ const o=document.createElement("option"); o.value=b.id; o.textContent=`${b.title} (${b.available}/${b.copies})`; bookSelect.appendChild(o); });
    }
    if(memberSelect){
      memberSelect.innerHTML = "";
      db.members.forEach(m=>{ const o=document.createElement("option"); o.value=m.id; o.textContent=m.name; memberSelect.appendChild(o); });
    }
    // issues table
    if(issuesTbody){
      issuesTbody.innerHTML = "";
      db.issues.forEach(i=>{
        const b = db.books.find(x=>x.id===i.bookId) || {title:"(deleted)"};
        const m = db.members.find(x=>x.id===i.memberId) || {name:"(deleted)"};
        const tr=document.createElement("tr");
        tr.innerHTML = `<td>${escapeHtml(b.title)}</td><td>${escapeHtml(m.name)}</td><td>${i.issuedDate}</td><td>${i.dueDate||"-"}</td>
          <td>${i.returned?'<span class="muted">Returned</span>':'<button class="btn" data-return="'+i.id+'">Return</button> <button class="btn secondary" data-del="'+i.id+'">Delete</button>'}</td>`;
        issuesTbody.appendChild(tr);
      });
      issuesTbody.querySelectorAll("button[data-return]").forEach(btn=>btn.onclick=()=>{ returnIssue(btn.dataset.return); });
      issuesTbody.querySelectorAll("button[data-del]").forEach(btn=>btn.onclick=()=>{ if(confirm("Delete issue?")) deleteIssue(btn.dataset.del); });
    }
  }
  onUpdate(refresh); refresh(loadDB());

  const issueBtn = document.getElementById("issueBtn");
  if(issueBtn) issueBtn.onclick = ()=>{
    const bookId = bookSelect.value; const memberId = memberSelect.value;
    const issued = document.getElementById("issueDate").value || new Date().toISOString().slice(0,10);
    const due = document.getElementById("dueDate").value || "";
    if(!bookId || !memberId) return alert("Select book and member");
    issueBook(bookId, memberId, issued, due);
  };
}

// Auto-mount based on page
document.addEventListener("DOMContentLoaded", ()=>{
  const p = location.pathname.split("/").pop();
  if(document.querySelector("#statBooks")) mountDashboard();
  if(document.querySelector("#booksTable")) mountBooks();
  if(document.querySelector("#membersTable")) mountMembers();
  if(document.querySelector("#issuesTable")) mountIssues();

  // global quick add wiring if present on other pages
  const qTitle = document.getElementById("quickTitle");
  if(qTitle && document.getElementById("quickAddBook")) document.getElementById("quickAddBook").onclick = ()=>{ const t=qTitle.value.trim(); const a=document.getElementById("quickAuthor").value.trim(); if(!t) return alert("Title required"); addBook(t,a||"Unknown"); qTitle.value=""; document.getElementById("quickAuthor").value=""; };
  const qMember = document.getElementById("quickMember");
  if(qMember && document.getElementById("quickAddMember")) document.getElementById("quickAddMember").onclick = ()=>{ const n=qMember.value.trim(); if(!n) return alert("Name required"); addMember(n); qMember.value=""; };

  // listen for updates to refresh UI instantly (same-tab)
  onUpdate((db)=>{ /* user callbacks handled in mount functions */ });
});
