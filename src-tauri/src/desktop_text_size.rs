use tauri::{
    menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu},
    AppHandle, Manager, Runtime,
};

const BIGGER: &str = "dcamp-text-bigger";
const SMALLER: &str = "dcamp-text-smaller";
const DEFAULT: &str = "dcamp-text-default";

pub fn menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let menu = Menu::default(app)?;
    let bigger = MenuItem::with_id(
        app,
        BIGGER,
        "Bigger Font Size",
        true,
        Some("CmdOrCtrl+Equal"),
    )?;
    let smaller = MenuItem::with_id(
        app,
        SMALLER,
        "Smaller Font Size",
        true,
        Some("CmdOrCtrl+Minus"),
    )?;
    let reset = MenuItem::with_id(app, DEFAULT, "Default Font Size", true, Some("CmdOrCtrl+0"))?;

    for item in menu.items()? {
        if let Some(view) = item.as_submenu() {
            if view.text()? == "View" {
                view.append_items(&[
                    &PredefinedMenuItem::separator(app)?,
                    &bigger,
                    &smaller,
                    &reset,
                ])?;
                return Ok(menu);
            }
        }
    }
    menu.append(&Submenu::with_items(
        app,
        "View",
        true,
        &[&bigger, &smaller, &reset],
    )?)?;
    Ok(menu)
}

pub fn handle<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    let action = match event.id().as_ref() {
        BIGGER => "bigger",
        SMALLER => "smaller",
        DEFAULT => "default",
        _ => return,
    };
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(format!(
            "if (location.origin === 'https://decentespresso.com') \
             window.dispatchEvent(new CustomEvent('dcamp-desktop-text-size', {{detail: '{action}'}}));"
        ));
    }
}
