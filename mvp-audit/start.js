// نقطة التشغيل: لو DATABASE_URL موجود بنتصل بـ Postgres الأول وبعدين نشغّل السيرفر.
'use strict';
const store=require('./database');
store.init().then(()=>{require('./server');return store.flush();}).catch(e=>{console.error('فشل بدء التشغيل:',e.message);process.exit(1);});
