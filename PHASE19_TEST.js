'use strict';
const http=require('http'),net=require('net'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process'),assert=require('assert');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mvp-phase19-'));const wait=ms=>new Promise(r=>setTimeout(r,ms));
const portFree=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p));});});
function req(port,p,{method='GET',body,cookie}={}){return new Promise((resolve,reject)=>{const raw=body===undefined?null:JSON.stringify(body),headers={};if(raw!==null){headers['Content-Type']='application/json';headers['Content-Length']=Buffer.byteLength(raw);}if(cookie)headers.Cookie=cookie;const q=http.request({hostname:'127.0.0.1',port,path:p,method,headers},r=>{let data='';r.on('data',c=>data+=c);r.on('end',()=>{let b={};try{b=data?JSON.parse(data):{};}catch{}resolve({status:r.statusCode,body:b,headers:r.headers});});});q.on('error',reject);if(raw!==null)q.write(raw);q.end();});}
(async()=>{let child;try{
 const port=await portFree();let out='',ready=false;child=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,DATA_DIR:dir,PORT:String(port),ADMIN_EMAIL:'admin@mvp.local',ADMIN_PASSWORD:'phase19-admin-password'},stdio:['ignore','pipe','pipe']});child.stdout.on('data',d=>{out+=d;if(out.includes('http://localhost:'))ready=true;});child.stderr.on('data',d=>out+=d);for(let i=0;i<120&&!ready;i++)await wait(50);assert(ready,'server startup '+out);
 const loginAt=async(p,email,pass)=>{const r=await req(p,'/api/login',{method:'POST',body:{email,pass}});assert.equal(r.status,200);return r.headers['set-cookie'][0].split(';')[0];};
 const login=async(email,pass)=>{const r=await req(port,'/api/login',{method:'POST',body:{email,pass}});assert.equal(r.status,200);return r.headers['set-cookie'][0].split(';')[0];};
 const admin=await login('admin@mvp.local','phase19-admin-password');
 let data=await req(port,'/api/data',{cookie:admin});const gov=data.body.governorates;assert.equal(gov.length,27);assert.equal(new Set(gov).size,27);assert(gov.every(g=>data.body.settings.shipping.rates[g]===60));assert.equal(data.body.settings.shipping.freeShippingMinimum,1500);console.log('27 governorates and default shipping values: PASS');
 const customerReg=await req(port,'/api/register',{method:'POST',body:{name:'Phase Buyer',email:'phase19@example.test',pass:'phase19-buyer-password'}});assert.equal(customerReg.status,200);const buyer=customerReg.headers['set-cookie'][0].split(';')[0];
 let r=await req(port,'/api/shipping',{method:'POST',cookie:buyer,body:{rates:data.body.settings.shipping.rates,freeShippingMinimum:1500}});assert.equal(r.status,403);console.log('Customer cannot modify shipping settings: PASS');
 r=await req(port,'/api/settings',{method:'POST',cookie:admin,body:{phone:'01011112222',policy:'سياسة المتجر الأصلية'}});assert.equal(r.status,200);
 const rates={...data.body.settings.shipping.rates,'القاهرة':85,'الجيزة':95};
 r=await req(port,'/api/shipping',{method:'POST',cookie:admin,body:{rates,freeShippingMinimum:1500}});assert.equal(r.status,200);
 data=await req(port,'/api/data',{cookie:admin});assert.equal(data.body.settings.shipping.rates['القاهرة'],85);assert.equal(data.body.settings.phone,'01011112222');assert.equal(data.body.settings.policy,'سياسة المتجر الأصلية');console.log('Admin can update and persist per-governorate rates without replacing store settings: PASS');
 const base={address:'عنوان اختبار',governorate:'القاهرة',phone:'01012345678',items:[{productId:101,size:'M',quantity:1}]};
 r=await req(port,'/api/order',{method:'POST',cookie:buyer,body:{...base,governorate:'محافظة وهمية'}});assert.equal(r.status,400);
 r=await req(port,'/api/order',{method:'POST',cookie:buyer,body:{...base,governorate:''}});assert.equal(r.status,400);
 r=await req(port,'/api/order',{method:'POST',cookie:buyer,body:{...base,shipping:0,totalAmount:1}});assert.equal(r.status,200);data=await req(port,'/api/data',{cookie:buyer});let order=data.body.orders[0];assert.equal(order.shippingAmount,85);assert.equal(order.totalAmount,1035);assert.equal(order.governorate,'القاهرة');assert.equal(order.subtotal,950);assert.equal(order.discountAmount,0);console.log('Server-calculated shipping ignores forged client totals and records order snapshot: PASS');
 r=await req(port,'/api/shipping',{method:'POST',cookie:admin,body:{rates:{...rates,'القاهرة':-1},freeShippingMinimum:1500}});assert.equal(r.status,400);
 r=await req(port,'/api/shipping',{method:'POST',cookie:admin,body:{rates:{...rates,'القاهرة':12.5},freeShippingMinimum:1500}});assert.equal(r.status,400);
 r=await req(port,'/api/shipping',{method:'POST',cookie:admin,body:{rates,freeShippingMinimum:1500.5}});assert.equal(r.status,400);
 console.log('Negative, fractional and malformed shipping settings rejected: PASS');
 r=await req(port,'/api/shipping',{method:'POST',cookie:admin,body:{rates,freeShippingMinimum:900}});assert.equal(r.status,200);
 const buyer2r=await req(port,'/api/register',{method:'POST',body:{name:'Free Buyer',email:'free19@example.test',pass:'phase19-buyer-password'}}),buyer2=buyer2r.headers['set-cookie'][0].split(';')[0];
 r=await req(port,'/api/order',{method:'POST',cookie:buyer2,body:{...base,governorate:'الجيزة',items:[{productId:102,size:'M',quantity:1}]}});assert.equal(r.status,200);data=await req(port,'/api/data',{cookie:buyer2});assert.equal(data.body.orders[0].shippingAmount,0);assert.equal(data.body.orders[0].totalAmount,1200);console.log('Free shipping threshold applies at or above configured minimum: PASS');
 r=await req(port,'/api/shipping',{method:'POST',cookie:admin,body:{rates,freeShippingMinimum:0}});assert.equal(r.status,200);
 const buyer3r=await req(port,'/api/register',{method:'POST',body:{name:'No Free Buyer',email:'nofree19@example.test',pass:'phase19-buyer-password'}}),buyer3=buyer3r.headers['set-cookie'][0].split(';')[0];
 r=await req(port,'/api/order',{method:'POST',cookie:buyer3,body:{...base,governorate:'الجيزة',items:[{productId:103,size:'M',quantity:1}]}});assert.equal(r.status,200);data=await req(port,'/api/data',{cookie:buyer3});assert.equal(data.body.orders[0].shippingAmount,95);console.log('Free shipping disabled when minimum is zero: PASS');
 data=await req(port,'/api/data',{cookie:admin});assert.equal(data.body.settings.shipping.rates['القاهرة'],85);assert.equal(data.body.orders.find(o=>o.governorate==='القاهرة').shippingAmount,85);assert.equal(data.body.settings.shipping.freeShippingMinimum,0);console.log('Historical order shipping remains unchanged after later rate changes: PASS');
 const dbPath=path.join(dir,'db.json');const persisted=JSON.parse(fs.readFileSync(dbPath,'utf8'));assert.equal(persisted.settings.shipping.rates['الجيزة'],95);assert.equal(persisted.settings.shipping.freeShippingMinimum,0);assert(persisted.products.length>=4);console.log('Shipping settings persist to JSON database without product/order loss: PASS');
 // Restart the service against the same DATA_DIR and verify shipping configuration survives.
 child.kill();await wait(250);const restartPort=await portFree();let restartOut='',restartReady=false;
 child=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,DATA_DIR:dir,PORT:String(restartPort),ADMIN_EMAIL:'admin@mvp.local',ADMIN_PASSWORD:'phase19-admin-password'},stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',d=>{restartOut+=d;if(restartOut.includes('http://localhost:'))restartReady=true;});child.stderr.on('data',d=>restartOut+=d);
 for(let i=0;i<120&&!restartReady;i++)await wait(50);assert(restartReady,'restart failed '+restartOut);
 const restartAdmin=await loginAt(restartPort,'admin@mvp.local','phase19-admin-password');
 const afterRestart=await req(restartPort,'/api/data',{cookie:restartAdmin});assert.equal(afterRestart.body.settings.shipping.rates['الجيزة'],95);assert.equal(afterRestart.body.settings.shipping.freeShippingMinimum,0);
 console.log('Shipping configuration survives server restart: PASS');
 // Legacy database migration preserves existing settings and records.
 const legacyDir=fs.mkdtempSync(path.join(os.tmpdir(),'mvp-phase19-legacy-'));
 try{
  fs.mkdirSync(path.join(legacyDir,'uploads'),{recursive:true});
  const legacy={users:[],products:[],orders:[{id:77,reference:'OLD-77',totalAmount:123}],reviews:[],discounts:[],settings:{phone:'01000000000',policy:'سياسة قديمة'},sessions:{}};
  fs.writeFileSync(path.join(legacyDir,'db.json'),JSON.stringify(legacy));
  const code="const d=require('./database').load();process.stdout.write(JSON.stringify({settings:d.settings,orders:d.orders}));";
  const migrated=require('child_process').execFileSync(process.execPath,['-e',code],{cwd:__dirname,env:{...process.env,DATA_DIR:legacyDir},encoding:'utf8'});
  const m=JSON.parse(migrated);assert.equal(m.settings.phone,'01000000000');assert.equal(m.settings.policy,'سياسة قديمة');assert.equal(m.settings.shipping.freeShippingMinimum,1500);assert(Object.values(m.settings.shipping.rates).every(v=>v===60));assert.equal(m.orders[0].id,77);
  console.log('Legacy database migration preserves old settings and orders: PASS');
 }finally{fs.rmSync(legacyDir,{recursive:true,force:true});}
 console.log('PHASE 19: ALL CHECKS PASSED');
 }catch(e){console.error('PHASE19 FAIL:',e.stack||e.message);process.exitCode=1;}finally{child?.kill();fs.rmSync(dir,{recursive:true,force:true});}})();
