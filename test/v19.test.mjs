import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'fs'; import * as os from 'os'; import * as path from 'path';
import { test } from 'node:test'; import { fileURLToPath } from 'url'; import { promisify } from 'node:util';
import { djangoAdapter, railsAdapter, detectFramework, parseFrameworkName, routesForChangedFile } from '../dist/index.js';
const execFileAsync = promisify(execFile);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');
function tmp(p){return fs.mkdtempSync(path.join(os.tmpdir(),p));}
function write(dir,rel,c){const f=path.join(dir,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,c);}
async function runCli(args,cwd){try{const{stdout,stderr}=await execFileAsync(process.execPath,[cli,...args],{cwd,timeout:300000});return{code:0,stdout,stderr};}catch(e){return{code:e.code??2,stdout:e.stdout||'',stderr:e.stderr||''};}}
function djangoFixture(){const dir=tmp('sv-django-');
 write(dir,'manage.py',"#!/usr/bin/env python\nimport django\n");
 write(dir,'requirements.txt','Django==5.1\n');
 write(dir,'mysite/settings.py',"INSTALLED_APPS=[]\nROOT_URLCONF='mysite.urls'\n");
 write(dir,'mysite/urls.py',`from django.urls import path, include, re_path
from django.contrib import admin
from . import views
urlpatterns=[
 path('', views.home, name='home'),
 path('pricing/', views.pricing, name='pricing'),
 path('blog/<slug:slug>/', views.post),
 path('admin/', admin.site.urls),
 path('logout/', views.logout),
 path('shop/', include('shop.urls')),
 re_path(r'^legacy/(?P<id>\\d+)/$', views.legacy),
]
`);
 write(dir,'shop/urls.py',"from django.urls import path\nfrom . import views\nurlpatterns=[path('items/',views.items,name='items'),path('items/<int:id>/',views.item)]\n");
 return dir;}
function railsFixture(){const dir=tmp('sv-rails-');
 write(dir,'Gemfile',"source 'https://rubygems.org'\ngem 'rails', '~> 7.1'\n");
 write(dir,'config/application.rb','module App\n class Application < Rails::Application\n end\nend\n');
 write(dir,'bin/rails','#!/usr/bin/env ruby\n');
 write(dir,'config/routes.rb',`Rails.application.routes.draw do
  root to: 'home#index'
  get 'pricing', to: 'pages#pricing', as: :pricing
  get 'logout', to: 'sessions#destroy'
  resources :posts
  resources :tags, only: [:index]
  namespace :admin do
    resources :users, only: [:index, :show]
  end
  authenticate :user do
    get 'dashboard', to: 'dashboard#index'
  end
  post 'subscribe', to: 'subs#create'
end
`);
 return dir;}
test('django adapter detect/plan/discovery',()=>{
 const dir=djangoFixture();
 assert.equal(djangoAdapter.detect(dir).framework,'django');
 assert.equal(detectFramework(dir).framework,'django');
 assert.equal(parseFrameworkName('django','--framework'),'django');
 const plan=djangoAdapter.startPlan(dir);
 assert.deepEqual(plan.command,['python','manage.py','runserver','127.0.0.1:8000']);
 assert.equal(plan.requiresConfirmation,true);
 const d=djangoAdapter.discoverRoutes(dir);
 const safe=d.routes.filter(r=>r.safe).map(r=>r.path).sort();
 assert.deepEqual(safe,['/','/pricing/','/shop/items/']);
 const skipped=d.routes.filter(r=>!r.safe);
 assert.ok(skipped.some(r=>r.path.includes('<slug:slug>')&&/parameter/.test(r.reason)));
 assert.ok(skipped.some(r=>r.path==='/admin/'&&/admin/.test(r.reason)));
 assert.ok(skipped.some(r=>/regex/.test(r.reason||'')));
 assert.ok(djangoAdapter.doctor(dir).length>=4);
});
test('rails adapter detect/plan/discovery',()=>{
 const dir=railsFixture();
 assert.equal(railsAdapter.detect(dir).framework,'rails');
 assert.equal(detectFramework(dir).framework,'rails');
 const plan=railsAdapter.startPlan(dir);
 assert.deepEqual(plan.command,['bin/rails','server','-b','127.0.0.1','-p','3000']);
 const d=railsAdapter.discoverRoutes(dir);
 const safe=d.routes.filter(r=>r.safe).map(r=>r.path).sort();
 assert.deepEqual(safe,['/','/admin/users','/posts','/posts/new','/pricing','/tags']);
 assert.ok(d.routes.some(r=>r.path==='/posts/:id'&&!r.safe));
 assert.ok(d.routes.some(r=>r.path==='/dashboard'&&/authenticate/.test(r.reason||'')));
 assert.ok(!d.routes.some(r=>r.path.includes('subscribe')));
 assert.ok(railsAdapter.doctor(dir).length>=4);
});
test('changed-only django/rails files widen to all',()=>{
 for(const f of ['mysite/urls.py','app/views.py','templates/home.html','config/routes.rb','app/views/home/index.html.erb','Gemfile','requirements.txt'])
   assert.equal(routesForChangedFile(f).kind,'all',f);
});
test('CLI routes/init/doctor django+rails',async()=>{
 for(const [fw,fixture,route] of [['django',djangoFixture,'/pricing/'],['rails',railsFixture,'/pricing']]){
   const dir=fixture();
   const routes=await runCli(['routes','--framework',fw,'--json'],dir);
   assert.equal(routes.code,0,routes.stderr);
   const parsed=JSON.parse(routes.stdout);
   assert.equal(parsed.framework,fw);
   assert.ok(parsed.routes.some(r=>r.path===route&&r.safe));
   const init=await runCli(['init','--framework',fw],dir);
   assert.equal(init.code,0,init.stderr);
   const config=JSON.parse(fs.readFileSync(path.join(dir,'shotverdict.config.json'),'utf8'));
   assert.equal(config.framework,fw);
   assert.ok(config.routes.includes(route));
   const doctor=await runCli(['doctor','--framework',fw],dir);
   assert.match(doctor.stdout,new RegExp(fw,'i'));
 }
});
test('version 1.9.0 surfaces still documented (current version in v20 tests)',()=>{
 const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
 assert.equal(pkg.version,'3.4.0');
 const lock=JSON.parse(fs.readFileSync(path.join(root,'package-lock.json'),'utf8'));
 assert.equal(lock.version,'3.4.0'); assert.equal(lock.packages[''].version,'3.4.0');
 for(const f of ['README.md','docs/checks.html','skills/shotverdict/SKILL.md','examples/django/README.md','examples/rails/README.md'])
   assert.ok((f==='docs/checks.html'?fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n'):fs.readFileSync(path.join(root,f),'utf8')).includes('1.9.0'),f);
});
