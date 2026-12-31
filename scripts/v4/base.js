const Applet=imports.ui.applet, Popup=imports.ui.popupMenu, Main=imports.ui.main;
const {St,GLib,Gio,Clutter,Cinnamon,Meta}=imports.gi;
const Util=imports.misc.util, Loop=imports.mainloop;
const roles=['App','File','Edit','View','Go','Window','Help','Control','Apple'];
const power='org.cinnamon.SettingsDaemon.Power';
const {Gdk,GdkPixbuf}=imports.gi;
// One tiny in-memory background sample per open menu, never a repaint loop.
function frost(menu){
 if(Main.screensaverController?.locked || !menu.isOpen)return null;
 const actor=menu.actor, parent=actor.get_parent();
 const [x,y]=menu._calculatePosition().map(Math.round);
 const w=Math.round(actor.width),h=Math.round(actor.height);
 if(!parent||x<0||y<0||w<10||h<10||w*h>260000||x+w>global.screen_width||y+h>global.screen_height)return null;
 const root=Gdk.get_default_root_window();
 const sample=Gdk.pixbuf_get_from_window(root,x,y,w,h);
 if(!sample)return null;
 const tiny=sample.scale_simple(Math.max(2,Math.round(w/19)),Math.max(2,Math.round(h/19)),GdkPixbuf.InterpType.BILINEAR);
 const bg=new St.DrawingArea({reactive:false,width:w,height:h,x,y,opacity:0});
 bg.connect('repaint',area=>{
  const cr=area.get_context();
  try{
   const r=Math.min(16,h/2,w/2),q=Math.PI/2;
   cr.arc(w-r,r,r,-q,0);cr.arc(w-r,h-r,r,0,q);
   cr.arc(r,h-r,r,q,2*q);cr.arc(r,r,r,2*q,3*q);cr.closePath();cr.clip();
   cr.scale((w+42)/tiny.width,(h+42)/tiny.height);
   Gdk.cairo_set_source_pixbuf(cr,tiny,-21*tiny.width/(w+42),-21*tiny.height/(h+42));cr.paint();
  }finally{cr.$dispose();}
 });
 parent.insert_child_below(bg,actor);
 bg.ease({opacity:255,duration:110,mode:Clutter.AnimationMode.EASE_OUT_QUAD});
 return bg;
}
// The Plank tooltip's centre is anchored to the unscaled icon rectangle.
class DockPeek {
 constructor(){
  this.map=global.window_manager.connect('map',(_,a)=>{
   if(a.meta_window?.get_window_type()!==Meta.WindowType.TOOLTIP||a.meta_window.get_wm_class()!=='Plank')return;
   this.clear();this.tip=a;
   this.gone=a.connect('destroy',()=>{this.tip=null;this.clear();});
   this.wait=Loop.timeout_add(175,()=>{this.wait=0;try{this.show(a);}catch(e){global.logError(e);}return false;});
  });
  this.end=global.window_manager.connect('destroy',(_,a)=>{if(this.tip===a)this.clear();});
 }
 show(a){
  if(this.tip!==a||!a.visible||Main.screensaverController?.locked)return;
  const x=a.x+a.width/2;
  const wins=global.display.get_tab_list(Meta.TabList.NORMAL_ALL,null).filter(w=>{
   const [ok,r]=w.get_icon_geometry();
   return ok&&r.width>0&&r.width<110&&x>=r.x&&x<r.x+r.width&&r.y>=a.y&&!w.skip_taskbar&&w.get_compositor_private();
  }).slice(0,3);
  if(!wins.length)return;
  this.card=new St.BoxLayout({style_class:'gg-preview',reactive:false,vertical:true});
  const row=new St.BoxLayout({reactive:false,style:'spacing:6px;'});
  this.card.add_actor(row);
  for(let w of wins){
   const src=w.get_compositor_private();
   if(src.width<=0||src.height<=0)continue;
   const scale=Math.min(194/src.width,112/src.height);
   const size={width:Math.round(src.width*scale),height:Math.round(src.height*scale)};
   const texture=src.get_texture();
   if(w.minimized&&(!texture||!texture.get_texture()))continue;
   const thumb=w.minimized?new St.Widget({...size,content:texture,reactive:false}):new Clutter.Clone({...size,source:src});
   row.add_actor(thumb);
  }
  if(!row.get_n_children()){this.card.destroy();this.card=null;return;}
  if(wins.length>1){
   row.set_style('spacing:9px;');
  }
  const app=Cinnamon.WindowTracker.get_default().get_window_app(wins[0]);
  const name=/^nemo/i.test(wins[0].get_wm_class())?'Finder':(app?.get_name()||wins[0].get_wm_class()||'');
  this.card.add_actor(new St.Label({text:name.slice(0,27)+(wins.length>1?'  ·  '+wins.length:wins[0].minimized?'  ·  свёрнуто':''),style:'font-size:12px; font-weight:600; text-align:center;'}));
  Main.uiGroup.add_child(this.card);
  const width=this.card.get_preferred_width(-1)[1],height=this.card.get_preferred_height(width)[1];
  this.card.set_position(Math.round(Math.min(global.screen_width-width-8,Math.max(8,x-width/2))),Math.round(a.y+a.height-height-3));
  this.tipOpacity=a.opacity;a.opacity=0;
  this.card.opacity=0;this.card.ease({opacity:255,duration:125,mode:Clutter.AnimationMode.EASE_OUT_QUAD});
 }
 clear(){
  if(this.wait){Loop.source_remove(this.wait);this.wait=0;}
  if(this.tip){if(this.tipOpacity!==undefined)this.tip.opacity=this.tipOpacity;this.tip.disconnect(this.gone);this.tip=null;}
  this.tipOpacity=undefined;
  if(this.card){this.card.destroy();this.card=null;}
 }
 destroy(){global.window_manager.disconnect(this.map);global.window_manager.disconnect(this.end);this.clear();}
}

