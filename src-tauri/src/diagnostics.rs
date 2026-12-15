use serde::{Deserialize, Serialize};
use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::Path,
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{plugin::TauriPlugin, Manager, Runtime, State, Webview};

const CAPACITY: usize = 1024 * 1024;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Route {
    Home,
    Thread,
    Forum,
    Search,
    Bookmarks,
    Dm,
    Chat,
    Settings,
    Other,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum EventKind {
    Open,
    NewTopic,
    TopicSwipe,
    ThreadRequest,
    ThreadResponse,
    Divider,
    Back,
    History,
    Route,
    Landing,
    Settled,
    Image,
    ReaderScroll,
    Pointer,
    ScrollStart,
    ScrollJump,
    ScrollIdle,
    ScrollCall,
    ThreadReady,
    Resize,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Source {
    Spa,
    SpaRestore,
    AppImage,
    AppScale,
    AppRefresh,
    Unknown,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum ScrollMethod {
    IntoView,
    To,
    By,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Swipe {
    Advance,
    Short,
    Cancelled,
    Changed,
    Unavailable,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Input {
    Wheel,
    Touch,
    Key,
    Pointer,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Event {
    kind: EventKind,
    route: Route,
    session: u32,
    sequence: u32,
    topic: Option<u32>,
    reply: Option<u32>,
    unread_reply: Option<u32>,
    scroll_y: Option<i32>,
    reply_top: Option<i32>,
    divider_top: Option<i32>,
    toolbar_bottom: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    elapsed_ms: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    before_y: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    document_height: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    viewport_height: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    visible_reply: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    input: Option<Input>,
    #[serde(skip_serializing_if = "Option::is_none")]
    swipe: Option<Swipe>,
    #[serde(skip_serializing_if = "Option::is_none")]
    input_age_ms: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    source: Option<Source>,
    #[serde(skip_serializing_if = "Option::is_none")]
    method: Option<ScrollMethod>,
    #[serde(skip_serializing_if = "Option::is_none")]
    redirected: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    feed_reply: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    unread_count: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    new_topic: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    duration_ms: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    has_visit: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    returned_count: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    total_count: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    collapsed: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    target_present: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    divider_present: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    to_divider: Option<bool>,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum Request {
    Status,
    Enable { enabled: bool },
    Record { event: Event },
    Read,
    Clear,
}

fn remove(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        result => result,
    }
}

fn append(path: &Path, line: &[u8]) -> io::Result<()> {
    let mut file = OpenOptions::new().create(true).append(true).open(path)?;
    if file.metadata()?.len() + line.len() as u64 > CAPACITY as u64 {
        drop(file);
        let previous = fs::read(path)?;
        let cut = previous.len().saturating_sub(CAPACITY * 3 / 4);
        let tail = previous[cut..]
            .iter()
            .position(|byte| *byte == b'\n')
            .map_or(&[][..], |offset| &previous[cut + offset + 1..]);
        let mut retained = tail.to_vec();
        retained.extend_from_slice(line);
        return fs::write(path, retained);
    }
    file.write_all(line)
}

#[tauri::command]
async fn diagnostics<R: Runtime>(
    webview: Webview<R>,
    lock: State<'_, Mutex<()>>,
    request: Request,
) -> Result<serde_json::Value, String> {
    let url = webview.url().map_err(|error| error.to_string())?;
    if webview.label() != "main" || !crate::is_dcamp_command_page(&url) {
        return Err("Diagnostics are only available in dcamp".into());
    }
    if matches!(
        request,
        Request::Enable { .. } | Request::Read | Request::Clear
    ) && !matches!(
        url.path().trim_end_matches('/'),
        "/dcamp/settings" | "/support/dcamp/settings"
    ) {
        return Err("Open dcamp Settings to manage diagnostics".into());
    }

    let _guard = lock.lock().map_err(|error| error.to_string())?;
    let directory = webview
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    let preference = directory.join("diagnostics-enabled");
    let log = directory.join("diagnostics.jsonl");
    (|| -> io::Result<serde_json::Value> {
        match request {
            Request::Status => return Ok(serde_json::json!(preference.try_exists()?)),
            Request::Enable { enabled: true } => {
                fs::create_dir_all(&directory)?;
                fs::write(preference, [])?;
            }
            Request::Enable { enabled: false } => remove(&preference)?,
            Request::Record { event } if preference.try_exists()? => {
                let timestamp = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis() as u64;
                let mut line = serde_json::to_vec(&serde_json::json!({
                    "timeMs": timestamp,
                    "version": env!("CARGO_PKG_VERSION"),
                    "platform": std::env::consts::OS,
                    "event": event
                }))?;
                line.push(b'\n');
                append(&log, &line)?;
            }
            Request::Read => {
                let content = match fs::read_to_string(&log) {
                    Ok(content) => content,
                    Err(error) if error.kind() == io::ErrorKind::NotFound => String::new(),
                    Err(error) => return Err(error),
                };
                return Ok(serde_json::json!(content));
            }
            Request::Clear => remove(&log)?,
            Request::Record { .. } => {}
        }
        Ok(serde_json::Value::Null)
    })()
    .map_err(|error| error.to_string())
}

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("dcamp-diagnostics")
        .setup(|app, _| {
            app.manage(Mutex::new(()));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![diagnostics])
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn retention_evicts_whole_records_and_keeps_the_newest() {
        let directory = std::env::temp_dir().join(format!(
            "dcamp-diagnostics-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&directory).unwrap();
        let log = directory.join("history.jsonl");
        let previous = b"{\"event\":\"previous\"}\n";
        let full = previous.repeat(CAPACITY / previous.len());
        fs::write(&log, &full).unwrap();
        let newest = b"{\"event\":\"latest-record-is-longer\"}\n";
        append(&log, newest).unwrap();
        let retained = fs::read(&log).unwrap();
        assert!(retained.len() <= CAPACITY);
        assert!(retained.starts_with(previous));
        assert!(retained.ends_with(newest));
        remove(&log).unwrap();
        remove(&log).unwrap();
        fs::remove_dir(&directory).unwrap();
    }
}
