import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'fs'; import * as os from 'os'; import * as path from 'path';
import { test } from 'node:test'; import { fileURLToPath } from 'url'; import { promisify } from 'node:util';
import { remixAdapter, solidstartAdapter, qwikAdapter, detectFramework, parseFrameworkName, routesForChangedFile } from '../dist/index.js';
const execFileAsync = promisify(execFile);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');
function tmp(p){return fs.mkdtempSync(path.join(os.tmpdir(),p));}
function write(dir,rel,c='x'){const f=path.join(dir,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,c);}
async function runCli(args,cwd){try{const{stdout,stderr}=await execFileAsync(process.execPath,[cli,...args],{cwd,timeout:300000});return{code:0,stdout,stderr};}catch(e){return{code:e.code??2,stdout:e.stdout||'',stderr:e.stderr||''};}}
function pkg(dir,deps,scripts={dev:'vite dev'}){write(dir,'package.json',JSON.stringify({name:'app',scripts,devDependencies:deps}));}
function remixFixture(){const dir=tmp('sv-remix-');pkg(dir,{'@remix-run/dev':'^2.0.0'});
 write(dir,'app/routes/_index.tsx');write(dir,'app/routes/pricing.tsx');
 write(dir,'app/routes/($lang).about.tsx');write(dir,'app/routes/_auth.login.tsx');
 write(dir,'app/routes/blog.$slug.tsx');write(dir,'app/routes/$.tsx');
 write(dir,'app/routes/logout.tsx');write(dir,'app/routes/api.items.ts');
 write(dir,'app/routes/docs/route.tsx');
 return dir;}
function solidFixture(){const dir=tmp('sv-solid-');pkg(dir,{'@solidjs/start':'^1.0.0'},{dev:'vinxi dev'});
 write(dir,'app.config.ts','export default {};');
 write(dir,'src/routes/index.tsx');write(dir,'src/routes/pricing.tsx');
 write(dir,'src/routes/blog/[slug].tsx');write(dir,'src/routes/docs/[[lang]].tsx');
 write(dir,'src/routes/[...404].tsx');write(dir,'src/routes/logout.tsx');
 write(dir,'src/routes/api/items.ts');
 return dir;}
function qwikFixture(){const dir=tmp('sv-qwik-');pkg(dir,{'@builder.io/qwik-city':'^1.0.0','@builder.io/qwik':'^1.0.0'});
 write(dir,'src/routes/index.tsx');write(dir,'src/routes/pricing/index.tsx');
 write(dir,'src/routes/blog/[slug]/index.tsx');write(dir,'src/routes/docs/[[lang]]/index.mdx');
 write(dir,'src/routes/logout/index.tsx');write(dir,'src/routes/layout.tsx');
 write(dir,'src/routes/plugin@auth.ts');
 return dir;}

