#!/usr/bin/python3
import json,subprocess,sys
from pathlib import Path
from gi.repository import Gio,GLib
from xml.etree import ElementTree
R=Path(__file__).resolve().parents[1]
def get(s,k):return Gio.Settings.new(s).get_value(k).unpack()
name=get('org.cinnamon.theme','name')
assert name in ['GoldenGate27-Glass-Dark','GoldenGate27-Glass-Light']
assert get('org.cinnamon.desktop.interface','gtk-theme')==name
assert get('org.cinnamon.desktop.wm.preferences','theme')==name
assert get('org.cinnamon.desktop.interface','icon-theme')==name.replace('-Glass','')
print(name)
for path in R.glob('themes/*/metacity-1/metacity-theme-3.xml'):
 ElementTree.parse(path)
print('Metacity XML OK')
for f in (R/'applets').glob('*/metadata.json'):json.loads(f.read_text())
assert len([a for a in get('org.cinnamon','enabled-applets') if 'goldengate@local' in a])==9
assert get('org.nemo.window-state','start-with-sidebar')
assert get('org.cinnamon.desktop.interface','font-name')=='Inter 10'
for p in ['cinnamon','plank']:subprocess.run(['pgrep','-x',p],check=True,stdout=subprocess.DEVNULL)
print('Panel, Nemo, Inter, Cinnamon, Plank OK')
for i in [3,4]:
 check=subprocess.run([sys.executable,'tests/css.py',str(i)],capture_output=True,check=True)
 assert not check.stdout,check.stdout
 print('GTK',i,'OK')
