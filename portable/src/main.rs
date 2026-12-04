//! 難読 ポータブル版: www/ の中身を exe に埋め込み、127.0.0.1 で配信してブラウザで開く。
use include_dir::{include_dir, Dir};
use std::io::Read;
use std::net::TcpStream;
use std::process::Command;
use std::time::Duration;
use tiny_http::{Header, Response, Server, StatusCode};

static WWW: Dir = include_dir!("$CARGO_MANIFEST_DIR/../www");
// localStorage（利用者辞書）はポート番号ごとに分かれるので、なるべく同じ番号を使う
const PORTS: [u16; 5] = [47831, 47832, 47833, 47834, 47835];
const PING: &str = "/__nandoku_ping";

fn mime(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "webmanifest" => "application/manifest+json",
        "png" => "image/png",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        _ => "application/octet-stream",
    }
}

fn already_running(port: u16) -> bool {
    let Ok(mut s) = TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_millis(300)) else {
        return false;
    };
    use std::io::Write;
    let _ = s.set_read_timeout(Some(Duration::from_millis(800)));
    let _ = write!(s, "GET {PING} HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n");
    let mut buf = String::new();
    let _ = s.read_to_string(&mut buf);
    buf.contains("nandoku-ok")
}

fn open_browser(url: &str) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const NO_WINDOW: u32 = 0x0800_0000;
        // Edge のアプリモードがあれば専用ウィンドウで開く。無ければ既定のブラウザ
        let edge = [
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        ];
        if std::env::var_os("NANDOKU_BROWSER").is_none() {
            for e in edge {
                if std::path::Path::new(e).exists() && Command::new(e).arg(format!("--app={url}")).spawn().is_ok() {
                    return;
                }
            }
        }
        let _ = Command::new("cmd").args(["/C", "start", "", url]).creation_flags(NO_WINDOW).spawn();
    }
    #[cfg(not(windows))]
    {
        let _ = Command::new("xdg-open").arg(url).spawn();
    }
}

fn main() {
    let no_open = std::env::args().any(|a| a == "--no-browser");
    for port in PORTS {
        if already_running(port) {
            let url = format!("http://127.0.0.1:{port}/");
            println!("難読はすでに起動しています。ブラウザで開きます: {url}");
            if !no_open {
                open_browser(&url);
            }
            std::thread::sleep(Duration::from_secs(2));
            return;
        }
        let Ok(server) = Server::http(("127.0.0.1", port)) else { continue };
        let url = format!("http://127.0.0.1:{port}/");
        println!("難読 — 歌詞ルビジェネレーター v{}", env!("CARGO_PKG_VERSION"));
        println!("{url} で起動しました。");
        println!("このウィンドウを閉じると終了します。");
        if !no_open {
            open_browser(&url);
        }
        for req in server.incoming_requests() {
            let raw = req.url().split(['?', '#']).next().unwrap_or("/").to_string();
            if raw == PING {
                let _ = req.respond(Response::from_string("nandoku-ok"));
                continue;
            }
            let mut path = raw.trim_start_matches('/').to_string();
            if path.is_empty() || path.ends_with('/') {
                path.push_str("index.html");
            }
            match WWW.get_file(&path) {
                Some(f) => {
                    let mut res = Response::from_data(f.contents().to_vec())
                        .with_header(Header::from_bytes("Content-Type", mime(&path)).unwrap());
                    if path == "sw.js" {
                        res = res.with_header(Header::from_bytes("Cache-Control", "no-cache").unwrap());
                    }
                    let _ = req.respond(res);
                }
                None => {
                    let _ = req.respond(Response::from_string("見つかりません").with_status_code(StatusCode(404)));
                }
            }
        }
        return;
    }
    eprintln!("使えるポートが見つかりませんでした（{}〜{}）。", PORTS[0], PORTS[PORTS.len() - 1]);
    std::thread::sleep(Duration::from_secs(8));
}
