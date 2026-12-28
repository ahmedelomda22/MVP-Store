'use strict';
// اختبار دخان على قاعدة Postgres الحقيقية (Neon/Supabase). بيستخدم جداول بادئتها smoke_ وبيمسحها في الآخر.
// الاستخدام: DATABASE_URL="postgres://..." node PG_SMOKE_TEST.js
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
if(!process.env.DATABASE_URL){console.error('لازم DATABASE_URL');process.exit(1);}
process.env.MVP_TABLE_PREFIX='smoke_';process.env.DATA_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'smoke-'));
const store=require('./database');
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
(async()=>{
 const {Pool}=require('pg');const admin=new Pool({connectionString:process.env.DATABASE_URL,max:1,...(process.env.DATABASE_SSL_INSECURE==='1'?{ssl:{rejectUnauthorized:false}}:{})});
 const drop=()=>admin.query('DROP TABLE IF EXISTS smoke_app_state, smoke_files, smoke_backups');
 try{
  await drop();
  const t0=Date.now();await store.init();console.log('اتصال وإنشاء الجداول: OK ('+(Date.now()-t0)+' ms)');
  assert.equal(store.load(),null,'قاعدة فاضية');
  const db={users:[{id:1,role:'admin',email:'a@b.c',pass:'x'}],products:[],orders:[],reviews:[],discounts:[],settings:{},sessions:{}};
  store.save(db);await store.flush();console.log('حفظ الحالة (JSONB): OK');
  store.fileWritten('smoke-1.png',PNG);await store.flush();
  fs.rmSync(path.join(store.UP,'smoke-1.png'),{force:true});
  assert(await store.ensureFile('smoke-1.png'),'الصورة لازم ترجع من القاعدة');assert(fs.readFileSync(path.join(store.UP,'smoke-1.png')).equals(PNG),'بايتات الصورة متطابقة');console.log('حفظ واسترجاع صورة (bytea): OK');
  const b=await store.createFullBackup();assert(b&&/^full-/.test(b.name));assert((await store.listBackups()).some(x=>x.name===b.name));assert((await store.restoreBackup(b.name)).users.length===1);console.log('نسخة احتياطية واسترجاع: OK');
  assert(await store.health(),'health');console.log('health: OK');
  console.log('\nكل الاختبارات نجحت على قاعدة البيانات الحقيقية.');
 }catch(e){console.error('فشل:',e.message);process.exitCode=1;}
 finally{try{await drop();}catch{}await admin.end();process.exit(process.exitCode||0);}
})();
