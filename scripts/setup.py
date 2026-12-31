"""Install GoldenGate27 into a Cinnamon user profile and journal each change."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen
from zipfile import ZipFile

from gi.repository import Gio, GLib

import profile as profile
import launcher

ROOT, HOME = profile.R, profile.H
STATE = ROOT / 'backups/portable'
MANIFEST = STATE / 'files.json'
MAX_DOWNLOAD = 32 * 1024 * 1024

PLANK_AUTOSTART = """[Desktop Entry]
Type=Application
Name=Plank
Exec=plank
OnlyShowIn=X-Cinnamon;
X-GNOME-Autostart-enabled=true
"""


def write_json(path, value):
    profile.save(path, json.dumps(value, ensure_ascii=False, indent=2))


def load_spices(folder):
    """Reuse installed Spices. Stage only missing ones from the Mint catalog."""
    links = {}
    for line in (ROOT / 'configs/spices.lock').read_text().splitlines():
        category, uuid, digest = line.split()
        target = profile.D / 'cinnamon' / category / uuid
        if os.path.lexists(target):
            if json.loads((target / 'metadata.json').read_text()).get('uuid') != uuid:
                raise RuntimeError(f'Некорректный экземпляр {target}')
            continue

        url = f'https://cinnamon-spices.linuxmint.com/files/{category}/{uuid}.zip'
        print(f'Загрузка {uuid}', flush=True)
        archive = folder / f'{uuid}.zip'
        with urlopen(url, timeout=30) as response:
            payload = response.read(MAX_DOWNLOAD + 1)
        if len(payload) > MAX_DOWNLOAD or hashlib.sha256(payload).hexdigest() != digest:
            raise RuntimeError(f'Архив {uuid} изменился или скачан не полностью. Проверьте обновления GoldenGate27.')
        archive.write_bytes(payload)
        with ZipFile(archive) as source:
            entries = source.infolist()
            if sum(entry.file_size for entry in entries) > 4 * MAX_DOWNLOAD:
                raise RuntimeError(f'Архив {uuid} слишком большой.')
            for entry in entries:
                path = Path(entry.filename)
                if (not path.parts or path.parts[0] != uuid or '..' in path.parts
                        or '\\' in entry.filename or stat.S_ISLNK(entry.external_attr >> 16)):
                    raise RuntimeError(f'Недопустимый путь в архиве {uuid}.')
            source.extractall(folder)
        archive.unlink()
        if json.loads((folder / uuid / 'metadata.json').read_text()).get('uuid') != uuid:
            raise RuntimeError(f'Неверный UUID в архиве {uuid}.')
        links[target] = STATE / 'spices' / uuid
    return links


def plan_dock():
    """Seed launchers only when Plank has no user configuration for dock1."""
    settings = profile.setting(profile.pl)
    launchers = profile.C / 'plank/dock1/launchers'
    if settings.get_user_value('dock-items') is not None or any(launchers.glob('*.dockitem')):
        return {}
    app_ids = ('nemo', 'firefox', 'org.gnome.Terminal', 'cinnamon-settings')
    files = {}
    for app_id in app_ids:
        desktop = Path('/usr/share/applications') / f'{app_id}.desktop'
        if desktop.is_file():
            files[launchers / f'{app_id}.dockitem'] = (
                f'[PlankDockItemPreferences]\nLauncher={desktop.as_uri()}\n')
    return files


def plan_panel():
    settings = profile.setting(profile.cn)
    panels = settings.get_strv('panels-enabled')
    if not panels:
        raise RuntimeError('Создайте хотя бы одну панель через настройки Cinnamon.')
    # The first panel on the primary display is the one paired with Plank.
    top = next((p for p in panels if p.endswith(':0:top')), None)
    selected = top or next((p for p in panels if ':0:' in p), panels[0])
    panel_id, monitor, _ = selected.split(':')
    panel = f'panel{panel_id}'
    entries = [item.split(':') for item in settings.get_strv('enabled-applets')]
    entries = [item for item in entries if len(item) >= 5 and item[3] != 'goldengate@local']
    next_id = max(settings.get_int('next-applet-id'), max((int(i[4]) for i in entries), default=-1) + 1)
    remaining = [i for i in entries if i[0] != panel]
    preserved = sorted((i for i in entries if i[0] == panel), key=lambda i: (i[1], int(i[2])))
    redundant = {'grouped-window-list@cinnamon.org', 'window-list@cinnamon.org', 'panel-launchers@cinnamon.org'}
    # Match the role order in base.js. Instance IDs are available in any profile.
    for index in range(9):
        if index == 7:
            zone, position = 'right', 0
        else:
            zone, position = 'left', 0 if index == 8 else index + 1
        remaining.append([panel, zone, str(position), 'goldengate@local', str(next_id + index)])
    for position, applet in enumerate((i for i in preserved if i[3] not in redundant), 1):
        applet[1:3] = ['right', str(position)]
        remaining.append(applet)
    heights = [v for v in settings.get_strv('panels-height') if v.split(':')[0] != panel_id]
    autohide = [v for v in settings.get_strv('panels-autohide') if v.split(':')[0] != panel_id]
    return dict(panels_enabled=[f'{panel_id}:{monitor}:top' if p == selected else p for p in panels],
                panels_height=heights + [f'{panel_id}:26'], panels_autohide=autohide + [f'{panel_id}:false'],
                enabled_applets=[':'.join(i) for i in remaining], next_applet_id=next_id + 9)


def enable_widgets():
    settings = profile.setting(profile.cn)
    desklets = list(settings.get_strv('enabled-desklets'))
    used = [int(entry.split(':')[1]) for entry in desklets]
    next_id = max(settings.get_int('next-desklet-id'), max(used, default=-1) + 1)
    for uuid, y in [('calendar@deeppradhan', 50), ('bbcwx@oak-wood.co.uk', 275)]:
        if not any(entry.startswith(uuid + ':') for entry in desklets):
            desklets.append(f'{uuid}:{next_id}:25:{y}')
            next_id += 1
    extensions = list(settings.get_strv('enabled-extensions'))
    if not any(entry.lstrip('!') == 'RoundedCorners@klangman' for entry in extensions):
        extensions.append('RoundedCorners@klangman')
    profile.put(profile.cn, enabled_desklets=desklets, next_desklet_id=next_id,
                enabled_extensions=extensions)


def use_journal():
    profile.B = STATE
    profile.J = STATE / 'settings.json'
    profile.journal = json.loads(profile.J.read_text()) if profile.J.exists() else {}


def switch(mode):
    variant = f'GoldenGate27-{mode}'
    theme = f'GoldenGate27-Glass-{mode}'
    profile.put(profile.gn, color_scheme=f'prefer-{mode.lower()}')
    for schema in (profile.ui, profile.gn):
        profile.put(schema, gtk_theme=theme, icon_theme=variant)
    profile.put(profile.wm, theme=theme)
    profile.put(profile.cn + '.theme', name=theme)
    profile.put(profile.pl, theme=variant)


def restore():
    launcher.remove()
    manifest = json.loads(MANIFEST.read_text())
    use_journal()
    for entry, value in reversed(list(profile.journal.items())):
        schema, key = entry.split()
        settings = profile.setting(schema)
        if value is None:
            settings.reset(key)
        elif not settings.set_value(key, GLib.Variant.parse(settings.get_value(key).get_type(), value, None, None)):
            raise RuntimeError(f'Не удалось восстановить {entry}')
    Gio.Settings.sync()

    for item in manifest['files']:
        target = HOME / item['path']
        if item['saved']:
            target.parent.mkdir(parents=True, exist_ok=True)
            data = (STATE / item['saved']).read_bytes()
            # Preserve a second copy if bookmarks were edited after installation.
            if target.is_file() and target.read_bytes() != data:
                shutil.copyfile(target, STATE / f"{item['saved']}.before-restore")
            target.write_bytes(data)
        elif target.is_file() and not target.is_symlink():
            if target == profile.book and target.stat().st_size:
                shutil.copyfile(target, STATE / 'bookmarks.before-restore')
            target.unlink()
    for target, source in manifest['links'].items():
        target = HOME / target
        if target.is_symlink() and target.resolve() == Path(source):
            target.unlink()
    STATE.rename(STATE.with_name(f'portable-restored-{time.time_ns()}'))
    print('Профиль восстановлен. Выйдите из сеанса Cinnamon и войдите снова.')


def install():
    if MANIFEST.exists():
        launcher.install()
        print('GoldenGate27 уже установлен. Резервная копия сохранена.')
        return
    panel = plan_panel()
    extra = {}
    autostart = profile.C / 'autostart/gg27-plank.desktop'
    if not any((profile.C / 'autostart' / name).exists() for name in ('plank.desktop', autostart.name)):
        extra[autostart] = PLANK_AUTOSTART
    dock_items = plan_dock()
    extra.update(dock_items)
    files = [profile.book, *extra]

    # Validate destinations before downloading or modifying the session.
    links = dict(profile.links)
    for target, source in links.items():
        if os.path.lexists(target):
            raise RuntimeError(f'Путь уже занят: {target}')
        if not source.is_dir():
            raise RuntimeError(f'Отсутствует ресурс {source}')
    for target in files:
        if target.is_symlink() or (target.exists() and not target.is_file()):
            raise RuntimeError(f'Путь уже занят: {target}')

    STATE.parent.mkdir(mode=0o700, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=STATE.parent, prefix='setup-') as tmp:
        stage = Path(tmp) / 'snapshot'
        spices = stage / 'spices'
        spices.mkdir(parents=True)
        links.update(load_spices(spices))
        manifest = {'files': [], 'links': {str(target.relative_to(HOME)): str(source)
                                           for target, source in links.items()}}
        for index, target in enumerate(files):
            saved = f'file-{index}' if target.exists() else None
            if saved:
                shutil.copyfile(target, stage / saved)
            manifest['files'].append(dict(path=str(target.relative_to(HOME)), saved=saved))
        # finder() also consults the original bookmark list.
        (stage / 'bookmarks').write_bytes(profile.book.read_bytes() if profile.book.exists() else b'')
        write_json(stage / 'files.json', manifest)
        write_json(stage / 'settings.json', {})
        stage.rename(STATE)

    use_journal()
    try:
        (ROOT / 'applets/goldengate@local/root.txt').write_text(str(ROOT))
        for target, source in links.items():
            target.parent.mkdir(parents=True, exist_ok=True)
            target.symlink_to(source, target_is_directory=True)
        subprocess.run(['fc-cache', str(profile.D / 'fonts/GoldenGate27')], check=True)
        for target, content in extra.items():
            target.parent.mkdir(parents=True, exist_ok=True)
            profile.save(target, content)
        profile.book.parent.mkdir(parents=True, exist_ok=True)
        profile.book.touch(exist_ok=True)
        profile.finder()
        for schema in (profile.ui, profile.gn):
            profile.put(schema, font_name='Inter 10', cursor_size=20)
        profile.put(profile.wm, button_layout='close,minimize,maximize:', titlebar_font='Inter SemiBold 10')
        wallpaper = (ROOT / 'wallpapers/night.jpg').as_uri()
        profile.put('org.cinnamon.desktop.background', picture_uri=wallpaper, picture_options='zoom',
                    picture_uri_list=[{'picture-uri': GLib.Variant('s', wallpaper),
                                       'picture-options': GLib.Variant('s', 'zoom')}])
        profile.put(profile.pl, icon_size=48, zoom_enabled=True, zoom_percent=143, hide_mode='intelligent', offset=0)
        if dock_items:
            profile.put(profile.pl, dock_items=[target.name for target in dock_items])
        switch('Dark')
        enable_widgets()
        profile.put(profile.cn, desktop_effects=True, desktop_effects_minimize='traditional',
                    desktop_effects_map='traditional', desktop_effects_workspace=True,
                    desktop_effects_on_menus=True, alttab_switcher_style='icons+thumbnails',
                    **panel)
        launcher.install()
    except BaseException:
        restore()
        raise
    print('GoldenGate27 установлен. Выйдите из сеанса Cinnamon и войдите снова для запуска Dock.')


if __name__ == '__main__':
    os.umask(0o077)
    command = sys.argv[1]
    if command == 'install':
        install()
    elif command == 'restore':
        restore()
    else:
        use_journal()
        switch(command)
