import gi,sys,pathlib
gi.require_version('Gtk',sys.argv[1]+'.0')
from gi.repository import Gtk
for p in pathlib.Path('themes').glob('*/gtk-'+sys.argv[1]+'.0/*.css'):
 c=Gtk.CssProvider()
 c.connect('parsing-error',lambda obj,sec,err:print(p,err.message))
 c.load_from_path(str(p.resolve()))
