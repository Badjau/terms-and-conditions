import test from "node:test";
import assert from "node:assert/strict";
import {message,renderEmail,smtp} from "./mail.js";
import {submissionTime} from "./document.js";

const record = {
  reference:"abc",submitted:"2026-12-12T16:01:00Z",
  sections:[{questions:[
    {id:"fullName",value:"María Reyes"},
    {id:"email",value:"client@example.invalid"},
    {id:"skinConditionsAllergies",value:"Private health answer"}
  ]}]
};
const decode = part => Buffer.from(part,"base64").toString("utf8");

const config = {account:"sender@example.invalid",password:"mock"};
function mock(reply) {
  const writes = [];
  return {
    writes,
    readable:new ReadableStream({start(c){
      for(const text of reply) c.enqueue(new TextEncoder().encode(text));
      c.close();
    }}),
    writable:new WritableStream({write(bytes){writes.push(new TextDecoder().decode(bytes));}}),
    async close(){}
  };
}

test("separate messages use unique IDs and only the admin copy includes the private link",async()=>{
  const ids = new Set();
  for (const role of ["client","admin"]) {
    const socket = mock(["220 ok\r\n250-one\r","\n250 two\r\n235 ok\r\n250 ok\r\n250 ok\r\n354 ok\r\n250 ok\r\n"]);
    const to = role+"@example.invalid";
    const body = message(config.account,to,"JVBERg==",record,role==="admin"?"https://example.invalid/admin#abc":"");
    const idsInBody = body.match(/^Message-ID: <[a-f0-9-]+@toolesspokes\.pages\.dev>$/gm);
    assert.equal(idsInBody?.length,1);
    ids.add(idsInBody[0]);
    assert.match(body,/^Date: .* \+0000$/m);
    assert.ok(body.startsWith('From: "tooless.pokes" <sender@example.invalid>\r\n'));
    await smtp(socket,config,{to,body});
    assert.equal(socket.writes[3],"RCPT TO:<"+to+">\r\n");
    const subject = body.match(/^Subject: (.+(?:\r\n .+)*)/m)[1]
      .split("\r\n ").map(word=>decode(word.slice(10,-2))).join("");
    assert.equal(subject,role==="admin"?"New consent form — María Reyes":"Your signed tattoo consent form · tooless.pokes");
    const parts = [...body.matchAll(/Content-Type: text\/(plain|html);[^]*?\r\n\r\n([^]*?)\r\n--/g)];
    assert.equal(parts.length,2);
    for (const [,format,encoded] of parts) {
      const content = decode(encoded);
      assert.equal(content.includes("/admin#abc"),role==="admin");
      assert.equal(content.includes(record.sections[0].questions[2].value),false);
      assert.match(content,/María/);
      if (format==="html") assert.match(content,/cid:butterfly@toolesspokes.pages.dev/);
    }
    assert.match(body,/Content-ID: <butterfly@toolesspokes.pages.dev>/);
    assert.match(body,/filename="toolesspokes-consent-2026-12-13.pdf"/);
    assert.match(socket.writes[5],/application\/pdf[\s\S]*JVBERg==[\s\S]*\r\n\.\r\n$/);
  }
  assert.equal(ids.size,2);
});
test("submission time and attachment date follow the Philippine day",()=>{
  assert.equal(submissionTime(record.submitted).stamp,"Dec 13, 2026 · 00:01 PHT");
});
test("user input is escaped in HTML and cannot inject subject headers",()=>{
  const bad = structuredClone(record);
  bad.sections[0].questions[0].value = "<script>\r\nBcc: test@example.invalid";
  const mail = renderEmail(bad,"https://example.invalid/admin#abc");
  assert.ok(!mail.html.includes("<script>"));
  assert.ok(mail.html.includes("&lt;script&gt;"));
  assert.doesNotMatch(mail.subject,/[\r\n]/);
});
test("a DKIM rejection during SMTP submission is not treated as acceptance",async()=>{
  const socket = mock(["220 ok\r\n250 ok\r\n235 ok\r\n250 ok\r\n250 ok\r\n354 ok\r\n550 5.7.30 DKIM failed\r\n"]);
  await assert.rejects(smtp(socket,config,{to:"test@example.invalid",body:"test\r\n"}),/rejected/);
});
test("Gmail rejects login before any envelope is sent",async()=>{
  const socket = mock(["220 ok\r\n250 ok\r\n535 rejected\r\n"]);
  await assert.rejects(smtp(socket,config,{to:"test@example.invalid"}),/rejected/);
  assert.equal(socket.writes.length,2);
});
