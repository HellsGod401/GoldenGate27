#!/usr/bin/python3
import gi,os
gi.require_version('Gtk','3.0')
from gi.repository import Gtk,Gio,GLib,Gdk
a=Gtk.Application(application_id='local.goldengate.MenuProbe')
def activate(a):
 Gtk.Settings.get_default().set_property('gtk-shell-shows-menubar',True)
 w=Gtk.ApplicationWindow(application=a,title='GoldenGate27 — GTK')
 w.set_default_size(876,484);w.move(30,40)
 bar=Gio.Menu();file=Gio.Menu()
 cmd=Gio.SimpleAction.new('probe',None)
 def clicked(*args):
  print('Native action OK',flush=True)
  w.set_title('GoldenGate27 — OK')
 cmd.connect('activate',clicked)
 w.add_action(cmd)
 file.append('Verify GTK action','win.probe')
 file.append('Second action','win.probe')
 bar.append_submenu('_File',file)
 a.set_menubar(bar)
 box=Gtk.DrawingArea()
 def draw(widget,cr):
  import math
  t=GLib.get_monotonic_time()/1000000
  grad=__import__('cairo').LinearGradient(0,0,860,460)
  grad.add_color_stop_rgb(0,.15,.25+.2*math.sin(4*t),.78)
  grad.add_color_stop_rgb(.55,.28,.7,.96)
  grad.add_color_stop_rgb(1,.74,.34,.81)
  cr.set_source(grad);cr.paint()
  cr.set_source_rgba(1,1,1,.85);cr.select_font_face('Inter');cr.set_font_size(37)
  cr.move_to(265,232);cr.show_text('GoldenGate27')
  cr.set_font_size(17);cr.move_to(269,276);cr.show_text('Cinnamon   /   GTK 3')
 box.connect('draw',draw);w.add(box);w.show_all()
 def refresh():
  box.queue_draw();return True
 GLib.timeout_add(360,refresh)
 GLib.timeout_add_seconds(150,lambda:a.quit())
 print(os.getpid(),flush=True)
a.connect('activate',activate);a.run([])
