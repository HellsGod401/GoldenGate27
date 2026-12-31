from pathlib import Path as P
import os
os.chdir(P(__file__).resolve().parents[2])
def read(k):return (P('scripts/v4')/k).read_text()
s=read('base.js').replace('class Bar extends',read('genie.js')+'\nclass Bar extends').replace('this.peek=new DockPeek();','this.peek=new DockPeek();this.genie=new GGGenie();').replace('if(this.peek)this.peek.destroy();','if(this.peek)this.peek.destroy();if(this.genie)this.genie.destroy();')
s=s.replace('// One tiny',read('qt.js')+'\n'+read('menus.js')+'\n'+read('glass.js')+'\n// One tiny')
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
s=s.replace('class DockPeek',read('dock.js')+'\nclass DockPeek')
s=s.replace('live:true,genie:true','live:true,genie:true,dock:true').replace('live:saved.live!==false','dock:saved.dock!==false,live:saved.live!==false')
s=s.replace("this.genie.enabled=ggPreferences.genie;","this.genie.enabled=ggPreferences.genie;this.glassDock=new DockGlass();",1)
s=s.replace('if(this.peek)this.peek.destroy();','if(this.glassDock)this.glassDock.destroy();if(this.peek)this.peek.destroy();')
s=s.replace('if(!this.genie.enabled)this.genie.stop();',"if(!this.genie.enabled)this.genie.stop();if(name==='dock')this.glassDock.measure();")
s=s.replace('class DockPeek',read('widgets.js')+'\nclass DockPeek')
s=s.replace('dock:true','dock:true,widgets:true').replace('dock:saved.dock!==false','widgets:saved.widgets!==false,dock:saved.dock!==false')
s=s.replace('this.glassDock=new DockGlass();','this.glassDock=new DockGlass();this.cards=new GlassCards();')
s=s.replace('if(this.glassDock)this.glassDock.destroy();','if(this.cards)this.cards.destroy();if(this.glassDock)this.glassDock.destroy();')
s=s.replace("if(name==='dock')this.glassDock.measure();","if(name==='dock')this.glassDock.measure();if(name==='widgets')this.cards.queue();")
s=s.replace("  this.action('Системные настройки…',()=>spawn", """  this.row([['view-grid-symbolic',(ggPreferences.dock?'✓  ':'')+'Стекло Dock',()=>this.toggleEffect('dock')],['view-app-grid-symbolic',(ggPreferences.widgets?'✓  ':'')+'Виджеты',()=>this.toggleEffect('widgets')]]);
  this.action('Системные настройки…',()=>spawn""")
target=P('applets/goldengate@local/applet.js')
temp=target.with_suffix('.tmp')
temp.write_text(s)
temp.replace(target)
