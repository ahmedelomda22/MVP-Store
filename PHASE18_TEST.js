'use strict';
const http=require('http'),net=require('net'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process'),assert=require('assert');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mvp-phase18-'));const wait=ms=>new Promise(r=>setTimeout(r,ms));
const portFree=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p));});});
function req(port,p,{method='GET',body,cookie}={}){return new Promise((resolve,reject)=>{const raw=body===undefined?null:JSON.stringify(body),headers={};if(raw!==null){headers['Content-Type']='application/json';headers['Content-Length']=Buffer.byteLength(raw);}if(cookie)headers.Cookie=cookie;const q=http.request({hostname:'127.0.0.1',port,path:p,method,headers},r=>{let data='';r.on('data',c=>data+=c);r.on('end',()=>{let b={};try{b=data?JSON.parse(data):{};}catch{}resolve({status:r.statusCode,body:b,headers:r.headers});});});q.on('error',reject);if(raw!==null)q.write(raw);q.end();});}
(async()=>{let child;try{const port=await portFree();let out='',ready=false;child=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,DATA_DIR:dir,PORT:String(port),ADMIN_EMAIL:'admin@mvp.local',ADMIN_PASSWORD:'phase18-admin-password',GEMINI_API_KEY:''},stdio:['ignore','pipe','pipe']});child.stdout.on('data',d=>{out+=d;if(out.includes('http://localhost:'))ready=true;});child.stderr.on('data',d=>out+=d);for(let i=0;i<120&&!ready;i++)await wait(50);assert(ready,'server startup: '+out);
 const login=async(email,pass)=>{const r=await req(port,'/api/login',{method:'POST',body:{email,pass}});assert.equal(r.status,200);return r.headers['set-cookie'][0].split(';')[0];};
 const admin=await login('admin@mvp.local','phase18-admin-password');
 let r=await req(port,'/api/discount',{method:'POST',cookie:admin,body:{code:'SAVE20',percent:20,minOrder:900}});assert.equal(r.status,200,'valid coupon accepted');
 r=await req(port,'/api/discount',{method:'POST',cookie:admin,body:{code:'MIN20',percent:20,minOrder:1300}});assert.equal(r.status,200,'minimum threshold coupon created');
 r=await req(port,'/api/discount',{method:'POST',cookie:admin,body:{code:'BAD91',percent:91,minOrder:0}});assert.equal(r.status,400,'discount over 90% rejected');
 r=await req(port,'/api/discount',{method:'POST',cookie:admin,body:{code:'BADMIN',percent:10,minOrder:1e309}});assert.equal(r.status,400,'non-finite minimum rejected');
 r=await req(port,'/api/editProduct',{method:'POST',cookie:admin,body:{id:101,price:1e309}});assert.equal(r.status,400,'non-finite product price rejected');
 console.log('Discount percentage, minimum order and product price validation: PASS');
 r=await req(port,'/api/register',{method:'POST',body:{name:'Coupon Buyer',email:'coupon@example.test',pass:'coupon-password-123'}});assert.equal(r.status,200);const buyer=r.headers['set-cookie'][0].split(';')[0];
 const checkout=async(code)=>req(port,'/api/order',{method:'POST',cookie:buyer,body:{address:'عنوان اختبار',governorate:'القاهرة',phone:'01012345678',items:[{productId:101,size:'M',quantity:1}],code}});
 r=await checkout('save20');assert.equal(r.status,200,'coupon matching is case normalized');let data=await req(port,'/api/data',{cookie:buyer});assert.equal(data.body.orders[0].totalAmount,820,'20% discount and 60 delivery calculated correctly');
 console.log('Coupon normalization and discounted total calculation: PASS');
 // A second customer verifies minimum-order behavior: coupon is ignored below threshold.
 r=await req(port,'/api/register',{method:'POST',body:{name:'Threshold Buyer',email:'threshold@example.test',pass:'threshold-password-123'}});assert.equal(r.status,200);const buyer2=r.headers['set-cookie'][0].split(';')[0];
 r=await req(port,'/api/order',{method:'POST',cookie:buyer2,body:{address:'عنوان اختبار',governorate:'القاهرة',phone:'01012345678',items:[{productId:102,size:'M',quantity:1}],code:'MIN20'}});assert.equal(r.status,200);data=await req(port,'/api/data',{cookie:buyer2});assert.equal(data.body.orders[0].totalAmount,1260,'coupon below min order not applied; delivery added');
 console.log('Minimum-order threshold and shipping calculation: PASS');
 // Multiple entries for the same product/size must be aggregated before stock is reserved.
 r=await req(port,'/api/register',{method:'POST',body:{name:'Stock Buyer',email:'stock@example.test',pass:'stock-password-123'}});assert.equal(r.status,200);const buyer3=r.headers['set-cookie'][0].split(';')[0];
 r=await req(port,'/api/order',{method:'POST',cookie:buyer3,body:{address:'عنوان اختبار',governorate:'القاهرة',phone:'01012345678',items:[{productId:103,size:'S',quantity:3},{productId:103,size:'S',quantity:1}]}});assert.equal(r.status,400,'duplicate line items cannot oversell aggregate stock');
 console.log('Duplicate cart-line stock aggregation prevents overselling: PASS');
 console.log('PHASE 18 COMMERCE VALIDATION: ALL CHECKS PASSED');
 }catch(e){console.error('PHASE18 FAIL:',e.message);process.exitCode=1;}finally{child?.kill();fs.rmSync(dir,{recursive:true,force:true});}})();
