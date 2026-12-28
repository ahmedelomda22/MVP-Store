const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const store=require('./database'),{UP,CATEGORIES}=store;
if(process.env.NODE_ENV==='production'&&(!process.env.ADMIN_EMAIL||!/^\S+@\S+\.\S+$/.test(process.env.ADMIN_EMAIL)||!process.env.ADMIN_PASSWORD||process.env.ADMIN_PASSWORD.length<12)){throw new Error('Production requires a valid ADMIN_EMAIL and ADMIN_PASSWORD with at least 12 characters.');}
const GOVERNORATES=['القاهرة','الجيزة','الإسكندرية','القليوبية','الشرقية','الدقهلية','البحيرة','الغربية','المنوفية','كفر الشيخ','دمياط','بورسعيد','الإسماعيلية','السويس','شمال سيناء','جنوب سيناء','بني سويف','الفيوم','المنيا','أسيوط','سوهاج','قنا','الأقصر','أسوان','البحر الأحمر','الوادي الجديد','مطروح'];
const cleanColors=a=>[...new Set((Array.isArray(a)?a:[]).map(c=>String(c).trim().slice(0,30)).filter(Boolean))].slice(0,12);
const SIZES=['S','M','L','XL'],MEASUREMENTS=['chest','waist','shoulder','hip','heightMin','heightMax','weightMin','weightMax'],MAX_PRODUCT_PRICE=10_000_000,MAX_ORDER_TOTAL=100_000_000,clean=(s,n=200)=>String(s??'').replace(/[<>"'`\\]/g,'').trim().slice(0,n),num=v=>{const n=Number(v);return Number.isFinite(n)&&Number.isSafeInteger(Math.floor(n))?Math.max(0,Math.floor(n)):0;},validPrice=v=>{const n=Number(v);return Number.isSafeInteger(n)&&n>0&&n<=MAX_PRODUCT_PRICE;};
const hash=(p,s=crypto.randomBytes(16).toString('hex'))=>s+':'+crypto.scryptSync(p,s,32).toString('hex');
const check=(p,h)=>{if(typeof h!=='string'||!/^([a-f0-9]{32}):([a-f0-9]{64})$/i.test(h))return false;const candidate=Buffer.from(hash(p,h.split(':')[0]).split(':')[1],'hex'),stored=Buffer.from(h.split(':')[1],'hex');return candidate.length===stored.length&&crypto.timingSafeEqual(candidate,stored);};
const sum=p=>{p.stock=SIZES.reduce((a,s)=>a+p.sizes[s],0);return p;};
let db=store.load();
if(!db){
 const pass=process.env.ADMIN_PASSWORD||crypto.randomBytes(6).toString('hex'),email=process.env.ADMIN_EMAIL||'admin@mvp.local';
 console.log(`\n=== دخول الأدمن (يظهر مرة واحدة) ===\n${email}\n${pass}\n`);
 db={users:[{id:1,name:'Admin',email,pass:hash(pass),role:'admin',wishlist:[]}],orders:[],reviews:[],
 discounts:[],settings:{phone:'',policy:'',shipping:{rates:Object.fromEntries(GOVERNORATES.map(g=>[g,60])),freeShippingMinimum:1500}},sessions:{},
 products:[['بنطلون MVP واسع أبيض × أزرق','Sweatpants','pants',950],['هودي MVP أزرق Stars','Hoodies','blue',1200],['هودي MVP رمادي غامق','Hoodies','grey',1200],['هودي MVP كحلي × رمادي','Hoodies','navy',1300]]
 .map(([name,category,k,price],i)=>sum({id:101+i,name,category,price,sizes:{S:3,M:3,L:3,XL:1},sizeChart:{},rating:0,active:true,description:'قطعة أوفر سايز من تشكيلة MVP.',image:k+'F',tex:[k+'F',k+'B']}))};save();}
if(process.env.ADMIN_PASSWORD){const a=db.users.find(u=>u.role==='admin');a.pass=hash(process.env.ADMIN_PASSWORD);save();}
function save(){store.save(db);}
{const a=db.users.find(u=>u.role==='admin'),e=(process.env.ADMIN_EMAIL||a?.email||'').trim().toLowerCase();if(a&&e&&a.email!==e&&!db.users.some(u=>u!==a&&u.email===e)){a.email=e;save();}}
const OFFER_MS=18e5;
const liveOffer=u=>{const f=u?.offer;return f&&!f.usedBy&&(!f.expires||Date.now()<f.expires)&&db.orders.some(o=>o.id===f.orderId&&o.status!=='Cancelled')?f:null;};
if(process.env.INSTAPAY_HANDLE&&!db.settings.instapay){db.settings.instapay=process.env.INSTAPAY_HANDLE;save();}
const tries=new Map();
const fail=(m,c=400)=>{throw Object.assign(new Error(m),{c});};
function image(d){
 const m=/^data:image\/(webp|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(typeof d==='string'?d:'');
 if(!m)fail('صورة غير صالحة');
 const bytes=Buffer.from(m[2],'base64');
 if(!bytes.length||bytes.length>2*1024*1024)fail('حجم الصورة يجب ألا يتجاوز 2 ميجابايت');
 const png=bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.toString('ascii',12,16)==='IHDR';
 const webp=bytes.length>=20&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'&&bytes.readUInt32LE(4)===bytes.length-8;
 const valid=m[1]==='png'?png:webp;
 if(!valid)fail('محتوى الصورة لا يطابق نوع الملف');
 const width=m[1]==='png'?bytes.readUInt32BE(16):0,height=m[1]==='png'?bytes.readUInt32BE(20):0;
 if(m[1]==='png'&&(!width||!height||width>6000||height>6000||width*height>25000000))fail('أبعاد الصورة غير مسموحة');
 const n=crypto.randomUUID()+'.'+m[1];fs.writeFileSync(path.join(UP,n),bytes,{flag:'wx'});store.fileWritten(n,bytes);return 'uploads/'+n;
}
function escapeHtml(value){return String(value??'').replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[c]));}

// الجلسات: التوكن متخزن كـ hash وله مدة صلاحية 7 أيام
const sid=t=>crypto.createHash('sha256').update(String(t)).digest('hex');
const sessions={get:t=>{const x=t&&db.sessions[sid(t)];return x&&x.exp>Date.now()?x.id:undefined;},set:(t,id)=>{for(const[k,v]of Object.entries(db.sessions))if(!(v?.exp>Date.now()))delete db.sessions[k];db.sessions[sid(t)]={id,exp:Date.now()+6048e5};},delete:t=>{if(t)delete db.sessions[sid(t)];}};
const prod=id=>db.products.find(p=>p.id===Number(id))||fail('المنتج غير موجود',404);
let limitOps=0;
function limit(k){const now=Date.now();let t=tries.get(k);if(!t||now-t.at>6e5)t={n:0,at:now};if(++t.n>10){tries.set(k,t);fail('محاولات كتير، استنى 10 دقايق',429);}tries.set(k,t);if(++limitOps%100===0){for(const[key,value]of tries)if(now-value.at>6e5)tries.delete(key);while(tries.size>10000)tries.delete(tries.keys().next().value);}}
const digits=s=>String(s||'').replace(/\D/g,'');
async function tg(method,body){const r=await fetch(`${process.env.TG_API||'https://api.telegram.org'}/bot${db.telegram.token}/${method}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{}),signal:AbortSignal.timeout(8000)});const j=await r.json();if(!j.ok)throw new Error(j.description);return j.result;}
function notify(text){const t=db.telegram;if(t?.chat)tg('sendMessage',{chat_id:t.chat,text}).catch(e=>console.error('Telegram:',e.message));}
function validateSizeChart(input){
 if(!input||typeof input!=='object'||Array.isArray(input))fail('جدول المقاسات غير صالح');
 const out={};
 for(const size of SIZES){const row=input[size];if(!row)continue;if(typeof row!=='object'||Array.isArray(row))fail('بيانات المقاس غير صالحة');const cleanRow={};for(const key of MEASUREMENTS){const raw=row[key];if(raw===undefined||raw===null||raw==='')continue;const value=Number(raw),range=key.startsWith('height')?[100,230]:key.startsWith('weight')?[30,250]:[20,200];if(!Number.isFinite(value)||value<range[0]||value>range[1])fail('قيمة '+key+' للمقاس '+size+' خارج النطاق المسموح');cleanRow[key]=Math.round(value*10)/10;}if(Object.keys(cleanRow).length)out[size]=cleanRow;}
 return out;
}
function normalizeQuery(value){
 return String(value||'').toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[\u0660-\u0669]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
}
function assistantSearch(b,_,ip){
 limit('assistant:'+ip);
 const q=normalizeQuery(b.message).slice(0,500);if(!q)fail('اكتب طلبك الأول');
 const budgetMatch=q.match(/(?:under|below|less than|max(?:imum)?|اقل من|أقل من|تحت|حد اقصي|حد اقصى|بحدود)\s*(\d{2,6})/i)||q.match(/(\d{2,6})\s*(?:egp|جنيه|جنيه مصري|جنيهات)/i);
 const budget=budgetMatch?Number(budgetMatch[1]):null;
 const colors={black:['black','اسود','أسود'],white:['white','ابيض','أبيض'],grey:['grey','gray','رمادي','رصاصي'],navy:['navy','كحلي'],blue:['blue','ازرق','أزرق'],beige:['beige','بيج'],red:['red','احمر','أحمر']};
 const requestedColor=Object.entries(colors).find(([_,terms])=>terms.some(t=>q.includes(normalizeQuery(t))));
 const category=q.includes('hoodie')||q.includes('هودي')||q.includes('شتاء')||q.includes('winter')? 'Hoodies':q.includes('sweatpants')||q.includes('jogger')||q.includes('بنطلون')||q.includes('سويت بانت')?'Sweatpants':q.includes('set')||q.includes('طقم')||q.includes('سوت')?'Sets':null;
 const wantsSize=q.includes('مقاس')||q.includes('size')||q.includes('fit')||q.includes('قياس');
 const all=db.products.filter(p=>!p.deleted&&p.active&&SIZES.some(z=>Number(p.sizes?.[z])>0));
 const matched=all.filter(p=>{
  if(budget!==null&&p.price>budget)return false;
  if(category&&p.category!==category)return false;
  const hay=normalizeQuery([p.name,p.description,p.category].join(' '));
  if(requestedColor&&!requestedColor[1].some(t=>hay.includes(normalizeQuery(t))))return false;
  return true;
 }).sort((a,b)=>a.price-b.price).slice(0,5);
 const products=matched.map(p=>({id:p.id,name:p.name,price:p.price,currency:'EGP',image:p.image,category:p.category,availableSizes:SIZES.filter(z=>Number(p.sizes?.[z])>0),stock:SIZES.reduce((n,z)=>n+Number(p.sizes?.[z]||0),0),sizeChartAvailable:Object.keys(p.sizeChart||{}).length>0}));
 let reply;
 if(products.length){reply='لقيت لك المنتجات المتاحة المطابقة لطلبك. الأسعار والمقاسات المعروضة مأخوذة من كتالوج ومخزون المتجر الحالي.';}
 else if(budget!==null&&requestedColor){reply='ملقتش منتج متاح يجمع اللون والميزانية اللي طلبتهم حالياً. ممكن توسّع الميزانية أو تختار لوناً آخر.';}
 else if(budget!==null){reply='ملقتش منتج متاح داخل الميزانية المحددة حالياً. جرّب ميزانية مختلفة.';}
 else if(requestedColor){reply='ملقتش لون مطابق متاح في المنتجات الحالية. جرّب لوناً آخر.';}
 else {reply='ملقتش منتجات متاحة تطابق الوصف بشكل موثوق. اذكر نوع القطعة أو اللون أو ميزانيتك بشكل أوضح.';}
 if(wantsSize&&products.some(p=>!p.sizeChartAvailable))reply+=' ملاحظة: توصية المقاس تحتاج جدول قياسات فعلياً مسجلاً للمنتج؛ لن أخمّن مقاساً.';
 return {reply,filters:{budget,color:requestedColor?.[0]||null,category},products,engine:'catalog-rules-v1'};
}
async function assistantChat(b,_,ip){
 const local=assistantSearch(b,_,ip);
 if(!process.env.GEMINI_API_KEY)return {...local,engine:'catalog-rules-fallback',aiAvailable:false};
 limit('gemini:'+ip);
 const message=clean(b.message,500);if(!message)fail('اكتب طلبك الأول');
 const catalog=db.products.filter(p=>!p.deleted&&p.active&&SIZES.some(z=>Number(p.sizes?.[z])>0)).slice(0,30).map(p=>({name:p.name,category:p.category,price:p.price,availableSizes:SIZES.filter(z=>Number(p.sizes?.[z])>0)}));
 const model=clean(process.env.GEMINI_MODEL||'gemini-2.5-flash',80);
 const prompt='أنت مساعد تسوق لمتجر ملابس مصري. أجب بالعربية المصرية باختصار وبأسلوب مهذب. ساعد في تنسيق الملابس واختيار القطع. لا تخترع منتجات أو أسعار أو مخزون أو مقاسات. لا تؤكد توافر أي شيء؛ قل إن تفاصيل المنتجات المتاحة تظهر في البطاقات أسفل الرد. لا تطلب بيانات دفع أو كلمات مرور أو معلومات شخصية حساسة. إذا كان السؤال خارج التسوق فاعتذر بلطف وأعد توجيهه للمتجر.\nكتالوج المتجر الحالي (للاسترشاد فقط): '+JSON.stringify(catalog)+'\nرسالة العميل: '+message;
 let response;
 try{
  const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{temperature:0.4,maxOutputTokens:220}}),signal:AbortSignal.timeout(15000)});
  const j=await r.json();if(!r.ok)throw new Error(j?.error?.message||'Gemini request failed');
  response=(j.candidates||[]).flatMap(c=>c.content?.parts||[]).map(x=>x.text||'').join('\n').trim();
  if(!response)throw new Error('Empty Gemini response');
 }catch(e){console.error('Gemini unavailable:',e.message);return {...local,engine:'catalog-rules-fallback',aiAvailable:true,fallback:true};}
 return {reply:response,products:local.products,filters:local.filters,engine:'gemini+verified-catalog',aiAvailable:true};
}
const api={
 assistantSearch(b, u, ip){return assistantSearch(b,u,ip);},
 assistantChat(b,u,ip){return assistantChat(b,u,ip);},
 async telegram(b){const t=db.telegram||={};if(b.token){if(!/^\d+:[\w-]+$/.test(b.token))fail('التوكن غير صحيح');t.token=b.token;delete t.chat;}
  if(b.phone){const p=digits(b.phone);if(p.length<10)fail('الرقم غير صحيح');if(p!==t.phone)delete t.chat;t.phone=p;}if(!t.token||!t.phone)fail('اكتب التوكن والرقم');
  let ups;try{ups=await tg('getUpdates');}catch(_){fail('تعذر الاتصال بتيليجرام، راجع التوكن');}const msgs=ups.map(u=>u.message).filter(Boolean);
  const m=msgs.find(m=>m.contact&&m.contact.user_id===m.from.id&&digits(m.contact.phone_number).endsWith(t.phone.slice(-10)));
  if(m){t.chat=m.chat.id;notify('تم ربط إشعارات متجر MVP ✅');return{msg:'تم الربط، وهتوصلك رسالة'};}
  for(const id of new Set(msgs.map(m=>m.chat.id)))await tg('sendMessage',{chat_id:id,text:'اضغط الزرار عشان تأكد رقمك',reply_markup:{keyboard:[[{text:'مشاركة رقمي',request_contact:true}]],one_time_keyboard:true,resize_keyboard:true}}).catch(()=>{});
  return{msg:msgs.length?'اضغط "مشاركة رقمي" في البوت، وبعدين دوس ربط تاني':'افتح البوت من الرقم ده واضغط Start، وبعدين دوس ربط تاني'};},
 cancel(b,u){const o=db.orders.find(o=>o.id===b.id&&o.userId===u.id&&o.status==='Pending'&&!['review','approved'].includes(o.payment?.status))||fail('الطلب مينفعش يتلغي');api.status({id:o.id,status:'Cancelled'});notify('❌ العميل لغى الطلب '+o.reference);},
 resetCode(b){const x=db.users.find(x=>x.email===clean(b.email).toLowerCase()&&x.role!=='admin')||fail('مفيش عميل بالبريد ده',404),code=crypto.randomBytes(4).toString('hex').toUpperCase();x.reset={h:hash(code),until:Date.now()+18e5,attempts:0};return{code};},
 reset(b,u,ip){limit('r'+ip+clean(b.email).toLowerCase());const x=db.users.find(x=>x.email===clean(b.email).toLowerCase());if(String(b.pass).length<8)fail('كلمة السر 8 حروف على الأقل');
  if(!x?.reset||Date.now()>x.reset.until)fail('الكود غلط أو انتهى');if((x.reset.attempts||0)>=5){delete x.reset;fail('تم إيقاف كود الاستعادة بعد محاولات كثيرة');}if(!check(clean(b.code).toUpperCase(),x.reset.h)){x.reset.attempts=(x.reset.attempts||0)+1;fail('الكود غلط أو انتهى');}x.pass=hash(String(b.pass));delete x.reset;for(const[t,id]of Object.entries(db.sessions))if(id?.id===x.id)delete db.sessions[t];},
 data(b,u){const admin=u?.role==='admin';const f=liveOffer(u);if(f&&!f.expires){f.expires=Date.now()+OFFER_MS;save();}return{user:u?(({pass,reset,offer,...x})=>x)(u):null,offer:f?{remaining:f.expires-Date.now()}:null,products:db.products.filter(p=>!p.deleted&&(admin||p.active)).map(p=>({...p,sold:db.orders.filter(o=>o.status!=='Cancelled'&&(o.payment?o.payment.status==='approved':o.status==='Delivered')).reduce((n,o)=>n+o.items.reduce((m,i)=>m+(i.productId===p.id?i.quantity:0),0),0)})),settings:db.settings,governorates:GOVERNORATES,telegram:admin&&!u.perms?{phone:db.telegram?.phone||'',hasToken:!!db.telegram?.token,linked:!!db.telegram?.chat}:undefined,reviews:db.reviews,discounts:db.discounts.filter(d=>admin||d.active),orders:admin&&can(u,'orders')?db.orders:db.orders.filter(o=>o.userId===u?.id).map(o=>o.payment?{...o,payment:{...o.payment,history:o.payment.history.map(({by,...h})=>h)}}:o)};},
 register(b,_,ip){limit('g'+ip);const email=clean(b.email).toLowerCase(),name=clean(b.name,60);if(!name||!email.includes('@')||String(b.pass).length<8)fail('اكتب الاسم والبريد وكلمة سر 8 حروف على الأقل');if(db.users.some(u=>u.email===email))fail('البريد مسجل بالفعل');const u={id:Date.now(),name,email,pass:hash(String(b.pass)),role:'customer',wishlist:[]};db.users.push(u);return{session:u.id};},
 login(b,u,ip){const k=ip+'|'+clean(b.email).toLowerCase();limit(k);
  const x=db.users.find(x=>x.email===clean(b.email).toLowerCase());if(!x||!check(String(b.pass),x.pass))fail('بيانات الدخول غير صحيحة',401);tries.delete(k);if(x.blocked)fail('الحساب موقوف، كلم المتجر',403);return{session:x.id};},
 wishlist(b,u){const id=prod(b.id).id,i=u.wishlist.indexOf(id);i<0?u.wishlist.push(id):u.wishlist.splice(i,1);},
 review(b,u){limit('v'+u.id);const p=prod(b.id),r=Math.min(5,Math.max(1,num(b.rating)));db.reviews.push({id:Date.now(),productId:p.id,userName:u.name,rating:r,comment:clean(b.comment,400)});const l=db.reviews.filter(x=>x.productId===p.id);p.rating=+(l.reduce((a,x)=>a+x.rating,0)/l.length).toFixed(1);},
 shipping(b){const rates=b.rates;if(!rates||typeof rates!=='object'||Array.isArray(rates)||Object.keys(rates).length!==GOVERNORATES.length||GOVERNORATES.some(g=>!Object.hasOwn(rates,g)||!Number.isSafeInteger(rates[g])||rates[g]<0||rates[g]>100000))fail('أسعار المحافظات يجب أن تكون أرقامًا صحيحة من 0 إلى 100000');const free=Number(b.freeShippingMinimum);if(!Number.isSafeInteger(free)||free<0||free>MAX_ORDER_TOTAL)fail('حد الشحن المجاني غير صالح');db.settings.shipping={rates:{...rates},disabled:GOVERNORATES.filter(g=>(Array.isArray(b.disabled)?b.disabled:db.settings.shipping.disabled||[]).includes(g)),freeShippingMinimum:free};},
 order(b,u){limit('o'+u.id);if(!db.settings.instapay)fail('الدفع بإنستاباي لسه متظبطش، كلم المتجر');if(db.settings.shipping.disabled?.includes(b.governorate))fail('الشحن للمحافظة دي متوقف حالياً');if(db.orders.filter(o=>o.userId===u.id&&o.status==='Pending').length>=3)fail('عندك 3 طلبات لسه ماتأكدتش');const address=clean(b.address,300),governorate=typeof b.governorate==='string'?b.governorate:'',need={};if(!GOVERNORATES.includes(governorate))fail('اختار محافظة صحيحة');if(!address||!/^01\d{9}$/.test(String(b.phone||'')))fail('اكتب العنوان ورقم موبايل صحيح');if(!Array.isArray(b.items)||!b.items.length||b.items.length>20)fail('السلة غير صالحة (الحد الأقصى 20 بند)');
  const items=b.items.map(i=>{const p=prod(i.productId),q=Number(i.quantity),k=p.id+':'+i.size;if(!p.active||!SIZES.includes(i.size)||!Number.isSafeInteger(q)||q<1||q>50)fail('عنصر غير صالح');need[k]=(need[k]||0)+q;if(need[k]>50)fail('الحد الأقصى 50 قطعة من نفس المقاس');if(need[k]>p.sizes[i.size])fail(`المخزون غير كافٍ: ${p.name} مقاس ${i.size}`);const color=clean(i.color,30);if(p.colors?.length?!p.colors.includes(color):color)fail('اختار اللون: '+p.name);if(p.colorStock){const ck=k+':'+color;need[ck]=(need[ck]||0)+q;if(need[ck]>(p.colorStock[color]?.[i.size]||0))fail('المخزون غير كافٍ: '+p.name+' '+color+' مقاس '+i.size);}return{productId:p.id,name:p.name+(color?' - '+color:''),...(color&&{color}),size:i.size,quantity:q,price:p.price};});
  const subtotal=items.reduce((a,i)=>a+i.price*i.quantity,0);if(!Number.isSafeInteger(subtotal)||subtotal<=0||subtotal>MAX_ORDER_TOTAL)fail('إجمالي الطلب خارج النطاق المسموح');
  const requestedCode=typeof b.code==='string'?clean(b.code,20).toUpperCase():'';
  const d=requestedCode?db.discounts.find(x=>x.code===requestedCode&&x.active===true&&Number.isSafeInteger(x.percent)&&x.percent>=1&&x.percent<=90&&Number.isSafeInteger(x.minOrder)&&x.minOrder>=0&&subtotal>=x.minOrder):null;
  const offer=liveOffer(u),useOffer=!!offer&&(!d||d.percent<10);
  const discountAmount=useOffer?Math.round(subtotal/10):d?Math.round(subtotal*d.percent/100):0,shippingConfig=db.settings.shipping||{rates:{},freeShippingMinimum:1500};
  const configuredRate=shippingConfig.rates?.[governorate];if(!Number.isSafeInteger(configuredRate)||configuredRate<0)fail('تعذر تحديد رسوم شحن المحافظة');
  const shipping=shippingConfig.freeShippingMinimum>0&&subtotal>=shippingConfig.freeShippingMinimum?0:configuredRate,total=subtotal-discountAmount+shipping;
  if(!Number.isSafeInteger(total)||total<0||total>MAX_ORDER_TOTAL)fail('تعذر حساب إجمالي الطلب بصورة آمنة');
  items.forEach(i=>{const p=prod(i.productId);p.sizes[i.size]-=i.quantity;if(p.colorStock)p.colorStock[i.color][i.size]-=i.quantity;sum(p);});const reference='ORD-'+Date.now().toString(36).toUpperCase();
  const orderId=Date.now();if(useOffer)offer.usedBy=orderId;db.orders.unshift({id:orderId,...(useOffer&&{usedOffer:true}),reference,userId:u.id,customerName:u.name,phone:b.phone,address,governorate,subtotal,discountAmount,shippingAmount:shipping,items,paymentMethod:'InstaPay',payment:{status:'awaiting',history:[]},createdAt:new Date().toISOString(),status:'Pending',totalAmount:total});notify(`🛒 طلب جديد ${reference}\n${u.name} - ${b.phone}\n${address}\n${items.map(i=>`• ${i.name} (${i.size}) × ${i.quantity}`).join('\n')}\nالإجمالي: ${total} ج.م`);return{reference};},
 instapay(b){const h=clean(b.handle,60);if(!/^[\w.@-]{5,60}$/.test(h))fail('عنوان أو رقم إنستاباي غير صحيح');db.settings={...db.settings,instapay:h};},
 receipt(b,u){limit('p'+u.id);const o=db.orders.find(o=>o.id===b.id&&o.userId===u.id&&o.status==='Pending'&&['awaiting','rejected'].includes(o.payment?.status))||fail('مينفعش ترفع إيصال للطلب ده');o.payment.receipt=image(b.image).slice(8);o.payment.status='review';o.payment.history.push({status:'review',at:new Date().toISOString(),file:o.payment.receipt});fs.mkdirSync(path.join(UP,'receipts'),{recursive:true});fs.renameSync(path.join(UP,o.payment.receipt),path.join(UP,'receipts',o.payment.receipt));store.fileWritten('receipts/'+o.payment.receipt,fs.readFileSync(path.join(UP,'receipts',o.payment.receipt)));store.fileRemoved(o.payment.receipt);notify('💸 إيصال جديد '+o.reference);},
 payReview(b,u){const o=db.orders.find(o=>o.id===b.id&&o.status==='Pending'&&o.payment?.status==='review')||fail('الطلب مش في انتظار المراجعة');const reason=clean(b.reason,200);if(typeof b.approve!=='boolean'||(!b.approve&&!reason))fail('اكتب سبب الرفض');const status=b.approve?'approved':'rejected';Object.assign(o.payment,{status,reason:b.approve?'':reason});o.payment.history.push({status,reason:o.payment.reason,at:new Date().toISOString(),by:u.email});const c=db.users.find(x=>x.id===o.userId);if(b.approve&&c&&!o.usedOffer)c.offer={orderId:o.id};},
 gallery(b){const p=prod(b.id),g=p.gallery||=[],i=Number(b.index);const all=()=>[...new Set([p.tex?.[0]||p.image,p.tex?.[1],p.side,...g].filter(Boolean))];
  if(b.action==='add'){if(g.length>=8)fail('الحد الأقصى 8 صور إضافية');g.push(image(b.image));return;}
  if(b.action==='main'){p.image=all()[i]||fail('صورة غير موجودة');return;}
  if(!Number.isInteger(i)||!g[i])fail('صورة غير موجودة');
  if(b.action==='remove'){const[x]=g.splice(i,1);if(p.image===x)p.image=p.tex?.[0]||all()[0];}else if(b.action==='up'&&i>0)[g[i-1],g[i]]=[g[i],g[i-1]];else fail('إجراء غير صالح');},
 customers(){return{customers:db.users.filter(x=>x.role!=='admin').map(x=>{const o=db.orders.filter(o=>o.userId===x.id);return{id:x.id,name:x.name,email:x.email,blocked:!!x.blocked,orders:o.length,phone:o[0]?.phone||'',paid:o.filter(o=>o.status!=='Cancelled'&&(o.payment?o.payment.status==='approved':o.status==='Delivered')).reduce((s,o)=>s+o.totalAmount,0)};})};},
 blockUser(b){const x=db.users.find(x=>x.id===b.id&&x.role!=='admin')||fail('العميل غير موجود',404);if(typeof b.blocked!=='boolean')fail('طلب غير صالح');x.blocked=b.blocked;if(b.blocked)for(const[t,v]of Object.entries(db.sessions))if(v?.id===x.id)delete db.sessions[t];},
 categories(b){const list=[...cats()],n=clean(b.name,30);if(b.action==='add'){if(!n||list.includes(n)||list.length>=20)fail('اسم تصنيف غير صالح أو مكرر');list.push(n);}else if(b.action==='remove'){if(!list.includes(n)||list.length<2)fail('مينفعش تمسح التصنيف ده');if(db.products.some(p=>!p.deleted&&p.category===n))fail('انقل منتجات التصنيف الأول');list.splice(list.indexOf(n),1);}else fail('إجراء غير صالح');db.settings={...db.settings,categories:list};},
 staff(b){const list=()=>({staff:db.users.filter(x=>x.role==='admin'&&x.perms).map(x=>({id:x.id,name:x.name,email:x.email,perms:x.perms}))});
  if(b.action==='add'){const email=clean(b.email).toLowerCase(),name=clean(b.name,60),perms=['orders','products'].filter(p=>Array.isArray(b.perms)&&b.perms.includes(p));if(!name||!email.includes('@')||String(b.pass).length<12||!perms.length)fail('اكتب الاسم والبريد وكلمة سر 12 حرف واختار صلاحية');if(db.users.some(x=>x.email===email))fail('البريد مسجل بالفعل');db.users.push({id:Date.now(),name,email,pass:hash(String(b.pass)),role:'admin',perms,wishlist:[]});}
  else if(b.action==='remove'){const i=db.users.findIndex(x=>x.id===b.id&&x.perms);if(i<0)fail('المسؤول غير موجود',404);db.users.splice(i,1);for(const[t,v]of Object.entries(db.sessions))if(v?.id===b.id)delete db.sessions[t];}
  return list();},
 addProduct(b){const price=Number(b.price),name=clean(b.name,100);if(!name||!validPrice(price))fail('الاسم والسعر مطلوبين، والسعر يجب أن يكون رقمًا صحيحًا حتى 10 ملايين جنيه');const F=image(b.front),B=b.back?image(b.back):F;db.products.unshift(sum({id:Date.now(),name,category:cats().includes(b.category)?b.category:fail('اختار القسم'),price,sizes:Object.fromEntries(SIZES.map(s=>[s,num(b.sizes?.[s])])),sizeChart:validateSizeChart(b.sizeChart||{}),rating:0,active:true,featured:true,...(b.side&&{side:image(b.side)}),colors:cleanColors(b.colors),description:clean(b.description,500),image:F,tex:[F,B]}));},
 editProduct(b){const p=prod(b.id);if(b.price!==undefined){if(!validPrice(Number(b.price)))fail('السعر يجب أن يكون رقمًا صحيحًا حتى 10 ملايين جنيه');p.price=Number(b.price);delete p.oldPrice;}if(b.offer!==undefined){const o=Number(b.offer),base=p.oldPrice||p.price;if(o===0){p.price=base;delete p.oldPrice;}else{if(!validPrice(o)||o>=base)fail('سعر العرض لازم يكون أقل من السعر الأصلي');p.oldPrice=base;p.price=o;}}if(b.sizes)SIZES.forEach(s=>p.sizes[s]=num(b.sizes[s]));if(b.sizeChart!==undefined)p.sizeChart=validateSizeChart(b.sizeChart);if(typeof b.active==='boolean')p.active=b.active;if(typeof b.featured==='boolean')p.featured=b.featured;if(b.colors!==undefined)p.colors=cleanColors(b.colors);if(clean(b.name))p.name=clean(b.name,100);if(b.description!==undefined)p.description=clean(b.description,500);if(cats().includes(b.category))p.category=b.category;
  if(b.sizes&&p.colorStock&&b.colorStock===undefined)fail('عدّل المخزون لكل لون');if(p.colorStock||b.colorStock){const src=b.colorStock||p.colorStock;if(!p.colors?.length){delete p.colorStock;}else{p.colorStock=Object.fromEntries(p.colors.map(c=>[c,Object.fromEntries(SIZES.map(s=>[s,num(src[c]?.[s])]))]));SIZES.forEach(s=>p.sizes[s]=p.colors.reduce((a,c)=>a+p.colorStock[c][s],0));}}
  if(b.side)p.side=image(b.side);if(b.front||b.back){const F=b.front?image(b.front):p.tex?.[0]||p.image,B=b.back?image(b.back):b.front?F:p.tex?.[1]||F;p.image=F;p.tex=[F,B];}if(b.remove){p.deleted=true;p.active=false;}sum(p);},
 discount(b){const code=clean(b.code,20).toUpperCase(),percent=Number(b.percent),minOrder=b.minOrder===undefined?0:Number(b.minOrder);if(b.percent===null||b.percent===''||b.minOrder===null||b.minOrder===''||!code||!Number.isSafeInteger(percent)||percent<0||percent>90||!Number.isSafeInteger(minOrder)||minOrder<0||minOrder>MAX_ORDER_TOTAL)fail('كود أو نسبة أو حد أدنى غير صالح');db.discounts=db.discounts.filter(d=>d.code!==code);if(percent)db.discounts.push({code,percent,minOrder,active:true,custom:true});},
 drop(b){const h=Number(b.hours);if(!Number.isFinite(h)||h<0||h>720)fail('اكتب عدد ساعات من 0 إلى 720');db.settings={...db.settings,dropEnd:h?Date.now()+Math.round(h*3600000):0};},
 settings(b){db.settings={...db.settings,phone:clean(b.phone,20),policy:clean(b.policy,1000)};},
 async backupCreate(){return {backup:await store.createFullBackup(),backups:await store.listBackups()};},
 async backupList(){return {backups:await store.listBackups()};},
 async backupRestore(b){try{const activeSessions={...(db.sessions||{})},restored=await store.restoreBackup(b.name);restored.sessions={...(restored.sessions||{}),...activeSessions};db=restored;return {restored:true,products:db.products.length,orders:db.orders.length};}catch(e){fail(e.message,400);}},
 status(b){const o=db.orders.find(o=>o.id===b.id)||fail('الطلب غير موجود',404);const transitions={Pending:['Processing','Cancelled'],Processing:['Shipped','Cancelled'],Shipped:['Delivered'],Delivered:[],Cancelled:[]};if(!Object.hasOwn(transitions,b.status)||!transitions[o.status]?.includes(b.status))fail('انتقال حالة الطلب غير مسموح');if(o.payment&&o.payment.status!=='approved'&&b.status!=='Cancelled')fail('لازم تقبل التحويل الأول');if(b.status==='Cancelled')db.users.forEach(x=>{if(x.offer?.usedBy===o.id)delete x.offer.usedBy;});if(b.status==='Cancelled')o.items.forEach(i=>{const p=prod(i.productId);p.sizes[i.size]+=i.quantity;const row=p.colorStock?.[i.color];if(row)row[i.size]+=i.quantity;sum(p);});o.status=b.status;}
};
const ADMIN=['drop','telegram','discount','settings','shipping','resetCode','addProduct','editProduct','status','backupCreate','backupList','backupRestore','instapay','payReview','gallery','customers','blockUser','categories','staff'],USER=['cancel','wishlist','review','order','receipt'];
const TYPES={'.html':'text/html; charset=utf-8','.webp':'image/webp','.png':'image/png'};
const zlib=require('zlib');let home;
function homePage(){const f=path.join(__dirname,'public','index.html'),m=fs.statSync(f).mtimeMs;if(home?.m!==m){const raw=fs.readFileSync(f);home={m,raw,gz:zlib.gzipSync(raw)};}return home;}
const errorPage=c=>`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${c} | MVP</title><body style="font-family:sans-serif;text-align:center;padding:60px 16px"><h1>${c===404?'الصفحة دي مش موجودة':'حصلت مشكلة عندنا، جرّب تاني'}</h1><a href="/">ارجع للمتجر</a></body></html>`;
const cats=()=>db.settings.categories?.length?db.settings.categories:CATEGORIES;
// المساعد = أدمن له perms. صاحب المتجر من غير perms
const PERMS={status:'orders',payReview:'orders',addProduct:'products',editProduct:'products',gallery:'products',categories:'products',discount:'products'};
const can=(u,p)=>u?.role==='admin'&&(!u.perms||u.perms.includes(p));
const server=http.createServer(async(req,res)=>{
 // Baseline browser security headers; CSP is intentionally deferred because the current
 // storefront still contains inline scripts/styles and needs a nonce/hash migration first.
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https://images.unsplash.com; connect-src 'self' data: blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
 if(process.env.NODE_ENV==='production')res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
 res.setHeader('Cross-Origin-Opener-Policy','same-origin');
 res.setHeader('Cross-Origin-Resource-Policy','same-origin');
 try{
 const url=req.url.split('?')[0],token=/sid=(\w+)/.exec(req.headers.cookie||'')?.[1],u=db.users.find(x=>x.id===sessions.get(token));
 if(url==='/healthz'){if(req.method!=='GET')fail('طريقة الطلب غير مسموحة',405);if(!(await store.health(/[?&]deep=1\b/.test(req.url)))){res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({status:'unready'}));}res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({status:'ok'}));}
 const share=/^\/p\/(\d+)$/.exec(url);if(share){const p=db.products.find(p=>p.id===+share[1]&&p.active)||fail('غير موجود',404),host=String(req.headers.host||'').replace(/[^a-zA-Z0-9.:[\]-]/g,''),img=p.image.startsWith('uploads/')&&host?`<meta property="og:image" content="https://${host}/${escapeHtml(p.image)}">`:'';res.writeHead(200,{'Content-Type':TYPES['.html']});return res.end(`<!doctype html><meta charset="utf-8"><title>${escapeHtml(p.name)} | MVP</title><meta property="og:title" content="${escapeHtml(p.name)} | ${escapeHtml(p.price)} ج.م"><meta property="og:description" content="${escapeHtml(p.description)}">${img}<script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org','@type':'Product',name:p.name,description:p.description,...(p.image.startsWith('uploads/')&&host&&{image:'https://'+host+'/'+p.image}),offers:{'@type':'Offer',price:p.price,priceCurrency:'EGP',availability:'https://schema.org/'+(p.stock>0?'InStock':'OutOfStock')}}).replace(/</g,'\\u003c')}</script><script>location.replace('/#p${Number(p.id)}')</script>`);}
 if(url.startsWith('/api/')){const n=url.slice(5),head={'Content-Type':'application/json','Cache-Control':'no-store'};let raw='';
  if(n==='data'){if(req.method!=='GET')fail('طريقة الطلب غير مسموحة',405);}
  else {if(req.method!=='POST')fail('طلب غير صالح',400);if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))fail('نوع محتوى غير صالح',415);}
  if(n!=='data'){const chunks=[];let total=0;for await(const c of req){total+=c.length;if(total>6*1024*1024)fail('حجم الطلب أكبر من الحد المسموح',413);chunks.push(c);}raw=Buffer.concat(chunks).toString('utf8');}
  let payload={};if(raw){try{payload=JSON.parse(raw);}catch{fail('بيانات JSON غير صالحة',400);}if(!payload||typeof payload!=='object'||Array.isArray(payload))fail('صيغة البيانات غير صالحة',400);}
  let out;if(n==='logout')sessions.delete(token);else{if(!Object.hasOwn(api,n))fail('غير موجود',404);if(ADMIN.includes(n)&&!can(u,PERMS[n]))fail('غير مسموح',403);if(USER.includes(n)&&!u)fail('سجل الدخول الأول',401);
   out=await api[n](payload,u,process.env.TRUST_PROXY?String(req.headers['x-forwarded-for']||'').split(',').pop().trim():req.socket.remoteAddress);if(n!=='data'){save();await store.flush();}}
  if(out?.session){const t=crypto.randomBytes(24).toString('hex');sessions.set(t,out.session);head['Set-Cookie']=`sid=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${process.env.NODE_ENV==='production'?'; Secure':''}`;out={};}
  res.writeHead(200,head);return res.end(JSON.stringify(out||{}));}
 const rc=/^\/receipt\/(\d+)$/.exec(url);if(rc){const o=db.orders.find(o=>o.id===+rc[1]);if(!o?.payment?.receipt||!u||(!can(u,'orders')&&u.id!==o.userId))fail('غير مسموح',403);if(!(await store.ensureFile('receipts/'+o.payment.receipt)))fail('غير موجود',404);res.writeHead(200,{'Content-Type':TYPES[path.extname(o.payment.receipt)],'Cache-Control':'no-store'});return fs.createReadStream(path.join(UP,'receipts',o.payment.receipt)).pipe(res);}
 const base='https://'+String(req.headers.host||'').replace(/[^a-zA-Z0-9.:-]/g,'');
 if(url==='/robots.txt'){res.writeHead(200,{'Content-Type':'text/plain'});return res.end('User-agent: *\nDisallow: /api/\nDisallow: /receipt/\nSitemap: '+base+'/sitemap.xml\n');}
 if(url==='/sitemap.xml'){res.writeHead(200,{'Content-Type':'application/xml'});return res.end('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+['/',...db.products.filter(p=>p.active&&!p.deleted).map(p=>'/p/'+p.id)].map(x=>'<url><loc>'+base+x+'</loc></url>').join('')+'</urlset>');}
 if(url==='/'){const h=homePage(),gz=/\bgzip\b/.test(req.headers['accept-encoding']||'');res.writeHead(200,{'Content-Type':TYPES['.html'],'Cache-Control':'no-cache',Vary:'Accept-Encoding',...(gz&&{'Content-Encoding':'gzip'})});return res.end(gz?h.gz:h.raw);}
 const m=/^\/uploads\/([\w-]+\.(webp|png))$/.exec(url),file=m?path.join(UP,m[1]):url==='/'?path.join(__dirname,'public','index.html'):null;
 if(!file||(m?!(await store.ensureFile(m[1])):!fs.existsSync(file)))fail('غير موجود',404);res.writeHead(200,{'Content-Type':TYPES[path.extname(file)],'Cache-Control':'public, max-age=31536000, immutable'});fs.createReadStream(file).pipe(res);
}catch(e){if(!e.c)console.error(e);if(req.method==='GET'&&!req.url.startsWith('/api/')&&/text\/html/.test(req.headers.accept||'')){const c=e.c===404?404:e.c||500;res.writeHead(c,{'Content-Type':TYPES['.html']});return res.end(errorPage(c===404?404:500));}res.writeHead(e.c||500,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify({error:e.c?e.message:'حصل خطأ'}));}});
server.headersTimeout=15000;
server.requestTimeout=30000;
server.keepAliveTimeout=5000;
if(require.main===module){
 server.listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>console.log('http://localhost:'+(Number(process.env.PORT)||3000)+' (0.0.0.0)'));
}
function shutdown(){store.flush().catch(()=>{}).finally(()=>server.close(()=>process.exit(0)));setTimeout(()=>process.exit(1),10000).unref();}
process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
module.exports=server;
