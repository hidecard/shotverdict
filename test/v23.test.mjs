import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'fs'; import * as os from 'os'; import * as path from 'path';
import { test } from 'node:test'; import { fileURLToPath } from 'url'; import { promisify } from 'node:util';
import { sveltekitAdapter, nuxtAdapter, astroAdapter, detectFramework, parseFrameworkName, routesForChangedFile } from '../dist/index.js';
const execFileAsync = promisify(execFile);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');
function tmp(p){return fs.mkdtempSync(path.join(os.tmpdir(),p));}
function write(dir,rel,c='x'){const f=path.join(dir,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,c);}
async function runCli(args,cwd){try{const{stdout,stderr}=await execFileAsync(process.execPath,[cli,...args],{cwd,timeout:300000});return{code:0,stdout,stderr};}catch(e){return{code:e.code??2,stdout:e.stdout||'',stderr:e.stderr||''};}}
function pkg(dir,deps,scripts={dev:'vite dev'}){write(dir,'package.json',JSON.stringify({name:'app',scripts,devDependencies:deps}));}
function svelteFixture(){const dir=tmp('sv-sk-');pkg(dir,{'@sveltejs/kit':'^2.0.0',svelte:'^5.0.0'});
 write(dir,'svelte.config.js','export default {};');
 write(dir,'src/routes/+page.svelte');write(dir,'src/routes/+layout.svelte');
 write(dir,'src/routes/pricing/+page.svelte');
 write(dir,'src/routes/(marketing)/about/+page.svelte');
 write(dir,'src/routes/blog/[slug]/+page.svelte');
 write(dir,'src/routes/docs/[[lang]]/+page.svelte');
 write(dir,'src/routes/logout/+page.svelte');
 write(dir,'src/routes/api/items/+server.ts');
 return dir;}
function nuxtFixture(){const dir=tmp('sv-nuxt-');pkg(dir,{nuxt:'^3.0.0'},{dev:'nuxt dev'});
 write(dir,'nuxt.config.ts','export default defineNuxtConfig({});');
 write(dir,'pages/index.vue');write(dir,'pages/pricing.vue');
 write(dir,'pages/blog/[slug].vue');write(dir,'pages/docs/[[lang]].vue');
 write(dir,'pages/logout.vue');write(dir,'server/api/items.ts');
 return dir;}
function astroFixture(){const dir=tmp('sv-astro-');pkg(dir,{astro:'^5.0.0'},{dev:'astro dev'});
 write(dir,'astro.config.mjs','export default {};');
 write(dir,'src/pages/index.astro');write(dir,'src/pages/pricing.astro');
 write(dir,'src/pages/blog/[slug].astro');write(dir,'src/pages/docs/[[lang]].md');
 write(dir,'src/pages/_draft.astro');write(dir,'src/pages/api/items.ts');
 write(dir,'src/pages/logout.astro');
 return dir;}

