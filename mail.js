import { butterfly } from "./butterfly.js";
import { submissionTime } from "./document.js";

const escape = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;")
  .replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const instagram = "https://www.instagram.com/tooless.pokes/";
const serif = "Georgia,'Times New Roman',serif";
const divider = '<div style="color:#946c4a;font-size:15px;line-height:24px;text-align:center">─── &nbsp;✦&nbsp; ───</div>';

export function renderEmail(record, adminLink, logo = "cid:butterfly@toolesspokes.pages.dev") {
  const answers = Object.fromEntries(record.sections.flatMap(s => s.questions.map(q => [q.id,q.value])));
  const name = answers.fullName.trim().replace(/\s+/g, " ");
  const first = name.split(" ")[0];
  const { date, stamp, filename } = submissionTime(record.submitted);
  const subject = adminLink ? "New consent form — " + name : "Your signed tattoo consent form · tooless.pokes";
  const heading = adminLink ? "New consent form" : "Thank you for your trust.";
  const fields = [["Client",name],["Email",answers.email],["Submitted",stamp],["Reference",record.reference]];
  const privacy = "Your PDF includes your health information and signature. Please keep it private.";
  const intro = "We received your tattoo consent form. Your signed copy is attached for your records.";
  const copy = adminLink
    ? fields.map(([key,value]) => key + ": " + value).join("\n") + "\n\nView submission: " + adminLink + "\nSign in to view this private record."
    : `Hi ${first},\n\n${intro}\n\n${privacy}\n\nWith love,\ntooless.pokes\n${instagram}`;
  const text = heading + "\n\n" + copy + "\n\nAttached: " + filename + " (" + date + ")";
  const details = fields.map(([key,value]) => `<tr>
    <td valign="top" style="padding:10px 8px 10px 0;border-bottom:1px solid #e2d4bd;color:#715e50;width:30%;font-size:14px">${key}</td>
    <td style="padding:10px 0;border-bottom:1px solid #e2d4bd;word-break:break-word;overflow-wrap:anywhere;font-size:${key==="Reference"?13:15}px">${escape(value)}</td>
  </tr>`).join("");
  const content = adminLink
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed;color:#32251e">${details}</table>
       <p style="text-align:center;margin:26px 0 10px"><a href="${escape(adminLink)}" style="display:inline-block;padding:13px 32px;background:#432c20;border-radius:5px;color:#fffaf0;font-weight:bold;text-decoration:none">View submission</a></p>
       <p style="font-size:14px;color:#715e50;text-align:center;margin:0">Sign in to view this private record.</p>`
    : `<p style="margin:0 0 12px;font:21px ${serif}">Hi ${escape(first)},</p><p style="margin:0">${intro}</p>`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(subject)}</title></head>
<body style="margin:0;background:#efe3cf">
<table role="presentation" width="100%" bgcolor="#efe3cf" border="0" cellspacing="0" cellpadding="0">
<tr><td align="center" style="padding:28px 10px">
<table role="presentation" width="100%" bgcolor="#fffaf0" cellspacing="0" cellpadding="0" style="max-width:560px;border:1px solid #ad9272">
<tr><td style="padding:7px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #d6c5ac;table-layout:fixed">
<tr><td style="padding:30px 7% 25px;color:#32251e;font:16px/1.55 Arial,sans-serif;overflow-wrap:anywhere">
<div style="text-align:center"><img src="${logo}" alt="" width="80" height="61" style="display:block;margin:0 auto;border:0">
<div style="margin:5px 0 12px;font:italic bold 22px ${serif}">tooless.pokes</div>${divider}
<h1 style="margin:14px 0 24px;font:normal 33px/1.15 ${serif};letter-spacing:-1px">${heading}</h1></div>
${content}
<div style="margin:22px 0;padding:15px 16px;background:#f6eddd;border-left:2px solid #ac845e">
<div style="color:#715e50;font-size:12px;letter-spacing:1px;text-transform:uppercase">Attached PDF &nbsp;·&nbsp; ${date}</div>
<div style="margin-top:4px;font:17px/1.4 ${serif};word-break:break-word">${filename}</div></div>
${adminLink ? "" : `<p style="color:#715e50;font-size:14px;margin:0 0 20px">${privacy}</p><p style="margin:0 0 20px;font:italic 19px/1.35 ${serif}">With love,<br>tooless.pokes</p>`}
${divider}
<div style="text-align:center;margin-top:12px;font-size:14px"><a style="color:#604631" href="${instagram}">@tooless.pokes</a></div>
</td></tr></table></td></tr></table></td></tr></table></body></html>`;
  return {subject, html, text, filename};
}

