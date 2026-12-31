// Only watch damage while this menu covers the active window. Never sample the menu itself.
function watchGlass(bg,tiny,x,y,w,h){
 const source=global.display.focus_window?.get_compositor_private();
 if(!source||source.meta_window.get_window_type()!==Meta.WindowType.NORMAL||!source.visible||source.meta_window.minimized)return;
 if(source.scale_x!==1||source.scale_y!==1)return;
 let left=Math.max(x,Math.ceil(source.x)),top=Math.max(y,Math.ceil(source.y));
 let right=Math.min(x+w,Math.floor(source.x+source.width)),bottom=Math.min(y+h,Math.floor(source.y+source.height));
 const width=right-left,height=bottom-top;
 if(width<32||height<32||width*height>175000)return;
 const clip=new imports.gi.cairo.RectangleInt({x:Math.round(left-source.x),y:Math.round(top-source.y),width,height});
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
   const surface=source.get_image(clip);
   if(!surface){clear();return false;}
   let part=Gdk.pixbuf_get_from_surface(surface,0,0,width,height);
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
