"""Check sign-in and desktop text size in the installed Linux app."""

import subprocess
import time

import pyatspi


def find_heading(accessible):
    try:
        if accessible.getRole() == pyatspi.ROLE_HEADING and accessible.name == "Welcome to dcamp":
            return accessible
        for child in accessible:
            if child is not None and (heading := find_heading(child)) is not None:
                return heading
    except (LookupError, RuntimeError):
        # The WebKit accessibility subtree can disappear during navigation.
        pass
    return None


def heading_height():
    heading = find_heading(pyatspi.Registry.getDesktop(0))
    if heading is not None:
        try:
            return heading.queryText().getCharacterExtents(0, pyatspi.DESKTOP_COORDS)[3]
        except (LookupError, RuntimeError):
            pass
    return 0


def wait_for_height(app, check, description, timeout=8):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if app.poll() is not None:
            raise RuntimeError(f"dcamp exited before {description} ({app.returncode})")
        height = heading_height()
        if height > 0 and check(height):
            return height
        time.sleep(0.25)
    raise RuntimeError(f"Timed out waiting for {description}; last heading height: {height}")


def main():
    with subprocess.Popen(["dcamp-prototype"]) as app:
        try:
            default = wait_for_height(app, lambda height: True, "hosted sign-in", timeout=90)
            print("Installed dcamp reached the hosted sign-in screen.", flush=True)
            windows = subprocess.check_output(
                ["xdotool", "search", "--onlyvisible", "--pid", str(app.pid)], text=True
            ).splitlines()
            subprocess.run(["xdotool", "windowfocus", windows[0]], check=True)
            subprocess.run(["xdotool", "key", "--repeat", "3", "ctrl+equal"], check=True)
            bigger = wait_for_height(app, lambda height: height > default, "Ctrl+Equal to enlarge text")
            subprocess.run(["xdotool", "key", "ctrl+minus"], check=True)
            wait_for_height(app, lambda height: height < bigger, "Ctrl+Minus to reduce text")
            subprocess.run(["xdotool", "key", "ctrl+0"], check=True)
            wait_for_height(app, lambda height: height == default, "Ctrl+0 to reset text size")
            print("Linux text-size shortcuts enlarged, reduced, and reset rendered text.", flush=True)
        finally:
            if app.poll() is None:
                app.terminate()


if __name__ == "__main__":
    main()
