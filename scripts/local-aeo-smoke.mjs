// Built app smoke test; use a dedicated, already migrated disposable local PostgreSQL database, synthetic auth only.
import { PrismaClient } from "@prisma/client";
import { chromium } from "@playwright/test";
import { cpSync } from "node:fs";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const databaseUrl=process.env.AEO_SMOKE_DATABASE_URL;
if(!databaseUrl) throw Error("Set AEO_SMOKE_DATABASE_URL to a dedicated migrated disposable local database named aeo_smoke.");
const url=new URL(databaseUrl);
if(!["127.0.0.1","localhost"].includes(url.hostname)||url.pathname!=="/aeo_smoke")throw Error("Refusing any non-local database or database not named aeo_smoke.");
let db,app,browser;
try {
  db=new PrismaClient({datasourceUrl:databaseUrl});
  const user=await db.user.create({data:{email:"smoke@example.test"}});
  await db.site.create({data:{id:"smoke-owned",userId:user.id,domain:"example.org"}});
  const other=await db.user.create({data:{email:"other@example.test"}});
  await db.site.create({data:{id:"smoke-other",userId:other.id,domain:"other.example"}});
  const token=randomUUID();
  await db.session.create({data:{sessionToken:token,userId:user.id,expires:new Date(Date.now()+3600000)}});
  const base="http://127.0.0.1:3217";
  cpSync(".next/static",".next/standalone/.next/static",{recursive:true});
  cpSync("public",".next/standalone/public",{recursive:true});
  app=spawn(process.execPath,[".next/standalone/server.js"],{env:{...process.env,HOSTNAME:"127.0.0.1",PORT:"3217",DATABASE_URL:databaseUrl,NEXTAUTH_URL:base,NEXTAUTH_SECRET:randomUUID()+randomUUID(),AUTH_TRUST_HOST:"true",GOOGLE_CLIENT_ID:"fixture",GOOGLE_CLIENT_SECRET:"fixture",WORKER_MODE:"off",SCHEDULER_ENABLED:"false",CRAWLSEO_UPDATE_CHECK:"false",CRAWLSEO_HIDE_CLOUD_PROMO:"true"},stdio:["ignore","pipe","pipe"]});
  app.stdout.pipe(process.stdout);app.stderr.pipe(process.stderr);
  for(let i=0;i<60;i++){try{if((await fetch(base+"/login")).ok)break;}catch{}if(i===59)throw Error("App not ready");await new Promise(r=>setTimeout(r,500));}
  const noAuth=await fetch(base+"/sites/smoke-owned/aeo",{redirect:"manual"});
  assert.equal(noAuth.status,307);
  const signed=await fetch(base+"/sites/smoke-owned/aeo",{headers:{Cookie:"authjs.session-token="+token},redirect:"manual"});
  const body=await signed.text();
  assert.equal(signed.status,200);
  assert.match(body,/No observations imported yet/);
  const cross=await fetch(base+"/sites/smoke-other/aeo",{headers:{Cookie:"authjs.session-token="+token},redirect:"manual"});
  assert.equal(cross.status,307);
  console.log("PASS: live HTTP auth gate, ownership gate and authenticated dashboard HTML.");
  if(!process.argv.includes("--http-only")){
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:["--no-sandbox"]});
  const context=await browser.newContext({viewport:{width:390,height:844}});
  await context.route("**/*",route=>route.request().url().startsWith(base)?route.continue():route.abort());
  const page=await context.newPage();
  await page.goto(base+"/sites/smoke-owned/aeo");
  assert.match(page.url(),/\/login/);
  await context.addCookies([{name:"authjs.session-token",value:token,url:base,httpOnly:true}]);
  await page.goto(base+"/sites/smoke-owned/aeo");
  await page.getByRole("heading",{name:"AEO & campaigns",exact:true}).waitFor();
  await page.getByText("No observations imported yet.",{exact:false}).waitFor();
  const evidence={observations:[{observedAt:"2026-12-24T18:00:00Z",surface:"workspace_web_search",engine:"Workspace",market:"US English",prompt:"Example buyer question",mentioned:null,urls:["https://www.example.org/","https://competitor.example/"],fanouts:null}],campaigns:[{occurredAt:"2026-12-24T18:00:00Z",title:"Example release",details:"Synthetic only",url:null}]};
  await page.getByLabel("Evidence JSON").fill(JSON.stringify(evidence));
  await page.getByRole("button",{name:"Import evidence",exact:true}).click();
  await page.getByText("Imported 1 observations and 1 campaign events.",{exact:false}).waitFor({timeout:20000});
  await page.getByText("100.0% (1/1)",{exact:true}).first().waitFor();
  await page.getByRole("heading",{name:"Example release"}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  await page.getByLabel("Evidence JSON").fill(JSON.stringify(evidence));
  await page.getByRole("button",{name:"Import evidence",exact:true}).click();
  await page.getByText("Imported 0 observations and 0 campaign events.",{exact:false}).waitFor({timeout:20000});

  await page.goto(base+"/sites/smoke-other/aeo");
  assert.match(page.url(),/\/sites$/);
  console.log("PASS: sign-in gate, site ownership, mobile dashboard rendering, import, duplicate rejection, metrics, campaign timeline.");
  }
} finally {
  if(browser)await browser.close();
  if(app&&app.exitCode===null){app.kill("SIGTERM");await new Promise(r=>app.once("exit",r));}
  if(db)await db.$disconnect();
}
