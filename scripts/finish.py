from pathlib import Path as P
import shutil,re,os
os.chdir(P(__file__).resolve().parents[1])
for mode in ('Dark','Light'):
 dark=mode=='Dark'
 n='GoldenGate27-'+mode
 t=P('themes')/n
 fg,edge,bg,top,bottom,accent=('#fafafa','rgba(255,255,255,.21)','#202125','rgba(56,58,66,.77)','rgba(29,30,37,.79)','#0a84ff') if dark else ('#17181b','rgba(255,255,255,.8)','#ffffff','rgba(255,255,255,.84)','rgba(229,233,242,.81)','#007aff')
 tile='rgba(255,255,255,.115)' if dark else 'rgba(255,255,255,.62)'
 panel='rgba(16,23,38,.22)' if dark else 'rgba(247,249,255,.22)'
 sidebar='#292c34' if dark else '#e9eef6'
 header='#28292d' if dark else '#f7f8fb'
 text='#e9e9ee' if dark else '#30313a'
 rim='rgba(255,255,255,.075)' if dark else 'rgba(0,0,0,.065)'
 css=f"""
/* Golden Gate 27.2 */
#panel.panel-top {{background-color:{panel};box-shadow:0 1px 1px rgba(0,0,0,.09);}}
#panelLeft .applet-box {{padding:0 7px;}}
#panelRight .applet-box {{padding:0 5px;}}
#panel .applet-box:checked {{background-color:rgba(127,136,155,.40);}}
.menu.gg-dropdown, .menu.gg-controls, .gg-preview {{
 background-gradient-direction:vertical;
 background-gradient-start:{top};background-gradient-end:{bottom};
 background-color:{top};border-radius:16px;border:1px solid {edge};
 box-shadow:0 7px 19px rgba(0,0,0,.23);color:{fg};}}
.menu.gg-dropdown .popup-menu-item {{min-width:176px;padding:5px 12px;border-radius:8px;}}
.menu.gg-controls .popup-menu-content {{padding:8px;}}
.menu.gg-controls .popup-menu-item {{padding:5px 7px;spacing:8px;}}
.gg-tile {{padding:12px 10px;border:1px solid {edge};background-color:{tile};border-radius:16px;transition-duration:130;color:{fg};}}
.gg-tile:hover {{background-color:{accent};color:white;}}
.gg-preview {{padding:7px;spacing:6px;background-color:{header};border-radius:14px;}}
.menu.gg-controls .popup-slider-menu-item {{-slider-height:12px;-slider-border-width:0px;-slider-handle-radius:7px;-slider-background-color:rgba(130,135,150,.30);-slider-active-background-color:{accent};-slider-border-radius:6px;}}
"""
 f=t/'cinnamon/cinnamon.css'
 f.write_text(f.read_text().split('/* Golden Gate 27.2 */')[0]+css)
 gtk=f"""
/* Golden Gate 27.2 */
.nemo-window .nemo-places-sidebar, .nemo-window .places-treeview.view, .nemo-window .places-treeview {{background-color:{sidebar}; color:{text};}}
.nemo-window .places-treeview {{-GtkTreeView-vertical-separator:8; -GtkTreeView-horizontal-separator:8; font-size:9.6pt;}}
.nemo-window .places-treeview.view:selected, .nemo-window .places-treeview .cell:selected {{background-image:none;background-color:alpha({accent},.26);color:{fg};border-radius:8px;}}
.nemo-window .places-treeview.view:hover {{background-color:{rim};border-radius:8px;}}
.nemo-window widget .toolbar, .nemo-window toolbar, .nemo-window .primary-toolbar {{
 background-image:linear-gradient(to bottom,{header},{header});border:none;box-shadow:inset 0 -1px {rim};padding:4px 7px;}}
.nemo-window .toolbar button, .nemo-window toolbar button, .nemo-window .path-bar button, .nemo-window widget .toolbar button, .nemo-window .toolbar .linked button, .nemo-window .path-bar .linked button {{
 background-image:none;background-color:transparent;border:0;box-shadow:none;border-radius:9px;min-height:26px; padding:2px 6px; color:{text};}}
.nemo-window .toolbar button:hover, .nemo-window .toolbar button:checked, .nemo-window .path-bar button:checked, .nemo-window widget .toolbar button:hover, .nemo-window widget .toolbar button:checked {{background-color:{rim};color:{fg};}}
.nemo-window .toolbar button:disabled {{color:alpha({text},.45);}}
.nemo-window .nemo-window-pane .view {{background-color:{bg};}}
.nemo-window .nemo-window-pane .view:selected {{background-color:{accent};color:white;}}
.nemo-window notebook > header {{background:{header};padding:3px;}}
.nemo-window notebook > header tab {{border-radius:7px;box-shadow:none;}}
.nemo-window notebook > header tab:checked {{background-color:{rim};box-shadow:none;}}
filechooser placessidebar, filechooser .sidebar {{background-color:{sidebar};}}
filechooser placessidebar row {{padding:4px 8px; margin:1px 6px; border-radius:8px;}}
filechooser placessidebar row:selected {{background-color:alpha({accent},.24);color:{fg};}}
"""
 for f in (t/'gtk-3.0').glob('*.css'):
  f.write_text(f.read_text().split('/* Golden Gate 27.2 */')[0]+gtk)
 icon=P('icons')/n/'scalable/apps'
 for alias in ['system-file-manager','nemo','org.nemo.Nemo']:
  shutil.copyfile('configs/finder.svg',icon/(alias+'.svg'))
 for alias in ['user-trash','user-trash-full']:
  src=(P.home()/'.local/share/icons/WhiteSur/places/scalable'/(alias+'.svg')).read_text()
  stroke='#fff' if dark else '#1c2633'
  (icon/(alias+'.svg')).write_text(src.replace('</svg>',f'<path d="M1.5 6V58" stroke="{stroke}" stroke-opacity=".48" stroke-width="1.5"/></svg>'))
 dock=P('dock')/n/'dock.theme'
 values=dict(TopRoundness=20,BottomRoundness=20,OuterStrokeColor='4;;12;;30;;61',InnerStrokeColor='255;;255;;255;;134' if dark else '255;;255;;255;;213',FillStartColor='100;;112;;137;;155' if dark else '255;;255;;255;;190',FillEndColor='35;;41;;56;;154' if dark else '208;;219;;236;;164',TopPadding=1.65,BottomPadding=2.2,HorizPadding=2.35,ItemPadding=1.8,IconShadowSize=1.2,IndicatorSize=4.3,ClickTime=190,SlideTime=180,HideTime=195)
 s=dock.read_text()
 for k,v in values.items():s=re.sub('^'+k+'=.*',k+'='+str(v),s,flags=re.M)
 dock.write_text(s)
