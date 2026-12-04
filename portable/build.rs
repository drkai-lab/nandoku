fn main() {
    println!("cargo:rerun-if-changed=../www");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut res = winresource::WindowsResource::new();
        res.set_icon("assets/nandoku.ico");
        res.set("FileDescription", "難読 — 歌詞ルビジェネレーター");
        res.set("ProductName", "難読");
        res.set("CompanyName", "AppWizz");
        res.set("LegalCopyright", "© AppWizz (MIT License)");
        if let Err(e) = res.compile() {
            println!("cargo:warning=アイコンの埋め込みを飛ばしました: {e}");
        }
    }
}