test('remix adapter detect/plan/discovery',()=>{
 const dir=remixFixture();
 assert.equal(remixAdapter.detect(dir).framework,'remix');
 assert.equal(detectFramework(dir).framework,'remix');
 assert.equal(parseFrameworkName('react-router','--framework'),'remix');
 const plan=remixAdapter.startPlan(dir);
 assert.deepEqual(plan.command,['npm','run','dev']); assert.equal(plan.url,'http://localhost:5173');
 assert.equal(plan.requiresConfirmation,true);
 const d=remixAdapter.discoverRoutes(dir);
 assert.deepEqual(d.routes.filter(r=>r.safe).map(r=>r.path).sort(),['/','/about','/docs','/login','/pricing']);
 assert.ok(d.routes.some(r=>r.path==='/blog/[slug]'&&!r.safe&&/dynamic/.test(r.reason)));
 assert.ok(d.routes.some(r=>!r.safe&&/dynamic/.test(r.reason||'')));
 assert.ok(d.routes.some(r=>r.path==='/logout'&&!r.safe));
 assert.ok(!d.routes.some(r=>r.path.includes('api')));
 assert.ok(remixAdapter.doctor(dir).length>=5);
});
test('solidstart adapter detect/plan/discovery',()=>{
 const dir=solidFixture();
 assert.equal(solidstartAdapter.detect(dir).framework,'solidstart');
 assert.equal(detectFramework(dir).framework,'solidstart');
 assert.equal(parseFrameworkName('solid','--framework'),'solidstart');
 const plan=solidstartAdapter.startPlan(dir);
 assert.equal(plan.url,'http://localhost:3000'); assert.equal(plan.requiresConfirmation,true);
 const d=solidstartAdapter.discoverRoutes(dir);
 assert.deepEqual(d.routes.filter(r=>r.safe).map(r=>r.path).sort(),['/','/docs','/pricing']);
 assert.ok(d.routes.some(r=>r.path==='/blog/[slug]'&&!r.safe));
 assert.ok(d.routes.some(r=>r.path.includes('[...404]')&&!r.safe));
 assert.ok(!d.routes.some(r=>r.path.includes('api')));
 assert.ok(solidstartAdapter.doctor(dir).length>=5);
});
test('qwik adapter detect/plan/discovery',()=>{
 const dir=qwikFixture();
 assert.equal(qwikAdapter.detect(dir).framework,'qwik');
 assert.equal(detectFramework(dir).framework,'qwik');
 assert.equal(parseFrameworkName('qwik-city','--framework'),'qwik');
 const plan=qwikAdapter.startPlan(dir);
 assert.equal(plan.url,'http://localhost:5173'); assert.equal(plan.requiresConfirmation,true);
 const d=qwikAdapter.discoverRoutes(dir);
 assert.deepEqual(d.routes.filter(r=>r.safe).map(r=>r.path).sort(),['/','/docs','/pricing']);
 assert.ok(d.routes.some(r=>r.path==='/blog/[slug]'&&!r.safe));
 assert.ok(!d.routes.some(r=>r.path.includes('layout')||r.path.includes('plugin')));
 assert.ok(qwikAdapter.doctor(dir).length>=5);
});
test('changed-only remix/solidstart/qwik page mapping',()=>{
 assert.deepEqual(routesForChangedFile('app/routes/pricing.tsx'),{kind:'routes',routes:['/pricing']});
 assert.deepEqual(routesForChangedFile('app/routes/_index.tsx').routes,['/']);
 assert.deepEqual(routesForChangedFile('app/routes/($lang).about.tsx').routes,['/about']);
 assert.equal(routesForChangedFile('app/routes/blog.$slug.tsx').kind,'all');
 assert.equal(routesForChangedFile('app/routes/api.items.ts').kind,'none');
 assert.equal(routesForChangedFile('app/root.tsx').kind,'all');
 assert.deepEqual(routesForChangedFile('src/routes/pricing.tsx').routes,['/pricing']);
 assert.deepEqual(routesForChangedFile('src/routes/index.tsx').routes,['/']);
 assert.deepEqual(routesForChangedFile('src/routes/pricing/index.tsx').routes,['/pricing']);
 assert.equal(routesForChangedFile('src/routes/blog/[slug]/index.tsx').kind,'all');
 assert.equal(routesForChangedFile('src/routes/layout.tsx').kind,'all');
 assert.equal(routesForChangedFile('app.config.ts').kind,'all');
});
test('CLI routes/init/doctor remix+solidstart+qwik',async()=>{
 for(const [fw,fixture] of [['remix',remixFixture],['solidstart',solidFixture],['qwik',qwikFixture]]){
   const dir=fixture();
   const routes=await runCli(['routes','--framework',fw,'--json'],dir);
   assert.equal(routes.code,0,routes.stderr);
   const parsed=JSON.parse(routes.stdout);
   assert.equal(parsed.framework,fw);
   assert.ok(parsed.routes.some(r=>r.path==='/pricing'&&r.safe),fw);
   const init=await runCli(['init','--framework',fw],dir);
   assert.equal(init.code,0,init.stderr);
   const config=JSON.parse(fs.readFileSync(path.join(dir,'shotverdict.config.json'),'utf8'));
   assert.equal(config.framework,fw); assert.ok(config.routes.includes('/pricing'));
   const doctor=await runCli(['doctor','--framework',fw],dir);
   assert.match(doctor.stdout,new RegExp(fw,'i'));
 }
});
test('v2.5.0 surfaces: version, docs EN/MM, examples, schema',()=>{
 const pkgj=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
 assert.equal(pkgj.version,'3.7.0');
 const schema=JSON.parse(fs.readFileSync(path.join(root,'shotverdict.config.schema.json'),'utf8'));
 for(const fw of ['remix','solidstart','qwik']) assert.ok(schema.properties.framework.enum.includes(fw),fw);
 const docs=fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n');
 assert.match(docs,/New in v2\.4\.0/); assert.match(docs,/v2\.4\.0 အသစ်များ/);
 assert.match(docs,/Remix \+ SolidStart \+ Qwik City \(v2\.4\.0\)/);
 assert.ok((docs.match(/remix/g)||[]).length>=4);
 for(const f of ['README.md','CHANGELOG.md','skills/shotverdict/SKILL.md'])
   assert.ok(fs.readFileSync(path.join(root,f),'utf8').includes('2.5.0'),f);
 for(const f of ['examples/remix/README.md','examples/solidstart/README.md','examples/qwik/README.md'])
   assert.ok(fs.readFileSync(path.join(root,f),'utf8').includes('2.4.0'),f);
 for(const fw of ['remix','solidstart','qwik']){
   const cfg=JSON.parse(fs.readFileSync(path.join(root,'examples',fw,'shotverdict.config.json'),'utf8'));
   assert.equal(cfg.framework,fw);
 }
});
