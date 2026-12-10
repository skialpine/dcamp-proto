"""Check that the installed dcamp app exposes its sign-in heading via AT-SPI."""

import subprocess
import time

import pyatspi


def shows_sign_in(accessible):
    try:
        if accessible.name == "Welcome to dcamp":
            return True
        return any(shows_sign_in(child) for child in accessible if child is not None)
    except (LookupError, RuntimeError):
        # The WebKit accessibility subtree can disappear during navigation.
        return False


def main():
    deadline = time.monotonic() + 90
    with subprocess.Popen(["dcamp-prototype"]) as app:
        try:
            while time.monotonic() < deadline:
                if app.poll() is not None:
                    raise RuntimeError(f"dcamp exited before sign-in ({app.returncode})")
                if shows_sign_in(pyatspi.Registry.getDesktop(0)):
                    print("Installed dcamp reached the hosted sign-in screen.")
                    return
                time.sleep(1)
            raise RuntimeError("Timed out waiting for the installed dcamp sign-in screen")
        finally:
            if app.poll() is None:
                app.terminate()


if __name__ == "__main__":
    main()
