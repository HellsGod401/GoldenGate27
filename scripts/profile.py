#!/usr/bin/python3
import os,json,sys,shutil,subprocess,time,fcntl,tarfile
from pathlib import Path as P
from gi.repository import Gio,GLib
R=P(__file__).resolve().parents[1];os.chdir(R)
H=P.home();D=H/'.local/share';C=H/'.config';B=R/'backups/original'
(R/'logs').mkdir(exist_ok=True)
lock=open(R/'logs/install.lock','w');fcntl.flock(lock,fcntl.LOCK_EX)
J=B/'settings.json'; A=D/'cinnamon/applets/goldengate@local'
def save(p,s):
 tmp=p.with_name(p.name+'.gg27-tmp');tmp.write_text(s);tmp.replace(p)
def sh(*args):subprocess.run(args,check=True)
def setting(s):
 return Gio.Settings.new_with_path(s,'/net/launchpad/plank/docks/dock1/') if s.startswith('net.launchpad') else Gio.Settings.new(s)
cn='org.cinnamon';ui=cn+'.desktop.interface';wm=cn+'.desktop.wm.preferences';gn='org.gnome.desktop.interface';pl='net.launchpad.plank.dock.settings'
journal=json.loads(J.read_text()) if J.exists() else {}
def put(s,**items):
 g=setting(s)
 for k,x in items.items():
  k=k.replace('_','-')
  key=s+' '+k
  if key not in journal:
   v=g.get_user_value(k);journal[key]=None if v is None else v.print_(True)
   save(J,json.dumps(journal,indent=2))
  v=GLib.Variant(g.get_value(k).get_type_string(),x)
  if not g.set_value(k,v):raise ValueError(key)
 Gio.Settings.sync()
def spice(file,**values):
 f=C/'cinnamon/spices'/file
 j=json.loads(f.read_text())
 for k,v in values.items():j[k.replace('_','-')]['value']=v
 save(f,json.dumps(j,ensure_ascii=False,indent=4))
menu='menu@cinnamon.org/0.json';clock='calendar@cinnamon.org/13.json';cal='calendar@deeppradhan/calendar@deeppradhan.json';weather='bbcwx@oak-wood.co.uk/2.json';corners='RoundedCorners@klangman/RoundedCorners@klangman.json'
links={A:R/'applets/goldengate@local',D/'fonts/GoldenGate27':R/'fonts'}
for mode in ('Dark','Light'):
 n='GoldenGate27-'+mode
 links[H/'.themes'/('GoldenGate27-Glass-'+mode)]=R/'themes'/n
 for x,y in [(D/'plank/themes','dock'),(D/'icons','icons')]:links[x/n]=R/y/n
book=C/'gtk-3.0/bookmarks'
places=R/'Finder'
def install():
 if not J.exists() and setting(cn).get_int('next-applet-id')!=17:raise RuntimeError('Проверьте номера апплетов')
 for a,b in links.items():
  if os.path.lexists(a) and not (a.is_symlink() and a.resolve()==b):raise RuntimeError(str(a))
  if not b.exists():raise RuntimeError(str(b))
 (R/'applets/goldengate@local/root.txt').write_text(str(R))
 for a,b in links.items():
  a.parent.mkdir(parents=True,exist_ok=True)
  if not a.is_symlink():a.symlink_to(b,target_is_directory=True)
 sh('fc-cache',str(D/'fonts/GoldenGate27'))
 for s in (ui,gn):put(s,gtk_theme='GoldenGate27-Glass-Dark',font_name='Inter 10',icon_theme='GoldenGate27-Dark',cursor_theme='WhiteSur-cursors',cursor_size=20)
 put(cn+'.theme',name='GoldenGate27-Glass-Dark')
def panel():
 spice(menu,menu_icon=str(A/'search-symbolic.svg'),menu_icon_size=16,menu_label='',menu_custom=True)
 spice(clock,use_custom_format=True,custom_format='%a, %e %b  %H:%M')
 apps=[x for x in setting(cn).get_strv('enabled-applets') if 'goldengate@local' not in x]
 apps=[x.replace('panel1:left:0:menu@cinnamon.org:0','panel1:right:9:menu@cinnamon.org:0').replace('right:10:calendar','right:11:calendar').replace('right:11:cornerbar','right:12:cornerbar') for x in apps]
 apps.append('panel1:left:0:goldengate@local:25')
 for i in range(8):
  pos='left:'+str(i+1) if i<7 else 'right:10'
  apps.append('panel1:'+pos+':goldengate@local:'+str(17+i))
 apps=[x.replace('right:5:network','right:4:network').replace('right:4:keyboard','right:3:keyboard').replace('right:9:calendar','right:11:calendar') for x in apps]
 # Preserve existing desklet IDs and user-selected positions.
 put(cn,panels_height=['1:26'],next_applet_id=26,enabled_applets=apps)
def dock():
 items=list(setting(pl).get_strv('dock-items'))
 if 'nemo.dockitem' in items and items[0]!='nemo.dockitem':
  items.remove('nemo.dockitem');items.insert(0,'nemo.dockitem')
  put(pl,dock_items=items)
 put(pl,theme='GoldenGate27-Dark',icon_size=48,zoom_enabled=True,zoom_percent=143,hide_mode='intelligent',offset=0)
