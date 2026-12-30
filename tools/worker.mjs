// After the build: a service worker that keeps the app itself for offline, and
// never the shops, so one long gone can't come back as open.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter(f => f.isFile())
  .map(f => `${f.parentPath}/${f.name}`.replace(/^dist\//, ''))
  .filter(f => !f.startsWith('data/') && f !== 'sw.js')
  .sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(`dist/${f}`));
const name = `bite-${hash.digest('hex').slice(0, 12)}`;
writeFileSync('dist/sw.js', `const NAME=${JSON.stringify(name)},FILES=${JSON.stringify(['./', ...files.filter(f => f !== 'index.html').map(f => `./${f}`)])};
addEventListener('install',e=>e.waitUntil(caches.open(NAME).then(c=>c.addAll(FILES)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('bite-')&&k!==NAME).map(k=>caches.delete(k)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const u=new URL(e.request.url),root=new URL('./',location).pathname;
if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith(root+'data/'))return;
if(e.request.mode==='navigate')return e.respondWith(fetch(e.request).then(r=>r.ok?r:Promise.reject()).catch(()=>caches.match(new URL('./',location).href,{ignoreVary:true})));
e.respondWith(caches.match(e.request,{ignoreVary:true}).then(r=>r||fetch(e.request)))});
`);
console.log(name, files.length, 'files');
