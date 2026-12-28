'use strict';
// اختبار رحلة الشراء في متصفح حقيقي: تسجيل > سلة > دفع > إيصال > قبول الأدمن > رفع صور منتج
const req=n=>{try{return require(n);}catch(_){return require('/opt/npm-tools/node_modules/'+n);}};
const {chromium}=req('playwright'),sharp=req('sharp');
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'e2e-')),shots=process.env.SHOTS||'/home/claude/shots';fs.mkdirSync(shots,{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const getPort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
const results=[];const ok=(n,pass,extra='')=>{results.push({n,pass,extra});console.log((pass?'PASS ':'FAIL ')+n+(extra?' — '+extra:''));};
(async()=>{
 const port=await getPort();let out='';
 const srv=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,DATA_DIR:dir,PORT:String(port),ADMIN_EMAIL:'admin@mvp.local',ADMIN_PASSWORD:'e2e-admin-password',INSTAPAY_HANDLE:'shop@instapay',GEMINI_API_KEY:''},stdio:['ignore','pipe','pipe']});
 srv.stdout.on('data',d=>out+=d);srv.stderr.on('data',d=>out+=d);
 for(let i=0;i<100&&!out.includes('http://localhost:');i++)await wait(50);
 const base='http://127.0.0.1:'+port;
 const png=path.join(dir,'receipt.png'),garment=path.join(dir,'garment.png');
 await sharp({create:{width:600,height:800,channels:3,background:'#ffffff'}}).png().toFile(png);
 await sharp({create:{width:600,height:800,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).composite([{input:{create:{width:360,height:520,channels:4,background:'#7a3b2e'}},left:120,top:140}]).png().toFile(garment);
 const browser=await chromium.launch({args:['--no-sandbox']});
 const issues=[];
 const mk=async(vp)=>{const ctx=await browser.newContext({viewport:vp,locale:'ar-EG',acceptDownloads:true});
  await ctx.route(u=>!u.href.startsWith(base)&&!u.href.startsWith('data:')&&!u.href.startsWith('blob:'),r=>r.abort());
  const pg=await ctx.newPage();
  pg.on('pageerror',e=>issues.push('pageerror: '+e.message));
  pg.on('console',m=>{if(m.type()==='error'&&!/ERR_FAILED|net::ERR/.test(m.text()))issues.push('console: '+m.text());});
  pg.on('dialog',d=>d.accept());
  return pg;};
 try{
  // ---------- العميل على موبايل ----------
  const pg=await mk({width:390,height:844});
  await pg.goto(base);await pg.waitForLoadState('load');await wait(800);
  await pg.screenshot({path:shots+'/01-home.png'});
  ok('الرئيسية بتفتح',await pg.title().then(t=>!!t));
  // أغلق عرض الخصم لو ظهر
  const closeOffer=async()=>{if(await pg.locator('#offerDlg[open]').count()){await pg.locator('#offerDlg .btn').click();await wait(200);}};
  // تسجيل عميل
  await pg.getByRole('button',{name:'تسجيل الدخول'}).first().click();
  await pg.locator('#authSwitchBtn').click();
  await pg.fill('#authName','عميل تجربة');await pg.fill('#authEmail','buyer@example.test');await pg.fill('#authPassword','buyer-pass-123');
  await pg.locator('#authSubmitBtn').click();await wait(900);
  ok('تسجيل عميل جديد',await pg.locator('#navOrdersBtn:not(.hidden)').count()>0);
  await closeOffer();
  // منتج
  const pid=await pg.evaluate(()=>DB.products.find(p=>p.active&&p.stock>0).id);
  await pg.evaluate(id=>openProductDetails(id),pid);await wait(900);
  await pg.screenshot({path:shots+'/02-product.png',fullPage:true});
  ok('صفحة المنتج بتفتح',await pg.locator('#view-product button:has-text("أضف للسلة")').count()>0);
  await pg.locator('#view-product button:has-text("أضف للسلة")').click();await wait(300);
  const cnt=await pg.locator('#cartCount').innerText();ok('العداد زاد بعد الإضافة',cnt.trim()==='1','العداد='+cnt);
  // سلة
  await pg.locator('.cart-badge-btn').click();await wait(400);
  await pg.screenshot({path:shots+'/03-cart.png'});
  ok('السلة فيها المنتج',await pg.locator('#cartItems').innerText().then(t=>t.trim().length>0));
  // كود خصم
  await pg.fill('#discountInput','SAVE10');await pg.getByRole('button',{name:'تطبيق'}).click();await wait(400);
  const totalsA=await pg.locator('#cartTotals').innerText();
  ok('إجماليات السلة بتظهر',/ج\.م|EGP/.test(totalsA),totalsA.replace(/\s+/g,' ').slice(0,90));
  await pg.getByRole('button',{name:'إتمام الطلب'}).click();await wait(500);
  await pg.selectOption('#checkoutGovernorate','القاهرة');await pg.fill('#checkoutAddress','١٢ شارع التحرير، الدقي');await pg.fill('#phone','01012345678');
  await wait(300);await pg.screenshot({path:shots+'/04-checkout.png'});
  const sum=await pg.locator('#checkoutSummary').innerText();
  ok('ملخص الدفع فيه شحن وإجمالي',/شحن|الشحن/.test(sum)&&/\d/.test(sum),sum.replace(/\s+/g,' ').slice(0,120));
  await pg.getByRole('button',{name:'تأكيد الطلب الآن'}).click();await wait(1200);
  await pg.screenshot({path:shots+'/05-after-order.png'});
  const dlgOpen=await pg.locator('#payDlg[open]').count();
  ok('بعد التأكيد بتفتح نافذة الدفع',dlgOpen===1);
  const payTxt=dlgOpen?await pg.locator('#payDlg').innerText():'';
  ok('رقم إنستاباي ظاهر للعميل',/shop@instapay/.test(payTxt));
  ok('زر رفع الإيصال ظاهر',await pg.locator('#payDlg input[type=file]').count()===1);
  // رفع إيصال
  await pg.locator('#payDlg input[type=file]').setInputFiles(png);await wait(1500);
  await pg.screenshot({path:shots+'/06-receipt-sent.png'});
  const afterRec=await pg.locator('#payDlg').innerText().catch(()=>'');
  ok('الحالة بعد الرفع: في انتظار المراجعة',/مراجعة/.test(afterRec),afterRec.replace(/\s+/g,' ').slice(0,100));
  // ---------- الأدمن على ديسكتوب ----------
  const ad=await mk({width:1280,height:800});
  await ad.goto(base);await wait(600);
  if(await ad.locator('#offerDlg[open]').count())await ad.locator('#offerDlg .btn').click();
  await ad.getByRole('button',{name:'تسجيل الدخول'}).first().click();
  await ad.fill('#authEmail','Admin@MVP.local');await ad.fill('#authPassword','e2e-admin-password');await ad.locator('#authSubmitBtn').click();await wait(900);
  ok('دخول الأدمن (حتى بحروف كبيرة)',await ad.locator('#navAdminBtn:not(.hidden)').count()>0);
  await ad.locator('#navAdminBtn').click();await wait(600);
  await ad.screenshot({path:shots+'/07-admin.png',fullPage:true});
  await ad.locator('#dock button:has-text("مراجعة التحويلات")').click();await wait(700);
  await ad.screenshot({path:shots+'/08-admin-pay.png'});
  const accept=ad.locator('#payDlg button:has-text("قبول")');
  ok('الأدمن شايف زر قبول التحويل',await accept.count()===1);
  if(await accept.count()){await accept.click();await wait(1200);}
  const adTxt=await ad.locator('#payDlg').innerText().catch(()=>'');
  ok('تم قبول الدفع عند الأدمن',/تم قبول الدفع/.test(adTxt));
  // العميل يرى القبول
  await pg.evaluate(()=>{payDlg.close();offerDlg.close();return refresh();});await pg.evaluate(()=>offerDlg.close());await pg.locator('#dock button:has-text("طلباتي والدفع")').click();await wait(700);
  const cust=await pg.locator('#payDlg').innerText();
  ok('العميل شايف قبول الدفع',/تم قبول الدفع/.test(cust));
  await pg.evaluate(()=>payDlg.close());
  // ---------- رفع منتج جديد بصور ----------
  await ad.evaluate(()=>payDlg.close());
  await ad.locator('#view-admin button:has-text("إضافة")').first().click().catch(async()=>{await ad.evaluate(()=>openAddProductModal());});
  await wait(400);
  await ad.fill('#pName','هودي تجربة');await ad.fill('#pPrice','850');
  for(const s of ['S','M','L','XL'])await ad.fill('#size'+s,'3');
  await ad.setInputFiles('#pFront',garment);
  await ad.screenshot({path:shots+'/09-add-product.png'});
  await ad.locator('#addProductModal button[type=submit], #addProductModal form button:has-text("حفظ"), #addProductModal form .btn-primary').first().click();await wait(1800);
  const added=await ad.evaluate(()=>DB.products.some(p=>p.name==='هودي تجربة'));
  ok('المنتج الجديد اتحفظ برفع صورة',added);
  await ad.evaluate(()=>showView('shop'));await wait(500);
  await ad.screenshot({path:shots+'/10-shop-after-add.png',fullPage:true});
  const imgBroken=await ad.evaluate(()=>[...document.images].filter(i=>i.complete&&i.naturalWidth===0&&i.src.startsWith(location.origin)).map(i=>i.src.slice(0,80)));
  ok('مفيش صور محلية مكسورة',imgBroken.length===0,imgBroken.join(' | '));
 }catch(e){console.log(e.message.slice(0,900));ok('السكريبت اكتمل بدون استثناء',false);}
 const bad=issues.filter(x=>!/Failed to load resource/.test(x));
 ok('مفيش أخطاء جافاسكربت في الكونسول',bad.length===0,bad.slice(0,5).join(' || '));
 await browser.close();srv.kill();
 const f=results.filter(r=>!r.pass).length;console.log('\n'+(results.length-f)+'/'+results.length+' passed');process.exit(f?1:0);
})();
