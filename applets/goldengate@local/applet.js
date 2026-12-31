const Applet=imports.ui.applet, Popup=imports.ui.popupMenu, Main=imports.ui.main;
const {St,GLib,Gio,Clutter,Cinnamon,Meta}=imports.gi;
const Util=imports.misc.util, Loop=imports.mainloop;
let ggPreferences={live:true,genie:true,dock:true,widgets:true};
const roles=['App','File','Edit','View','Go','Window','Help','Control','Apple'];
const power='org.cinnamon.SettingsDaemon.Power';
const {Gdk,GdkPixbuf}=imports.gi;
// Canonical DBusMenu via X11 hints. Do not start a registrar or change toolkit defaults.
const qtCache=new WeakMap();
let qtFocus=null,qtTimer=0;
function qtPrepare(w){
 if(qtTimer){Loop.source_remove(qtTimer);qtTimer=0;}
 qtFocus=w;
 if(!w||w.get_window_type()!==Meta.WindowType.NORMAL||w.get_gtk_menubar_object_path()||!w.get_xwindow())return;
 const prev=qtCache.get(w);
 if(prev?.client||prev?.until>GLib.get_monotonic_time())return;
 qtTimer=Loop.timeout_add(260,()=>{
  qtTimer=0;
  if(qtFocus!==w||!GLib.find_program_in_path('xprop'))return false;
  qtCache.set(w,{until:GLib.get_monotonic_time()+30000000});
  const proc=Gio.Subprocess.new(['xprop','-len','256','-id',String(w.get_xwindow()),'_KDE_NET_WM_APPMENU_SERVICE_NAME','_KDE_NET_WM_APPMENU_OBJECT_PATH'],Gio.SubprocessFlags.STDOUT_PIPE|Gio.SubprocessFlags.STDERR_SILENCE);
  proc.communicate_utf8_async(null,null,(p,r)=>{
   try{
    const out=p.communicate_utf8_finish(r)[1];
    if(qtFocus!==w)return;
    const owner=out.match(/^_KDE_NET_WM_APPMENU_SERVICE_NAME[^=]*= "([a-zA-Z0-9._:-]+)"/m)?.[1];
    const path=out.match(/^_KDE_NET_WM_APPMENU_OBJECT_PATH[^=]*= "(\/[a-zA-Z0-9_/]*)"/m)?.[1];
    if(!owner||!path||!Gio.dbus_is_name(owner)||!GLib.Variant.is_object_path(path))return;
    const bus=Gio.DBus.session;
    const query=(method,id,cb)=>bus.call('org.freedesktop.DBus','/org/freedesktop/DBus','org.freedesktop.DBus',method,new GLib.Variant('(s)',[id]),null,Gio.DBusCallFlags.NO_AUTO_START,500,null,(c,res)=>{
     try{const value=c.call_finish(res).deep_unpack()[0];if(qtFocus===w)cb(value);}catch(e){}
    });
    query('GetNameOwner',owner,unique=>query('GetConnectionUnixProcessID',unique,pid=>{
     if(pid===w.get_pid())qtCache.set(w,{client:imports.gi.Dbusmenu.Client.new(unique,path)});
    }));
   }catch(e){}
  });
  return false;
 });
}
function menuKey(name){
 const target=name.replace(/[_&]/g,'').trim().toLowerCase();
 let ggPreferences={live:true,genie:true,dock:true,widgets:true};
const roles={File:['file','файл','datei','fichier','archivo'],Edit:['edit','правка','редактирование','bearbeiten','édition','editar'],View:['view','вид','просмотр','ansicht','affichage','ver'],Go:['go','переход','навигация','navigate','перейти','aller','ir'],Window:['window','окно','окна','fenster','fenêtre','ventana'],Help:['help','справка','помощь','hilfe','aide','ayuda']};
 return Object.keys(roles).find(k=>roles[k].includes(target))||'App';
}
function fromDBusMenu(host,w){
 const root=qtCache.get(w)?.client?.get_root();if(!root)return false;
 const label=n=>(n.property_get('label')||'').replace(/[_&]/g,'').trim().slice(0,55);
 const children=n=>(n.get_children()||[]).filter(i=>!i.property_exist('visible')||i.property_get_bool('visible'));
 let remaining=70;
 function add(node,menu,depth){
  if(depth>3||--remaining<0)return false;
  if(node.property_get('type')==='separator'){menu.addMenuItem(new Popup.PopupSeparatorMenuItem());return false;}
  const title=label(node);if(!title)return false;
  const items=children(node);
  let it;
  if(items.length){
   it=new Popup.PopupSubMenuMenuItem(title);
   let count=0;
   for(const c of items)if(add(c,it.menu,depth+1))count++;
   if(!count){it.destroy();return false;}
   menu.addMenuItem(it);
  }else{
   if(node.property_get('children-display')==='submenu')return false;
   const check=node.property_exist('toggle-state')&&node.property_get_int('toggle-state')===1;
   it=menu.addAction((check?'✓  ':'')+title,()=>{
    if(global.display.focus_window===w)node.handle_event('clicked',new GLib.Variant('i',0),global.get_current_time());
   });
  }
  it.setSensitive(!node.property_exist('enabled')||node.property_get_bool('enabled'));
  return true;
 }
 let count=0;
 for(const top of children(root)){
  if(menuKey(label(top))!==host.role)continue;
  if(host.role==='App'){if(add(top,host.menu,0))count++;}
  else for(const child of children(top))if(add(child,host.menu,0))count++;
 }
 return count>0;
}

