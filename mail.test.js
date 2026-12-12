import test from "node:test";
import assert from "node:assert/strict";
import {message,smtp} from "./mail.js";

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

test("signed attachment reaches both envelopes with a private admin link only in the second",async()=>{
  for (const role of ["client","admin"]) {
    const socket = mock(["220 ok\r\n250-one\r","\n250 two\r\n235 ok\r\n250 ok\r\n250 ok\r\n354 ok\r\n250 ok\r\n"]);
    const to = role+"@example.invalid";
    const body = message(config.account,to,"JVBERg==",role==="admin"?"https://example.invalid/admin#abc":"");
    await smtp(socket,config,{to,body});
    assert.equal(socket.writes[3],"RCPT TO:<"+to+">\r\n");
    assert.equal(body.includes("/admin#abc"),role==="admin");
    assert.match(socket.writes[5],/application\/pdf[\s\S]*JVBERg==[\s\S]*\r\n\.\r\n$/);
  }
});
test("Gmail rejects login before any envelope is sent",async()=>{
  const socket = mock(["220 ok\r\n250 ok\r\n535 rejected\r\n"]);
  await assert.rejects(smtp(socket,config,{to:"test@example.invalid"}),/rejected/);
  assert.equal(socket.writes.length,2);
});
