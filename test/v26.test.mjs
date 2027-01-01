// v2.6.0: Angular + Ember + Phoenix adapters (source-only route
// discovery, confirm-before-start), examples, docs EN/MM, community.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'fs'; import * as os from 'os'; import * as path from 'path';
import { test } from 'node:test'; import { fileURLToPath } from 'url'; import { promisify } from 'util';
import { angularAdapter, emberAdapter, phoenixAdapter, detectFramework, parseFrameworkName, routesForChangedFile } from '../dist/index.js';
const execFileAsync = promisify(execFile);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');
function tmp(p){return fs.mkdtempSync(path.join(os.tmpdir(),p));}
function write(dir,rel,c='x'){const f=path.join(dir,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,c);}
async function runCli(args,cwd){try{const{stdout,stderr}=await execFileAsync(process.execPath,[cli,...args],{cwd,timeout:300000});return{code:0,stdout,stderr};}catch(e){return{code:e.code??2,stdout:e.stdout||'',stderr:e.stderr||''};}}
function pkg(dir,deps,scripts={dev:'ng serve'}){write(dir,'package.json',JSON.stringify({name:'app',scripts,devDependencies:deps}));}

function angularFixture(){const dir=tmp('sv-angular-');pkg(dir,{'@angular/core':'^19.0.0'});
 write(dir,'angular.json','{}');
 write(dir,'src/app/app.routes.ts',`
import { Routes } from '@angular/router';
export const routes: Routes = [
  { path: '', component: HomeComponent },
  { path: 'pricing', component: PricingComponent },
  { path: 'docs', children: [
      { path: '', component: DocsHomeComponent },
      { path: 'guide', component: GuideComponent },
      { path: ':slug', component: DocPageComponent },
  ]},
  { path: 'admin', canActivate: [authGuard], loadChildren: () => import('./admin/admin.routes').then(m => m.routes) },
  { path: 'reports', loadChildren: () => import('./reports/reports.routes').then(m => m.routes) },
  { path: 'old', redirectTo: 'pricing' },
  { path: 'logout', component: LogoutComponent },
  { path: '**', component: NotFoundComponent },
];`);
 write(dir,'src/app/reports/reports.routes.ts',`
export const routes = [
  { path: '', component: ReportsHomeComponent },
  { path: 'monthly', component: MonthlyComponent },
];`);
 return dir;}
function emberFixture(){const dir=tmp('sv-ember-');pkg(dir,{'ember-source':'^6.0.0'},{dev:'ember serve'});
 write(dir,'ember-cli-build.js','module.exports = function() {};');
 write(dir,'app/router.ts',`
import EmberRouter from '@ember/routing/router';
export default class Router extends EmberRouter {
  location = 'history';
}
Router.map(function () {
  this.route('pricing');
  this.route('docs', function () {
    this.route('guide');
    this.route('page', { path: '/:slug' });
  });
  this.route('about-us', { path: '/about' });
  this.route('logout');
  this.route('not-found', { path: '*path' });
  this.mount('admin-engine', { path: '/admin' });
});`);
 return dir;}
function phoenixFixture(){const dir=tmp('sv-phoenix-');
 write(dir,'mix.exs',`defmodule App.MixProject do
  defp deps do
    [{:phoenix, "~> 1.7.0"}, {:phoenix_live_view, "~> 1.0"}]
  end
end`);
 write(dir,'lib/app_web/router.ex',`
defmodule AppWeb.Router do
  use AppWeb, :router

  pipeline :browser do
    plug :accepts, ["html"]
    plug :fetch_session
  end

  pipeline :require_authenticated do
    plug AppWeb.UserAuth, :require_authenticated_user
  end

  scope "/", AppWeb do
    pipe_through :browser
    get "/", PageController, :home
    live "/pricing", PricingLive
    resources "/posts", PostController, only: [:index, :show]
    get "/logout", SessionController, :delete
    post "/contact", ContactController, :create
  end

  scope "/account", AppWeb do
    pipe_through [:browser, :require_authenticated]
    live "/dashboard", DashboardLive
  end

  scope "/api", AppWeb do
    pipe_through :api
    get "/items/:id", ItemController, :show
  end

  forward "/legacy", LegacyPlug
  live_dashboard "/dashboard-admin"
end`);
 return dir;}

