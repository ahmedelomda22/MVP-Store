'use strict';
const http=require('http'),net=require('net'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mvp-phase7-'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const getPort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p));});});
let server;
function request(port,pathName,{method='GET',body,cookie}={}){return new Promise((resolve,reject)=>{const raw=body===undefined?null:JSON.stringify(body),headers={};if(raw!==null){headers['Content-Type']='application/json';headers['Content-Length']=Buffer.byteLength(raw);}if(cookie)headers.Cookie=cookie;const req=http.request({hostname:'127.0.0.1',port,path:pathName,method,headers},r=>{let data='';r.on('data',c=>data+=c);r.on('end',()=>{let parsed;try{parsed=data?JSON.parse(data):{};}catch{parsed=data;}resolve({status:r.statusCode,body:parsed,headers:r.headers});});});req.on('error',reject);if(raw!==null)req.write(raw);req.end();});}
(async()=>{try{
 const port=await getPort();let output='',ready=false;
 server=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,DATA_DIR:dir,PORT:String(port),ADMIN_EMAIL:'admin@mvp.local',ADMIN_PASSWORD:'phase7-admin-password',GEMINI_API_KEY:''},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',d=>{output+=d;if(output.includes('http://localhost:'))ready=true;});server.stderr.on('data',d=>output+=d);
 for(let i=0;i<120&&!ready;i++)await wait(50);if(!ready)throw Error('server did not start: '+output);
 let r=await request(port,'/api/login',{method:'POST',body:{email:'admin@mvp.local',pass:'phase7-admin-password'}});if(r.status!==200)throw Error('admin login failed');const adminCookie=(r.headers['set-cookie']||[])[0]?.split(';')[0];if(!adminCookie)throw Error('admin session cookie missing');
 r=await request(port,'/api/register',{method:'POST',body:{name:'Test Customer',email:'customer@example.test',pass:'customer-password-123'}});if(r.status!==200)throw Error('customer registration failed');const customerCookie=(r.headers['set-cookie']||[])[0]?.split(';')[0];if(!customerCookie)throw Error('customer session cookie missing');
 const order=async(quantity=1)=>request(port,'/api/order',{method:'POST',cookie:customerCookie,body:{address:'Test address',governorate:'القاهرة',phone:'01012345678',items:[{productId:101,size:'M',quantity}]}});
 r=await order(999);if(r.status!==400)throw Error('oversized quantity was not rejected');
 r=await order(1);if(r.status!==200)throw Error('valid order failed: '+JSON.stringify(r.body));
 let data=await request(port,'/api/data',{cookie:adminCookie});const first=data.body.orders[0];if(!first)throw Error('admin cannot read order');
 r=await request(port,'/api/status',{method:'POST',cookie:adminCookie,body:{id:first.id,status:'Delivered'}});if(r.status!==400)throw Error('invalid Pending -> Delivered transition accepted');
 r=await request(port,'/api/receipt',{method:'POST',cookie:customerCookie,body:{id:first.id,image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='}});if(r.status!==200)throw Error('receipt: '+JSON.stringify(r.body));r=await request(port,'/receipt/'+first.id);if(r.status!==403)throw Error('receipt is public');r=await request(port,'/api/payReview',{method:'POST',cookie:adminCookie,body:{id:first.id,approve:true}});if(r.status!==200)throw Error('payReview: '+JSON.stringify(r.body));r=await request(port,'/api/payReview',{method:'POST',cookie:adminCookie,body:{id:first.id,approve:true}});if(r.status!==400)throw Error('double approval');
 for(const status of ['Processing','Shipped','Delivered']){r=await request(port,'/api/status',{method:'POST',cookie:adminCookie,body:{id:first.id,status}});if(r.status!==200)throw Error('valid transition '+status+' rejected');}
 r=await request(port,'/api/status',{method:'POST',cookie:adminCookie,body:{id:first.id,status:'Cancelled'}});if(r.status!==400)throw Error('delivered order cancellation accepted');
 data=await request(port,'/api/data',{cookie:adminCookie});let product=data.body.products.find(p=>p.id===101);if(product.sizes.M!==2)throw Error('stock changed after delivered cancellation attempt');
 r=await order(1);if(r.status!==200)throw Error('second valid order failed');data=await request(port,'/api/data',{cookie:adminCookie});const second=data.body.orders[0];
 r=await request(port,'/api/status',{method:'POST',cookie:adminCookie,body:{id:second.id,status:'Cancelled'}});if(r.status!==200)throw Error('Pending cancellation failed');
 data=await request(port,'/api/data',{cookie:adminCookie});product=data.body.products.find(p=>p.id===101);if(product.sizes.M!==2)throw Error('stock was not restored exactly once after cancellation');
 console.log('Oversized order quantity rejection: PASS');
 console.log('Valid order reserves server-verified stock: PASS');
 console.log('Order lifecycle transition enforcement: PASS');
 console.log('Delivered order cannot be cancelled/restocked: PASS');
 console.log('Pending cancellation restores stock exactly once: PASS');
 }catch(e){console.error('PHASE7 FAIL:',e.message);process.exitCode=1;}finally{server?.kill();fs.rmSync(dir,{recursive:true,force:true});}})();
