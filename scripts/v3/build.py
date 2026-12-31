from pathlib import Path as P
import os
os.chdir(P(__file__).resolve().parents[2])
def read(k):return (P('scripts/v3')/k).read_text()
s=read('base.js').replace('class Bar extends',read('genie.js')+'\nclass Bar extends').replace('this.peek=new DockPeek();','this.peek=new DockPeek();this.genie=new GGGenie();').replace('if(this.peek)this.peek.destroy();','if(this.peek)this.peek.destroy();if(this.genie)this.genie.destroy();')
s=s.replace('// One tiny',read('menus.js')+'\n'+read('glass.js')+'\n// One tiny')
s=s.replace("  let name='Finder';","  prepareMenus(w);\n  let name='Finder';")
s=s.replace('  switch(this.role){',"""  if(normal&&!['Control','Apple'].includes(this.role)){
   try{if(fromApplication(this,w)){this.menu.open(true);return;}}catch(e){global.logError(e);this.menu.removeAll();}
  }
  switch(this.role){""")
s=s.replace(' parent.insert_child_below(bg,actor);',""" parent.insert_child_below(bg,actor);
 if(ggPreferences.live)try{watchGlass(bg,tiny,x,y,w,h);}catch(e){global.logError(e);}""")
s=s.replace('const roles=',"""let ggPreferences={live:true,genie:true};
const roles=""")
s=s.replace('this.peek=new DockPeek();this.genie=new GGGenie();',"""this.peek=new DockPeek();this.genie=new GGGenie();
   this.optionsFile=this.root+'/configs/effects.json';
   try{const saved=JSON.parse(imports.byteArray.toString(GLib.file_get_contents(this.optionsFile)[1]));ggPreferences={live:saved.live!==false,genie:saved.genie!==false};}catch(e){}
   this.genie.enabled=ggPreferences.genie;""")
s=s.replace("  this.action('Системные настройки…',()=>spawn", """  this.row([['view-restore-symbolic',(ggPreferences.genie?'✓  ':'')+'Genie',()=>this.toggleEffect('genie')],['view-reveal-symbolic',(ggPreferences.live?'✓  ':'')+'Liquid Glass',()=>this.toggleEffect('live')]]);
  this.action('Системные настройки…',()=>spawn""")
s=s.replace(' on_applet_clicked(){',""" toggleEffect(name){
  ggPreferences[name]=!ggPreferences[name];
  this.genie.enabled=ggPreferences.genie;
  if(!this.genie.enabled)this.genie.stop();
  try{GLib.file_set_contents(this.optionsFile,JSON.stringify(ggPreferences));}catch(e){global.logError(e);}
 }
 on_applet_clicked(){""")
target=P('applets/goldengate@local/applet.js')
temp=target.with_suffix('.tmp')
temp.write_text(s)
temp.replace(target)