class Bar extends Applet.TextIconApplet {
 constructor(meta,o,h,id){
  super(o,h,id);
  const appletIds=global.settings.get_strv('enabled-applets')
   .map(entry=>entry.split(':'))
   .filter(entry=>entry[3]===meta.uuid)
   .map(entry=>Number(entry[4])).sort((a,b)=>a-b);
  this.role=roles[appletIds.indexOf(Number(id))]||'App';
  this.root=imports.byteArray.toString(GLib.file_get_contents(meta.path+'/root.txt')[1]).trim();
  this.menuManager=new Popup.PopupMenuManager(this);
  this.menu=new Applet.AppletPopupMenu(this,o);
  this.menuManager.addMenu(this.menu);
  this.menu.setCustomStyleClass(this.role==='Control'?'gg-controls':'gg-dropdown');
  this.menu.connect('menu-animated-closed',()=>{
   if(!this.menu.isOpen&&this.role!=='Control')this.menu.removeAll();
  });
  this.menu.connect('open-state-changed',(_,open)=>{
   if(this.back){this.back.destroy();this.back=null;}
   if(open){
    this.actor.add_style_pseudo_class('checked');
    try{this.back=frost(this.menu);}catch(e){global.logError(e);}
   }else this.actor.remove_style_pseudo_class('checked');
  });
  if(this.role!=='Control'){
   this.actor.connect('enter-event',()=>{
    for(const i of appletIds.filter((_,index)=>roles[index]!=='Control')){
     const other=imports.ui.appletManager.get_object_for_instance(String(i));
     if(other&&other!==this&&other.menu?.isOpen&&other.root===this.root){
      other.menu.close(false);this.on_applet_clicked();break;
     }
    }
    return Clutter.EVENT_PROPAGATE;
   });
  }
  if(this.role==='Control'){
   this.peek=new DockPeek();
   this.set_applet_icon_symbolic_path(meta.path+'/controls-symbolic.svg');
   this.set_applet_tooltip('Пункт управления');
  }else if(this.role==='Apple'){
   this.set_applet_icon_symbolic_path(meta.path+'/goldengate-symbolic.svg');
   this.set_applet_tooltip('Системное меню');
  }else{
   this.set_applet_label(this.role);
   if(this.role==='App'){
    this._applet_label.set_style('font-weight:bold;');
    this.signal=global.display.connect('notify::focus-window',()=>this.update());
    this.update();
   }
  }
 }
 update(){
  const w=global.display.focus_window;
  let name='Finder';
  if(w && !/^nemo/i.test(w.get_wm_class()||'')){
   let app=Cinnamon.WindowTracker.get_default().get_window_app(w);
   name=app?app.get_name():w.get_wm_class()||'Finder';
   if(/^chatgpt$/i.test(name))name='ChatGPT';
  }
  this.set_applet_label(name.length>19?name.slice(0,18)+'…':name);
 }
 on_applet_removed_from_panel(){
  if(this.signal){global.display.disconnect(this.signal);prepareMenus(null);}
  if(this.peek)this.peek.destroy();
  if(this.back){this.back.destroy();this.back=null;}
  this.menu.destroy();
 }
 action(label,fn){return this.menu.addAction(label,fn);}
 sep(){this.menu.addMenuItem(new Popup.PopupSeparatorMenuItem());}
 later(fn){Loop.timeout_add(125,()=>{fn();return false;});}
 shortcut(w,key){
  this.later(()=>{
   if(!w||global.display.focus_window!==w||w.get_window_type()!==Meta.WindowType.NORMAL)return;
   const dev=Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
   const keys=key.split('+').map(k=>Clutter['KEY_'+k]);
   if(keys.some(k=>!k))return;
   for(const k of keys)dev.notify_keyval(GLib.get_monotonic_time(),k,Clutter.KeyState.PRESSED);
   for(const k of keys.reverse())dev.notify_keyval(GLib.get_monotonic_time(),k,Clutter.KeyState.RELEASED);
  });
 }
 row(items){
  let r=new Popup.PopupBaseMenuItem({reactive:false});
  for(let [icon,text,fn] of items){
   let b=new St.Button({style_class:'gg-tile',can_focus:true});
   let box=new St.BoxLayout({style:'spacing:7px;'});
   box.add_actor(new St.Icon({icon_name:icon,icon_type:St.IconType.SYMBOLIC,icon_size:17}));
   box.add_actor(new St.Label({text}));
   b.set_child(box);b.connect('clicked',()=>{this.menu.close();fn();});
   r.addActor(b,{expand:true,span:1});
  }
  this.menu.addMenuItem(r);
 }
 slider(label,cmd,apply){
  const item=new Popup.PopupMenuItem(label,{reactive:false});
  item.label.set_style('font-weight:600; color:'+(this.dark?'#f4f4f8':'#222229')+';');
  this.menu.addMenuItem(item);
  let sl=new Popup.PopupSliderMenuItem(0);
  this.menu.addMenuItem(sl);
  let ready=false,pending=0;
  let p=Gio.Subprocess.new(cmd,Gio.SubprocessFlags.STDOUT_PIPE);
  p.communicate_utf8_async(null,null,(proc,result)=>{
   try{
    let out=proc.communicate_utf8_finish(result)[1],m=out.match(/(\d+)%/)||out.match(/uint32 (\d+)/);
    if(!m||!sl.actor.get_parent())return;
    sl.setValue(Number(m[1])/100);ready=true;
    item.label.set_text(label+'     '+m[1]+' %');
   }catch(e){}
  });
  sl.connect('value-changed',(_,v)=>{
   if(!ready)return;
   let n=Math.round(v*100);item.label.set_text(label+'     '+n+' %');
   if(pending)Loop.source_remove(pending);
   pending=Loop.timeout_add(110,()=>{pending=0;apply(n);return false;});
  });
 }
 controls(){
  this.dark=new Gio.Settings({schema_id:'org.cinnamon.theme'}).get_string('name').endsWith('Dark');
  let spawn=s=>Util.spawnCommandLine(s);
  let title=new Popup.PopupMenuItem('Пункт управления',{reactive:false});
  title.label.set_style('font-size:15px; font-weight:bold; color:'+(this.dark?'white':'#1c1c1e')+';');
  this.menu.addMenuItem(title);
  this.row([['network-wireless-symbolic','Wi-Fi',()=>spawn('cinnamon-settings network')],['bluetooth-symbolic','Bluetooth',()=>spawn('blueman-manager')]]);
  const db=['gdbus','call','--session','--dest',power,'--object-path','/org/cinnamon/SettingsDaemon/Power','--method',power+'.Screen.'];
  let method=k=>db.slice(0,-1).concat(db[db.length-1]+k);
  this.slider('Яркость',method('GetPercentage'),n=>Util.spawn(method('SetPercentage').concat(String(Math.max(n,5)))));
  this.slider('Звук',['pactl','get-sink-volume','@DEFAULT_SINK@'],n=>Util.spawn(['pactl','set-sink-volume','@DEFAULT_SINK@',n+'%']));
  this.row([['weather-clear-symbolic','Светлая',()=>Util.spawn([this.root+'/switch-light.sh'])],['weather-clear-night-symbolic','Тёмная',()=>Util.spawn([this.root+'/switch-dark.sh'])]]);
  const nt=new Gio.Settings({schema_id:'org.cinnamon.desktop.notifications'});
  let notify=nt.get_boolean('display-notifications');
  this.row([['audio-volume-muted-symbolic','Звук вкл/выкл',()=>spawn('pactl set-sink-mute @DEFAULT_SINK@ toggle')],['preferences-system-notifications-symbolic',notify?'Не беспокоить':'Уведомлять',()=>nt.set_boolean('display-notifications',!notify)]]);
  this.sep();
  this.action('Системные настройки…',()=>spawn('cinnamon-settings'));
 }
 on_applet_clicked(){
  if(this.menu.isOpen){this.menu.close();return;}
  this.menu.removeAll();
  const w=global.display.focus_window;
  const normal=w&&w.get_window_type()===Meta.WindowType.NORMAL;
  const finder=!normal||/^nemo/i.test(w.get_wm_class()||'');
  const run=(label,cmd)=>this.action(label,()=>Util.spawnCommandLine(cmd));
  const key=(label,k)=>{
   const it=this.action(label.split(/\s{2,}/)[0],()=>this.shortcut(w,k));
   it.actor.set_style('min-width:238px;');
   let hint=k.replace('Control_L','Ctrl').replace('Shift_L','Shift').replace('Alt_L','Alt').replace(/\+([a-z])$/,(_,c)=>'+'+c.toUpperCase());
   it.addActor(new St.Label({text:hint,style:'font-size:11px;',opacity:185}),{expand:false,span:-1,align:St.Align.END});
  };
  const folder=(label,path)=>{if(path)this.action(label,()=>Util.spawn(['nemo',path]));};
  const kind=normal?(w.get_wm_class()||'').toLowerCase():'';
  const browser=/firefox|chromium|google-chrome|brave-browser|vivaldi|microsoft-edge/.test(kind);
  const editor=/^xed|^gedit|^mousepad|^kate/.test(kind);
  const terminal=/term|velocitty/i.test(kind);
  switch(this.role){
   case 'App':
    if(finder)run('Новое окно Finder','nemo');
    else if(normal)this.action('Свернуть окно',()=>w.minimize());
    this.action('Обзор окон',()=>this.later(()=>Main.overview.toggle()));
    if(normal){this.sep();this.action('Закрыть окно',()=>w.delete(global.get_current_time()));}
    break;
   case 'Apple':
    run('Сведения о системе','mintreport');run('Системные настройки…','cinnamon-settings');
    run('Менеджер программ','mintinstall');this.sep();
    if(normal)this.action('Скрыть окно',()=>w.minimize());
    run('Заблокировать экран','cinnamon-screensaver-command --lock');
    this.sep();run('Перезагрузить…','cinnamon-session-quit --reboot');
    run('Выключить…','cinnamon-session-quit --power-off');
    run('Завершить сеанс…','cinnamon-session-quit --logout');break;
   case 'File':
    if(normal&&!finder&&(browser||editor||/xviewer|libreoffice/.test(kind))){
     key('Open…      Ctrl O','Control_L+o');
     if(editor){key('New Document','Control_L+n');key('Save','Control_L+s');key('Save As…','Control_L+Shift_L+s');}
     this.sep();
    }
    if(normal&&finder){key('New Tab        Ctrl T','Control_L+t');key('New Folder     Ctrl Shift N','Control_L+Shift_L+n');this.sep();}
    if(browser){key('New Tab        Ctrl T','Control_L+t');key('New Window   Ctrl N','Control_L+n');}
    if(terminal){key('New Tab','Control_L+Shift_L+t');key('New Window','Control_L+Shift_L+n');}
    if(browser||editor)key('Print…','Control_L+p');
    if(browser||terminal||editor)this.sep();
    run('New Finder Window','nemo');
    run('New Text Document','xed --new-window');
    if(normal)this.action('Close Window',()=>w.delete(global.get_current_time()));break;
   case 'Edit':
    if(normal){
     const term=terminal;
     if(!term)key('Undo       Ctrl Z','Control_L+z');
     if(editor||browser)key('Cut','Control_L+x');
     key('Copy',term?'Control_L+Shift_L+c':'Control_L+c');
     if(!term){key('Paste','Control_L+v');key('Select All','Control_L+a');}
     if(editor||browser)key('Find…','Control_L+f');
     if(editor)key('Replace…','Control_L+h');
    }else run('Desktop Settings…','cinnamon-settings desktop');
    run('Keyboard…','cinnamon-settings keyboard');break;
   case 'View':
    if(normal&&finder){key('as Icons       Ctrl 1','Control_L+1');key('as List          Ctrl 2','Control_L+2');key('Sidebar        F9','F9');key('Search         Ctrl F','Control_L+f');this.sep();}
    if(browser||editor||finder&&normal){
     key('Zoom In','Control_L+plus');key('Zoom Out','Control_L+minus');key('Actual Size','Control_L+0');this.sep();
    }
    if(browser){key('Reload','Control_L+r');key('Full Screen','F11');this.sep();}
    if(normal&&w.can_maximize())this.action('Zoom',()=>w.get_maximized()?w.unmaximize(Meta.MaximizeFlags.BOTH):w.maximize(Meta.MaximizeFlags.BOTH));
    this.action('Mission Control',()=>this.later(()=>Main.overview.toggle()));
    this.action('Spaces',()=>this.later(()=>Main.expo.toggle()));break;
   case 'Go':
    if(normal&&finder){key('Back','Alt_L+Left');key('Forward','Alt_L+Right');key('Enclosing Folder','Alt_L+Up');this.sep();}
    if(browser){key('Back','Alt_L+Left');key('Forward','Alt_L+Right');key('History','Control_L+h');key('Downloads','Control_L+j');this.sep();}
    folder('AirDrop',this.root+'/Finder/AirDrop');folder('Applications','/usr/share/applications');
    folder('Home',GLib.get_home_dir());
    for(const k of ['Desktop','Documents','Downloads','Pictures','Music','Videos'])folder(k,GLib.get_user_special_dir(GLib.UserDirectory['DIRECTORY_'+(k==='Downloads'?'DOWNLOAD':k.toUpperCase())]));
    this.sep();folder('iCloud Drive',this.root+'/Finder/iCloud Drive');folder('Locations','computer:///');folder('Network','network:///');folder('Trash','trash:///');break;
   case 'Window':
    if(normal&&w.can_minimize())this.action('Minimize',()=>w.minimize());
    this.action('Show All Windows',()=>this.later(()=>Main.overview.toggle()));
    this.sep();
    for(let win of global.display.get_tab_list(Meta.TabList.NORMAL_ALL,null).slice(0,12)){
     let it=new Popup.PopupMenuItem((win.get_title()||'Window').slice(0,37));
     let actor=win.get_compositor_private();
     if(actor&&actor.width>0&&(!win.minimized||actor.get_texture()?.get_texture())){
      const size={width:72,height:Math.max(14,Math.min(48,72*actor.height/actor.width))};
      const clone=win.minimized?new St.Widget({...size,content:actor.get_texture()}):new Clutter.Clone({...size,source:actor});
      it.addActor(clone);
     }
     it.connect('activate',()=>Main.activateWindow(win));this.menu.addMenuItem(it);
    }break;
   case 'Help':
    this.action('Golden Gate 27',()=>Util.spawn(['xed',this.root+'/README.md']));
    run('Keyboard Shortcuts…','cinnamon-settings keyboard');run('System Reports','mintreport');break;

   case 'Control':this.controls();break;
  }
  this.menu.open(true);
 }
}
function main(meta,o,h,id){return new Bar(meta,o,h,id);}
