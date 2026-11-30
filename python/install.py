"""Register (or remove) the Python detector host with Chromium-based browsers.

Usage:
    python install.py <extension-id> [<extension-id> ...]
    python install.py --uninstall

Find the extension ID on chrome://extensions (vivaldi://extensions, edge://extensions)
with Developer mode on. Pass several IDs if the extension is loaded in several browsers.
"""

import json
import os
import stat
import sys
from pathlib import Path

HOST_NAME = 'com.ig_rb_ext.detectors'
HERE = Path(__file__).resolve().parent
MANIFEST = HERE / f'{HOST_NAME}.json'

# Registry keys (Windows) and config folders (macOS/Linux) where each browser looks
# for native messaging hosts. Registering for browsers you don't use is harmless.
WINDOWS_KEYS = [
    r'Software\Google\Chrome',
    r'Software\Chromium',
    r'Software\Vivaldi',
    r'Software\Microsoft\Edge',
    r'Software\BraveSoftware\Brave-Browser',
]
MAC_DIRS = ['Google/Chrome', 'Chromium', 'Vivaldi', 'Microsoft Edge', 'BraveSoftware/Brave-Browser']
LINUX_DIRS = ['google-chrome', 'chromium', 'vivaldi', 'microsoft-edge', 'BraveSoftware/Brave-Browser']


def launcher_path():
    """The browser needs an executable; write one that runs host.py with this Python."""
    if sys.platform == 'win32':
        launcher = HERE / 'host.bat'
        launcher.write_text(f'@echo off\r\n"{sys.executable}" -u "{HERE / "host.py"}"\r\n')
    else:
        launcher = HERE / 'host.sh'
        launcher.write_text(f'#!/bin/sh\nexec "{sys.executable}" -u "{HERE / "host.py"}"\n')
        launcher.chmod(launcher.stat().st_mode | stat.S_IXUSR)
    return launcher


def manifest_dirs():
    if sys.platform == 'darwin':
        base = Path.home() / 'Library/Application Support'
        return [base / name / 'NativeMessagingHosts' for name in MAC_DIRS]
    base = Path(os.environ.get('XDG_CONFIG_HOME', Path.home() / '.config'))
    return [base / name / 'NativeMessagingHosts' for name in LINUX_DIRS]


def install(extension_ids):
    MANIFEST.write_text(json.dumps({
        'name': HOST_NAME,
        'description': 'Python detectors for the media collector extension',
        'path': str(launcher_path()),
        'type': 'stdio',
        'allowed_origins': [f'chrome-extension://{extension_id}/' for extension_id in extension_ids],
    }, indent=2))
    if sys.platform == 'win32':
        import winreg
        for key in WINDOWS_KEYS:
            with winreg.CreateKey(winreg.HKEY_CURRENT_USER, rf'{key}\NativeMessagingHosts\{HOST_NAME}') as handle:
                winreg.SetValue(handle, '', winreg.REG_SZ, str(MANIFEST))
    else:
        for folder in manifest_dirs():
            folder.mkdir(parents=True, exist_ok=True)
            (folder / MANIFEST.name).write_text(MANIFEST.read_text())
    print(f'Installed {HOST_NAME} for {", ".join(extension_ids)}. Scan a page to use it (no reload needed).')


def uninstall():
    if sys.platform == 'win32':
        import winreg
        for key in WINDOWS_KEYS:
            try:
                winreg.DeleteKey(winreg.HKEY_CURRENT_USER, rf'{key}\NativeMessagingHosts\{HOST_NAME}')
            except FileNotFoundError:
                pass
    else:
        for folder in manifest_dirs():
            (folder / MANIFEST.name).unlink(missing_ok=True)
    for generated in (MANIFEST, HERE / 'host.bat', HERE / 'host.sh'):
        generated.unlink(missing_ok=True)
    print(f'Uninstalled {HOST_NAME}.')


if __name__ == '__main__':
    args = sys.argv[1:]
    if args == ['--uninstall']:
        uninstall()
    elif args and all(len(arg) == 32 and arg.isalpha() for arg in args):
        install(args)
    else:
        sys.exit(__doc__)
