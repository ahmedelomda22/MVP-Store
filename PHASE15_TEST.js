'use strict';
const http=require('http'),net=require('net'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process'),assert=require('assert');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mvp-phase15-'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const getPort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p));});});
let child;
function request(port,pathName,{method='GET',body,cookie}={}){return new Promise((resolve,reject)=>{const raw=body===undefined?null:JSON.stringify(body),headers={};if(raw!==null){headers['Content-Type']='application/json';headers['Content-Length']=Buffer.byteLength(raw);}if(cookie)headers.Cookie=cookie;const req=http.request({hostname:'127.0.0.1',port,path:pathName,method,headers},r=>{let data='';r.on('data',c=>data+=c);r.on('end',()=>{let parsed;try{parsed=data?JSON.parse(data):{};}catch{parsed=data;}resolve({status:r.statusCode,body:parsed,headers:r.headers});});});req.on('error',reject);if(raw!==null)req.write(raw);req.end();});}
(async()=>{try{
 const port=await getPort();let output='',ready=false;
 child=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,DATA_DIR:dir,PORT:String(port),ADMIN_EMAIL:'admin@mvp.local',ADMIN_PASSWORD:'phase15-admin-password',GEMINI_API_KEY:''},stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',d=>{output+=d;if(output.includes('http://localhost:'))ready=true;});child.stderr.on('data',d=>output+=d);
 for(let i=0;i<120&&!ready;i++)await wait(50);assert(ready,'server did not start: '+output);
 let r=await request(port,'/');assert.equal(r.status,200,'storefront loads');const html=r.body;
 assert(/id="checkoutAddress"/.test(html)&&/id="phone"/.test(html)&&/id="adminOrdersBody"/.test(html),'checkout and admin order UI are present');
 console.log('Storefront, checkout fields and admin order table are served: PASS');
 const login=async(email,pass)=>{const x=await request(port,'/api/login',{method:'POST',body:{email,pass}});assert.equal(x.status,200,'login '+email+': '+JSON.stringify(x.body));return (x.headers['set-cookie']||[])[0]?.split(';')[0];};
 const admin=await login('admin@mvp.local','phase15-admin-password');
 r=await request(port,'/api/register',{method:'POST',body:{name:'Customer One',email:'one@example.test',pass:'customer-password-123'}});assert.equal(r.status,200,'customer registration');const customer=(r.headers['set-cookie']||[])[0]?.split(';')[0];assert(customer,'customer cookie');
 const orderBody={governorate:'القاهرة',address:'شارع الاختبار، القاهرة',phone:'01012345678',items:[{productId:101,size:'M',quantity:1}]};
 r=await request(port,'/api/order',{method:'POST',cookie:customer,body:{...orderBody,phone:'123'}});assert.equal(r.status,400,'invalid phone rejected');
 r=await request(port,'/api/order',{method:'POST',cookie:customer,body:{...orderBody,items:[{productId:101,size:'INVALID',quantity:1}]}});assert.equal(r.status,400,'invalid size rejected');
 r=await request(port,'/api/order',{method:'POST',cookie:customer,body:{...orderBody,items:[{productId:101,size:'M',quantity:999}]}});assert.equal(r.status,400,'oversell rejected');
 console.log('Checkout rejects invalid phone, invalid size and overselling: PASS');
 r=await request(port,'/api/order',{method:'POST',cookie:customer,body:orderBody});assert.equal(r.status,200,'valid checkout: '+JSON.stringify(r.body));const reference=r.body.reference;assert(/^ORD-/.test(reference),'order reference generated');
 let data=await request(port,'/api/data',{cookie:customer});assert.equal(data.status,200);assert.equal(data.body.orders.length,1,'customer sees own order');assert.equal(data.body.orders[0].totalAmount,1010,'server calculates item plus delivery');assert.equal(data.body.orders[0].status,'Pending');
 let p=data.body.products.find(x=>x.id===101);assert.equal(p.sizes.M,2,'stock decremented after order');
 console.log('Valid checkout creates order, computes authoritative total and reserves stock: PASS');
 r=await request(port,'/api/status',{method:'POST',cookie:customer,body:{id:data.body.orders[0].id,status:'Processing'}});assert.equal(r.status,403,'customer cannot change order status');
 r=await request(port,'/api/data',{cookie:admin});assert.equal(r.status,200);let order=r.body.orders.find(x=>x.reference===reference);assert(order,'admin sees new order');
 r=await request(port,'/api/receipt',{method:'POST',cookie:customer,body:{id:order.id,image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='}});if(r.status!==200)throw Error('receipt: '+JSON.stringify(r.body));r=await request(port,'/receipt/'+order.id);if(r.status!==403)throw Error('receipt is public');r=await request(port,'/api/payReview',{method:'POST',cookie:admin,body:{id:order.id,approve:true}});if(r.status!==200)throw Error('payReview: '+JSON.stringify(r.body));r=await request(port,'/api/payReview',{method:'POST',cookie:admin,body:{id:order.id,approve:true}});if(r.status!==400)throw Error('double approval');
 for(const status of ['Processing','Shipped','Delivered']){r=await request(port,'/api/status',{method:'POST',cookie:admin,body:{id:order.id,status}});assert.equal(r.status,200,'admin transition '+status);}
 data=await request(port,'/api/data',{cookie:customer});assert.equal(data.body.orders[0].status,'Delivered','customer sees updated status');
 r=await request(port,'/api/status',{method:'POST',cookie:admin,body:{id:order.id,status:'Cancelled'}});assert.equal(r.status,400,'delivered order cannot be cancelled');
 console.log('Admin order processing, shipping and delivery workflow: PASS');
 r=await request(port,'/api/register',{method:'POST',body:{name:'Customer Two',email:'two@example.test',pass:'customer-password-456'}});assert.equal(r.status,200);const customer2=(r.headers['set-cookie']||[])[0]?.split(';')[0];
 data=await request(port,'/api/data',{cookie:customer2});assert.equal(data.body.orders.length,0,'other customer cannot see first customer orders');
 console.log('Customer order privacy and role authorization: PASS');
 // A second pending order can be cancelled; stock must be restored exactly once.
 r=await request(port,'/api/order',{method:'POST',cookie:customer,body:orderBody});assert.equal(r.status,200,'second order');data=await request(port,'/api/data',{cookie:admin});order=data.body.orders.find(x=>x.reference===r.body.reference);
 r=await request(port,'/api/status',{method:'POST',cookie:admin,body:{id:order.id,status:'Cancelled'}});assert.equal(r.status,200,'admin cancels pending order');
 data=await request(port,'/api/data',{cookie:customer});assert.equal(data.body.orders[0].status,'Cancelled');p=data.body.products.find(x=>x.id===101);assert.equal(p.sizes.M,2,'cancel restores exactly one unit');
 r=await request(port,'/api/status',{method:'POST',cookie:admin,body:{id:order.id,status:'Cancelled'}});assert.equal(r.status,400,'duplicate cancellation rejected');
 console.log('Cancellation restores reserved stock once; duplicate cancellation blocked: PASS');
 console.log('PHASE 15 END-TO-END: ALL CHECKS PASSED');
 }catch(e){console.error('PHASE15 FAIL:',e.message);process.exitCode=1;}finally{child?.kill();fs.rmSync(dir,{recursive:true,force:true});}})();