def folder_icons(remove=False):
 for title,svg in [('AirDrop','airdrop'),('iCloud Drive','cloud')]:
  path=places/title
  if not path.is_dir() or path.is_symlink():continue
  obj=Gio.File.new_for_path(str(path))
  attr='metadata::custom-icon'
  uri=(R/'configs'/(svg+'.svg')).as_uri()
  current=obj.query_info(attr,Gio.FileQueryInfoFlags.NONE,None).get_attribute_string(attr)
  if remove and current==uri:sh('gio','set','-t','unset',str(path),attr)
  if not remove and not current:
   try:obj.set_attribute_string(attr,uri,Gio.FileQueryInfoFlags.NONE,None)
   except GLib.Error as error:
    if not error.matches(Gio.io_error_quark(),Gio.IOErrorEnum.NOT_SUPPORTED):raise
def finder():
 for title,note in [('AirDrop','Передача AirDrop недоступна. Это локальная папка.'),('iCloud Drive','Локальная папка. Синхронизация с iCloud отключена и не настроена.')]:
  p=places/title;p.mkdir(parents=True,exist_ok=True)
  (p/'О папке.txt').write_text(note+'\n')
 folder_icons()
 desktop=GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DESKTOP)
 desktop_uri=P(desktop).as_uri() if desktop else None
 old=[v for v in book.read_text().splitlines() if v!=desktop_uri or v in (B/'bookmarks').read_text().splitlines()];special=[(places/'AirDrop').as_uri()+' AirDrop', 'file:///usr/share/applications Applications', (places/'iCloud Drive').as_uri()+' iCloud Drive', 'computer:/// Locations']
 for k in ['DOCUMENTS','DOWNLOAD','MUSIC','PICTURES','VIDEOS']:
  path=GLib.get_user_special_dir(getattr(GLib.UserDirectory,'DIRECTORY_'+k))
  if path and P(path).exists():special.insert(2 if k=='DESKTOP' else len(special)-2,P(path).as_uri())
 seen=set();rows=[]
 for line in special+old:
  uri=line.split(' ')[0]
  if uri in seen:continue
  seen.add(uri);rows.append(next((v for v in old if v.split(' ')[0]==uri),line))
 save(book,'\n'.join(rows)+'\n')
 put('org.nemo.window-state',sidebar_width=219,start_with_status_bar=False,start_with_menu_bar=False,start_with_sidebar=True,side_pane_view='places',sidebar_bookmark_breakpoint=0)
 put('org.nemo.preferences',show_compact_view_icon_toolbar=False,show_up_icon_toolbar=False,show_search_icon_toolbar=True,show_list_view_icon_toolbar=True,show_icon_view_icon_toolbar=True)
def window():
 put(wm,theme='GoldenGate27-Glass-Dark',titlebar_font='Inter SemiBold 10',button_layout='close,minimize,maximize:')
 spice(corners,corner_radius=12,shadow_size=18,shadow_opacity=31,shadow_unfocused_opacity=18)
 put(cn,desktop_effects=True,desktop_effects_on_menus=True,desktop_effects_workspace=True,alttab_switcher_style='icons+thumbnails')
def switch(mode):
 if not J.exists():raise RuntimeError('Сначала install.sh')
 n='GoldenGate27-'+mode;dark=mode=='Dark'
 put(gn,color_scheme='prefer-dark' if dark else 'prefer-light')
 for s in [ui,gn]:put(s,gtk_theme='GoldenGate27-Glass-'+mode,icon_theme=n)
 put(wm,theme='GoldenGate27-Glass-'+mode)
 put(cn+'.theme',name='GoldenGate27-Glass-'+mode)
 put(pl,theme=n)
 put('org.x.velocitty',color_scheme=mode.lower(),palette='Nord')
 bg='rgb(31,35,47)' if dark else 'rgb(246,247,252)'
 fg='rgb(255,255,255)' if dark else 'rgb(24,26,34)'
 spice(cal,custom_font_family='Inter',colour_background=bg,colour_text=fg,colour_saturdays=fg,colour_sundays='rgb(255,99,94)' if dark else 'rgb(202,41,46)',transparency=36)
 spice(weather,bgcolor=bg,textcolor=fg,cornerradius=20,transparency=0.28)
def restore():
 if not J.exists():return
 sh('bash','-c','cd backups/original && sha256sum -c SHA256SUMS')
 for key,val in reversed(list(journal.items())):
  s,k=key.split();g=setting(s)
  if val is None:g.reset(k)
  else:g.set_value(k,GLib.Variant.parse(g.get_value(k).get_type(),val,None,None))
 Gio.Settings.sync()
 time.sleep(1)
 with tarfile.open(B/'desktop.tar') as tf:
  for f in [menu,clock,cal,weather,corners]:
   p=C/'cinnamon/spices'/f
   save(p,tf.extractfile(str(p.relative_to(H))).read().decode())
 if book.read_bytes()!=(B/'bookmarks').read_bytes():
  shutil.copyfile(book,B/('bookmarks-before-restore-'+str(time.time_ns())))
  save(book,(B/'bookmarks').read_text())
 folder_icons(True)
 for a,b in links.items():
  if a.is_symlink() and a.resolve()==b:a.unlink()
 for p in (H/'.themes',D/'fonts'):
  if p.is_dir() and not list(p.iterdir()):p.rmdir()
 J.rename(B/('restored-'+str(time.time_ns())+'.json'))
 print('Настройки восстановлены. При необходимости войдите в сеанс заново.')
if __name__=='__main__':
 cmd=sys.argv[1]
 if cmd=='helpers':pass
 elif cmd=='restore':restore()
 elif cmd in ('Dark','Light'):switch(cmd)
 elif cmd=='install':
  for fn in (install,panel,dock,finder,window):
   print(fn.__name__,flush=True);fn();time.sleep(.7)
  switch('Dark')
 elif cmd=='folder-icons':folder_icons()
 elif cmd in ['base','panel','dock','finder','window']:
  dict(base=install,panel=panel,dock=dock,finder=finder,window=window)[cmd]()
 else:raise ValueError(cmd)
