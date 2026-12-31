#!/usr/bin/python3
from pathlib import Path as P
from gi.repository import Gio,GLib
import configparser,sys,runpy,os,tarfile,subprocess,time
root=P(__file__).resolve().parents[1]
os.chdir(root)
snap=root/'backups/before-v2'
if not P('backups/original/settings.json').exists():sys.exit('GoldenGate27 не установлен.')
subprocess.run(['sha256sum','-c','SHA256SUMS'],cwd=snap,check=True)
sys.argv=['profile.py','helpers']
d=runpy.run_path('scripts/profile.py')
stash=root/'backups'/('v2-'+str(time.time_ns()))
stash.mkdir(mode=0o700)
stage=stash/'stage';stage.mkdir()
with tarfile.open(snap/'project.tar') as archive:
 archive.extractall(stage,filter='data')
cfg=P.home()/'.config/cinnamon/spices/menu@cinnamon.org/0.json'
with tarfile.open(snap/'state.tar') as archive:
 original=archive.extractfile('.config/cinnamon/spices/menu@cinnamon.org/0.json').read().decode()
(stash/'menu.json').write_bytes(cfg.read_bytes())
d['folder_icons'](True)
for name in ['scripts','themes','icons','applets','dock','configs','previews','tests','README.md','backups/original/settings.json']:
 old=root/name
 old.rename(stash/old.name)
 (stage/name).rename(old)
d['save'](cfg,original)
for schema,file,section,keys in [('org.cinnamon','org-cinnamon','/',['enabled-applets']),('org.nemo.window-state','org-nemo','window-state',['sidebar-width','sidebar-bookmark-breakpoint','start-with-status-bar']),(d['pl'],'net-launchpad-plank','docks/dock1',['dock-items','icon-size','zoom-percent'])]:
 data=configparser.RawConfigParser()
 data.read(snap/(file+'.ini'))
 g=d['setting'](schema)
 for k in keys:
  val=data.get(section,k,fallback=None)
  if val is None:g.reset(k)
  else:g.set_value(k,GLib.Variant.parse(g.get_value(k).get_type(),val,None,None))
Gio.Settings.sync()
print('Возвращена первая версия GoldenGate27. Для загрузки прежнего апплета повторно войдите в сеанс. Сохранена копия',stash)