const base64 = text => btoa(Array.from(new TextEncoder().encode(text), b => String.fromCharCode(b)).join(""));
const wrap = encoded => encoded.match(/.{1,76}/g).join("\r\n");

// Fold on Unicode character boundaries so each encoded word fits RFC 2047.
function subjectHeader(subject) {
  const words = [];
  let part = "";
  for (const character of subject) {
    if (new TextEncoder().encode(part+character).length > 42) {
      words.push(part);
      part = "";
    }
    part += character;
  }
  return [...words,part].map(word => "=?UTF-8?B?" + base64(word) + "?=").join("\r\n ");
}

export function message(from, to, attachment, record, adminLink) {
  const {subject, text, html, filename} = renderEmail(record,adminLink);
  const mixed = crypto.randomUUID(), alternative = crypto.randomUUID(), related = crypto.randomUUID();
  return [
    'From: "tooless.pokes" <' + from + ">", "To: <" + to + ">",
    "Subject: " + subjectHeader(subject),
    "Date: " + new Date().toUTCString().replace(/ GMT$/, " +0000"),
    "Message-ID: <" + crypto.randomUUID() + "@toolesspokes.pages.dev>",
    "MIME-Version: 1.0", 'Content-Type: multipart/mixed; boundary="' + mixed + '"', "",
    "--" + mixed, 'Content-Type: multipart/alternative; boundary="' + alternative + '"', "",
    "--" + alternative, "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "",
    wrap(base64(text.replaceAll("\n","\r\n"))),
    "--" + alternative, 'Content-Type: multipart/related; type="text/html"; boundary="' + related + '"', "",
    "--" + related, "Content-Type: text/html; charset=utf-8", "Content-Transfer-Encoding: base64", "",
    wrap(base64(html.replaceAll("\n","\r\n"))),
    "--" + related, "Content-Type: image/jpeg", "Content-ID: <butterfly@toolesspokes.pages.dev>",
    "Content-Disposition: inline", "Content-Transfer-Encoding: base64", "", wrap(butterfly),
    "--" + related + "--", "--" + alternative + "--",
    "--" + mixed, "Content-Type: application/pdf", "Content-Transfer-Encoding: base64",
    'Content-Disposition: attachment; filename="' + filename + '"', "",
    wrap(attachment), "--" + mixed + "--", ""
  ].join("\r\n");
}

export async function smtp(socket, config, send) {
  const writer = socket.writable.getWriter();
  const reader = socket.readable.pipeThrough(new TextDecoderStream()).getReader();
  const timer = setTimeout(() => socket.close().catch(()=>{}), 20000);
  let buffer = "";
  async function command(data, expected) {
    if (data) await writer.write(new TextEncoder().encode(data + "\r\n"));
    while (true) {
      while (!buffer.includes("\n")) {
        const {value,done} = await reader.read();
        if (done) throw Error("Disconnected");
        buffer += value;
      }
      const end = buffer.indexOf("\n") + 1;
      const response = buffer.slice(0,end);
      buffer = buffer.slice(end);
      if (Number(response.slice(0,3)) !== expected) throw Error("SMTP rejected");
      if (response[3] !== "-") return;
    }
  }
  try {
    await command(null,220);
    await command("EHLO toolesspokes.pages.dev",250);
    await command("AUTH PLAIN " + btoa("\0"+config.account+"\0"+config.password),235);
    if (send) {
      await command("MAIL FROM:<"+config.account+">",250);
      await command("RCPT TO:<"+send.to+">",250);
      await command("DATA",354);
      await command(send.body+".",250);
    }
  } finally {
    clearTimeout(timer);
    await socket.close().catch(()=>{});
  }
}
