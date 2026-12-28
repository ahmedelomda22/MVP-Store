'use strict';
// ترحيل متجر شغال (db.json + uploads/) إلى Postgres مرة واحدة.
// الاستخدام: DATABASE_URL=... SOURCE_DATA_DIR=./data node migrate-to-postgres.js
// بيرفض لو قاعدة Postgres فيها بيانات بالفعل (إلا مع --force).
const fs=require('fs'),path=require('path');
if(!process.env.DATABASE_URL){console.error('لازم DATABASE_URL');process.exit(1);}
const src=path.resolve(process.env.SOURCE_DATA_DIR||path.join(__dirname,'data'));
const store=require('./database');
(async()=>{
 const dbFile=path.join(src,'db.json');
 if(!fs.existsSync(dbFile)){console.error('مش لاقي '+dbFile);process.exit(1);}
 await store.init();
 if(store.load()&&!process.argv.includes('--force')){console.error('قاعدة Postgres فيها بيانات بالفعل. مفيش حاجة اتغيرت. استخدم --force لو متأكد إنك عايز تستبدلها.');process.exit(1);}
 const db=JSON.parse(fs.readFileSync(dbFile,'utf8'));
 for(const k of ['users','products','orders','reviews','discounts'])if(!Array.isArray(db[k])){console.error('db.json ناقص: '+k);process.exit(1);}
 let files=0;
 const walk=(dir,base='')=>{if(!fs.existsSync(dir))return;for(const e of fs.readdirSync(dir,{withFileTypes:true})){const rel=base?base+'/'+e.name:e.name,full=path.join(dir,e.name);if(e.isSymbolicLink())continue;if(e.isDirectory())walk(full,rel);else if(/^(receipts\/)?[\w-]+\.(webp|png)$/.test(rel)){store.fileWritten(rel,fs.readFileSync(full));files++;}}};
 walk(path.join(src,'uploads'));
 store.save(db);
 await store.flush();
 console.log(`تم الترحيل: ${db.products.length} منتج، ${db.orders.length} طلب، ${db.users.length} مستخدم، ${files} صورة/إيصال.`);
 process.exit(0);
})().catch(e=>{console.error('فشل الترحيل:',e.message);process.exit(1);});
