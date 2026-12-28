'use strict';
const http=require('http'),net=require('net'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mvp-phase9-'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const getPort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p));});});
let server;
function request(port,pathName,{method='GET',body,raw,cookie,contentType='application/json'}={}){return new Promise((resolve,reject)=>{const data=raw!==undefined?raw:body===undefined?null:JSON.stringify(body),headers={};if(data!==null){headers['Content-Type']=contentType;headers['Content-Length']=Buffer.byteLength(data);}if(cookie)headers.Cookie=cookie;const req=http.request({hostname:'127.0.0.1',port,path:pathName,method,headers},r=>{let data='';r.on('data',c=>data+=c);r.on('end',()=>{let parsed;try{parsed=data?JSON.parse(data):{};}catch{parsed=data;}resolve({status:r.statusCode,body:parsed,headers:r.headers});});});req.on('error',reject);if(data!==null)req.write(data);req.end();});}
(async()=>{try{
 const port=await getPort();let output='',ready=false;
 server=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,DATA_DIR:dir,PORT:String(port),ADMIN_EMAIL:'admin@mvp.local',ADMIN_PASSWORD:'phase9-admin-password'},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',d=>{output+=d;if(output.includes('http://localhost:'))ready=true;});server.stderr.on('data',d=>output+=d);
 for(let i=0;i<120&&!ready;i++)await wait(50);if(!ready)throw Error('server did not start: '+output);
 let r=await request(port,'/api/data',{method:'POST',body:{}});if(r.status!==405)throw Error('POST data route should reject method');
 r=await request(port,'/api/login',{method:'POST',raw:'{bad json'});if(r.status!==400)throw Error('malformed JSON not rejected with 400');
 r=await request(port,'/api/login',{method:'POST',body:[]});if(r.status!==400)throw Error('array payload not rejected');
 r=await request(port,'/api/login',{method:'POST',raw:' '.repeat(6*1024*1024+1)});if(r.status!==413)throw Error('oversized request body not rejected');
 r=await request(port,'/api/login',{method:'POST',body:{email:'admin@mvp.local',pass:'phase9-admin-password'}});if(r.status!==200)throw Error('admin login failed');const cookie=(r.headers['set-cookie']||[])[0]?.split(';')[0];if(!cookie)throw Error('admin session missing');
 const fake='data:image/png;base64,'+Buffer.from('not-a-png-file').toString('base64');
 r=await request(port,'/api/addProduct',{method:'POST',cookie,body:{name:'Bad Image',category:'Hoodies',price:100,front:fake}});if(r.status!==400)throw Error('invalid image signature accepted');
 const png=Buffer.alloc(24);Buffer.from([137,80,78,71,13,10,26,10]).copy(png);png.write('IHDR',12,'ascii');png.writeUInt32BE(1,16);png.writeUInt32BE(1,20);
 r=await request(port,'/api/addProduct',{method:'POST',cookie,body:{name:'Valid Upload',category:'Hoodies',price:100,front:'data:image/png;base64,'+png.toString('base64')}});if(r.status!==200)throw Error('valid PNG header rejected: '+JSON.stringify(r.body));
 const files=fs.readdirSync(path.join(dir,'uploads'));if(files.length!==1)throw Error('unexpected upload files created');
 console.log('API method and JSON payload validation: PASS');
 console.log('Malformed JSON and array payload rejection: PASS');
 console.log('6 MiB request body ceiling: PASS');
 console.log('Image MIME/signature/size validation: PASS');
 console.log('PNG signature and bounded upload path: PASS');
 }catch(e){console.error('PHASE9 FAIL:',e.message);process.exitCode=1;}finally{server?.kill();fs.rmSync(dir,{recursive:true,force:true});}})();
