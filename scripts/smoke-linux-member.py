"""Exercise member navigation through the installed Linux app's accessibility tree."""

import base64
import os
import subprocess
import time
from pathlib import Path

import pyatspi


def find(accessible, predicate):
    try:
        if accessible.getState().contains(pyatspi.STATE_SHOWING) and predicate(accessible):
            return accessible
        for child in accessible:
            if child is not None and (match := find(child, predicate)) is not None:
                return match
    except (LookupError, RuntimeError):
        # WebKit can replace the accessibility tree while a route changes.
        pass
    return None


def wait_for_fixture_event(event):
    log = Path(os.environ["DCAMP_LINUX_FIXTURE_LOG"])
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        if event in log.read_text().splitlines():
            return
        time.sleep(0.2)
    raise RuntimeError(f"The fixture did not receive {event}")


class Dcamp:
    def __init__(self, app):
        self.app = app

    def wait(self, name, role=None, timeout=15, actionable=False, *, alternate_name=None):
        def matches(node):
            if alternate_name and alternate_name in (node.name or ""):
                return node.getState().contains(pyatspi.STATE_FOCUSABLE)
            if role is not None and node.getRole() != role:
                if not actionable or not node.getState().contains(pyatspi.STATE_FOCUSABLE):
                    return False
            if name in (node.name or ""):
                return True
            if role is None:
                try:
                    return name in node.queryText().getText(0, -1)
                except NotImplementedError:
                    pass
            return False

        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if self.app.poll() is not None:
                raise RuntimeError(f"dcamp exited with {self.app.returncode} waiting for {name}")
            match = find(pyatspi.Registry.getDesktop(0), matches)
            if match is not None:
                return match
            time.sleep(0.2)
        names = []
        find(pyatspi.Registry.getDesktop(0), lambda node:
             names.append((node.getRoleName(), node.name)) if node.name else None)
        raise RuntimeError(f"Timed out waiting for {name}; visible elements: {names[:35]}")

    def click(self, name, role, *, use_pointer=False):
        item = self.wait(name, role, actionable=True)
        if not use_pointer:
            try:
                action = item.queryAction()
                if action.nActions and action.doAction(0):
                    return
            except NotImplementedError:
                pass
        self.click_pointer(item, name)

    @staticmethod
    def click_pointer(item, name):
        bounds = item.queryComponent().getExtents(pyatspi.DESKTOP_COORDS)
        if bounds.width <= 0 or bounds.height <= 0:
            raise RuntimeError(f"Could not activate {name}")
        subprocess.run(["xdotool", "mousemove", str(bounds.x + bounds.width // 2),
                        str(bounds.y + bounds.height // 2), "click", "1"], check=True)


def main():
    profile = Path(os.environ["DCAMP_LINUX_FIXTURE_LOG"]).resolve().parent
    if (
        Path(os.environ["XDG_DATA_HOME"]).resolve() != profile / "data"
        or Path(os.environ["XDG_CONFIG_HOME"]).resolve() != profile / "config"
    ):
        raise RuntimeError("Run the member checks with the isolated fixture profile")
    photo = profile / "attachment-fixture" / "dcamp-fixture.png"
    photo.parent.mkdir()
    photo.write_bytes(base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0XQAAAAASUVORK5CYII="
    ))
    applications = profile / "data" / "applications"
    applications.mkdir(parents=True, exist_ok=True)
    handler = applications / "dcamp-fixture-browser.desktop"
    handler.write_text(
        "[Desktop Entry]\nType=Application\nName=dcamp fixture browser\n"
        'Exec=/usr/bin/curl --noproxy "*" --fail --user-agent dcamp-fixture-handler %u\nMimeType=x-scheme-handler/https;\n'
    )
    subprocess.run(["gio", "mime", "x-scheme-handler/https", handler.name], check=True)
    subprocess.run(["gsettings", "set", "org.gtk.Settings.FileChooser", "startup-mode", "cwd"],
                   check=True)
    with subprocess.Popen(["dcamp-prototype"], cwd=photo.parent) as app:
        try:
            ui = Dcamp(app)
            ui.wait("New", pyatspi.ROLE_PUSH_BUTTON, timeout=45)
            windows = subprocess.check_output(
                ["xdotool", "search", "--onlyvisible", "--pid", str(app.pid)], text=True
            ).splitlines()
            subprocess.run(["xdotool", "windowfocus", windows[0]], check=True)
            ui.click("Search", pyatspi.ROLE_LINK)
            field = ui.wait("", pyatspi.ROLE_ENTRY, alternate_name="Search messages, comments")
            if not field.queryComponent().grabFocus():
                raise RuntimeError("Could not focus Search")
            subprocess.run(["xdotool", "type", "fixture pressure"], check=True)
            subprocess.run(["xdotool", "key", "Return"], check=True)
            ui.click("Fixture pressure topic", pyatspi.ROLE_LINK)
            ui.wait("Fixture linked reply")
            ui.click("Attach files", pyatspi.ROLE_PUSH_BUTTON, use_pointer=True)
            ui.click("Cancel", pyatspi.ROLE_PUSH_BUTTON)
            ui.wait("Fixture linked reply")
            print("Installed Linux app opened and canceled the native file dialog.", flush=True)
            ui.click("Attach files", pyatspi.ROLE_PUSH_BUTTON, use_pointer=True)
            chooser = ui.wait("Select Files", pyatspi.ROLE_FILE_CHOOSER)
            filename = ui.wait(photo.name)
            open_button = find(chooser, lambda node: node.name == "Open" and
                               node.getRole() == pyatspi.ROLE_PUSH_BUTTON)
            if open_button is None:
                raise RuntimeError(f"Cannot select {photo.name} in the native file dialog")
            ui.click_pointer(filename, photo.name)
            ui.click_pointer(open_button, "Open")
            wait_for_fixture_event("uploaded dcamp-fixture.png")
            print("Installed Linux selected a PNG and uploaded its exact bytes to the fixture.", flush=True)
            wait_for_fixture_event("loaded fixture photo preview")
            ui.click("Add comment", pyatspi.ROLE_PUSH_BUTTON)
            wait_for_fixture_event("posted fixture photo reply")
            ui.wait("Fixture photo reply posted")
            print("Installed Linux submitted and displayed a reply with the selected photo.", flush=True)
            ui.click("Go back", pyatspi.ROLE_PUSH_BUTTON)
            ui.wait("Fixture pressure topic", pyatspi.ROLE_LINK, actionable=True)
            print("Installed Linux app opened an exact Search reply and Back restored the result.", flush=True)

            ui.click("Bookmarks", pyatspi.ROLE_PUSH_BUTTON)
            ui.click("Fixture pressure topic", pyatspi.ROLE_LINK)
            ui.wait("Fixture linked reply")
            print("Installed Linux app opened a saved reply from Bookmarks.", flush=True)

            ui.click("Home", pyatspi.ROLE_LINK)
            ui.click("New", pyatspi.ROLE_PUSH_BUTTON)
            ui.click("Fixture pressure topic", pyatspi.ROLE_LINK)
            ui.wait("Fixture linked reply")
            ui.click("Go back", pyatspi.ROLE_PUSH_BUTTON)
            ui.wait("New", pyatspi.ROLE_PUSH_BUTTON)
            print("Installed Linux app opened the first unread reply from New and returned Home.", flush=True)

            ui.click("Help", pyatspi.ROLE_LINK)
            ui.click("Install instructions", pyatspi.ROLE_LINK, use_pointer=True)
            wait_for_fixture_event("external link /downloads")
            ui.wait("Install instructions", pyatspi.ROLE_LINK, actionable=True)
            print("The Linux desktop handler received the external URL and dcamp stayed on Help.", flush=True)
        finally:
            if app.poll() is None:
                app.terminate()


if __name__ == "__main__":
    main()
