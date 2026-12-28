// تشغيل كل الاختبارات على Windows وLinux وMac
const {execSync}=require('child_process');
execSync('npm run test:all',{stdio:'inherit',env:{...process.env,INSTAPAY_HANDLE:'test@instapay'}});
