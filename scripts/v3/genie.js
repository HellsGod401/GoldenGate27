// The native window remains managed by Muffin. Only a temporary texture is deformed.
const GGMesh=imports.gi.GObject.registerClass({GTypeName:'GG27Mesh'+GLib.get_monotonic_time()},class GGMesh extends Clutter.DeformEffect {
 vfunc_modify_paint_volume(volume){return false;}
 vfunc_deform_vertex(width,height,v){
  if(!this.geo||width<=0||height<=0)return;
  const [dx,dy,end]=this.geo;
  const t=this.phase, u=v.x/width, s=v.y/height;
  const smooth=z=>z<=0?0:z>=1?1:z*z*(3-2*z);
  // Start pulling the bottom edge before the top, then drain the last folds.
  const pull=smooth((t-.18*(1-s))/.82);
  const funnel=smooth((t-.42*(1-s))/.55);
  const span=width*(1-funnel)+end*funnel;
  v.x=width*.5+dx*funnel+(u-.5)*span;
  v.y=s*height*(1-pull)+(dy+(s-1)*5)*pull;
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
  const content=reverse?actor.get_texture():Cinnamon.util_get_content_for_window_actor(actor,r);
  if(!content||!(content instanceof Clutter.Content))return;
  const ghost=new St.Widget({content,reactive:false,x:r.x,y:r.y,width:r.width,height:r.height});
  const mesh=new GGMesh();
  mesh.set_n_tiles(3,24);mesh.geo=[x-r.x-r.width/2,y-r.y,Math.max(14,icon.width*.42)];
  mesh.phase=reverse?1:0;ghost.add_effect(mesh);
  const duration=reverse?245:275;
  const line=Clutter.Timeline.new(duration);
  const job={actor,ghost,line,frames:0,reverse,now,duration};
  this.active=job;
  job.guard=Loop.timeout_add(duration+180,()=>{job.guard=0;if(this.active===job)this.stop();return false;});
  job.destroy=actor.connect('destroy',()=>{job.actor=null;if(this.active===job)this.stop();});
  line.connect('new-frame',()=>{
   if(this.active!==job)return;
   try{
    if(Main.screensaverController?.locked||Main.overview.visible||Main.expo.visible){this.stop();return;}
    mesh.phase=reverse?1-line.get_progress():line.get_progress();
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
  if((job.frames<6&&elapsed>job.duration*.9)||elapsed>job.duration+120)this.restUntil=GLib.get_monotonic_time()+8000000;
  if(job.actor&&job.clipped&&!job.actor.is_destroyed())job.actor.remove_clip();
  if(job.guard)Loop.source_remove(job.guard);
  if(job.actor&&job.destroy)job.actor.disconnect(job.destroy);
  job.line.stop();job.ghost.destroy();
 }
 destroy(){for(const id of this.ids)global.window_manager.disconnect(id);this.stop();}
}
