import { PDFDocument, StandardFonts } from "pdf-lib";

export async function pdf(record) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(font.getCharacterSet());
  const image = await doc.embedJpg(record.signature);
  let page, y;
  function room(height) {
    if (!page || y < 40 + height) {
      page = doc.addPage([612, 792]);
      y = 745;
    }
  }
  function line(text, size = 10, face = font) {
    const safe = Array.from(String(text), c => supported.has(c.codePointAt(0))
      ? c : "[U+" + c.codePointAt(0).toString(16).toUpperCase() + "]").join("");
    // Even a long unbroken address must stay inside the page margins.
    let remaining = safe;
    while (remaining) {
      let count = Math.min(remaining.length, 100);
      while (face.widthOfTextAtSize(remaining.slice(0,count),size)>528) count -= 5;
      if (count < remaining.length) {
        const space = remaining.lastIndexOf(" ",count);
        if (space > 0) count = space;
      }
      room(size + 4);
      page.drawText(remaining.slice(0,count), {x:42, y, size, font:face});
      y -= size + 4;
      remaining = remaining.slice(count).trimStart();
    }
    y -= 3;
  }
  line("tooless.pokes   /   Tattoo Consent Form", 17, bold);
  line(record.submitted + "   " + record.reference);
  line("Terms " + record.termsVersion + "   Questions " + record.questionsVersion, 9);
  for (const section of record.sections) {
    room(65);
    line(section.title, 13, bold);
    if (section.includeTerms) {
      for (const paragraph of record.terms.split(/\r?\n/).filter(Boolean)) line(paragraph.replaceAll("**",""));
    }
    for (const q of section.questions) {
      room(q.type === "signature" ? 135 : 40);
      line(q.label, 10, bold);
      if (q.type === "signature") {
        y -= 84;
        page.drawImage(image,{x:42,y,width:260,height:78});
      } else line(q.value === "" ? "(unanswered)" : q.value);
    }
  }
  return doc.save({useObjectStreams:false});
}

export function message(from, to, attachment, link) {
  const boundary = crypto.randomUUID();
  return [
    "From: tooless.pokes <" + from + ">", "To: <" + to + ">",
    "Subject: Signed tattoo consent form", "Date: " + new Date().toUTCString(),
    "MIME-Version: 1.0", 'Content-Type: multipart/mixed; boundary="' + boundary + '"', "",
    "--" + boundary, "Content-Type: text/plain; charset=utf-8", "",
    "The signed consent form is attached. Please keep it private.",
    link ? "Admin: " + link : "", "",
    "--" + boundary, "Content-Type: application/pdf", "Content-Transfer-Encoding: base64",
    'Content-Disposition: attachment; filename="consent.pdf"', "",
    attachment.match(/.{1,76}/g).join("\r\n"), "--" + boundary + "--", ""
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
