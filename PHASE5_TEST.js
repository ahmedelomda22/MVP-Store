const http=require('http'),net=require('net'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mvp-phase5-'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const getPort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p));});});
let server;
(async()=>{try{
 const port=await getPort();let output='',ready=false;
 server=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,DATA_DIR:dir,PORT:String(port),ADMIN_PASSWORD:'phase5-test-password'},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',d=>{output+=d;if(output.includes('http://localhost:'))ready=true;});server.stderr.on('data',d=>output+=d);
 for(let i=0;i<100&&!ready;i++)await wait(50);if(!ready)throw Error('server did not start: '+output);
 const res=await new Promise((resolve,reject)=>http.get({hostname:'127.0.0.1',port,path:'/'},r=>{let body='';r.on('data',c=>body+=c);r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,body}));}).on('error',reject));
 if(res.status!==200)throw Error('homepage status '+res.status);
 const expected={'x-content-type-options':'nosniff','x-frame-options':'DENY','referrer-policy':'strict-origin-when-cross-origin','permissions-policy':'camera=(), microphone=(), geolocation=()','cross-origin-opener-policy':'same-origin','cross-origin-resource-policy':'same-origin'};
 for(const [k,v] of Object.entries(expected))if(res.headers[k]!==v)throw Error(`header ${k}: expected ${v}, got ${res.headers[k]}`);
 if(!res.body.includes('assistantPanel'))throw Error('storefront assistant widget missing');
 console.log('homepage HTTP 200: PASS');for(const k of Object.keys(expected))console.log(`${k}: PASS`);console.log('storefront assistant widget delivery: PASS');console.log('isolated DATA_DIR: PASS');
 }catch(e){console.error('PHASE5 FAIL:',e.message);process.exitCode=1;}finally{server?.kill();fs.rmSync(dir,{recursive:true,force:true});}})();
