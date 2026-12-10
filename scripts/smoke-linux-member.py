"""Exercise member navigation through the installed Linux app's accessibility tree."""

import subprocess
import time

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


class Dcamp:
    def __init__(self, app):
        self.app = app

    def wait(self, name, role=None, timeout=15):
        def matches(node):
            if role is not None and node.getRole() != role:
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
        find(pyatspi.Registry.getDesktop(0), lambda node: names.append(node.name) if node.name else None)
        raise RuntimeError(f"Timed out waiting for {name}; visible elements: {names[:35]}")

    def click(self, name, role):
        item = self.wait(name, role)
        action = item.queryAction()
        if not action.nActions or not action.doAction(0):
            raise RuntimeError(f"Could not activate {name}")


def main():
    with subprocess.Popen(["dcamp-prototype"]) as app:
        try:
            ui = Dcamp(app)
            ui.wait("Home", pyatspi.ROLE_HEADING, timeout=45)
            windows = subprocess.check_output(
                ["xdotool", "search", "--onlyvisible", "--pid", str(app.pid)], text=True
            ).splitlines()
            subprocess.run(["xdotool", "windowfocus", windows[0]], check=True)
            ui.click("Search", pyatspi.ROLE_LINK)
            ui.wait("Search", pyatspi.ROLE_HEADING)
            field = ui.wait("", pyatspi.ROLE_ENTRY)
            if not field.queryComponent().grabFocus():
                raise RuntimeError("Could not focus Search")
            subprocess.run(["xdotool", "type", "fixture pressure"], check=True)
            subprocess.run(["xdotool", "key", "Return"], check=True)
            ui.click("Fixture pressure topic", pyatspi.ROLE_LINK)
            ui.wait("Fixture linked reply")
            ui.click("Go back", pyatspi.ROLE_PUSH_BUTTON)
            ui.wait("Fixture pressure topic", pyatspi.ROLE_LINK)
            print("Installed Linux app opened an exact Search reply and Back restored the result.", flush=True)

            ui.click("Bookmarks", pyatspi.ROLE_PUSH_BUTTON)
            ui.click("Fixture pressure topic", pyatspi.ROLE_LINK)
            ui.wait("Fixture linked reply")
            print("Installed Linux app opened a saved reply from Bookmarks.", flush=True)

            ui.click("Home", pyatspi.ROLE_LINK)
            ui.wait("Home", pyatspi.ROLE_HEADING)
            ui.click("New", pyatspi.ROLE_PUSH_BUTTON)
            ui.click("Fixture pressure topic", pyatspi.ROLE_LINK)
            ui.wait("Fixture linked reply")
            ui.click("Go back", pyatspi.ROLE_PUSH_BUTTON)
            ui.wait("Home", pyatspi.ROLE_HEADING)
            print("Installed Linux app opened the first unread reply from New and returned Home.", flush=True)
        finally:
            if app.poll() is None:
                app.terminate()


if __name__ == "__main__":
    main()