test('angular adapter detect/plan/discovery',()=>{
 const dir=angularFixture();
 assert.equal(angularAdapter.detect(dir).framework,'angular');
 assert.equal(detectFramework(dir).framework,'angular');
 const plan=angularAdapter.startPlan(dir);
 assert.deepEqual(plan.command,['npm','run','dev']); assert.equal(plan.url,'http://localhost:4200');
 assert.equal(plan.requiresConfirmation,true);
 const d=angularAdapter.discoverRoutes(dir);
 assert.deepEqual(d.routes.filter(r=>r.safe).map(r=>r.path).sort(),
   ['/','/docs','/docs/guide','/pricing','/reports','/reports/monthly']);
 assert.ok(d.routes.some(r=>r.path==='/docs/:slug'&&!r.safe&&/parameter/.test(r.reason)));
 assert.ok(d.routes.some(r=>r.path==='/admin'&&!r.safe&&/guard/.test(r.reason)));
 assert.ok(d.routes.some(r=>r.path==='/old'&&!r.safe&&/redirect/.test(r.reason)));
 assert.ok(d.routes.some(r=>r.path.includes('**')&&!r.safe&&/wildcard/.test(r.reason)));
 assert.ok(d.routes.some(r=>r.path==='/logout'&&!r.safe));
 assert.ok(angularAdapter.doctor(dir).length>=5);
});
test('ember adapter detect/plan/discovery',()=>{
 const dir=emberFixture();
 assert.equal(emberAdapter.detect(dir).framework,'ember');
 assert.equal(detectFramework(dir).framework,'ember');
 const plan=emberAdapter.startPlan(dir);
 assert.equal(plan.url,'http://localhost:4200'); assert.equal(plan.requiresConfirmation,true);
 const d=emberAdapter.discoverRoutes(dir);
 assert.deepEqual(d.routes.filter(r=>r.safe).map(r=>r.path).sort(),
   ['/','/about','/docs','/docs/guide','/pricing']);
 assert.ok(d.routes.some(r=>r.path==='/docs/:slug'&&!r.safe));
 assert.ok(d.routes.some(r=>r.path.includes('*path')&&!r.safe&&/wildcard/.test(r.reason)));
 assert.ok(d.routes.some(r=>r.path==='/admin'&&!r.safe&&/engine/.test(r.reason)));
 assert.ok(d.routes.some(r=>r.path==='/logout'&&!r.safe));
 assert.ok(emberAdapter.doctor(dir).length>=5);
});
test('phoenix adapter detect/plan/discovery',()=>{
 const dir=phoenixFixture();
 assert.equal(phoenixAdapter.detect(dir).framework,'phoenix');
 assert.equal(detectFramework(dir).framework,'phoenix');
 assert.equal(parseFrameworkName('liveview','--framework'),'phoenix');
 const plan=phoenixAdapter.startPlan(dir);
 assert.deepEqual(plan.command,['mix','phx.server']); assert.equal(plan.url,'http://127.0.0.1:4000');
 assert.equal(plan.requiresConfirmation,true);
 const d=phoenixAdapter.discoverRoutes(dir);
 assert.deepEqual(d.routes.filter(r=>r.safe).map(r=>r.path).sort(),['/','/posts','/pricing']);
 assert.ok(d.routes.some(r=>r.path==='/account/dashboard'&&!r.safe&&/authenticated/.test(r.reason)));
 assert.ok(d.routes.some(r=>r.path==='/api/items/:id'&&!r.safe));
 assert.ok(d.routes.some(r=>r.path==='/legacy'&&!r.safe&&/forward/.test(r.reason)));
 assert.ok(d.routes.some(r=>r.path==='/dashboard-admin'&&!r.safe));
 assert.ok(!d.routes.some(r=>r.path==='/contact'));
 assert.ok(phoenixAdapter.doctor(dir).length>=5);
});
test('changed-only angular/ember/phoenix widen, ember not remix',()=>{
 assert.equal(routesForChangedFile('src/app/app.routes.ts').kind,'all');
 assert.equal(routesForChangedFile('angular.json').kind,'all');
 assert.equal(routesForChangedFile('app/router.ts').kind,'all');
 assert.equal(routesForChangedFile('app/routes/posts.js').kind,'all');
 assert.equal(routesForChangedFile('app/templates/pricing.hbs').kind,'all');
 assert.equal(routesForChangedFile('lib/app_web/router.ex').kind,'all');
 assert.equal(routesForChangedFile('lib/app_web/live/pricing_live.ex').kind,'all');
 assert.equal(routesForChangedFile('mix.exs').kind,'all');
 // Remix mapping unchanged:
 assert.deepEqual(routesForChangedFile('app/routes/pricing.tsx'),{kind:'routes',routes:['/pricing']});
});
test('CLI routes/init/doctor angular+ember+phoenix',async()=>{
 for(const [fw,fixture] of [['angular',angularFixture],['ember',emberFixture],['phoenix',phoenixFixture]]){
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
test('v2.6.0 surfaces: version, docs EN/MM, examples, schema, community',()=>{
 const pkgj=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
 assert.equal(pkgj.version,'3.3.0');
 const lock=JSON.parse(fs.readFileSync(path.join(root,'package-lock.json'),'utf8'));
 assert.equal(lock.version,'3.3.0'); assert.equal(lock.packages[''].version,'3.3.0');
 const schema=JSON.parse(fs.readFileSync(path.join(root,'shotverdict.config.schema.json'),'utf8'));
 for(const fw of ['angular','ember','phoenix']) assert.ok(schema.properties.framework.enum.includes(fw),fw);
 const docs=fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n');
 assert.match(docs,/New in v2\.6\.0/); assert.match(docs,/v2\.6\.0 အသစ်များ/);
 assert.match(docs,/Angular \+ Ember \+ Phoenix \(v2\.6\.0\)/);
 assert.match(docs,/<span class="ver">v3\.3\.0<\/span>/);
 for(const f of ['README.md','CHANGELOG.md','skills/shotverdict/SKILL.md','community/PRODUCT-HUNT.md'])
   assert.ok(fs.readFileSync(path.join(root,f),'utf8').includes('2.6.0'),f);
 for(const fw of ['angular','ember','phoenix']){
   const readme=fs.readFileSync(path.join(root,`examples/${fw}/README.md`),'utf8');
   assert.ok(readme.includes('2.6.0'),fw);
   const cfg=JSON.parse(fs.readFileSync(path.join(root,`examples/${fw}/shotverdict.config.json`),'utf8'));
   assert.equal(cfg.framework,fw);
   for(const key of Object.keys(cfg)) if(key!=='$schema') assert.ok(key in schema.properties,`${fw}:${key}`);
 }
 const seeds=fs.readFileSync(path.join(root,'community/GOOD-FIRST-ISSUES.md'),'utf8');
 assert.match(seeds,/landed in v2\.9\.0/);
});
