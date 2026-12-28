'use strict';
const http=require('http'),net=require('net'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mvp-phase8-'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const getPort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p));});});
let server;
function request(port,pathName,{method='GET',body,cookie}={}){return new Promise((resolve,reject)=>{const raw=body===undefined?null:JSON.stringify(body),headers={};if(raw!==null){headers['Content-Type']='application/json';headers['Content-Length']=Buffer.byteLength(raw);}if(cookie)headers.Cookie=cookie;const req=http.request({hostname:'127.0.0.1',port,path:pathName,method,headers},r=>{let data='';r.on('data',c=>data+=c);r.on('end',()=>{let parsed;try{parsed=data?JSON.parse(data):{};}catch{parsed=data;}resolve({status:r.statusCode,body:parsed,headers:r.headers});});});req.on('error',reject);if(raw!==null)req.write(raw);req.end();});}
(async()=>{try{
 const port=await getPort();let output='',ready=false;
 server=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,DATA_DIR:dir,PORT:String(port),ADMIN_EMAIL:'admin@mvp.local',ADMIN_PASSWORD:'phase8-admin-password'},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',d=>{output+=d;if(output.includes('http://localhost:'))ready=true;});server.stderr.on('data',d=>output+=d);
 for(let i=0;i<120&&!ready;i++)await wait(50);if(!ready)throw Error('server did not start: '+output);
 let r=await request(port,'/api/data');if(r.status!==200||r.body.user!==null||r.body.telegram!==undefined)throw Error('public data response leaks privileged fields');
 r=await request(port,'/api/settings',{method:'POST',body:{phone:'01000000000',policy:'test'}});if(r.status!==403)throw Error('unauthenticated admin settings request was not blocked');
 r=await request(port,'/api/register',{method:'POST',body:{name:'Customer',email:'privacy@example.test',pass:'customer-password-123'}});if(r.status!==200)throw Error('customer registration failed');const customerCookie=(r.headers['set-cookie']||[])[0]?.split(';')[0];if(!customerCookie)throw Error('customer cookie missing');
 r=await request(port,'/api/settings',{method:'POST',cookie:customerCookie,body:{phone:'01000000000',policy:'test'}});if(r.status!==403)throw Error('customer was able to modify admin settings');
 r=await request(port,'/api/addProduct',{method:'POST',cookie:customerCookie,body:{name:'Injected',category:'Hoodies',price:1}});if(r.status!==403)throw Error('customer was able to invoke admin product endpoint');
 r=await request(port,'/api/data',{cookie:customerCookie});if(r.status!==200||r.body.user?.email!=='privacy@example.test'||r.body.user?.pass!==undefined||r.body.user?.reset!==undefined)throw Error('customer data response is invalid or exposes credentials');
 r=await request(port,'/api/status',{method:'POST',cookie:customerCookie,body:{id:1,status:'Processing'}});if(r.status!==403)throw Error('customer was able to change order status');
 r=await request(port,'/api/doesNotExist',{method:'POST',body:{}});if(r.status!==404)throw Error('unknown API route did not return 404');
 r=await request(port,'/api/settings',{method:'GET'});if(r.status!==400)throw Error('state-changing API accepted a GET request');
 console.log('Public data excludes privileged account details: PASS');
 console.log('Unauthenticated admin API access blocked: PASS');
 console.log('Customer cannot access admin settings/products/order status: PASS');
 console.log('Customer API response excludes password/reset fields: PASS');
 console.log('Unknown API route and invalid method handling: PASS');
 }catch(e){console.error('PHASE8 FAIL:',e.message);process.exitCode=1;}finally{server?.kill();fs.rmSync(dir,{recursive:true,force:true});}})();
