// Run on a migrated disposable local DB and built standalone app only.
// No real account, provider calls, or stored production configuration.
import { PrismaClient } from "@prisma/client";
import { chromium } from "@playwright/test";
import { cpSync, mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const dbUrl=process.env.SEO_QUEUE_SMOKE_DATABASE_URL;
if(!dbUrl)throw Error("Set SEO_QUEUE_SMOKE_DATABASE_URL to a migrated disposable local database named seo_queue_smoke.");
const u=new URL(dbUrl);
if(!["localhost","127.0.0.1"].includes(u.hostname)||u.pathname!=="/seo_queue_smoke")throw Error("Refusing other databases.");
const db=new PrismaClient({datasourceUrl:dbUrl});
let app,browser;
const base="http://127.0.0.1:3218";
try{
 const owner=await db.user.create({data:{email:"seo-queue-smoke@example.test"}});
 const other=await db.user.create({data:{email:"seo-queue-other@example.test"}});
 const token=randomUUID();
 await db.site.create({data:{id:"queue-site",userId:owner.id,domain:"example.org"}});
 await db.site.create({data:{id:"other-site",userId:other.id,domain:"other.example"}});
 await db.session.create({data:{sessionToken:token,userId:owner.id,expires:new Date(Date.now()+3600000)}});
 const today=new Date().toISOString().slice(0,10);
 const date=new Date(Date.now()-4*86400000).toISOString();
 const observation=(prompt,urls)=>({observedAt:date,surface:"workspace_web_search",engine:"Fixture web search",market:"US English",prompt,mentioned:null,urls,fanouts:null});
 cpSync(".next/static",".next/standalone/.next/static",{recursive:true});
 cpSync("public",".next/standalone/public",{recursive:true});
 app=spawn(process.execPath,[".next/standalone/server.js"],{env:{...process.env,HOSTNAME:"127.0.0.1",PORT:"3218",DATABASE_URL:dbUrl,NEXTAUTH_URL:base,NEXTAUTH_SECRET:randomUUID()+randomUUID(),AUTH_TRUST_HOST:"true",GOOGLE_CLIENT_ID:"fixture",GOOGLE_CLIENT_SECRET:"fixture",WORKER_MODE:"off",SCHEDULER_ENABLED:"false",CRAWLSEO_UPDATE_CHECK:"false",CRAWLSEO_HIDE_CLOUD_PROMO:"true"},stdio:["ignore","pipe","pipe"]});
 app.stdout.pipe(process.stdout);app.stderr.pipe(process.stderr);
 for(let i=0;i<80;i++){try{if((await fetch(base+"/login")).ok)break;}catch{}if(i===79)throw Error("App not ready");await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:["--no-sandbox"]});
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.route("**/*",route=>route.request().url().startsWith(base)?route.continue():route.abort());
 const page=await context.newPage();
 await page.goto(base+"/sites/queue-site/aeo");assert.match(page.url(),/\/login/);
 await context.addCookies([{name:"authjs.session-token",value:token,url:base,httpOnly:true}]);
 await page.goto(base+"/sites/queue-site/aeo");
 await page.getByRole("heading",{name:"Source gaps & action queue"}).waitFor();
 await page.getByLabel("Evidence JSON").fill(JSON.stringify({observations:[observation("Compare two estimates",["https://competitor.example/a","https://www.competitor.example/b"]),observation("Review a service quote",["https://competitor.example/c"]),observation("Unmeasured test",null)]}));
 await page.getByRole("button",{name:"Import evidence",exact:true}).click();
 await page.getByText("Imported 3 observations",{exact:false}).waitFor();
 await page.getByText("2/2 prompts",{exact:true}).waitFor();
 const gap=page.locator("article").filter({has:page.getByRole("heading",{name:"Compare two estimates",exact:true})}).filter({has:page.getByRole("button",{name:"Track opportunity"})});
 await gap.getByLabel("Candidate page URL").fill("https://example.org/guide");
 await gap.getByRole("button",{name:"Track opportunity"}).click();
 await page.getByRole("heading",{name:"Tracked actions (1)",exact:true}).waitFor();
 await page.getByText("Already in action queue",{exact:true}).waitFor();
 let action=await db.seoAction.findFirstOrThrow({where:{siteId:"queue-site"}});
 assert.equal(action.status,"planned");assert.equal(action.targetUrl,"https://example.org/guide");
 const card=page.locator("article").filter({has:page.getByText("Update work item",{exact:true})});
 await card.getByText("Update work item",{exact:true}).click();
 await card.getByLabel("Status (recorded manually)").selectOption("pr_linked");
 await card.getByLabel("GitHub PR URL").fill("https://github.com/example/site/pull/42");
 await card.getByRole("button",{name:"Save work item"}).click();
 await page.getByText("PR linked",{exact:true}).first().waitFor();
 await card.getByText("Update work item",{exact:true}).click();
 await card.getByLabel("Status (recorded manually)").selectOption("deployed");
 const deployDate=new Date(Date.now()-2*86400000).toISOString().slice(0,10);
 await card.getByLabel("Actual deployment date").fill(deployDate);
 await card.getByLabel("Deployment or result evidence URL").fill("https://example.org/guide");
 await card.getByRole("button",{name:"Save work item"}).click();
 await page.getByText("Deployment recorded "+deployDate,{exact:false}).waitFor();
 assert.equal(await db.campaignEvent.count({where:{siteId:"queue-site"}}),1);
 await page.getByLabel("Evidence JSON").fill(JSON.stringify({observations:[{...observation("Compare two estimates",["https://example.org/guide"]),observedAt:today+"T00:00:00Z"}]}));
 await page.getByRole("button",{name:"Import evidence",exact:true}).click();
 await page.getByText("Later matched prompt: Own site found",{exact:false}).waitFor();
 action=await db.seoAction.findFirstOrThrow({where:{siteId:"queue-site"}});
 assert.equal(action.status,"deployed");
 assert.equal(action.baseline.prompt,"Compare two estimates");assert.equal(action.baseline.observedAt,date);
 assert.equal(await db.collaborationAudit.count({where:{siteId:"queue-site",action:{startsWith:"seo.action."}}}),3);
 const shots=process.env.SEO_QUEUE_SMOKE_SCREENSHOTS;
 if(shots){mkdirSync(shots,{recursive:true});await page.getByRole("heading",{name:"Source gaps & action queue"}).scrollIntoViewIfNeeded();await page.screenshot({path:shots+"/seo-action-desktop.png"});}
 await page.setViewportSize({width:390,height:844});
 await page.getByRole("heading",{name:"Source gaps & action queue"}).scrollIntoViewIfNeeded();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
 if(shots)await page.screenshot({path:shots+"/seo-action-mobile.png"});
 await page.goto(base+"/sites/other-site/aeo");assert.match(page.url(),/\/sites$/);
 console.log("PASS: authenticated synthetic import, source dedup, tracked baseline, PR/deployment stages, timeline, matched post-release sample, audit attribution, mobile and cross-site gates.");
}finally{
 if(browser)await browser.close();
 if(app&&app.exitCode===null){app.kill("SIGTERM");await new Promise(r=>app.once("exit",r));}
 await db.$disconnect();
}