// Cache proxies only for the current focused GTK window. GMenu loads asynchronously.
let selected=null;
function prepareMenus(w){
 if(qtFocus!==w)qtPrepare(w);
 if(selected?.win===w)return selected;
 if(selected)for(let [m,id] of selected.listeners)m.disconnect(id);
 selected=null;
 if(!w||w.get_window_type()!==Meta.WindowType.NORMAL)return null;
 try{
  const owner=w.get_gtk_unique_bus_name(),bar=w.get_gtk_menubar_object_path(),app=w.get_gtk_app_menu_object_path();
  if(!owner||!owner.startsWith(':')||(!bar&&!app))return null;
  let model=p=>p?Gio.DBusMenuModel.get(Gio.DBus.session,owner,p):null;
  let actions=p=>p?Gio.DBusActionGroup.get(Gio.DBus.session,owner,p):null;
  let ctx={win:w,bar:model(bar),app:model(app),groups:{app:actions(w.get_gtk_application_object_path()),win:actions(w.get_gtk_window_object_path())}};
  ctx.links=new Map();ctx.listeners=[];
  ctx.link=(m,i,kind)=>{
   let cache=ctx.links.get(m);
   if(!cache){cache=new Map();ctx.links.set(m,cache);}
   const id=kind+i;
   if(!cache.has(id))cache.set(id,m.get_item_link(i,kind));
   return cache.get(id);
  };
  function warm(m,depth){
   if(!m||depth>2||ctx.listeners.length>=32)return;
   function load(){
    ctx.links.delete(m);
    for(let i=0;i<Math.min(32,m.get_n_items());i++){
     for(let k of ['submenu','section'])warm(ctx.link(m,i,k),depth+1);
    }
   }
   if(ctx.listeners.some(p=>p[0]===m))return;
   ctx.listeners.push([m,m.connect('items-changed',load)]);load();
  }
  warm(ctx.bar,0);warm(ctx.app,0);
  for(let g of Object.values(ctx.groups))g?.list_actions();
  selected=ctx;
 }catch(e){global.logError(e);}
 return selected;
}
function fromApplication(host,w){
 const app=prepareMenus(w);
 if(!app)return fromDBusMenu(host,w);
 const attr=(m,i,k)=>m.get_item_attribute_value(i,k,null)?.deep_unpack();
 const title=(m,i)=>String(attr(m,i,'label')||'').replace(/_/g,'').trim();
 let model=host.role==='App'?app.app:null;
 if(host.role!=='App'&&app.bar){
  for(let i=0;i<Math.min(32,app.bar.get_n_items());i++){
   if(menuKey(title(app.bar,i))===host.role){model=app.link(app.bar,i,'submenu');break;}
  }
 }
 if(!model&&host.role!=='App')return false;
 let budget=60;
 function fill(m,menu,depth){
  let count=0;if(depth>3)return 0;
  for(let i=0;i<m.get_n_items()&&budget-->0;i++){
   let section=app.link(m,i,'section'),sub=app.link(m,i,'submenu');
   if(section){
    let part=new Popup.PopupMenuSection();
    const n=fill(section,part,depth+1);
    if(n){if(count)menu.addMenuItem(new Popup.PopupSeparatorMenuItem());menu.addMenuItem(part);count+=n;}else part.destroy();
    continue;
   }
   let label=title(m,i);if(!label)continue;
   if(sub){
    const it=new Popup.PopupSubMenuMenuItem(label);
    if(fill(sub,it.menu,depth+1)){menu.addMenuItem(it);count++;}else it.destroy();
    continue;
   }
   const key=attr(m,i,'action');if(typeof key!=='string')continue;
   let dot=key.indexOf('.'),group=app.groups[key.slice(0,dot)],action=key.slice(dot+1);
   if(!group?.has_action(action))continue;
   const target=m.get_item_attribute_value(i,'target',null);
   const state=group.get_action_state(action);
   const checked=state&&(target?state.equal(target):state.get_type_string()==='b'&&state.get_boolean());
   const item=menu.addAction((checked?'✓  ':'')+label,()=>{
    if(global.display.focus_window===w&&group.get_action_enabled(action))group.activate_action(action,target);
   });
   let accel=attr(m,i,'accel');
   if(typeof accel==='string'&&accel.length<48){
    const hint=accel.replace(/<(Primary|Control)>/ig,'Ctrl+').replace(/<Shift>/ig,'Shift+').replace(/<Alt>/ig,'Alt+');
    item.addActor(new St.Label({text:hint,style:'font-size:11px;',opacity:180}),{span:-1,align:St.Align.END});
   }
   item.setSensitive(group.get_action_enabled(action));count++;
  }
  return count;
 }
 let total=model?fill(model,host.menu,0):0;
 if(host.role==='App'&&app.bar){
  for(let i=0;i<Math.min(32,app.bar.get_n_items());i++){
   const name=title(app.bar,i),link=app.link(app.bar,i,'submenu');
   if(!link||!name||menuKey(name)!=='App')continue;
   const it=new Popup.PopupSubMenuMenuItem(name.slice(0,48));
   if(fill(link,it.menu,1)){host.menu.addMenuItem(it);total++;}else it.destroy();
  }
 }
 return total>0;
}

