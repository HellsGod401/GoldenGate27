"""Install or remove the standalone Launchpad without reloading Cinnamon."""
import os
from pathlib import Path
import sys
import time
from gi.repository import Gio, GLib

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / 'launchpad/launchpad.py'
DESKTOP = Path(GLib.get_user_data_dir()) / 'applications/org.goldengate27.Launchpad.desktop'
ITEM = Path(GLib.get_user_config_dir()) / 'plank/dock1/launchers/gg27-apps.dockitem'
STATE = ROOT / 'backups/launchpad'
KEY = 'custom-gg27-launchpad'
KEYS = Gio.Settings.new('org.cinnamon.desktop.keybindings')
SHORTCUT = Gio.Settings.new_with_path('org.cinnamon.desktop.keybindings.custom-keybinding',
    f'/org/cinnamon/desktop/keybindings/custom-keybindings/{KEY}/')
PLANK = Gio.Settings.new_with_path('net.launchpad.plank.dock.settings', '/net/launchpad/plank/docks/dock1/')


def entries():
    path = str(APP).replace('\\', '\\\\\\\\').replace('%', '%%')
    for char in ('"', '$', '`'):
        path = path.replace(char, '\\\\' + char)
    return {
        DESKTOP: f"""[Desktop Entry]
Type=Application
Name=Launchpad
Comment=GoldenGate27
Exec=/usr/bin/python3 "{path}"
Icon={ROOT}/launchpad/icon.svg
Terminal=false
StartupNotify=false
""",
        ITEM: f'[PlankDockItemPreferences]\nLauncher={DESKTOP.as_uri()}\n'
    }


def remove():
    if not STATE.exists():
        return
    extras = [item for item in KEYS.get_strv('custom-list') if item != KEY]
    KEYS.set_strv('custom-list', extras)
    for name in ('binding', 'command', 'name'):
        SHORTCUT.reset(name)
    for path in (ITEM, DESKTOP):
        if path.is_file():
            path.unlink()
    PLANK.set_strv('dock-items', [v for v in PLANK.get_strv('dock-items') if v != ITEM.name])
    Gio.Settings.sync()
    STATE.rename(STATE.with_name(f'launchpad-removed-{time.time_ns()}'))


def install():
    if STATE.exists():
        return
    files = entries()
    for path in files:
        if os.path.lexists(path):
            raise FileExistsError(path)
    keys = list(KEYS.get_strv('custom-list'))
    if KEY in keys or SHORTCUT.get_string('command'):
        raise RuntimeError('Сочетание Launchpad уже настроено')
    items = list(PLANK.get_strv('dock-items'))
    STATE.mkdir(parents=True, mode=0o700)
    try:
        (STATE / 'dock-items').write_text(repr(items))
        (STATE / 'custom-list').write_text(repr(keys))
        for path, content in files.items():
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open('x') as out:
                out.write(content)
        items.insert(min(1, len(items)), ITEM.name)
        PLANK.set_strv('dock-items', items)
        SHORTCUT.set_string('name', 'Launchpad')
        SHORTCUT.set_string('command', '/usr/bin/python3 ' + GLib.shell_quote(str(APP)))
        SHORTCUT.set_strv('binding', ['<Super>a'])
        KEYS.set_strv('custom-list', keys + [KEY])
        Gio.Settings.sync()
    except BaseException:
        remove()
        raise


if __name__ == '__main__':
    os.umask(0o077)
    {'install': install, 'remove': remove}[sys.argv[1]]()
