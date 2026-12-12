const $ = id => document.getElementById(id);
let token = "";
let cursor;
function notice(message,error=false) {
  $("status").textContent = message;
  $("status").classList.toggle("error",error);
}
async function run(button,task) {
  button.disabled = true;
  notice("Working…");
  try { await task(); }
  catch (error) { notice(error.message,true); window.scrollTo(0,0); }
  finally { button.disabled = false; }
}
async function api(path,data) {
  const response = await fetch("/api/admin/"+path,{
    method:data?"POST":"GET",
    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
    body:data ? JSON.stringify(data) : undefined
  });
  if (!response.ok) throw Error((await response.json()).error);
  return path.endsWith("/pdf") ? response.blob() : response.json();
}
function element(tag,text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function action(container,label,task) {
  const button = element("button",label);
  button.onclick = ()=>run(button,task);
  container.append(button);
}
async function showRecord(reference) {
  const data = await api(reference+"/record");
  const article = element("article","");
  article.append(element("h2","Signed form"),element("p",data.submitted));
  for (const section of data.sections) {
    article.append(element("h3",section.title));
    if (section.includeTerms) article.append(element("p",data.terms));
    for (const question of section.questions) {
      article.append(element("strong",question.label),element("p",question.value));
      if (question.type==="signature") {
        const img = new Image();
        img.src = data.signature;
        img.alt = "Client signature";
        article.append(img);
      }
    }
  }
  action(article,"Download signed PDF",async()=>{
    const url = URL.createObjectURL(await api(reference+"/pdf"));
    const link = document.createElement("a");
    link.href = url;
    link.download = "toolesspokes-consent-"+new Date(Date.parse(data.submitted)+8*3600000).toISOString().slice(0,10)+".pdf";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    notice("PDF downloaded.");
  });
  $("records").replaceChildren(article);
  $("older").hidden = true;
  notice("Viewing one record.");
  window.scrollTo(0,0);
}
function deliveryLabel(status) {
  return status === "sent" ? "accepted by Gmail" : status;
}
async function list(before) {
  const data = await api("list"+(before ? "?before="+before : ""));
  $("login").hidden = true;
  $("panel").hidden = false;
  $("account").value = data.account;
  $("admin").value = data.admin;
  $("summary").textContent = data.configured ? "Email settings · "+data.account : "Set up Gmail to send PDFs";
  $("settings").open = !data.configured;
  $("records").replaceChildren();
  for (const row of data.results) {
    cursor = row.id;
    const article = element("article","");
    const actions = element("div","");
    actions.className = "actions";
    article.append(element("h2",row.name),element("p",row.email+" · "+new Date(row.submitted).toLocaleString()),
      element("p","Client email: "+deliveryLabel(row.client_status)+" · Admin email: "+deliveryLabel(row.admin_status)),actions);
    action(actions,"View signed form",()=>showRecord(row.reference));
    if (row.client_status!=="sent" || row.admin_status!=="sent") {
      action(actions,"Retry unsent email",async()=>{
        const result = await api(row.reference+"/retry",{});
        await list(before);
        const failed = Object.values(result).includes("failed");
        notice(failed?"Gmail submission failed. Check Gmail settings.":"Gmail accepted the email for delivery.",failed);
        window.scrollTo(0,0);
      });
    }
    $("records").append(article);
  }
  $("older").hidden = data.results.length<30;
  notice(data.results.length ? "Newest first" : "No records on this page.");
  window.scrollTo(0,0);
}
$("login").onsubmit = event=>{
  event.preventDefault();
  token = $("password").value;
  $("password").value = "";
  run(event.submitter,async()=>{
    await list();
    if (/^#[a-f0-9-]{36}$/.test(location.hash)) await showRecord(location.hash.slice(1));
  });
};
$("mail").onsubmit = event=>{
  event.preventDefault();
  run(event.submitter,async()=>{
    const password = $("appPass").value;
    $("appPass").value = "";
    await api("settings",{account:$("account").value.trim(),password,admin:$("admin").value.trim()});
    await list();
    notice("Gmail verified and saved.");
  });
};
$("older").onclick = ()=>run($("older"),()=>list(cursor));
$("refresh").onclick = ()=>run($("refresh"),()=>list());
$("logout").onclick = ()=>{token="";location.replace("/admin");location.reload();};