// Muffin can return a null Cairo surface before the first frame. GDK's
// nullable pixbuf API also handles windows that vanish while being sampled.
function glassWindow(actor) {
 const xid = actor.meta_window?.get_xwindow();
 if (!xid) return null;
 imports.gi.versions.GdkX11 = '3.0';
 const native = imports.gi.GdkX11.X11Window.foreign_new_for_display(Gdk.Display.get_default(), xid);
 if (!native || native.is_destroyed() || !native.is_viewable()) return null;
 return native;
}

function readGlassRegion(native, x, y, width, height) {
 if (!native || native.is_destroyed() || x < 0 || y < 0 ||
     x + width > native.get_width() || y + height > native.get_height()) return null;
 return Gdk.pixbuf_get_from_window(native, x, y, width, height);
}

// Only watch damage while this menu covers the active window. Never sample the menu itself.
function watchGlass(bg,tiny,x,y,w,h){
 const source=global.display.focus_window?.get_compositor_private();
 if(!source||source.meta_window.get_window_type()!==Meta.WindowType.NORMAL||!source.visible||source.meta_window.minimized)return;
 if(source.scale_x!==1||source.scale_y!==1)return;
 let left=Math.max(x,Math.ceil(source.x)),top=Math.max(y,Math.ceil(source.y));
 let right=Math.min(x+w,Math.floor(source.x+source.width)),bottom=Math.min(y+h,Math.floor(source.y+source.height));
 const width=right-left,height=bottom-top;
 if(width<32||height<32||width*height>175000)return;
 const px=Math.round((left-x)*tiny.width/w),py=Math.round((top-y)*tiny.height/h);
 const tw=Math.min(tiny.width-px,Math.round(width*tiny.width/w)),th=Math.min(tiny.height-py,Math.round(height*tiny.height/h));
 if(tw<2||th<2)return;
 let timer=0,damage=0,gone=0,limit=0;
 const origX=source.x,origY=source.y;
 function clear(){
  if(timer){Loop.source_remove(timer);timer=0;}
  if(damage){source.disconnect(damage);damage=0;}
  if(gone){source.disconnect(gone);gone=0;}
 }
 function tick(){
  timer=0;
  try{
   if(Main.screensaverController?.locked||!bg.mapped||!source.visible||source.meta_window!==global.display.focus_window||source.x!==origX||source.y!==origY){clear();return false;}
   let start=GLib.get_monotonic_time();
   const native = glassWindow(source);
   if (!native) {clear();return false;}
   const [valid, originX, originY] = native.get_origin();
   const part = valid ? readGlassRegion(native, left-originX, top-originY, width, height) : null;
   if(!part){clear();return false;}
   const patch=part.scale_simple(tw,th,GdkPixbuf.InterpType.BILINEAR);
   patch.composite(tiny,px,py,tw,th,px,py,1,1,GdkPixbuf.InterpType.NEAREST,255);
   bg.queue_repaint();bg.ggUpdates=++limit;
   if(GLib.get_monotonic_time()-start>11000||limit>=40)clear();
  }catch(e){clear();global.logError(e);}
  return false;
 }
 damage=source.connect('damaged',()=>{if(!timer)timer=Loop.timeout_add(260,tick);});
 gone=source.connect('destroy',()=>{gone=0;clear();});
 bg.connect('destroy',clear);
}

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
 if(ggPreferences.live)try{watchGlass(bg,tiny,x,y,w,h);}catch(e){global.logError(e);}
 bg.ease({opacity:255,duration:110,mode:Clutter.AnimationMode.EASE_OUT_QUAD});
 return bg;
}
// The Plank tooltip's centre is anchored to the unscaled icon rectangle.
// Plank draws a translucent dock into an otherwise transparent X11 surface.
// Place a non-reactive, downsampled reconstruction beneath that surface.
class DockGlass {
 constructor(){
  this.updates=0;this.samples=0;this.reads=0;this.delay=230;this.sources=[];
  this.bg=new Gio.Settings({schema_id:'org.cinnamon.desktop.background'});
  this.changed=this.bg.connect('changed',()=>this.wallpaper());
  this.map=global.window_manager.connect('map',(_,a)=>{
   if(this.isDock(a))this.attach(a);
   else if(a.meta_window?.get_window_type()===Meta.WindowType.NORMAL)this.schedule(240);
  });
  this.restack=global.display.connect('restacked',()=>{if(this.layer?.visible)this.schedule(170);});
  this.wallpaper();
  const p=global.get_window_actors().find(a=>this.isDock(a));if(p)this.attach(p);
 }
 isDock(a){return a.meta_window?.get_window_type()===Meta.WindowType.DOCK&&a.meta_window.get_wm_class()==='Plank';}
 wallpaper(){
  this.cancel?.cancel();this.wall=null;
  const list=this.bg.get_value('picture-uri-list').deep_unpack();
  const uri=list[0]?.['picture-uri']?.deep_unpack()||this.bg.get_string('picture-uri');
  if(!uri?.startsWith('file:///')){this.schedule(0);return;}
  const token=this.cancel=new Gio.Cancellable();
  Gio.File.new_for_uri(uri).read_async(GLib.PRIORITY_LOW,token,(f,res)=>{
   try{
    const stream=f.read_finish(res);
    GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream,192,132,true,token,(_,r)=>{
     try{
      const px=GdkPixbuf.Pixbuf.new_from_stream_finish(r);
      if(!token.is_cancelled()){this.wall=px;this.schedule(0);}
     }catch(e){}finally{stream.close_async(GLib.PRIORITY_LOW,null,null);}
    });
   }catch(e){}
  });
 }
 attach(p){
  if(this.p===p)return;
  this.detach();this.p=p;
  this.gone=p.connect('destroy',()=>{this.p=null;this.layer=null;this.detach();});
  this.damage=p.connect('damaged',()=>{
   if(!ggPreferences.dock)return;
   if(!this.scan)this.scan=Loop.timeout_add(70,()=>{
    this.scan=0;this.measure();return false;
   });
  });
  this.measure();
 }
 measure(){
  try{
   const a=this.p;if(!a||!ggPreferences.dock||!a.mapped||a.height<70||a.width<150||a.y+a.height<global.screen_height-2||Main.screensaverController?.locked){this.hide();return;}
   const width=Math.floor(a.width),height=Math.floor(a.height);
   const px = readGlassRegion(glassWindow(a), 0, height-34, width, 1);
   if(!px?.has_alpha){this.hide();return;}
   this.reads++;
   const bytes=px.get_pixels();let l=0,r=width-1;
   while(l<width&&bytes[4*l+3]<106)l++;
   while(r>l&&bytes[4*r+3]<106)r--;
   if(r-l<94||Math.abs((l+r)/2-width/2)>24){this.hide();return;}
   const size=this.plankSize();
   const h=Math.round(size*1.39);
   const bounds=[l+1,height-h,r-l-1,h-1];
   if(String(bounds)===String(this.bounds)&&this.layer?.visible)return;
   this.bounds=bounds;
   if(!this.layer){
    const area=this.layer=new St.DrawingArea({reactive:false});
    area.connect('repaint',canvas=>this.paint(canvas));
    a.insert_child_at_index(area,0);
   }
   this.layer.set_position(bounds[0],bounds[1]);this.layer.set_size(bounds[2],bounds[3]);
   this.layer.show();this.schedule(0);
  }catch(e){this.hide();if(!this.warned){this.warned=true;global.logError(e);}}
 }
 plankSize(){
  if(!this.pref)this.pref=Gio.Settings.new_with_path('net.launchpad.plank.dock.settings','/net/launchpad/plank/docks/dock1/');
  return this.pref.get_int('icon-size');
 }
 schedule(ms){
  if(this.dead||this.pending||!this.layer?.visible)return;
  this.pending=Loop.timeout_add(Math.max(1,ms),()=>{
   this.pending=0;
   try{this.refresh();}catch(e){this.hide();if(!this.warned){this.warned=true;global.logError(e);}}
   return false;
  });
 }
 release(){
  for(const [a,ids] of this.sources)if(!a.is_destroyed())for(let id of ids)a.disconnect(id);
  this.sources=[];
 }
 refresh(){
  if(!this.layer?.visible||!this.p||!ggPreferences.dock||Main.screensaverController?.locked){this.hide();return;}
  const start=GLib.get_monotonic_time();
  const [dx,dy,w,h]=this.bounds,x=Math.round(this.p.x+dx),y=Math.round(this.p.y+dy);
  const W=Math.ceil(w/12),H=Math.ceil(h/12),scaleX=W/w,scaleY=H/h;
  const tiny=GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB,false,8,W,H);
  tiny.fill(0x364556ff);
  if(this.wall){
   const zoom=Math.max(global.screen_width/this.wall.width,global.screen_height/this.wall.height);
   const ox=((global.screen_width-this.wall.width*zoom)/2-x)*scaleX;
   const oy=((global.screen_height-this.wall.height*zoom)/2-y)*scaleY;
   this.wall.scale(tiny,0,0,W,H,ox,oy,zoom*scaleX,zoom*scaleY,GdkPixbuf.InterpType.BILINEAR);
  }
  this.release();
  const list=global.get_window_actors();
  const idx=list.indexOf(this.p);
  if(idx<0){this.hide();return;}
  for(const a of list.slice(0,idx)){
   const win=a.meta_window;
   if(!win||!a.mapped||!a.visible||win.minimized||win.get_window_type()!==Meta.WindowType.NORMAL||!win.showing_on_its_workspace()||a.scale_x!==1||a.scale_y!==1)continue;
   const moved=()=>this.schedule(200);
   const ids=['x','y','width','height'].map(prop=>a.connect('notify::'+prop,moved));
   ids.push(a.connect('destroy',()=>{
    this.sources=this.sources.filter(([actor])=>actor!==a);
    this.schedule(100);
   }));
   this.sources.push([a,ids]);
   const native = glassWindow(a);
   if (!native) continue;
   const [valid, ax, ay] = native.get_origin();
   if (!valid) continue;
   const l = Math.max(x, ax), t = Math.max(y, ay);
   const width = Math.min(x+w, ax+native.get_width())-l;
   const height = Math.min(y+h, ay+native.get_height())-t;
   if(width<6||height<6)continue;
   const tx=Math.max(0,Math.round((l-x)*scaleX)),ty=Math.max(0,Math.round((t-y)*scaleY));
   const tw=Math.min(W-tx,Math.round(width*scaleX)),th=Math.min(H-ty,Math.round(height*scaleY));
   if(tw<1||th<1)continue;
   const src = readGlassRegion(native, l-ax, t-ay, width, height);
   if(!src)continue;
   src.composite(tiny,tx,ty,tw,th,tx,ty,tw/width,th/height,GdkPixbuf.InterpType.BILINEAR,255);
   ids.push(a.connect('damaged',()=>this.schedule(this.delay)));this.samples++;
  }
  this.tiny=tiny;this.layer.queue_repaint();this.updates++;
  this.cost=GLib.get_monotonic_time()-start;
  this.delay=this.cost>9000?900:this.cost>4000?480:260;
 }
 paint(area){
  const cr=area.get_context();
  try{
   const p=this.tiny;if(!p)return;
   const [w,h]=area.get_surface_size(),r=Math.min(19,h/2),q=Math.PI/2;
   cr.arc(w-r,r,r,-q,0);cr.arc(w-r,h-r,r,0,q);cr.arc(r,h-r,r,q,2*q);cr.arc(r,r,r,2*q,3*q);cr.closePath();cr.clip();
   cr.scale((w+14)/p.width,(h+14)/p.height);
   Gdk.cairo_set_source_pixbuf(cr,p,-7*p.width/(w+14),-7*p.height/(h+14));cr.paint();
  }finally{cr.$dispose();}
 }
 hide(){this.layer?.hide();this.release();this.bounds=null;this.tiny=null;}
 detach(){
  this.hide();
  if(this.pending){Loop.source_remove(this.pending);this.pending=0;}
  if(this.scan){Loop.source_remove(this.scan);this.scan=0;}
  if(this.p){this.p.disconnect(this.damage);this.p.disconnect(this.gone);}
  this.layer?.destroy();this.layer=null;this.p=null;
 }
 destroy(){
  this.dead=true;this.cancel?.cancel();this.bg.disconnect(this.changed);
  global.window_manager.disconnect(this.map);global.display.disconnect(this.restack);this.detach();
 }
}

