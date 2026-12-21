import { batchPersonalTags } from "../src/tag-batches";
import assert from "node:assert/strict";
import test from "node:test";
import { databaseFixture } from "./helpers/database";
import { listPersonalTags, writePersonalTag } from "../src/personal-tags";

function setup() {
  const {db, env} = databaseFixture();
  db.exec("INSERT INTO users(id,google_subject,email,display_name,created_at,updated_at) VALUES('a','a','a@example.test','A','now','now'),('b','b','b@example.test','B','now','now')");
  return {db, env};
}

test("tags are account scoped and assignments follow renames without requiring collection copies", async () => {
  const {db,env} = setup();
  try {
    const tag = {name:"  Combo piece ",color:"blue",cardUuid:"c1"};
    const {id} = await writePersonalTag(env,"a","POST",tag);
    await assert.rejects(writePersonalTag(env,"a","POST",{...tag,name:"COMBO PIECE"}),/already/);
    await assert.rejects(writePersonalTag(env,"b","PUT",null,id,"c2"),/unavailable/);
    await assert.rejects(writePersonalTag(env,"b","PATCH",tag,id),/unavailable/);
    await writePersonalTag(env,"b","DELETE",null,id);
    assert.deepEqual(await listPersonalTags(env,"b"),[]);
    await writePersonalTag(env,"a","PATCH",{name:"New",color:"green"},id);
    for (let i=0;i<2;i++) await writePersonalTag(env,"a","PUT",null,id,"c1");
    const [one] = await listPersonalTags(env,"a");
    assert.equal(one.name,"New");
    assert.deepEqual(one.cards,["c1"]);
    assert.ok(one.lastUsedAt);
    await writePersonalTag(env,"a","DELETE",null,id,"c1");
    assert.deepEqual((await listPersonalTags(env,"a"))[0].cards,[]);
    await writePersonalTag(env,"a","DELETE",null,id);
    assert.deepEqual(await listPersonalTags(env,"a"),[]);
  } finally {db.close();}
});

test("assignment limits roll back creation and deleting accounts removes private data",async()=>{
  const {db,env}=setup();
  try {
    const add=(name:string)=>writePersonalTag(env,"a","POST",{name,color:"red",cardUuid:"c1"});
    for (const name of ["  ","a".repeat(41),"line\nbreak"]) await assert.rejects(add(name));
    for (let i=0;i<25;i++) await add(String(i));
    await assert.rejects(add("extra"),/25 tags/);
    const tags=await listPersonalTags(env,"a");
    assert.equal(tags.length,25);
    await writePersonalTag(env,"a","PUT",null,tags[0].id,"c1");
    db.exec("DELETE FROM users WHERE id='a'");
    assert.deepEqual(await listPersonalTags(env,"a"),[]);
    assert.equal(db.prepare("SELECT * FROM personal_card_tag_assignments").get(),undefined);
  } finally {db.close();}
});

test("private route requires a session and serves uncached, owner-only assignments", async () => {
  const {default: worker} = await import("../src/index");
  const {db,env} = setup();
  try {
    Object.assign(env, {ALLOWED_ORIGINS:"http://localhost:5173", WRITE_RATE_LIMITER:{limit:async()=>({success:true})}});
    const now = new Date().toISOString();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("token"))), byte=>byte.toString(16).padStart(2,"0")).join("");
    db.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES('s','a',?,?,?,?)").run(hash,new Date(Date.now()+60000).toISOString(),now,now);
    const request = (method: string, suffix = "", body?: unknown, signed = true) => worker.fetch(new Request("http://localhost/v1/me/card-tags"+suffix, {
      method, headers:{Origin:"http://localhost:5173",...(signed?{Cookie:"fanofin_session=token"}:{})}, body:JSON.stringify(body),
    }),env);
    assert.equal((await request("GET","",undefined,false)).status,401);
    const created = await request("POST","",{name:"Test",color:"red",userId:"b"});
    assert.equal(created.status,200);
    const {id} = await created.json() as {id:string};
    assert.equal((await request("PUT","/"+id+"/cards/preview%3Atest")).status,200);
    const read=await request("GET");
    assert.equal(read.headers.get("Cache-Control"),"no-store");
    assert.deepEqual((await read.json() as {tags:{cards:string[]}[]}).tags[0].cards,["preview:test"]);
    assert.deepEqual(await listPersonalTags(env,"b"),[]);
    assert.equal((await request("DELETE","/"+id)).status,200);
  } finally {db.close();}
});

test("account limit is independent per owner and invalid assignments never create empty tags", async () => {
  const {db,env}=setup();
  try {
    const input = {name:"Sample",color:"blue"};
    await assert.rejects(writePersonalTag(env,"a","POST",{...input,cardUuid:"bad identifier"}));
    await assert.rejects(writePersonalTag(env,"a","POST",{...input,color:"unknown"}));
    assert.deepEqual(await listPersonalTags(env,"a"),[]);
    db.exec(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<250)
      INSERT INTO personal_card_tags(user_id,id,name,name_key,color,created_at,updated_at)
      SELECT 'a',n,n,n,'green','now','now' FROM seq`);
    await assert.rejects(writePersonalTag(env,"a","POST",input),/250 tags/);
    await writePersonalTag(env,"b","POST",input);
    assert.equal((await listPersonalTags(env,"b")).length,1);
  } finally { db.close(); }
});

test("batch deduplicates, checks owner, rolls back, retries and undoes only changed pairs", async () => {
  const {db,env}=setup();
  try {
    const add = async (name:string, cardUuid?:string) => (await writePersonalTag(env,"a","POST",{name,color:"blue",cardUuid})).id;
    const a = await add("A","c1"), b = await add("B","c2");
    const run = (input:unknown) => batchPersonalTags(env,"a",input);
    const command = {requestId:crypto.randomUUID(),cardUuids:["c1","c2","c2"],addTagIds:[a,a],removeTagIds:[b]};
    const cards = async () => (await listPersonalTags(env,"a")).map(t=>t.cards.sort());
    await assert.rejects(batchPersonalTags(env,"b",command),/changed/);
    await assert.rejects(run({...command,removeTagIds:[a]}));
    await assert.rejects(run({...command,removeTagIds:[crypto.randomUUID()]}));
    await run(command);
    await run(command);
    await assert.rejects(run({...command,cardUuids:["c1"]}),/changed/);
    assert.deepEqual(await cards(),[["c1","c2"],[]]);
    const undo = {requestId:command.requestId,undo:true};
    await run(undo);
    await run(undo);
    assert.deepEqual(await cards(),[["c1"],["c2"]]);
    const next = {...command,requestId:crypto.randomUUID()};
    await run(next);
    await writePersonalTag(env,"a","DELETE",null,a,"c2");
    await run(next);
    await assert.rejects(run({...undo,requestId:next.requestId}),/changed/);
    assert.deepEqual(await cards(),[["c1"],[]]);
    for(let i=0;i<25;i++) await add("extra"+i,"c2");
    await assert.rejects(run({...command,requestId:crypto.randomUUID(),addTagIds:[b],removeTagIds:[a]}),/25 tags/);
    assert.deepEqual((await cards()).slice(0,2),[["c1"],[]]);
  } finally {db.close();}
});
