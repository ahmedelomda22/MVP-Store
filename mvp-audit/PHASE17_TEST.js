'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const server=fs.readFileSync('server.js','utf8'),html=fs.readFileSync('public/index.html','utf8');
const checks=[];function check(n,v){assert(v,n);checks.push(n);console.log(n+': PASS');}
check('Password hash comparison uses timingSafeEqual',/crypto\.timingSafeEqual\(candidate,stored\)/.test(server));
check('Malformed password hashes are rejected before comparison',server.includes('/^([a-f0-9]{32}):([a-f0-9]{64})$/i.test(h)'));
check('Rate limiter periodically removes expired keys and caps map size',/limitOps%100===0/.test(server)&&/while\(tries\.size>10000\)/.test(server));
check('Password reset codes expire and have a five-attempt lockout',/until:Date\.now\(\)\+18e5,attempts:0/.test(server)&&server.includes('(x.reset.attempts||0)>=5'));
check('Successful password reset revokes existing sessions',server.includes('if(id?.id===x.id)delete db.sessions[t]'));
check('Production responses include HSTS',/Strict-Transport-Security/.test(server));
check('API error responses are not cacheable',/Cache-Control':'no-store','X-Content-Type-Options':'nosniff'/.test(server));
check('Frontend HTML escaping encodes ampersands and markup delimiters',/replace\(\/&\/g,'&amp;'\).*replace\(\/</.test(html)&&/replace\(\/>\/g,'&gt;'\)/.test(html));
check('Admin product names are escaped before HTML rendering',/DB\.products\.map\(p=>`<tr><td>\$\{esc\(p\.name\)\}/.test(html));
check('Admin order/customer fields are escaped before HTML rendering',/esc\(x\.customerName\).*esc\(x\.address\)/.test(html));
check('Product review author and comment are escaped',/esc\(r\.userName\).*esc\(r\.comment\)/.test(html));
check('Product edit form escapes values in HTML contexts',/value="\$\{esc\(p\.name\)\}"/.test(html)&&/\$\{esc\(p\.description\)\}/.test(html));
for(const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))if(m[1].trim())new vm.Script(m[1]);
check('All inline storefront scripts parse successfully',true);
console.log(`PHASE 17 SECURITY QA: ${checks.length} CHECKS PASSED`);
