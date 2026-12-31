#!/usr/bin/python3
import gi,os
for k,v in [('Gtk','3.0'),('GdkX11','3.0'),('Dbusmenu','0.4')]:gi.require_version(k,v)
from gi.repository import Gtk,GLib,Gio,Dbusmenu,GdkX11
from Xlib import display,Xatom
win=Gtk.Window(title='GoldenGate27 — DBusMenu')
win.set_default_size(710,410);win.move(285,115)
win.add(Gtk.Label(label='GoldenGate27   /   DBusMenu'))
win.connect('destroy',Gtk.main_quit)
win.realize()
server=Dbusmenu.Server.new('/GoldenGateMenu')
root=Dbusmenu.Menuitem.new()
def add(parent,label):
 node=Dbusmenu.Menuitem.new();node.property_set('label',label);parent.child_append(node);return node
file=add(root,'&File')
it=add(file,'Verify DBusMenu action')
def click(*args):
 print('DBusMenu action OK',flush=True);win.set_title('GoldenGate27 — OK')
it.connect('item-activated',click)
add(file,'Print…').property_set_bool('enabled',False)
tools=add(root,'&Tools');extra=add(tools,'Second command')
server.set_root(root)
bus=Gio.bus_get_sync(Gio.BusType.SESSION,None)
d=display.Display();x=d.create_resource_object('window',win.get_window().get_xid())
for name,value in [('SERVICE_NAME',bus.get_unique_name()),('OBJECT_PATH','/GoldenGateMenu')]:
 x.change_property(d.intern_atom('_KDE_NET_WM_APPMENU_'+name),Xatom.STRING,8,value.encode())
d.sync();win.show_all();print(os.getpid(),flush=True)
GLib.timeout_add_seconds(150,lambda:Gtk.main_quit())
Gtk.main()
