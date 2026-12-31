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
   const img=a.get_texture().get_image(new imports.gi.cairo.RectangleInt({x:0,y:height-34,width,height:1}));
   if(!img){this.hide();return;}
   const px=Gdk.pixbuf_get_from_surface(img,0,0,width,1);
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
   const ax=Math.round(a.x),ay=Math.round(a.y),l=Math.max(x,ax),t=Math.max(y,ay);
   const width=Math.min(x+w,ax+Math.floor(a.width))-l,height=Math.min(y+h,ay+Math.floor(a.height))-t;
   if(width<6||height<6)continue;
   const tx=Math.max(0,Math.round((l-x)*scaleX)),ty=Math.max(0,Math.round((t-y)*scaleY));
   const tw=Math.min(W-tx,Math.round(width*scaleX)),th=Math.min(H-ty,Math.round(height*scaleY));
   if(tw<1||th<1)continue;
   const surface=a.get_texture()?.get_image(new imports.gi.cairo.RectangleInt({x:l-ax,y:t-ay,width,height}));
   if(!surface)continue;
   const src=Gdk.pixbuf_get_from_surface(surface,0,0,width,height);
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
