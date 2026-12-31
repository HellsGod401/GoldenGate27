#!/usr/bin/python3
"""A standalone GTK application. No shell extensions or compositor hooks."""
from pathlib import Path
import math
import unicodedata
import gi

gi.require_version("Gtk", "3.0")
gi.require_version('Gdk', '3.0')
from gi.repository import Gdk, GdkPixbuf, Gio, GLib, Gtk, Pango

HERE = Path(__file__).resolve().parent
ID = 'org.goldengate27.Launchpad'


def normalized(text):
    return unicodedata.normalize("NFKC", text).casefold().replace('ё', 'е')


def applications():
    favorites = Gio.Settings.new('org.cinnamon').get_strv('favorite-apps')
    ranks = {app_id: pos for pos, app_id in enumerate(favorites)}
    result = []
    for app in Gio.AppInfo.get_all():
        if not app.should_show() or not app.get_id() or app.get_id() == ID + '.desktop':
            continue
        name = app.get_display_name()
        terms = [name, app.get_name(), app.get_id(), app.get_generic_name(), *app.get_keywords()]
        result.append((app, name, normalized(' '.join(filter(None, terms)))))
    return sorted(result, key=lambda row: (ranks.get(row[0].get_id(), len(favorites)), row[1].casefold()))


class Launchpad(Gtk.Application):
    def __init__(self):
        super().__init__(application_id=ID)
        self.window = None

    def do_activate(self):
        if self.window:
            self.window.destroy()
            return
        window = self.window = Gtk.ApplicationWindow(application=self, title="Launchpad")
        window.set_decorated(False)
        window.set_skip_taskbar_hint(True)
        window.set_skip_pager_hint(True)
        window.set_keep_above(True)
        window.set_role('goldengate-launchpad')
        window.connect('key-press-event', self.on_key)
        window.connect('scroll-event', self.on_scroll)
        window.connect('button-press-event', self.background_click)
        window.add_events(Gdk.EventMask.BUTTON_PRESS_MASK | Gdk.EventMask.SCROLL_MASK |
                          Gdk.EventMask.SMOOTH_SCROLL_MASK)
        display = window.get_display()
        monitor = display.get_primary_monitor() or display.get_monitor(0)
        geometry = monitor.get_geometry()
        width, height = geometry.width, geometry.height
        window.move(geometry.x, geometry.y)
        window.set_default_size(width, height)
        window.fullscreen()
        self.cols = max(2, min(8, width // 175))
        self.rows = max(1, min(5, (height - 145) // 135))
        self.cell_w = min(186, (width - 72) // self.cols)
        self.cell_h = min(159, (height - 132) // self.rows)
        self.icon_size = min(88, self.cell_h - 49, self.cell_w - 35)
        self.capacity = self.cols * self.rows
        self.last_scroll = 0
        self.scroll = 0
        self.apps = applications()
        self.matches = self.apps

        css = Gtk.CssProvider()
        css.load_from_path(str(HERE / 'style.css'))
        Gtk.StyleContext.add_provider_for_screen(window.get_screen(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        window.set_name('launchpad')
        dark = Gio.Settings.new('org.cinnamon.theme').get_string('name').endswith('Dark')
        window.get_style_context().add_class('dark' if dark else 'light')

        overlay = Gtk.Overlay()
        window.add(overlay)
        # One small, softly scaled image per invocation, never an image of open windows.
        wallpaper = GdkPixbuf.Pixbuf.new_from_file_at_scale(
            str(HERE.parent / 'wallpapers/night.jpg'), 42, 27, False)
        canvas = Gtk.DrawingArea()
        canvas.connect('draw', self.draw_wallpaper, wallpaper)
        overlay.add(canvas)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=14,
                      halign=Gtk.Align.CENTER, valign=Gtk.Align.CENTER)
        overlay.add_overlay(box)
        self.entry = Gtk.SearchEntry(placeholder_text="Поиск приложений", halign=Gtk.Align.CENTER)
        self.entry.set_size_request(min(width - 100, 342), 38)
        self.entry.connect('changed', self.filter_apps)
        self.entry.connect('activate', lambda *_: self.activate_first())
        box.pack_start(self.entry, False, False, 0)
        self.grid = Gtk.Grid(row_homogeneous=True, column_homogeneous=True)
        self.grid.set_size_request(self.cell_w * self.cols, self.cell_h * self.rows)
        box.pack_start(self.grid, False, False, 0)
        self.pages = Gtk.Box(spacing=2, halign=Gtk.Align.CENTER)
        box.pack_start(self.pages, False, False, 0)
        self.render(0)
        window.show_all()
        self.entry.grab_focus()

    def draw_wallpaper(self, canvas, cr, pixbuf):
        cr.scale(canvas.get_allocated_width() / pixbuf.get_width(),
                 canvas.get_allocated_height() / pixbuf.get_height())
        Gdk.cairo_set_source_pixbuf(cr, pixbuf, 0, 0)
        cr.get_source().set_extend(3)  # CAIRO_EXTEND_PAD
        cr.paint_with_alpha(.48)

    def filter_apps(self, entry):
        terms = normalized(entry.get_text()).split()
        self.matches = [row for row in self.apps if all(t in row[2] for t in terms)]
        self.render(0)

    def render(self, page):
        count = max(1, math.ceil(len(self.matches) / self.capacity))
        if not 0 <= page < count:
            return
        self.page = page
        for parent in (self.grid, self.pages):
            for child in parent.get_children():
                child.destroy()
        self.buttons = []
        start = page * self.capacity
        for index, (app, name, _) in enumerate(self.matches[start:start + self.capacity]):
            button = Gtk.Button(relief=Gtk.ReliefStyle.NONE, tooltip_text=name)
            button.get_style_context().add_class('tile')
            button.get_accessible().set_name(name)
            content = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8, valign=Gtk.Align.CENTER)
            icon = Gtk.Image.new_from_gicon(app.get_icon() or Gio.ThemedIcon.new('application-x-executable'),
                                           Gtk.IconSize.DIALOG)
            icon.set_pixel_size(self.icon_size)
            content.add(icon)
            label = Gtk.Label(label=name, max_width_chars=16, ellipsize=Pango.EllipsizeMode.END)
            content.add(label)
            button.add(content)
            button.connect('clicked', self.launch, app)
            self.buttons.append(button)
            self.grid.attach(button, index % self.cols, index // self.cols, 1, 1)
        if not self.buttons:
            self.grid.attach(Gtk.Label(label='Приложения не найдены'), 0, 0, self.cols, self.rows)
        else:
            for index in range(len(self.buttons), self.capacity):
                self.grid.attach(Gtk.Box(), index % self.cols, index // self.cols, 1, 1)
        for i in range(count):
            dot = Gtk.Button(label='●', relief=Gtk.ReliefStyle.NONE, can_focus=False)
            dot.get_style_context().add_class('current' if page == i else 'dot')
            dot.get_accessible().set_name(f'Страница {i + 1}')
            dot.connect('clicked', lambda _, target=i: self.render(target))
            self.pages.add(dot)
        self.grid.show_all()
        self.pages.show_all()
        self.entry.grab_focus()

    def background_click(self, window, event):
        if event.button == 1 and isinstance(Gtk.get_event_widget(event), (Gtk.DrawingArea, Gtk.ApplicationWindow)):
            window.destroy()
            return True
        return False

    def on_scroll(self, window, event):
        now = GLib.get_monotonic_time()
        if now - self.last_scroll < 240000:
            return True
        if event.direction == Gdk.ScrollDirection.SMOOTH:
            _, dx, dy = event.get_scroll_deltas()
            self.scroll += dx if abs(dx) > abs(dy) else dy
            if abs(self.scroll) < 1:
                return True
            step = 1 if self.scroll > 0 else -1
            self.scroll = 0
        else:
            step = 1 if event.direction in (Gdk.ScrollDirection.DOWN, Gdk.ScrollDirection.RIGHT) else -1
        self.last_scroll = now
        self.render(self.page + step)
        return True

    def on_key(self, window, event):
        key = event.keyval
        focus = window.get_focus()
        if key == Gdk.KEY_Escape:
            window.destroy()
        elif key in (Gdk.KEY_Page_Down, Gdk.KEY_Page_Up):
            self.render(self.page + (1 if key == Gdk.KEY_Page_Down else -1))
        elif focus is self.entry and key == Gdk.KEY_Down and self.buttons:
            self.buttons[0].grab_focus()
        elif focus in self.buttons and key == Gdk.KEY_Up and self.buttons.index(focus) < self.cols:
            self.entry.grab_focus()
        else:
            return False
        return True

    def activate_first(self):
        if self.buttons:
            self.buttons[0].clicked()

    def launch(self, button, app):
        try:
            app.launch([], self.window.get_display().get_app_launch_context())
        except GLib.Error as error:
            dialog = Gtk.MessageDialog(transient_for=self.window, modal=True,
                                       message_type=Gtk.MessageType.ERROR, buttons=Gtk.ButtonsType.CLOSE,
                                       text=error.message)
            dialog.run()
            dialog.destroy()
        else:
            self.window.destroy()


if __name__ == '__main__':
    raise SystemExit(Launchpad().run(None))
