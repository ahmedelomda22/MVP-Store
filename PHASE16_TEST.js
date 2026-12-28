'use strict';
const fs = require('fs');
const vm = require('vm');
const html = fs.readFileSync('public/index.html', 'utf8');
const checks = [];
function check(name, condition) {
  if (!condition) throw new Error(`FAIL: ${name}`);
  checks.push(name);
  console.log(`${name}: PASS`);
}
const beforeScript = html.split(/<script\b/i)[0];
const buttons = [...beforeScript.matchAll(/<button\b([^>]*)>/gi)].map(m => m[1]);
check('All static buttons declare an explicit type', buttons.every(a => /\btype\s*=\s*["'](?:button|submit|reset)["']/i.test(a)));
check('Store cart close control has an accessible name', /aria-label="إغلاق سلة التسوق"/.test(beforeScript));
const imgs = [...beforeScript.matchAll(/<img\b([^>]*)>/gi), ...html.matchAll(/<img src=\"\$\{(?:p|i)\.image\}\"([^>]*)>/gi)].map(m => m[1]);
check('All static images include alt text', imgs.every(a => /\balt\s*=\s*["'][^"']*["']/i.test(a)));
check('Document declares Arabic RTL language', /<html\b[^>]*lang="ar"[^>]*dir="rtl"/i.test(html));
check('Mobile viewport and safe-area support exist', /name="viewport"[^>]*viewport-fit=cover/i.test(html) && /safe-area-inset-/i.test(html));
check('Narrow mobile and tablet breakpoints exist', /max-width\s*:\s*350px/i.test(html) && /max-width\s*:\s*760px/i.test(html));
check('Reduced-motion preference exists', /prefers-reduced-motion\s*:\s*reduce/i.test(html));
check('Skip navigation and visible focus styles exist', /skip-link/i.test(html) && /:focus-visible/i.test(html));
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
const source = scripts.join('\n');
new vm.Script(source, { filename: 'public/index.html:inline-script' });
check('Inline storefront JavaScript parses successfully', true);
check('Checkout uses an explicit submit button', /<form[^>]*onsubmit="submitOrder\(event\)"[\s\S]*?<button\s+type="submit"/i.test(html));
check('Admin and customer order views are present', /id="view-admin"/.test(html) && /id="view-orders"/.test(html));
console.log(`PHASE 16 UI SOURCE QA: ${checks.length} CHECKS PASSED`);
