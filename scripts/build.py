from pathlib import Path as P
import re, shutil, os
from PIL import Image,ImageOps,ImageFilter
os.chdir(P(__file__).resolve().parents[1])
wall=ImageOps.fit(Image.open('wallpapers/night.jpg').convert('RGB'),(1366,768))
glass=wall.filter(ImageFilter.GaussianBlur(14))
for mode in ('Dark','Light'):
 d=mode=='Dark'
 name='GoldenGate27-'+mode
 t=P('themes')/name
 base=P('/usr/share/themes')/('Mint-Y-Dark-Blue' if d else 'Mint-Y-Blue')
 shutil.copytree(base,t,dirs_exist_ok=True,symlinks=True,ignore=shutil.ignore_patterns('xfwm4','openbox-3'))
 (t/'index.theme').write_text(f"""[Desktop Entry]
Type=X-GNOME-Metatheme
Name=GoldenGate27-Glass-{mode}
[X-GNOME-Metatheme]
GtkTheme=GoldenGate27-Glass-{mode}
MetacityTheme=GoldenGate27-Glass-{mode}
IconTheme={name}
CursorTheme=WhiteSur-cursors
ButtonLayout=close,minimize,maximize:
""")
 fg,bg,bar,side,edge,pop,accent=('#f7f7fa','#252529','#303035','#292a30','rgba(255,255,255,.16)','rgba(37,38,44,.94)','#0a84ff') if d else ('#1c1c1e','#f6f6f8','#fbfbfd','#eaeaf0','rgba(15,18,30,.13)','rgba(250,250,253,.94)','#007aff')
 css=f"""
@define-color theme_selected_bg_color {accent};
@define-color accent_bg_color {accent};
@define-color window_bg_color {bg};
@define-color headerbar_bg_color {bar};
@define-color sidebar_bg_color {side};
headerbar, .titlebar {{ background-image: linear-gradient(to bottom,{bar},{bg}); color:{fg}; border-bottom:1px solid {edge}; min-height:34px; }}
headerbar button, toolbar button, button, entry, spinbutton, searchentry {{border-radius:8px; transition:background-color 140ms ease;}}
headerbar button:hover, toolbar button:hover {{background-color:alpha(currentColor,.09);}}
button.suggested-action, switch:checked, scale highlight, progressbar progress, selection {{background-image:none;background-color:{accent};color:white;}}
popover > contents {{background-color:{pop}; border:1px solid {edge};border-radius:15px; padding:5px;}}
modelbutton, list row, .sidebar row {{border-radius:7px;}}
.sidebar, placessidebar, filechooser .sidebar {{background-color:{side};color:{fg};}}
.sidebar row:selected, placessidebar row:selected {{background-color:alpha(currentColor,.12);color:{fg};}}
tooltip {{border-radius:9px;}}
"""
 for cls,c in [('close','#ff5f57'),('minimize','#febc2e'),('maximize','#28c840')]:
  css+=f"""
button.titlebutton.{cls}, .titlebar button.titlebutton.{cls}.{cls}, headerbar button.titlebutton.{cls}, .titlebar button.titlebutton.{cls}, .titlebar button.titlebutton.{cls}:backdrop, windowcontrols button.{cls}, windowcontrols button.{cls}:backdrop, windowcontrols button.{cls}:hover, .titlebar button.titlebutton.{cls}:hover {{
 min-width:14px;min-height:14px;padding:0;margin:0 1px;border:0;border-radius:50%;
 background-size:14px 14px;background-position:center;background-repeat:no-repeat;background-image:radial-gradient(circle closest-side,{c} 85%,transparent 98%);background-color:transparent;
 box-shadow:none;color:transparent;text-shadow:none;-gtk-icon-shadow:none;}}
headerbar button.titlebutton.{cls}:hover, .titlebar button.titlebutton.{cls}:hover, windowcontrols button.{cls}:hover {{color:rgba(30,20,20,.75);}}
"""
 for v in ['gtk-3.0','gtk-4.0','libadwaita-1.9','libadapta-1.5']:
  for f in (t/v).glob('*.css'):
   if f.is_symlink(): continue
   extra=css
   if v=='gtk-3.0':
    extra+=f"""
decoration {{border-radius:12px;box-shadow:0 6px 18px rgba(0,0,0,.24);}}
menu, popover {{border:1px solid {edge};border-radius:13px;background-color:{pop}; padding:5px;}}
menu menuitem {{border-radius:6px;padding:4px 9px;}}
menu menuitem:hover {{color:white;background-color:{accent};}}
.nemo-window .places-treeview, .nemo-window .nemo-places-sidebar {{background-color:{side};color:{fg};}}
.nemo-window .places-treeview {{-GtkTreeView-vertical-separator:10;}}
.nemo-window .places-treeview .cell:selected {{background-color:alpha(currentColor,.13);color:{fg};border-radius:7px;}}
.nemo-window toolbar, filechooser toolbar {{padding:3px 6px;background-color:{bar};border-bottom:1px solid {edge};}}
.nemo-window toolbar button {{min-height:23px;min-width:24px;padding:2px 4px;}}
.nemo-window .nemo-canvas-item:selected, iconview.view.cell:selected {{border-radius:7px;background-color:{accent};color:white;}}
.nemo-window statusbar {{font-size:9pt;}}
.nemo-window toolbar .linked button, .nemo-window toolbar .path-bar button {{background-image:none;background-color:transparent;border-color:transparent;box-shadow:none;border-radius:8px;}}
.nemo-window toolbar .linked button:checked, .nemo-window toolbar .linked button:hover {{background-color:alpha(currentColor,.09);}}
.nemo-window .nemo-window-pane .view {{background-color:{bg};}}
.nemo-window .nemo-window-pane .view:selected {{background-color:{accent};color:white;}}
notebook > header tab:checked {{box-shadow: inset 0 -2px {accent};}}
"""
   raw=f.read_text()
   if v=='gtk-3.0':
    raw=re.sub(r'headerbar button.titlebutton.close,\s*.titlebar button.titlebutton.close \{.*?\}', '',raw,flags=re.S)
    raw=re.sub(r'@define-color wm_button_close_bg [^;]+;', '@define-color wm_button_close_bg #ff5f57;',raw)
   f.write_text(raw+extra)
 ct=t/'cinnamon'
 top=Image.blend(glass.crop((0,0,1366,26)),Image.new('RGB',(1366,26),bar),.33 if d else .83).convert('RGBA')
 top.putalpha(210);top.save(ct/'glass.png')
 with (ct/'cinnamon.css').open('a') as f:f.write(f"""
stage {{font-family: Inter, sans-serif; font-size:10pt;}}
#panel.panel-top {{background-image:url("glass.png");background-size:cover;background-color:rgba(30,32,38,.10);color:{fg};font-weight:normal;box-shadow:0 1px 2px rgba(0,0,0,.14);}}
#panelLeft, #panelRight {{spacing:0px;}}
#panel .applet-box {{padding:0 6px;border-radius:7px;color:{fg};transition-duration:130;}}
#panel .applet-box:hover, #panel .applet-box:checked {{background-color:{edge};color:{fg};}}
#panel .applet-label {{font-family:Inter;font-size:13px;color:{fg};font-weight:normal;}}
.menu, .menu-top, .menu-bottom, .popup-sub-menu, .gg-card, .notification, #notification, .osd-window, .switcher-list, .modal-dialog {{
 border-radius:16px; background-color:{pop};color:{fg}; border:1px solid {edge}; box-shadow:0 6px 16px rgba(0,0,0,.24);}}
.popup-menu-content {{padding:6px;}}
.popup-menu-item {{border-radius:7px; padding:5px 12px;spacing:9px;}}
.popup-menu-item:active, .menu-application-button-selected, .menu-category-button-selected, .switcher-list .item-box:selected {{background-color:{accent};color:white;border-radius:7px;}}
.popup-slider-menu-item {{-slider-height:8px;-slider-active-background-color:{accent};-slider-border-radius:4px;}}
.gg-tile {{padding:11px 12px; border-radius:12px; background-color:{edge};color:{fg};}}
.gg-tile:hover {{background-color:{accent};color:white;}}
""")
 wm=t/'metacity-1'
 if wm.exists():shutil.rmtree(wm)
 shutil.copytree('/usr/share/themes/Mint-Y/metacity-1',wm)
 xml=wm/'metacity-theme-3.xml'
 s=xml.read_text().replace('name="button_width" value="32"','name="button_width" value="20"').replace('rounded_top_left="8" rounded_top_right="8"','rounded_top_left="12" rounded_top_right="12"')
 for k,col,mark in [('close','#ff5f57','M4 4L10 10M4 10L10 4'),('minimize','#febc2e','M3 7H11'),('maximize','#28c840','M4 9V4H9M5 10H10V5'),('unmaximize','#28c840','M4 4L10 10M4 10L10 4')]:
  for state in ['focused','focused_pressed','focused_prelight','unfocused']:
   fn=k+state+'.svg'
   symbol=f'<path d="{mark}" fill="none" stroke="#432e2b" stroke-width="1.25"/>' if '_' in state else ''
   (wm/fn).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14"><circle cx="7" cy="7" r="6.3" fill="{col}" stroke="#000" stroke-opacity=".09"/>{symbol}</svg>')
   tag=f'<draw_ops name="{k}_{state}">'
   s=re.sub(tag+'.*?</draw_ops>',tag+f'<image filename="{fn}" x="(width-14)/2" y="(height-14)/2" width="14" height="14"/></draw_ops>',s,flags=re.S)
 xml.write_text(s.replace('version="<','version="&lt;').replace('<name>Mint-Y</name>',f'<name>GoldenGate27-Glass-{mode}</name>'))
 dock=P('dock')/name;dock.mkdir(exist_ok=True)
 s=P('/usr/share/plank/themes/Default/dock.theme').read_text()
 vals=dict(TopRoundness=21,BottomRoundness=21,LineWidth=1,OuterStrokeColor='10;;10;;20;;52',InnerStrokeColor='255;;255;;255;;103',FillStartColor='81;;84;;98;;177' if d else '255;;255;;255;;205',FillEndColor='35;;36;;46;;166' if d else '215;;222;;235;;176',HorizPadding=2.2,TopPadding=1.3,BottomPadding=2.1,ItemPadding=1.6,IndicatorSize=4.5,HideTime=210,SlideTime=190,ItemMoveTime=230,LaunchBounceTime=440)
 for key,val in vals.items():s=re.sub('^'+key+'=.*',key+'='+str(val),s,flags=re.M)
 (dock/'dock.theme').write_text(s)
 icon=P('icons')/name/'scalable/apps';icon.mkdir(parents=True,exist_ok=True)
 (icon.parents[1]/'index.theme').write_text(f"""[Icon Theme]
Name={name}
Inherits=WhiteSur-{mode.lower()},WhiteSur,hicolor
Directories=scalable/apps
[scalable/apps]
Size=64
MinSize=16
MaxSize=512
Type=Scalable
Context=Applications
""")
 for alias,src in [('velocitty','terminal'),('clockenstein-calendar','calendar'),('chatgpt','openai')]:
  shutil.copyfile(P.home()/'.local/share/icons/WhiteSur/apps/scalable'/f'{src}.svg',icon/(alias+'.svg'))
import runpy
runpy.run_path('scripts/finish.py')
