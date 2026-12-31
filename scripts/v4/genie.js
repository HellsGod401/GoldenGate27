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
