'use strict';
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mvp-phase12-'));
try{
 process.env.DATA_DIR=dir;
 const store=require('./database');
 const sample={users:[{id:1,role:'admin'}],products:[{id:10,name:'اختبار',sizes:{S:1,M:0,L:0,XL:0},category:'Hoodies',image:'sample.webp'}],orders:[],reviews:[],discounts:[],settings:{phone:'01000000000',policy:'original'},sessions:{}};
 store.save(sample);
 const backup=store.createBackup();
 assert(backup&&backup.name,'backup was not created');
 fs.writeFileSync(path.join(dir,'db.json'),'{broken-json');
 const restored=store.load();
 assert.strictEqual(restored.settings.policy,'original');
 assert.strictEqual(restored.products[0].id,10);
 assert.doesNotThrow(()=>JSON.parse(fs.readFileSync(path.join(dir,'db.json'),'utf8')));
 console.log('Corrupt primary database automatically recovers from newest valid backup: PASS');
 // A corrupt newest backup must be skipped in favor of the next valid snapshot.
 const valid=store.createBackup();
 const newest=store.createBackup();
 fs.writeFileSync(path.join(dir,'backup',newest.name),'not-json');
 fs.writeFileSync(path.join(dir,'db.json'),'broken-again');
 const second=store.load();
 assert.strictEqual(second.settings.policy,'original');
 console.log('Invalid newest backup is skipped safely: PASS');
 // If every backup is invalid, loading fails closed rather than silently creating an empty store.
 for(const b of store.listBackups())fs.writeFileSync(path.join(dir,'backup',b.name),'invalid');
 fs.writeFileSync(path.join(dir,'db.json'),'broken-final');
 assert.throws(()=>store.load(),/لا توجد نسخة احتياطية صالحة/);
 console.log('No valid backup fails closed without overwriting damaged data: PASS');
} catch(e){console.error('PHASE12 FAIL:',e.stack||e);process.exitCode=1;}
finally{fs.rmSync(dir,{recursive:true,force:true});}
