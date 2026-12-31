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