// Adapt the existing desklets without replacing their settings or network provider.
class GlassCards {
 constructor(){
  this.cards=[];this.offset=0;this.tries=0;
  this.theme=new Gio.Settings({schema_id:'org.cinnamon.theme'});
  this.themeID=this.theme.connect('changed::name',()=>this.queue());
  this.listID=global.settings.connect('changed::enabled-desklets',()=>{this.tries=0;this.queue();});
  this.queue();
 }
 queue(){
  if(this.timer||this.dead)return;
  this.timer=Loop.timeout_add(380,()=>{this.timer=0;try{this.render();}catch(e){global.logError(e);this.remove();}return false;});
 }
 label(parent,text,x,y,w,font,weight,color,align='left'){
  const l=new St.Label({text:String(text),style:'font-family:Inter; font-size:'+font+'px; font-weight:'+weight+'; color:'+color+'; text-align:'+align+';text-shadow:none;'});
  l.set_width(w);l.set_position(x,y);parent.add_child(l);return l;
 }
 button(parent,text,x,y,w,cb,color){
  const b=new St.Button({label:text,can_focus:true,style:'font-family:Inter; font-size:17px;font-weight:600; color:'+color+';padding:0px;'});
  b.set_position(x,y);b.set_size(w,25);b.connect('clicked',cb);parent.add_child(b);
 }
 base(weather){
  const dark=this.dark;
  const start=weather?(dark?'rgba(26,54,94,.96)':'rgba(46,114,188,.95)'):(dark?'rgba(48,55,72,.92)':'rgba(255,255,255,.94)');
  const end=weather?(dark?'rgba(56,102,150,.91)':'rgba(92,161,219,.93)'):(dark?'rgba(26,30,42,.90)':'rgba(230,237,248,.92)');
  const card=new St.Widget({layout_manager:new Clutter.FixedLayout(),reactive:false,style:'background-gradient-direction:vertical;background-gradient-start:'+start+';background-gradient-end:'+end+';border:1px solid rgba(255,255,255,.24);border-radius:24px;box-shadow:0 5px 13px rgba(0,0,0,.22);'});
  card.set_size(208,208);return card;
 }
 calendar(d){
  const card=this.base(false),now=new Date(),date=new Date(now.getFullYear(),now.getMonth()+this.offset,1,12);
  const m=date.getMonth(),year=date.getFullYear(),count=new Date(year,m+1,0).getDate();
  const names=['ЯНВАРЬ','ФЕВРАЛЬ','МАРТ','АПРЕЛЬ','МАЙ','ИЮНЬ','ИЮЛЬ','АВГУСТ','СЕНТЯБРЬ','ОКТЯБРЬ','НОЯБРЬ','ДЕКАБРЬ'];
  const fg=this.dark?'#f8f9ff':'#181b23',muted=this.dark?'#b0b7c8':'#686f7b';
  const accent=this.dark?'#ff6962':'#d52324';
  this.label(card,names[m]+(now.getFullYear()!==year?' '+year:''),15,14,137,13,700,accent);
  this.button(card,'‹',147,9,21,()=>{this.offset--;this.queue();},muted);
  this.button(card,'›',173,9,21,()=>{this.offset++;this.queue();},muted);
  const week=['П','В','С','Ч','П','С','В'],first=(date.getDay()+6)%7;
  for(let i=0;i<7;i++)this.label(card,week[i],13+26*i,39,24,10,600,muted,'center');
  const rows=Math.ceil((first+count)/7),dy=rows===6?23:27,top=rows===6?57:60;
  for(let n=1;n<=count;n++){
   const ix=first+n-1,c=ix%7,x=13+c*26,y=top+Math.floor(ix/7)*dy;
   const today=!this.offset&&now.getDate()===n;
   if(today){
    const dot=new St.Widget({style:'background-color:#ff453a;border-radius:12px;'});
    dot.set_position(x+1,y-2);dot.set_size(22,22);card.add_child(dot);
   }
   this.label(card,n,x,y+1,24,13,today?700:500,today?'white':c>=5?muted:fg,'center');
  }
  return card;
 }
 weather(d){
  const card=this.base(true),data=d.service?.data,cc=data?.cc||{},days=data?.days||[];
  const valid=data?.status?.cc===2&&cc.has_temp;
  const fmt=v=>v==null||v===''?'—':d._formatTemperature(v,true).replace(/[CF]$/,'');
  const main='white',sub='#e2efff',day={Sun:'Вс',Mon:'Пн',Tue:'Вт',Wed:'Ср',Thu:'Чт',Fri:'Пт',Sat:'Сб'};
  const cond=t=>{
   for(const [k,v] of [['overcast','Пасмурно'],['partly','Переменная облачность'],['cloud','Облачно'],['snow','Снег'],['drizzle','Морось'],['rain','Дождь'],['thunder','Гроза'],['fog','Туман'],['clear','Ясно']])if(t?.toLowerCase().includes(k))return v;
   return t||'';
  };
  const icon=(code,x,y,h)=>{
   if(!code)return;
   const i=d._getIconImage(code,h,h,false);i.set_position(x,y);card.add_child(i);
  };
  this.label(card,d.displaycity||d.cityname.text||'Погода',15,12,150,15,600,main);
  this.button(card,'↻',168,7,26,()=>{if(Date.now()-Number(d.currentTime)>60000){d._refreshweathers();this.queue();}},sub);
  this.label(card,valid?fmt(cc.temperature):'—',13,26,120,43,400,main);
  if(valid)icon(cc.icon,137,31,49);
  this.label(card,valid?cond(cc.weathertext):'Данные недоступны',15,79,180,13,600,main);
  if(days[0]&&data.status.forecast===2)this.label(card,'Макс. '+fmt(days[0].maximum_temperature)+'   Мин. '+fmt(days[0].minimum_temperature),15,97,180,11,500,sub);
  const line=new St.Widget({style:'background-color:rgba(255,255,255,.22);'});line.set_size(178,1);line.set_position(15,117);card.add_child(line);
  if(data?.status?.forecast===2)for(let i=0;i<4;i++){
   const v=days[i+1];if(!v?.day)continue;
   const x=14+46*i;
   this.label(card,day[v.day]||v.day,x,122,40,11,600,sub,'center');
   icon(v.icon,x+9,136,22);
   this.label(card,fmt(v.maximum_temperature),x,159,40,12,600,main,'center');
  }
  const time=d.currentTime;
  const stamp=time?String(time.getHours()).padStart(2,'0')+':'+String(time.getMinutes()).padStart(2,'0'):'';
  this.label(card,(d.service.linkText||'Погода')+'  ·  '+stamp,12,182,182,10,500,sub,'center');
  return card;
 }
 remove(){
  for(const entry of this.cards){
   if(entry.gone)continue;
   for(const [obj,id] of entry.signals)obj.disconnect(id);
   entry.d.content.show();entry.view.destroy();
  }
  this.cards=[];
 }
 render(){
  if(!ggPreferences.widgets){if(this.minute)Loop.source_remove(this.minute);this.minute=0;this.remove();return;}
  this.dark=this.theme.get_string('name').endsWith('Dark');
  this.remove();
  const desklets=global.settings.get_strv('enabled-desklets').map(entry=>entry.split(':'));
  for(const uuid of ['calendar@deeppradhan','bbcwx@oak-wood.co.uk']){
   const id=desklets.find(entry=>entry[0]===uuid)?.[1];
   if(id==null)continue;
   let d;try{d=imports.ui.deskletManager.get_object_for_instance(id);}catch(e){continue;}
   if(!d||d._uuid!==uuid)continue;
   const view=uuid==='calendar@deeppradhan'?this.calendar(d):this.weather(d);
   const item={d,view,signals:[],gone:false};
   this.cards.push(item);
   const connect=(o,s,f)=>{if(o)item.signals.push([o,o.connect(s,f)]);};
   connect(d.actor,'destroy',()=>{item.gone=true;this.tries=0;this.queue();});
   if(uuid==='calendar@deeppradhan')connect(d.actor,'button-release-event',(_,e)=>{if(e.get_button()===1&&this.offset&&!(e.get_source() instanceof St.Button)&&!(e.get_source().get_parent() instanceof St.Button)){this.offset=0;this.queue();}return Clutter.EVENT_PROPAGATE;});
   d.content.hide();d.actor.add_child(view);
  }
  if(this.cards.length<2&&this.tries++<12)this.queue();
  if(!this.minute)this.minute=Loop.timeout_add_seconds(60,()=>{
   if(this.dead)return false;
   const now=new Date(),w=this.cards.find(c=>!c.gone&&c.d._uuid==='bbcwx@oak-wood.co.uk')?.d;
   const stamp=now.toDateString()+'|'+w?.lastupdated+'|'+w?.service?.data?.cc?.temperature+'|'+w?.displaycity;
   if(this.stamp!==stamp){this.stamp=stamp;this.queue();}
   return true;
  });
 }
 destroy(){this.dead=true;if(this.timer)Loop.source_remove(this.timer);if(this.minute)Loop.source_remove(this.minute);this.theme.disconnect(this.themeID);global.settings.disconnect(this.listID);this.remove();}
}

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