test('sveltekit adapter detect/plan/discovery',()=>{
 const dir=svelteFixture();
 assert.equal(sveltekitAdapter.detect(dir).framework,'sveltekit');
 assert.equal(detectFramework(dir).framework,'sveltekit');
 assert.equal(parseFrameworkName('svelte','--framework'),'sveltekit');
 assert.equal(parseFrameworkName('sveltekit','--framework'),'sveltekit');
 const plan=sveltekitAdapter.startPlan(dir);
 assert.deepEqual(plan.command,['npm','run','dev']); assert.equal(plan.url,'http://localhost:5173');
 assert.equal(plan.requiresConfirmation,true);
 const d=sveltekitAdapter.discoverRoutes(dir);
 assert.deepEqual(d.routes.filter(r=>r.safe).map(r=>r.path).sort(),['/','/about','/docs','/pricing']);
 assert.ok(d.routes.some(r=>r.path==='/blog/[slug]'&&!r.safe&&/dynamic/.test(r.reason)));
 assert.ok(d.routes.some(r=>r.path==='/logout'&&!r.safe));
 assert.ok(!d.routes.some(r=>r.path.includes('api')));
 assert.ok(sveltekitAdapter.doctor(dir).length>=5);
});
test('nuxt adapter detect/plan/discovery (pages + app/pages)',()=>{
 const dir=nuxtFixture();
 assert.equal(nuxtAdapter.detect(dir).framework,'nuxt');
 assert.equal(detectFramework(dir).framework,'nuxt');
 const plan=nuxtAdapter.startPlan(dir);
 assert.equal(plan.url,'http://localhost:3000'); assert.equal(plan.requiresConfirmation,true);
 const d=nuxtAdapter.discoverRoutes(dir);
 assert.deepEqual(d.routes.filter(r=>r.safe).map(r=>r.path).sort(),['/','/docs','/pricing']);
 assert.ok(d.routes.some(r=>r.path==='/blog/[slug]'&&!r.safe));
 assert.ok(!d.routes.some(r=>r.path.includes('api')));
 // Nuxt 4 app/pages
 const dir4=tmp('sv-nuxt4-');pkg(dir4,{nuxt:'^4.0.0'},{dev:'nuxt dev'});
 write(dir4,'app/pages/index.vue');write(dir4,'app/pages/about.vue');
 assert.deepEqual(nuxtAdapter.discoverRoutes(dir4).routes.filter(r=>r.safe).map(r=>r.path).sort(),['/','/about']);
 assert.ok(nuxtAdapter.doctor(dir).length>=5);
});
test('astro adapter detect/plan/discovery',()=>{
 const dir=astroFixture();
 assert.equal(astroAdapter.detect(dir).framework,'astro');
 assert.equal(detectFramework(dir).framework,'astro');
 const plan=astroAdapter.startPlan(dir);
 assert.equal(plan.url,'http://localhost:4321'); assert.equal(plan.requiresConfirmation,true);
 const d=astroAdapter.discoverRoutes(dir);
 assert.deepEqual(d.routes.filter(r=>r.safe).map(r=>r.path).sort(),['/','/docs','/pricing']);
 assert.ok(d.routes.some(r=>r.path==='/blog/[slug]'&&!r.safe));
 assert.ok(!d.routes.some(r=>r.path.includes('_draft')||r.path.includes('api')));
 assert.ok(astroAdapter.doctor(dir).length>=5);
});
test('changed-only sveltekit/nuxt/astro page mapping',()=>{
 assert.deepEqual(routesForChangedFile('src/routes/pricing/+page.svelte'),{kind:'routes',routes:['/pricing']});
 assert.deepEqual(routesForChangedFile('src/routes/(m)/about/+page.svelte').routes,['/about']);
 assert.equal(routesForChangedFile('src/routes/blog/[slug]/+page.svelte').kind,'all');
 assert.equal(routesForChangedFile('src/routes/+layout.svelte').kind,'all');
 assert.equal(routesForChangedFile('src/routes/api/x/+server.ts').kind,'none');
 assert.deepEqual(routesForChangedFile('pages/pricing.vue').routes,['/pricing']);
 assert.deepEqual(routesForChangedFile('app/pages/index.vue').routes,['/']);
 assert.deepEqual(routesForChangedFile('src/pages/pricing.astro').routes,['/pricing']);
 assert.deepEqual(routesForChangedFile('src/pages/guide.md').routes,['/guide']);
 assert.equal(routesForChangedFile('astro.config.mjs').kind,'all');
 assert.equal(routesForChangedFile('docs/guide.md').kind,'none');
});
test('CLI routes/init/doctor sveltekit+nuxt+astro',async()=>{
 for(const [fw,fixture,route] of [['sveltekit',svelteFixture,'/pricing'],['nuxt',nuxtFixture,'/pricing'],['astro',astroFixture,'/pricing']]){
   const dir=fixture();
   const routes=await runCli(['routes','--framework',fw,'--json'],dir);
   assert.equal(routes.code,0,routes.stderr);
   const parsed=JSON.parse(routes.stdout);
   assert.equal(parsed.framework,fw);
   assert.ok(parsed.routes.some(r=>r.path===route&&r.safe),fw);
   const init=await runCli(['init','--framework',fw],dir);
   assert.equal(init.code,0,init.stderr);
   const config=JSON.parse(fs.readFileSync(path.join(dir,'shotverdict.config.json'),'utf8'));
   assert.equal(config.framework,fw); assert.ok(config.routes.includes(route));
   const doctor=await runCli(['doctor','--framework',fw],dir);
   assert.match(doctor.stdout,new RegExp(fw,'i'));
 }
});
test('v2.3.0 surfaces: version, docs EN/MM, examples, schema',()=>{
 const pkgj=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
 assert.equal(pkgj.version,'3.8.0');
 const schema=JSON.parse(fs.readFileSync(path.join(root,'shotverdict.config.schema.json'),'utf8'));
 for(const fw of ['sveltekit','nuxt','astro']) assert.ok(schema.properties.framework.enum.includes(fw),fw);
 const docs=fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n');
 assert.match(docs,/New in v2\.3\.0/); assert.match(docs,/v2\.3\.0 အသစ်များ/);
 assert.match(docs,/SvelteKit \+ Nuxt \+ Astro \(v2\.3\.0\)/);
 assert.ok((docs.match(/sveltekit/g)||[]).length>=4);
 for(const f of ['README.md','CHANGELOG.md','skills/shotverdict/SKILL.md','examples/sveltekit/README.md','examples/nuxt/README.md','examples/astro/README.md','examples/README.md'])
   assert.ok(fs.readFileSync(path.join(root,f),'utf8').includes('2.3.0')||f==='examples/README.md',f);
 for(const fw of ['sveltekit','nuxt','astro']){
   const cfg=JSON.parse(fs.readFileSync(path.join(root,'examples',fw,'shotverdict.config.json'),'utf8'));
   assert.equal(cfg.framework,fw);
 }
});
