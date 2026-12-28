'use strict';
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mvp-phase4-'));
 const port=32000+Math.floor(Math.random()*1000);
 const child=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,DATA_DIR:dir,PORT:String(port)},stdio:['ignore','pipe','pipe']});
 let logs='';child.stdout.on('data',x=>logs+=x);child.stderr.on('data',x=>logs+=x);
 const base=`http://127.0.0.1:${port}`;
 async function ready(){for(let i=0;i<60;i++){try{const r=await fetch(base+'/');if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error('server did not start: '+logs);}
 async function ask(message){const r=await fetch(base+'/api/assistantSearch',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message})});return {status:r.status,body:await r.json()};}
 try{
  await ready();
  let r=await ask('عايز هودي أزرق تحت 1300 جنيه');
  assert.equal(r.status,200);assert.equal(r.body.filters.budget,1300);assert.equal(r.body.filters.color,'blue');assert(r.body.products.some(p=>p.id===102));assert(r.body.products.every(p=>p.price<=1300&&p.stock>0));
  console.log('Arabic product/budget/color/inventory search: PASS');
  r=await ask('blue hoodie under 1300 EGP');assert.equal(r.status,200);assert(r.body.products.some(p=>p.id===102));
  console.log('English product/budget/color search: PASS');
  r=await ask('black hoodie under 100 EGP');assert.equal(r.status,200);assert.equal(r.body.products.length,0);assert(r.body.reply.includes('ملقتش'));
  console.log('No fabricated product for unavailable criteria: PASS');
  r=await ask('   ');assert.equal(r.status,400);
  console.log('Empty input validation: PASS');
  r=await ask('هودي أزرق تحت ٨٠٠ جنيه');assert.equal(r.status,200);assert.equal(r.body.filters.budget,800);assert.equal(r.body.products.length,0);
  console.log('Arabic-Indic numeral parsing: PASS');
  const home=await fetch(base+'/');assert.equal(home.status,200);const html=await home.text();assert(html.includes('assistantPanel')&&html.includes('sendAssistantMessage'));
  console.log('Assistant UI delivered in homepage: PASS');
 } finally {child.kill('SIGTERM');fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
