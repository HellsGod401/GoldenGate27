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
