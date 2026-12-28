'use strict';
// اختبار وضع Postgres (DATABASE_URL) باستخدام pg وهمية: استمرار البيانات، الصور والإيصالات بعد مسح القرص، النسخ الاحتياطي، وحماية تعدد النسخ.
const http=require('http'),net=require('net'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process'),assert=require('assert');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pgmode-')),fake=path.join(tmp,'fake.json'),wait=ms=>new Promise(r=>setTimeout(r,ms));
const getPort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
const request=(port,p,{method='GET',body,cookie}={})=>new Promise((res,rej)=>{const raw=body===undefined?null:JSON.stringify(body),h={};if(raw!==null){h['Content-Type']='application/json';h['Content-Length']=Buffer.byteLength(raw);}if(cookie)h.Cookie=cookie;const r=http.request({host:'127.0.0.1',port,path:p,method,headers:h},x=>{const c=[];x.on('data',d=>c.push(d));x.on('end',()=>{const buf=Buffer.concat(c);let j=null;try{j=JSON.parse(buf.toString())}catch{}res({status:x.statusCode,headers:x.headers,body:j,buf});});});r.on('error',rej);if(raw!==null)r.write(raw);r.end();});
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const dataUrl='data:image/png;base64,'+PNG.toString('base64');
async function boot(extra={}){
 const port=await getPort(),dd=fs.mkdtempSync(path.join(tmp,'cache-'));let out='',exited=null;
 const child=spawn(process.execPath,['start.js'],{cwd:__dirname,env:{...process.env,NODE_PATH:path.join(__dirname,'test-support/fake-pg/node_modules'),DATABASE_URL:'postgres://fake/fake',FAKE_PG_FILE:fake,DATA_DIR:dd,PORT:String(port),ADMIN_EMAIL:'admin@mvp.local',ADMIN_PASSWORD:'pg-admin-password-1',GEMINI_API_KEY:'',INSTAPAY_HANDLE:'test@instapay',...extra},stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>out+=d);child.on('exit',c=>exited=c);
 for(let i=0;i<120&&!out.includes('http://localhost:')&&exited===null;i++)await wait(50);
 return{port,dd,child,get out(){return out},get exited(){return exited},stop:async()=>{if(exited===null){child.kill('SIGTERM');for(let i=0;i<100&&exited===null;i++)await wait(50);}}};
}
const login=async(port,email,pass)=>{const x=await request(port,'/api/login',{method:'POST',body:{email,pass}});assert.equal(x.status,200,JSON.stringify(x.body));return x.headers['set-cookie'][0].split(';')[0];};
(async()=>{try{
 let s=await boot();assert(s.exited===null,'server starts in PG mode: '+s.out);
 let r=await request(s.port,'/healthz');assert.equal(r.status,200);r=await request(s.port,'/healthz?deep=1');assert.equal(r.status,200,'deep health');console.log('PG mode starts, seeds database and /healthz checks the database: PASS');
 assert(!fs.existsSync(path.join(s.dd,'db.json')),'no local db.json in PG mode');
 const admin=await login(s.port,'admin@mvp.local','pg-admin-password-1');
 r=await request(s.port,'/api/register',{method:'POST',body:{name:'عميل',email:'c@example.test',pass:'customer-pass-1'}});assert.equal(r.status,200);const cust=r.headers['set-cookie'][0].split(';')[0];
 const order={governorate:'القاهرة',address:'شارع الاختبار',phone:'01012345678',items:[{productId:101,size:'M',quantity:1}]};
 r=await request(s.port,'/api/order',{method:'POST',cookie:cust,body:order});assert.equal(r.status,200,JSON.stringify(r.body));const ref=r.body.reference;
 let d=await request(s.port,'/api/data',{cookie:admin});const o=d.body.orders.find(x=>x.reference===ref);
 r=await request(s.port,'/api/receipt',{method:'POST',cookie:cust,body:{id:o.id,image:dataUrl}});assert.equal(r.status,200,JSON.stringify(r.body));
 r=await request(s.port,'/api/addProduct',{method:'POST',cookie:admin,body:{name:'منتج PG',category:'Hoodies',price:700,description:'x',colors:[],front:dataUrl,back:null,sizes:{S:2,M:2,L:2,XL:2},sizeChart:{}}});assert.equal(r.status,200,JSON.stringify(r.body));
 d=await request(s.port,'/api/data',{cookie:admin});const np=d.body.products.find(p=>p.name==='منتج PG');assert(np,'product saved');const imgUrl='/'+np.image;
 r=await request(s.port,imgUrl);assert.equal(r.status,200);assert(r.buf.equals(PNG),'product image served');
 r=await request(s.port,'/receipt/'+o.id,{cookie:cust});assert.equal(r.status,200);assert(r.buf.equals(PNG),'receipt served');
 r=await request(s.port,'/receipt/'+o.id);assert.equal(r.status,403,'receipt private');
 console.log('Order, receipt upload and product image upload persist through the API: PASS');
 r=await request(s.port,'/api/backupCreate',{method:'POST',cookie:admin,body:{}});assert.equal(r.status,200,JSON.stringify(r.body));const bk=r.body.backup.name;assert(/^full-/.test(bk));
 await s.stop();
 // restart مع قرص محلي فاضي تمامًا (زي Render بعد restart/sleep)
 s=await boot();assert(s.exited===null,'restart: '+s.out);
 const admin2=await login(s.port,'admin@mvp.local','pg-admin-password-1');
 d=await request(s.port,'/api/data',{cookie:admin2});assert(d.body.orders.some(x=>x.reference===ref),'order survives restart');assert(d.body.products.some(p=>p.name==='منتج PG'),'product survives restart');
 assert.equal(d.body.products.find(p=>p.id===101).sizes.M,2,'stock survives restart');
 assert(!fs.existsSync(path.join(s.dd,np.image)),'local cache starts empty');
 r=await request(s.port,imgUrl);assert.equal(r.status,200);assert(r.buf.equals(PNG),'image restored from database');
 assert(fs.existsSync(path.join(s.dd,np.image)),'image cached locally after first read');
 const ocust=await login(s.port,'c@example.test','customer-pass-1');
 r=await request(s.port,'/receipt/'+o.id,{cookie:ocust});assert.equal(r.status,200);assert(r.buf.equals(PNG),'receipt restored from database');
 r=await request(s.port,'/uploads/00000000-0000-4000-8000-000000000000.png');assert.equal(r.status,404,'missing image 404');
 r=await request(s.port,'/uploads/..%2fdb.json');assert.notEqual(r.status,200,'no traversal');
 console.log('Data, images and receipts survive restart with an empty local disk: PASS');
 // نسخ احتياطي
 r=await request(s.port,'/api/backupList',{method:'POST',cookie:admin2,body:{}});assert(r.body.backups.some(b=>b.name===bk&&b.type==='full'),'backup listed');
 r=await request(s.port,'/api/editProduct',{method:'POST',cookie:admin2,body:{id:np.id,active:false}});assert.equal(r.status,200);
 r=await request(s.port,'/api/backupRestore',{method:'POST',cookie:admin2,body:{name:bk}});assert.equal(r.status,200,JSON.stringify(r.body));
 d=await request(s.port,'/api/data',{cookie:admin2});assert.equal(d.body.products.find(p=>p.id===np.id).active,true,'restore reverted change');
 r=await request(s.port,'/api/backupRestore',{method:'POST',cookie:admin2,body:{name:'full-20260101-000000-zzzzzzzz'}});assert.equal(r.status,400);
 console.log('Database backups create, list and restore: PASS');
 // قاعدة البيانات مش متاحة وقت البدء
 await s.stop();
 s=await boot({FAKE_PG_FAIL:'1'});assert.notEqual(s.exited,null,'server refuses to start when the database is unreachable');await s.stop();
 s=await boot();r=await request(s.port,'/healthz');assert.equal(r.status,200);
 console.log('Server refuses to start without a reachable database: PASS');
 // تعدد النسخ: نسخة ثانية بنفس الداتا تكتب => الأولى تتوقف بدل ما تمسح بيانات
 await wait(400);
 const second=await boot();await wait(400);const a2=await login(second.port,'admin@mvp.local','pg-admin-password-1');
 r=await request(second.port,'/api/settings',{method:'POST',cookie:a2,body:{phone:'01099999999',policy:'x'}});
 r=await request(s.port,'/api/login',{method:'POST',body:{email:'admin@mvp.local',pass:'pg-admin-password-1'}});assert.equal(r.status,503,'stale instance write is rejected, not silently accepted');
 for(let i=0;i<60&&s.exited===null;i++)await wait(50);
 assert.notEqual(s.exited,null,'stale instance stops after a version conflict');
 console.log('A second app instance cannot silently overwrite data (stale instance exits): PASS');
 await second.stop();
 console.log('PG MODE: ALL CHECKS PASSED');process.exit(0);
}catch(e){console.error('FAIL',e&&e.stack||e);process.exit(1);}})();
