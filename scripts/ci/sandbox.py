"""Provision ONLY fresh, owned CI resources. Never invoke normal Compose."""
import json,os,re,subprocess,uuid
from pathlib import Path
from common import command,PRIVATE,inventory
from browser_contract import KINDS, validate_cases
import sys
sys.path.insert(0,str(Path('scripts').resolve()))
import episode_images
VERSIONS=json.loads(Path('scripts/ci/versions.json').read_text())

def docker(*args):return json.loads(subprocess.check_output(['docker',*args],text=True))

def validate(info,network,project):
    assert info['Config']['Labels']['com.docker.compose.project']==project
    assert '/var/lib/postgresql/data' in info['HostConfig']['Tmpfs']
    assert not info['HostConfig']['PortBindings']
    assert not any(m['Type']=='volume' for m in info.get('Mounts',[]))
    assert network['Internal'] and network['Labels']['com.docker.compose.project']==project

def destination(env):
    required={'PGHOST':'db','PGDATABASE':'psicopanel_integrity_test','NODE_ENV':'test','RUN_EPISODE_INTEGRATION':'true','RUN_AUTH_INTEGRATION':'true','RUN_CLINICAL_INTEGRATION':'true','VERIFICATION_DELIVERY':'simulated'}
    assert all(env.get(k)==v for k,v in required.items())
    assert not env.get('DATABASE_URL') and not env.get('PGSERVICE')
    assert re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',env.get('EPISODE_TEST_RUN_ID',''))