// The native window remains managed by Muffin. Only a temporary texture is deformed.
const GGMesh=imports.gi.GObject.registerClass({GTypeName:'GG27Mesh'+GLib.get_monotonic_time()},class GGMesh extends Clutter.DeformEffect {
 vfunc_modify_paint_volume(volume){
  if(!this.bounds)return false;
  volume.union_box(this.bounds);
  return true;
 }
 prepare(w,h,dx,dy,end,rows){
  this.rows=rows;this.w=w;this.h=h;this.dx=dx;this.dy=dy;this.end=end;
  this.spans=new Float32Array(rows+1);
  this.left=new Float32Array(rows+1);
  this.Y=new Float32Array(rows+1);
  this.bounds=new Clutter.ActorBox({x1:Math.min(0,w/2+dx-end/2)-2,y1:-2,x2:Math.max(w,w/2+dx+end/2)+2,y2:Math.max(h,dy)+2});
 }
 frame(t){
  // One interpolation per row. The same row values serve every column.
  for(let i=0;i<=this.rows;i++){
   const s=i/this.rows;
   let a=Math.max(0,Math.min(1,(t-.17*(1-s))/.83));
   let b=Math.max(0,Math.min(1,(t-.43*(1-s))/.56));
   const pull=a*a*(3-2*a),funnel=b*b*(3-2*b);
   this.spans[i]=this.w*(1-funnel)+this.end*funnel;
   this.left[i]=this.w*.5+this.dx*funnel-this.spans[i]*.5;
   this.Y[i]=s*this.h*(1-pull)+(this.dy+(s-1)*5)*pull;
  }
 }
 vfunc_deform_vertex(width,height,v){
  if(!this.spans||width<=0||height<=0)return;
  const i=Math.max(0,Math.min(this.rows,Math.round(v.y*this.rows/height)));
  v.x=this.left[i]+v.x/width*this.spans[i];v.y=this.Y[i];
 }
});
class GGGenie {
 constructor(){
  this.active=null;this.enabled=true;this.count=0;this.last=null;
  this.ids=['minimize','unminimize'].map((sig,i)=>global.window_manager.connect(sig,(_,actor)=>{
   try{this.start(actor,i===1);}catch(e){this.stop();global.logError(e);}
  }));
 }
 start(actor,reverse){
  if(this.active?.actor===actor){this.stop();return;}
  const w=actor.meta_window;
  if(!this.enabled||this.active||!w||actor.has_clip||w.skip_taskbar||w.is_fullscreen()||w.get_window_type()!==Meta.WindowType.NORMAL)return;
  const now=GLib.get_monotonic_time();
  if(this.restUntil&&now<this.restUntil)return;
  // Read kernel memory stall statistics only on demand, at most once in two seconds.
  if(!this.sampled||now-this.sampled>2000000){
   this.sampled=now;
   try{
    const text=imports.byteArray.toString(GLib.file_get_contents('/proc/pressure/memory')[1]);
    const full=text.match(/full avg10=([0-9.]+)/);
    if(full&&Number(full[1])>=2){this.restUntil=now+4000000;return;}
   }catch(e){}
  }
  if(reverse?Main.wm.desktop_effects_map_type!=='traditional':Main.wm.desktop_effects_minimize_type!=='traditional')return;
  if(!Main.animations_enabled||Main.modalCount||Main.screensaverController?.locked||Main.overview.visible||Main.expo.visible)return;
  const native=reverse?Main.wm._unminimizing:Main.wm._minimizing;
  const baseTime=(reverse?Main.wm.MAP_ANIMATION_TIME:Main.wm.MINIMIZE_ANIMATION_TIME)*Main.wm.window_effect_multiplier;
  if(!native?.has(actor)||!(baseTime>0&&baseTime<=200))return;
  const [ok,icon]=w.get_icon_geometry(),r=w.get_frame_rect();
  const mon=Main.layoutManager.primaryMonitor;
  if(!ok||w.get_monitor()!==mon.index||r.width<125||r.height<85||r.width*r.height>1250000)return;
  const x=icon.x+icon.width/2,y=Math.min(mon.y+mon.height-1,icon.y+icon.height*.65);
  if(x<=mon.x||x>=mon.x+mon.width||y<mon.y+.78*mon.height||y<r.y+r.height-65)return;
  // Both directions share the compositor texture. No full-size CPU readback.
  const content=actor.get_texture();
  if(!content?.get_texture())return;
  if(!content||!(content instanceof Clutter.Content))return;
  const ghost=new St.Widget({content,reactive:false,x:r.x,y:r.y,width:r.width,height:r.height});
  const mesh=new GGMesh();
  const light=now<(this.lightUntil||0)||r.width*r.height>650000;
  const rows=light?17:24;
  mesh.set_n_tiles(light?2:3,rows);
  mesh.prepare(r.width,r.height,x-r.x-r.width/2,y-r.y,Math.max(14,icon.width*.42),rows);
  mesh.frame(reverse?1:0);ghost.add_effect(mesh);
  const duration=light?(reverse?215:240):(reverse?245:275);
  const line=Clutter.Timeline.new(duration);
  const job={actor,ghost,line,frames:0,reverse,now,duration,setup:GLib.get_monotonic_time()-now};
  this.active=job;
  job.guard=Loop.timeout_add(duration+180,()=>{job.guard=0;if(this.active===job)this.stop();return false;});
  job.destroy=actor.connect('destroy',()=>{job.actor=null;if(this.active===job)this.stop();});
  line.connect('new-frame',()=>{
   if(this.active!==job)return;
   try{
    if(Main.screensaverController?.locked||Main.overview.visible||Main.expo.visible){this.stop();return;}
    mesh.frame(reverse?1-line.get_progress():line.get_progress());
    mesh.invalidate();job.frames++;
   }catch(e){this.stop();global.logError(e);}
  });
  line.connect('completed',()=>{if(this.active===job)this.stop();});
  Main.uiGroup.add_child(ghost);
  actor.set_clip(0,0,0,0);job.clipped=true;
  this.count++;line.start();
 }
 stop(){
  const job=this.active;if(!job)return;
  this.active=null;
  this.last=[job.reverse,job.frames];
  // Briefly defer to Cinnamon if the compositor missed most of the frames.
  const elapsed=(GLib.get_monotonic_time()-job.now)/1000;
  this.timing=[job.frames,Math.round(elapsed),job.duration,job.setup];
  if(job.frames<9&&elapsed>job.duration*.8)this.lightUntil=GLib.get_monotonic_time()+15000000;
  if((job.frames<6&&elapsed>job.duration*.9)||elapsed>job.duration+120)this.restUntil=GLib.get_monotonic_time()+8000000;
  if(job.actor&&job.clipped&&!job.actor.is_destroyed())job.actor.remove_clip();
  if(job.guard)Loop.source_remove(job.guard);
  if(job.actor&&job.destroy)job.actor.disconnect(job.destroy);
  job.line.stop();job.ghost.destroy();
 }
 destroy(){for(const id of this.ids)global.window_manager.disconnect(id);this.stop();}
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
   this.peek=new DockPeek();this.genie=new GGGenie();
   this.optionsFile=this.root+'/configs/effects.json';
   try{const saved=JSON.parse(imports.byteArray.toString(GLib.file_get_contents(this.optionsFile)[1]));ggPreferences={widgets:saved.widgets!==false,dock:saved.dock!==false,live:saved.live!==false,genie:saved.genie!==false};}catch(e){}
   this.genie.enabled=ggPreferences.genie;this.glassDock=new DockGlass();this.cards=new GlassCards();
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
  prepareMenus(w);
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
  if(this.cards)this.cards.destroy();if(this.glassDock)this.glassDock.destroy();if(this.peek)this.peek.destroy();if(this.genie)this.genie.destroy();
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
  this.row([['view-restore-symbolic',(ggPreferences.genie?'✓  ':'')+'Genie',()=>this.toggleEffect('genie')],['view-reveal-symbolic',(ggPreferences.live?'✓  ':'')+'Liquid Glass',()=>this.toggleEffect('live')]]);
  this.row([['view-grid-symbolic',(ggPreferences.dock?'✓  ':'')+'Стекло Dock',()=>this.toggleEffect('dock')],['view-app-grid-symbolic',(ggPreferences.widgets?'✓  ':'')+'Виджеты',()=>this.toggleEffect('widgets')]]);
  this.action('Системные настройки…',()=>spawn('cinnamon-settings'));
 }
 toggleEffect(name){
  ggPreferences[name]=!ggPreferences[name];
  this.genie.enabled=ggPreferences.genie;
  if(!this.genie.enabled)this.genie.stop();if(name==='dock')this.glassDock.measure();if(name==='widgets')this.cards.queue();
  try{GLib.file_set_contents(this.optionsFile,JSON.stringify(ggPreferences));}catch(e){global.logError(e);}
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
  if(normal&&!['Control','Apple'].includes(this.role)){
   try{if(fromApplication(this,w)){this.menu.open(true);return;}}catch(e){global.logError(e);this.menu.removeAll();}
  }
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
