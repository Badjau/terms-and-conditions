import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { butterfly } from "./butterfly.js";

export function submissionTime(value) {
  // Store UTC, present the studio date consistently even on retries.
  const local = new Date(Date.parse(value) + 8 * 3600000).toISOString();
  const date = new Date(local).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
  return {date, stamp:date+" · "+local.slice(11,16)+" PHT", filename:"toolesspokes-consent-"+local.slice(0,10)+".pdf"};
}

export async function pdf(record) {
  const doc = await PDFDocument.create();
  doc.setTitle("Tattoo Consent Form | tooless.pokes");
  doc.setAuthor("tooless.pokes");
  const body = await doc.embedFont(StandardFonts.Helvetica);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const italic = await doc.embedFont(StandardFonts.TimesRomanBoldItalic);
  const logo = await doc.embedJpg(butterfly);
  const signature = await doc.embedJpg(record.signature);
  const supported = new Set(body.getCharacterSet());
  const ink = rgb(.19,.14,.11), brown = rgb(.43,.29,.19), rule = rgb(.79,.69,.57);
  const ivory = rgb(1,250/255,240/255), paper = rgb(.97,.94,.88);
  const {stamp} = submissionTime(record.submitted);
  let page, y;

  function text(value,x,baseline,size=11,font=body,color=ink) {
    page.drawText(value,{x,y:baseline,size,font,color});
  }
  function centered(value,baseline,size,font,color=ink) {
    text(value,306-font.widthOfTextAtSize(value,size)/2,baseline,size,font,color);
  }
  function line(x,end,baseline) {
    page.drawLine({start:{x,y:baseline},end:{x:end,y:baseline},color:rule,thickness:0.6});
  }
  function newPage() {
    page=doc.addPage([612,792]);
    page.drawRectangle({x:20,y:20,width:572,height:752,color:ivory,borderColor:rule,borderWidth:1});
    page.drawRectangle({x:25,y:25,width:562,height:742,borderColor:rule,borderWidth:.45});
    page.drawImage(logo,{x:283,y:719,width:46,height:35});
    line(208,272,736);
    line(340,404,736);
    centered("tooless.pokes",704,16,italic);
    centered("Tattoo Consent Form",674,27,serif);
    centered("Submitted "+stamp,655,9,body,brown);
    y=618;
  }

  // Wrap by actual font width, including unbroken addresses and long free-text answers.
  const widths = new Map();
  function wrap(value,size,font,maxWidth) {
    const lines = [];
    let line = "", width = 0;
    for (const c of String(value)) {
      const glyph = supported.has(c.codePointAt(0)) ? c : "[U+"+c.codePointAt(0).toString(16).toUpperCase()+"]";
      const key=font.name+size+glyph;
      if (!widths.has(key)) widths.set(key,font.widthOfTextAtSize(glyph,size));
      const advance=widths.get(key);
      if (width + advance > maxWidth) {
        const split = line.lastIndexOf(" ");
        lines.push(split>0 ? line.slice(0,split) : line);
        line = split>0 ? line.slice(split+1) : "";
        width = font.widthOfTextAtSize(line,size);
      }
      line += glyph;
      width += advance;
    }
    lines.push(line);
    return lines;
  }
  function room(height) {
    if (y-height < 71) newPage();
  }
  function paragraph(lines,x,size,leading,font,color) {
    for (const value of lines) {
      room(leading);
      text(value,x,y,size,font,color);
      y-=leading;
    }
  }
  function heading(title,index) {
    room(96);
    text(String(index+1).padStart(2,"0"),52,y,13,italic,brown);
    text(title,81,y,19,serif);
    line(52,560,y-9);
    y-=33;
  }

  newPage();
  for (const [index,section] of record.sections.entries()) {
    if (section.includeTerms && index>0) newPage();
    if (section.questions[0]?.type === "signature") room(242);
    heading(section.title,index);
    if (section.includeTerms) {
      for (const p of record.terms.split(/\r?\n/).filter(Boolean)) {
        const lines=wrap(p.replaceAll("**",""),12,serif,499);
        room(lines.length*15);
        paragraph(lines,56,12,15,serif,ink);
        y-=7;
      }
      y-=5;
    }
    for (const q of section.questions) {
      const label=wrap(q.label,10,body,499);
      const value = ["dateOfBirth","signedDate"].includes(q.id)
        ? String(q.value).replace(/^(\d{4})-(\d\d)-(\d\d)$/, "$2/$3/$1") : q.value;
      const answer=wrap(value==="" ? "(unanswered)" : value,12,body,494);
      const signing=q.type==="signature";
      room(label.length*14+(signing ? 95 : answer.length*16)+4);
      paragraph(label,56,10,14,body,brown);
      y-=2;
      if (signing) {
        page.drawRectangle({x:56,y:y-79,width:500,height:83,color:rgb(1,1,1),borderColor:rule,borderWidth:.6});
        page.drawImage(signature,{x:186,y:y-73,width:240,height:72});
        y-=101;
      } else {
        paragraph(answer,56,12,16,body,ink);
        y-=14;
      }
    }
    y-=6;
  }

  const pages=doc.getPages();
  for (const [index,current] of pages.entries()) {
    page=current;
    page.drawRectangle({x:45,y:34,width:522,height:32,color:paper});
    text("Ref. "+record.reference,52,54,8,body,brown);
    text("Terms "+record.termsVersion+"   /   Questions "+record.questionsVersion,52,41,8,body,brown);
    text((index+1)+" / "+pages.length,529,46,10,body,brown);
  }
  return doc.save({useObjectStreams:false});
}
