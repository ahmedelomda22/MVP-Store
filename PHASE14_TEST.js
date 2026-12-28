'use strict';
const fs = require('fs');
const assert = require('assert');
const html = fs.readFileSync(require('path').join(__dirname, 'public', 'index.html'), 'utf8');
const checks = [
  ['Arabic RTL document metadata', /<html lang="ar" dir="rtl">/.test(html)],
  ['Mobile viewport includes safe-area support', /name="viewport"[^>]*viewport-fit=cover/.test(html)],
  ['Skip link provides keyboard access to main content', /class="skip-link" href="#view-shop"/.test(html) && /id="view-shop"/.test(html)],
  ['Brand navigation is keyboard-operable button', /<button[^>]*class="brand"[^>]*aria-label=/.test(html)],
  ['Primary navigation has accessible name', /<nav class="nav-links" aria-label="التنقل الرئيسي">/.test(html)],
  ['Product search has accessible label', /id="searchInput" aria-label="ابحث عن منتج"/.test(html)],
  ['Product sorting has accessible label', /id="sortSelect" aria-label="ترتيب المنتجات"/.test(html)],
  ['Visible keyboard focus styles exist', /button:focus-visible[\s\S]*outline: 3px solid/.test(html)],
  ['Responsive tablet and mobile breakpoints exist', /@media\s*\(max-width:\s*760px\)/.test(html) && /@media\s*\(max-width:\s*420px\)/.test(html)],
  ['Narrow 320px layout fallback exists', /@media\s*\(max-width:\s*350px\)/.test(html)],
  ['Product cards use shrink-safe responsive columns', /grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(min\(260px,\s*100%\),\s*1fr\)\)/.test(html)],
  ['Reduced-motion preference remains supported', /prefers-reduced-motion:\s*reduce/.test(html)],
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${name}: ${ok ? 'PASS' : 'FAIL'}`); if (!ok) failed++; }
assert.strictEqual(failed, 0, `${failed} Phase 14 UI checks failed`);
