'use strict';
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mvp-phase13-'));
try{
 process.env.DATA_DIR=dir;
 const store=require('./database');
 const sample={users:[{id:1,role:'admin'}],products:[{id:10,name:'اختبار',sizes:{S:1,M:0,L:0,XL:0},category:'Hoodies',image:'uploads/product.webp'}],orders:[],reviews:[],discounts:[],settings:{phone:'01000000000',policy:'original'},sessions:{}};
 fs.writeFileSync(path.join(store.UP,'product.webp'),Buffer.from('image-original'));
 store.save(sample);
 const full=store.createFullBackup();assert(full&&full.type==='full','full backup was not created');
 const folder=path.join(dir,'backup',full.name);assert(fs.existsSync(path.join(folder,'db.json'))&&fs.existsSync(path.join(folder,'manifest.json'))&&fs.existsSync(path.join(folder,'uploads','product.webp')),'backup bundle is incomplete');
 fs.writeFileSync(path.join(store.UP,'product.webp'),Buffer.from('image-modified'));fs.writeFileSync(path.join(store.UP,'extra.webp'),'extra');
 const dbOnly=store.createBackup();assert(dbOnly.name.startsWith('db-'),'legacy DB backup missing');
 const restored=store.restoreBackup(full.name);assert.strictEqual(restored.settings.policy,'original');assert.strictEqual(fs.readFileSync(path.join(store.UP,'product.webp'),'utf8'),'image-original');assert(!fs.existsSync(path.join(store.UP,'extra.webp')),'restore left files absent from snapshot');
 console.log('Full backup includes database, product images and SHA-256 manifest: PASS');
 console.log('Full restore replaces database and uploads together: PASS');
 // Integrity failure must be rejected before changing live uploads.
 fs.writeFileSync(path.join(folder,'uploads','product.webp'),'tampered');fs.writeFileSync(path.join(store.UP,'product.webp'),'live-safe');
 assert.throws(()=>store.restoreBackup(full.name),/ملف صورة مفقود أو تالف/);assert.strictEqual(fs.readFileSync(path.join(store.UP,'product.webp'),'utf8'),'live-safe');
 console.log('Tampered image is detected and live uploads remain untouched: PASS');
 // Missing image file must also fail closed.
 fs.unlinkSync(path.join(folder,'uploads','product.webp'));assert.throws(()=>store.restoreBackup(full.name));assert.strictEqual(fs.readFileSync(path.join(store.UP,'product.webp'),'utf8'),'live-safe');
 console.log('Missing image is detected without modifying live uploads: PASS');
 // Legacy database-only snapshots remain restorable and do not alter images.
 const old=store.restoreBackup(dbOnly.name);assert.strictEqual(old.settings.policy,'original');assert.strictEqual(fs.readFileSync(path.join(store.UP,'product.webp'),'utf8'),'live-safe');
 console.log('Legacy database-only backup compatibility: PASS');
 assert.throws(()=>store.restoreBackup('../../db.json'),/اسم النسخة الاحتياطية غير صالح/);
 console.log('Path traversal rejection: PASS');
} catch(e){console.error('PHASE13 FAIL:',e.stack||e);process.exitCode=1;}
finally{fs.rmSync(dir,{recursive:true,force:true});}
