// Local JSON database with atomic writes and controlled backup/restore.
const fs=require('fs'),path=require('path');
const PG=!!process.env.DATABASE_URL,DATA=process.env.DATA_DIR||(PG?path.join(require('os').tmpdir(),'mvp-data'):path.join(__dirname,'data')),UP=path.join(DATA,'uploads'),FILE=path.join(DATA,'db.json'),BACKUPS=path.join(DATA,'backup');
fs.mkdirSync(UP,{recursive:true});
const CATEGORIES=['Hoodies','Sweatpants','Sets'];
function validateDatabase(db){
 if(!db||typeof db!=='object'||Array.isArray(db))throw new Error('نسخة قاعدة البيانات غير صالحة');
 for(const key of ['users','products','orders','reviews','discounts'])if(!Array.isArray(db[key]))throw new Error('النسخة تفتقد بيانات أساسية: '+key);
 if(db.sessions!==undefined&&(!db.sessions||typeof db.sessions!=='object'||Array.isArray(db.sessions)))throw new Error('بيانات الجلسات غير صالحة');
 if(db.settings!==undefined&&(!db.settings||typeof db.settings!=='object'||Array.isArray(db.settings)))throw new Error('الإعدادات غير صالحة');
 return db;
}
function atomicWrite(target,content){const tmp=target+'.'+process.pid+'.'+Date.now()+'.tmp';try{fs.writeFileSync(tmp,content,{flag:'wx'});fs.renameSync(tmp,target);}finally{if(fs.existsSync(tmp))fs.rmSync(tmp,{force:true});}}
function listBackups(){if(!fs.existsSync(BACKUPS))return[];return fs.readdirSync(BACKUPS).filter(n=>/^db-\d{8}-\d{6}-[a-f0-9]{8}\.json$/.test(n)||/^full-\d{8}-\d{6}-[a-f0-9]{8}$/.test(n)).map(name=>{const p=path.join(BACKUPS,name),st=fs.statSync(p);return{name,type:st.isDirectory()?'full':'database',size:st.isDirectory()?directorySize(p):st.size,createdAt:st.mtime.toISOString()};}).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));}
function directorySize(dir){let total=0;for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isSymbolicLink())throw new Error('روابط الملفات غير مسموحة داخل النسخ');if(e.isDirectory())total+=directorySize(p);else if(e.isFile())total+=fs.statSync(p).size;}return total;}
function walkFiles(dir,base=''){if(!fs.existsSync(dir))return[];let out=[];for(const e of fs.readdirSync(dir,{withFileTypes:true})){const rel=path.posix.join(base,e.name),full=path.join(dir,e.name);if(e.isSymbolicLink())throw new Error('روابط الملفات غير مسموحة داخل مجلد الصور');if(e.isDirectory())out=out.concat(walkFiles(full,rel));else if(e.isFile())out.push({path:rel,full});}return out;}
function createFullBackup(){if(!fs.existsSync(FILE))return null;const crypto=require('crypto');fs.mkdirSync(BACKUPS,{recursive:true});const stamp=new Date().toISOString().replace(/[-:]/g,'').replace('T','-').replace(/\.\d{3}Z$/,'Z').replace(/Z$/,'');const name=`full-${stamp}-${crypto.randomBytes(4).toString('hex')}`,target=path.join(BACKUPS,name),stage=target+'.tmp';fs.mkdirSync(stage,{recursive:false});try{fs.copyFileSync(FILE,path.join(stage,'db.json'),fs.constants.COPYFILE_EXCL);const imageDir=path.join(stage,'uploads');fs.mkdirSync(imageDir);const files=walkFiles(UP);const manifest=[];for(const f of files){const dest=path.join(imageDir,...f.path.split('/'));fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(f.full,dest,fs.constants.COPYFILE_EXCL);manifest.push({path:f.path,size:fs.statSync(dest).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex')});}const parsed=validateDatabase(JSON.parse(fs.readFileSync(path.join(stage,'db.json'),'utf8')));const doc={version:1,createdAt:new Date().toISOString(),database:'db.json',uploads:'uploads',files:manifest};atomicWrite(path.join(stage,'manifest.json'),JSON.stringify(doc));fs.renameSync(stage,target);}catch(e){fs.rmSync(stage,{recursive:true,force:true});throw e;}const all=listBackups();for(const old of all.slice(30))fs.rmSync(path.join(BACKUPS,old.name),{recursive:true,force:true});const st=fs.statSync(target);return{name,type:'full',size:directorySize(target),createdAt:st.mtime.toISOString()};}
function restoreFullBackup(name){if(typeof name!=='string'||!/^full-\d{8}-\d{6}-[a-f0-9]{8}$/.test(name))throw new Error('اسم النسخة الاحتياطية غير صالح');const root=path.join(BACKUPS,name),manifestPath=path.join(root,'manifest.json');if(!fs.existsSync(manifestPath))throw new Error('ملف تعريف النسخة غير موجود');const crypto=require('crypto');let manifest,restored;try{manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));if(manifest.version!==1||!Array.isArray(manifest.files))throw Error('صيغة manifest غير مدعومة');restored=validateDatabase(JSON.parse(fs.readFileSync(path.join(root,'db.json'),'utf8')));for(const f of manifest.files){if(typeof f.path!=='string'||f.path.startsWith('/')||f.path.split('/').some(x=>!x||x==='.'||x==='..')||!Number.isSafeInteger(f.size)||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('مسار أو بيانات ملف غير صالحة');const src=path.join(root,'uploads',...f.path.split('/'));const st=fs.lstatSync(src);if(!st.isFile()||st.isSymbolicLink()||st.size!==f.size||crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex')!==f.sha256)throw Error('ملف صورة مفقود أو تالف: '+f.path);}}catch(e){throw new Error('تعذر التحقق من النسخة الكاملة: '+e.message);}if(fs.existsSync(FILE))createFullBackup();const stage=path.join(DATA,'uploads.restore-'+process.pid+'-'+Date.now()),old=path.join(DATA,'uploads.old-'+process.pid+'-'+Date.now());fs.cpSync(path.join(root,'uploads'),stage,{recursive:true,errorOnExist:true});let movedOld=false;try{if(fs.existsSync(UP)){fs.renameSync(UP,old);movedOld=true;}fs.renameSync(stage,UP);if(movedOld)fs.rmSync(old,{recursive:true,force:true});}catch(e){if(fs.existsSync(UP))fs.rmSync(UP,{recursive:true,force:true});if(movedOld&&fs.existsSync(old))fs.renameSync(old,UP);fs.rmSync(stage,{recursive:true,force:true});throw new Error('فشل استبدال صور المنتجات وتمت محاولة إرجاع المجلد السابق: '+e.message);}return restored;}

function createBackup(){if(!fs.existsSync(FILE))return null;fs.mkdirSync(BACKUPS,{recursive:true});const stamp=new Date().toISOString().replace(/[-:]/g,'').replace('T','-').replace(/\.\d{3}Z$/,'Z').replace(/Z$/,'');const name=`db-${stamp}-${require('crypto').randomBytes(4).toString('hex')}.json`;const target=path.join(BACKUPS,name);fs.copyFileSync(FILE,target,fs.constants.COPYFILE_EXCL);const all=listBackups();for(const old of all.slice(30))fs.rmSync(path.join(BACKUPS,old.name),{force:true});return{name,size:fs.statSync(target).size,createdAt:fs.statSync(target).mtime.toISOString()};}
function fileSave(db){const content=JSON.stringify(db);if(fs.existsSync(FILE)&&fs.readFileSync(FILE,'utf8')===content)return;if(fs.existsSync(FILE))createBackup();atomicWrite(FILE,content);}
function restoreBackup(name){if(typeof name==='string'&&/^full-\d{8}-\d{6}-[a-f0-9]{8}$/.test(name))return restoreFullBackup(name);if(typeof name!=='string'||!/^db-\d{8}-\d{6}-[a-f0-9]{8}\.json$/.test(name))throw new Error('اسم النسخة الاحتياطية غير صالح');const target=path.join(BACKUPS,name);if(!fs.existsSync(target))throw new Error('النسخة الاحتياطية غير موجودة');let restored;try{restored=validateDatabase(JSON.parse(fs.readFileSync(target,'utf8')));}catch(e){throw new Error('تعذر استعادة النسخة: '+e.message);}if(fs.existsSync(FILE))createBackup();return restored;}
function fileLoad(){
 if(!fs.existsSync(FILE))return null;
 let db;
 try{db=validateDatabase(JSON.parse(fs.readFileSync(FILE,'utf8')));}
 catch(primaryError){
  let recovered=null,recoveredName=null;
  for(const item of listBackups()){
   try{const candidate=validateDatabase(JSON.parse(fs.readFileSync(path.join(BACKUPS,item.name),'utf8')));recovered=candidate;recoveredName=item.name;break;}
   catch{/* Ignore damaged or incompatible backup and try the next newest snapshot. */}
  }
  if(!recovered)throw new Error('قاعدة البيانات تالفة ولا توجد نسخة احتياطية صالحة للاستعادة: '+primaryError.message);
  atomicWrite(FILE,JSON.stringify(recovered));
  console.error('WARNING: database recovered automatically from backup '+recoveredName);
  db=recovered;
 }
 return normalize(db);
}
function normalize(db){
 db.products.forEach(p=>{p.sizeChart||={};if(!(db.settings?.categories?.length?db.settings.categories:CATEGORIES).includes(p.category))p.category=p.image==='pants'||/بنطلون|pants/i.test(p.name)?'Sweatpants':'Hoodies';});db.products.forEach(p=>{const l=db.reviews.filter(r=>r.productId===p.id);p.rating=l.length?+(l.reduce((a,r)=>a+r.rating,0)/l.length).toFixed(1):0;});
 db.discounts=db.discounts.filter(d=>d.code!=='SAVE10'||d.custom);db.settings||={phone:'',policy:''};
 const provinces=['القاهرة','الجيزة','الإسكندرية','القليوبية','الشرقية','الدقهلية','البحيرة','الغربية','المنوفية','كفر الشيخ','دمياط','بورسعيد','الإسماعيلية','السويس','شمال سيناء','جنوب سيناء','بني سويف','الفيوم','المنيا','أسيوط','سوهاج','قنا','الأقصر','أسوان','البحر الأحمر','الوادي الجديد','مطروح'];
 const oldShipping=db.settings.shipping&&typeof db.settings.shipping==='object'?db.settings.shipping:{};
 const rates={};for(const name of provinces){const value=oldShipping.rates?.[name];rates[name]=Number.isSafeInteger(value)&&value>=0&&value<=100000?value:60;}
 db.settings.shipping={rates,disabled:(oldShipping.disabled||[]).filter(n=>provinces.includes(n)),freeShippingMinimum:Number.isSafeInteger(oldShipping.freeShippingMinimum)&&oldShipping.freeShippingMinimum>=0&&oldShipping.freeShippingMinimum<=100000000?oldShipping.freeShippingMinimum:1500};
 db.sessions||={};save(db);return db;
}

// ===================== Postgres mode (DATABASE_URL) =====================
// الحالة كلها (db) في صف JSONB واحد بنسخة متسلسلة، والصور في جدول files.
// القرص المحلي بقى كاش مؤقت: لو اتمسح السيرفر بيرجّع الصور من قاعدة البيانات عند الطلب.
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const PFX=(process.env.MVP_TABLE_PREFIX||'').replace(/[^a-z0-9_]/gi,'');
const T={state:PFX+'app_state',files:PFX+'files',backups:PFX+'backups'};
const MIME={'.webp':'image/webp','.png':'image/png'};
let pool=null,ready=false,cached=null,version=0,latest=null,dirty=false,chain=Promise.resolve(),failure=null,lastAuto=0;
async function q(text,params,retry=1){
 try{return await pool.query(text,params);}
 catch(e){if(retry>0&&/ECONNRESET|ETIMEDOUT|EPIPE|terminat|Connection|57P01/i.test(String(e.code||'')+' '+e.message)){await sleep(400);return q(text,params,retry-1);}throw e;}
}
async function init(){
 if(!PG||ready)return;
 const {Pool}=require('pg');
 pool=new Pool({connectionString:process.env.DATABASE_URL,max:3,idleTimeoutMillis:10000,connectionTimeoutMillis:20000,...(process.env.DATABASE_SSL_INSECURE==='1'?{ssl:{rejectUnauthorized:false}}:{})});
 pool.on('error',e=>console.error('pg pool error:',e.message));
 await q(`CREATE TABLE IF NOT EXISTS ${T.state}(id int PRIMARY KEY, data jsonb NOT NULL, version bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now())`);
 await q(`CREATE TABLE IF NOT EXISTS ${T.files}(path text PRIMARY KEY, mime text NOT NULL, data bytea NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
 await q(`CREATE TABLE IF NOT EXISTS ${T.backups}(name text PRIMARY KEY, kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), data jsonb NOT NULL)`);
 const r=await q(`SELECT data, version FROM ${T.state} WHERE id=1`);
 if(r.rows[0]){cached=r.rows[0].data;version=Number(r.rows[0].version);}
 ready=true;
}
function enqueue(task){chain=chain.then(task).catch(e=>{failure=failure||e;console.error('PG write failed:',e.message);});return chain;}
async function flush(){if(!PG)return;await chain;if(failure){failure=null;throw Object.assign(new Error('تعذر حفظ البيانات، حاول تاني'),{c:503});}}
function stamp(){return new Date().toISOString().replace(/[-:]/g,'').replace('T','-').replace(/\.\d{3}Z$/,'');}
function conflict(){console.error('FATAL: قاعدة البيانات اتعدّلت من نسخة تانية من التطبيق. لازم نسخة واحدة بس تشتغل. هيتعمل restart.');setTimeout(()=>process.exit(1),200);}
async function persistState(){
 if(!dirty)return;
 dirty=false;
 const snap=JSON.stringify(latest);
 let r;
 if(version===0)r=await q(`INSERT INTO ${T.state}(id,data,version) VALUES(1,$1::jsonb,1) ON CONFLICT DO NOTHING`,[snap]);
 else r=await q(`UPDATE ${T.state} SET data=$1::jsonb, version=version+1, updated_at=now() WHERE id=1 AND version=$2`,[snap,version]);
 if(!r.rowCount){dirty=true;conflict();throw new Error('version conflict');}
 version++;
 if(Date.now()-lastAuto>6*3600*1000){lastAuto=Date.now();await pgSnapshot('db',snap);}
}
async function pgSnapshot(prefix,snap){
 const name=`${prefix}-${stamp()}-${require('crypto').randomBytes(4).toString('hex')}`,kind=prefix==='full'?'full':'database';
 await q(`INSERT INTO ${T.backups}(name,kind,data) VALUES($1,$2,$3::jsonb)`,[name,kind,snap]);
 const rows=(await q(`SELECT name FROM ${T.backups} WHERE kind=$1 ORDER BY created_at DESC`,[kind])).rows.map(x=>x.name),old=rows.slice(kind==='full'?30:20);
 if(old.length)await q(`DELETE FROM ${T.backups} WHERE name = ANY($1)`,[old]);
 return {name,type:kind,size:Buffer.byteLength(snap),createdAt:new Date().toISOString()};
}
function pgLoad(){
 if(!ready)throw new Error('DATABASE_URL مفعّل لكن الاتصال بقاعدة البيانات لم يبدأ. شغّل التطبيق بـ npm start (start.js) مش node server.js');
 if(!cached)return null;
 const db=validateDatabase(cached);cached=null;return normalize(db);
}
function save(db){
 if(!PG)return fileSave(db);
 latest=db;dirty=true;enqueue(persistState);
}
function load(){return PG?pgLoad():fileLoad();}
function fileWritten(rel,bytes){if(!PG)return;enqueue(()=>q(`INSERT INTO ${T.files}(path,mime,data) VALUES($1,$2,$3) ON CONFLICT (path) DO NOTHING`,[rel,MIME[path.extname(rel)]||'application/octet-stream',bytes]));}
function fileRemoved(rel){if(!PG)return;enqueue(()=>q(`DELETE FROM ${T.files} WHERE path=$1`,[rel]));}
async function ensureFile(rel){
 if(typeof rel!=='string'||!/^(receipts\/)?[\w-]+\.(webp|png)$/.test(rel))return false;
 const local=path.join(UP,...rel.split('/'));
 if(fs.existsSync(local))return true;
 if(!PG)return false;
 await chain;
 const r=await q(`SELECT data FROM ${T.files} WHERE path=$1`,[rel]);
 if(!r.rows[0])return false;
 fs.mkdirSync(path.dirname(local),{recursive:true});
 const tmp=local+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,r.rows[0].data);fs.renameSync(tmp,local);
 return true;
}
// فحص عادي بدون لمس القاعدة (عشان Neon المجاني ينام). ?deep=1 بيعمل SELECT 1 للفحص اليدوي فقط.
async function health(deep){
 try{fs.accessSync(UP,fs.constants.W_OK);if(PG){if(!ready)return false;if(deep)await q('SELECT 1');}return true;}catch{return false;}
}
async function pgCreateBackup(){if(!latest)return null;return pgSnapshot('full',JSON.stringify(latest));}
async function pgListBackups(){
 const r=await q(`SELECT name, kind, created_at, length(data::text) AS size FROM ${T.backups} ORDER BY created_at DESC`);
 return r.rows.map(x=>({name:x.name,type:x.kind==='full'?'full':'database',size:Number(x.size),createdAt:new Date(x.created_at).toISOString()}));
}
async function pgRestore(name){
 if(typeof name!=='string'||!/^(full|db)-\d{8}-\d{6}-[a-f0-9]{8}$/.test(name))throw new Error('اسم النسخة الاحتياطية غير صالح');
 const r=await q(`SELECT data FROM ${T.backups} WHERE name=$1`,[name]);
 if(!r.rows[0])throw new Error('النسخة الاحتياطية غير موجودة');
 let restored;try{restored=validateDatabase(r.rows[0].data);}catch(e){throw new Error('تعذر استعادة النسخة: '+e.message);}
 await pgCreateBackup();
 return restored;
}
module.exports={UP,CATEGORIES,PG,load,save,createBackup,init,flush,fileWritten,fileRemoved,ensureFile,health,
 createFullBackup:()=>PG?pgCreateBackup():createFullBackup(),listBackups:()=>PG?pgListBackups():listBackups(),restoreBackup:n=>PG?pgRestore(n):restoreBackup(n)};
