const http=require('http'),net=require('net'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mvp-phase6-'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const getPort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p));});});
let server;
function post(port,payload){return new Promise((resolve,reject)=>{const body=JSON.stringify(payload),req=http.request({hostname:'127.0.0.1',port,path:'/api/assistantChat',method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}},r=>{let raw='';r.on('data',c=>raw+=c);r.on('end',()=>resolve({status:r.statusCode,body:JSON.parse(raw)}));});req.on('error',reject);req.end(body);});}
(async()=>{try{
 const port=await getPort();let output='',ready=false;
 server=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,DATA_DIR:dir,PORT:String(port),ADMIN_PASSWORD:'phase6-test-password',GEMINI_API_KEY:''},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',d=>{output+=d;if(output.includes('http://localhost:'))ready=true;});server.stderr.on('data',d=>output+=d);
 for(let i=0;i<100&&!ready;i++)await wait(50);if(!ready)throw Error('server did not start: '+output);
 const r=await post(port,{message:'هودي تحت 1500 جنيه'});
 if(r.status!==200)throw Error('assistantChat HTTP '+r.status);
 if(r.body.engine!=='catalog-rules-fallback'||r.body.aiAvailable!==false)throw Error('missing-key fallback mode incorrect');
 if(!Array.isArray(r.body.products))throw Error('verified product list missing');
 const empty=await post(port,{message:''});if(empty.status!==400)throw Error('empty message validation failed');
 console.log('Gemini key absent: safe local fallback PASS');console.log('catalog products returned as structured verified data: PASS');console.log('empty prompt validation: PASS');
 }catch(e){console.error('PHASE6 FAIL:',e.message);process.exitCode=1;}finally{server?.kill();fs.rmSync(dir,{recursive:true,force:true});}})();