class Sandbox:
    def __init__(self):
        self.run=str(uuid.uuid4());self.project='psicopanel-episodes-'+episode_images.execution_suffix(self.run)
        self.path=PRIVATE/self.run;self.path.mkdir(parents=True)
        self.env=dict(os.environ,EPISODE_TEST_RUN_ID=self.run,IDENTITY_DEMO_MODE='true',EPISODE_DEMO_API_URL='http://api:5000/api')
        self.args=['docker','compose','-p',self.project,'-f','compose.episodes-test.yaml','-f',str(self.path/'compose.json')]
        self.prepared=False;self.isolation={};self.browser_tags=[]
        self.container_baseline=subprocess.check_output(['docker','ps','-aq','--no-trunc'],text=True).split()
        self.save()
    def save(self):
        (self.path/'state.json').write_text(json.dumps({'run':self.run,'project':self.project,'path':str(self.path),'args':self.args,'env':{k:self.env[k] for k in ['EPISODE_TEST_RUN_ID','IDENTITY_DEMO_MODE','EPISODE_DEMO_API_URL']},'browser_tags':self.browser_tags,'container_baseline':self.container_baseline}))
    def cmd(self,*args,**kwargs):
        saved=dict(os.environ);os.environ.update(self.env)
        try:return command(self.args+list(args),**kwargs)
        finally:os.environ.clear();os.environ.update(saved)
    def start(self):
        assert not subprocess.check_output(['docker','ps','-aq','--filter','label=com.docker.compose.project='+self.project],text=True).strip()
        assert not subprocess.check_output(['docker','network','ls','-q','--filter','label=com.docker.compose.project='+self.project],text=True).strip()
        os.environ['EPISODE_TEST_RUN_ID']=self.run
        episode_images.preflight(self.project);self.prepared=True
        services={'db':{'image':VERSIONS['postgresImage']}}
        for app in ['backend','frontend']:
            file=(self.path/(app+'.Dockerfile')).resolve()
            file.write_text(Path(app+'/Dockerfile').read_text().replace('FROM node:24-bookworm-slim','FROM '+VERSIONS['nodeImage']))
            services[app]={'build':{'dockerfile':str(file),'pull':False,'no_cache':True}}
        services['api']={'build':services['backend']['build']}
        (self.path/'compose.json').write_text(json.dumps({'services':services,'networks':{'app':{'internal':True}}}))
        config=json.loads(subprocess.check_output(self.args+['--profile','demo','config','--format','json'],env=self.env,text=True))
        destination(config['services']['backend']['environment'])
        self.cmd('build','backend','frontend',timeout=900)
        episode_images.verify(self.project)
        self.cmd('up','-d','--wait','db',timeout=90)
        cid=subprocess.check_output(self.args+['ps','-q','db'],env=self.env,text=True).strip()
        info=docker('inspect',cid)[0];network=docker('network','inspect',self.project+'_database')[0]
        validate(info,network,self.project)
        version=subprocess.check_output(self.args+['exec','-T','db','postgres','--version'],env=self.env,text=True).strip()
        self.isolation={'uuid':self.run,'project':self.project,'run':os.environ.get('GITHUB_RUN_ID','local'),'attempt':os.environ.get('GITHUB_RUN_ATTEMPT','1'),'fresh':True,'tmpfs':True,'internal':True,'dbPorts':False,'persistentVolumes':False,'images':VERSIONS,'applicationImageIDs':{app:docker('image','inspect',self.project+'-'+app+':isolated')[0]['Id'] for app in ['backend','frontend']},'postgresVersion':version}
        return self
    def postgres(self):
        reports=[]
        scripts=json.loads(Path('backend/package.json').read_text())['scripts']
        declared=[name for suite in ['test:episodes','test:integration'] for name in scripts[suite].split() if name.endswith('.test.js')]
        discovered={'test/'+p.name for p in Path('backend/test').glob('*.integration.test.js')}
        assert set(declared)==discovered and len(declared)==len(discovered),'Integration file omitted or duplicated'
        for suite in ['test:episodes','test:integration']:
            files=[Path('backend')/name for name in scripts[suite].split() if name.endswith('.test.js')]
            reports.append(inventory(self.cmd('run','--rm','-T','backend','npm','run',suite,tap=True,timeout=900),files))
        return reports
    def review(self,kind):
        assert kind in KINDS
        if kind=='D2':self.env.update(D2_ENABLED='true',RESTRICTED_JWT_SECRET='D2-private-demo-fixture-Independent-Key-84930276')
        if kind in ('ACR','D3','REQ'):self.env.update(D2_ENABLED='true',MANUAL_ACCREDITATION_ENABLED='true',RESTRICTED_JWT_SECRET='accreditation-disposable-restricted-key-284391',EPISODE_DEMO_PGUSER='consultation_legacy_demo',EPISODE_DEMO_PGPASSWORD='disposable_consultation_legacy')
        if kind in ('D3','REQ'):self.env.update(D3_ENABLED='true')
        if kind in ('ADM','CARE','REQ'):self.env.update(FIRST_CONSULTATION_ENABLED='true',EPISODE_DEMO_PGUSER='consultation_legacy_demo',EPISODE_DEMO_PGPASSWORD='disposable_consultation_legacy',BILATERAL_ENABLED='true',BILATERAL_SECRET='fictitious-bilateral-independent-demo-key-32bytes',ADMISSION_ENABLED='true',ADMISSION_SECRET='fictitious-admission-independent-demo-key-32bytes')
        if kind in ('CARE','REQ'):self.env.update(UNIFIED_CARE_ENABLED='true')
        if kind=='CARE':self.env.update(CONSULTATION_CONTINUITY_DEMO='true')
        if kind=='VIN':self.env.update(EPISODE_DEMO_PGUSER='consultation_legacy_demo',EPISODE_DEMO_PGPASSWORD='disposable_consultation_legacy',BILATERAL_ENABLED='true',BILATERAL_SECRET='fictitious-bilateral-independent-demo-key-32bytes',D2_ENABLED='true',RESTRICTED_JWT_SECRET='D2-private-demo-fixture-Independent-Key-84930276')
        if kind=='REQ':self.env.update(PUBLIC_CARE_REQUESTS_ENABLED='true',BILATERAL_DATABASE_URL='postgres://bilateral_runtime_demo:disposable_bilateral_roles@db:5432/psicopanel_episode_demo')
        fixture='admission' if kind in ('ADM','CARE') else 'bilateral' if kind=='VIN' else 'professional' if kind=='D2' else 'accreditation' if kind in ('ACR','D3','REQ') else 'identity'
        fixture_flags={'ADM':['FIRST_CONSULTATION_ENABLED'],
                       'CARE':['FIRST_CONSULTATION_ENABLED','UNIFIED_CARE_ENABLED','CONSULTATION_CONTINUITY_DEMO'],
                       'D3':['D2_ENABLED','MANUAL_ACCREDITATION_ENABLED','D3_ENABLED','RESTRICTED_JWT_SECRET'],
                       'REQ':['D2_ENABLED','MANUAL_ACCREDITATION_ENABLED','D3_ENABLED','RESTRICTED_JWT_SECRET',
                              'UNIFIED_CARE_ENABLED','ADMISSION_ENABLED','PUBLIC_CARE_REQUESTS_ENABLED','BILATERAL_ENABLED','BILATERAL_SECRET','BILATERAL_DATABASE_URL']}
        fixture_env=[arg for flag in fixture_flags.get(kind,[]) for arg in ('-e',flag)]
        self.cmd('run','--rm','-T','-e','NODE_ENV=development',*fixture_env,'backend','node','scripts/create-'+fixture+'-demo.js')
        self.cmd('--profile','demo','up','-d','api','frontend')
        review=str(uuid.uuid4())
        stem={'ACR':'accreditation','D3':'directory','REQ':'requests','CARE':'care','ADM':'admission','VIN':'bilateral','D2':'professional','C':'contact','B':'ui'}[kind]
        label='io.psicopanel.'+stem+'-review.run'
        tag='psicopanel-'+stem+'-review-'+episode_images.execution_suffix(review)+'-chromium:isolated'
        assert not subprocess.check_output(['docker','ps','-aq','--filter','label='+label+'='+review],text=True).strip()
        assert subprocess.run(['docker','image','inspect',tag],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode!=0
        directory=self.path/'browser';directory.mkdir();work=directory/'work';out=directory/'out'
        work.mkdir();out.mkdir();(out/'screenshots').mkdir()
        (work/'baseline.json').write_text(json.dumps({'containers':[{'id':cid} for cid in self.container_baseline]}))
        dockerfile=self.path/'browser.Dockerfile'
        dockerfile.write_text('FROM '+VERSIONS['browserImage']+'\nWORKDIR /review\nCOPY package*.json ./\nRUN npm ci --ignore-scripts\nLABEL '+label+'='+review+'\n')
        self.browser_tags.append((tag,label,review));self.save()
        command(['docker','build','--no-cache','-t',tag,'-f',str(dockerfile),'scripts/ci/browser'],timeout=900)
        config={'work':str(work.resolve()),'out':str(out.resolve()),'baseline':str((work/'baseline.json').resolve()),'run':review,'demo':self.run,'project':self.project,'network':self.project+'_app','image':tag,'base':'http://frontend.localhost:5173','composeArgs':self.args}
        file=self.path/'review.json';file.write_text(json.dumps(config))
        command(['python3','scripts/run-'+('identity' if kind=='B' else 'professional' if kind in ('ACR','D3','REQ') else stem)+'-ui-review.py',str(file)]+([stem] if kind in ('ACR','D3','REQ') else []),timeout=600)
        data=json.loads((work/('review-data.json' if kind=='B' else 'results.json')).read_text())
        source=Path('scripts/'+('identity' if kind=='B' else stem)+'-ui-review.cjs').read_text()
        expected=set(re.findall(r"await (?:test|scenario)\('([^']+)'",source))
        if kind in ['D2','VIN','ADM','CARE','ACR','D3','REQ']:assert expected==set(json.loads(Path('scripts/ci/browser-cases.json').read_text())[kind])
        cases=data['results'];assert set(r['id'] for r in cases)==expected and len(cases)==len(expected)
        validate_cases(kind,cases)
        assert all(r['status']=='PASS' for r in cases)
        assert not [e for e in data['events'] if not e.get('expected')]
        shots=data.get('screenshots',data.get('shots',[]));assert shots and all(s['secretsMasked'] for s in shots)
        # Export case IDs and outcomes only: no candidate, destination, response or diagnostics.
        return {'kind':kind,'cases':[{'id':r['id'],'status':r['status']} for r in cases],'runtime':json.loads((work/'runtime.json').read_text()),'imageID':docker('image','inspect',tag)[0]['Id'],'screenshots':shots},out
    def cleanup(self):
        if not self.prepared:return
        episode_images.read_state(self.project)
        for tag,label,owner in self.browser_tags:
            ids=subprocess.check_output(['docker','ps','-aq','--filter','label='+label+'='+owner],text=True).split()
            for cid in ids:
                assert docker('inspect',cid)[0]['Config']['Labels'][label]==owner
                command(['docker','rm','-f',cid])
        # Check ownership of every resource BEFORE removal, including partial setup.
        for resource,ls in [('container',['ps','-aq']),('network',['network','ls','-q'])]:
            ids=subprocess.check_output(['docker',*ls,'--filter','label=com.docker.compose.project='+self.project],text=True).split()
            for rid in ids:
                item=docker(*(['inspect',rid] if resource=='container' else ['network','inspect',rid]))[0]
                labels=item['Config']['Labels'] if resource=='container' else item['Labels']
                assert labels['com.docker.compose.project']==self.project
        self.cmd('--profile','demo','down','--remove-orphans',timeout=90)
        for tag,label,owner in self.browser_tags:
            found=subprocess.run(['docker','image','inspect',tag],text=True,capture_output=True)
            if found.returncode:continue
            assert json.loads(found.stdout)[0]['Config']['Labels'][label]==owner
            command(['docker','image','rm','--no-prune',tag])
        episode_images.cleanup(self.project)
        assert not subprocess.check_output(['docker','ps','-aq','--filter','label=com.docker.compose.project='+self.project],text=True).strip()
        assert not subprocess.check_output(['docker','network','ls','-q','--filter','label=com.docker.compose.project='+self.project],text=True).strip()
        current=subprocess.check_output(['docker','ps','-aq','--no-trunc'],text=True).split()
        assert set(self.container_baseline).issubset(current)
        self.isolation['preexistingContainersPreserved']=True
        self.isolation['cleanupConfirmed']=True
