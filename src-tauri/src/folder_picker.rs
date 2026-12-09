#[tauri::command]
pub async fn select_folder(
    window: tauri::Window,
    message: String,
) -> Result<Option<String>, String> {
    #[cfg(target_os = "macos")]
    {
        use block2::RcBlock;
        use objc2::{rc::Weak, MainThreadMarker};
        use objc2_app_kit::{NSModalResponseCancel, NSModalResponseOK, NSOpenPanel, NSWindow};
        use objc2_foundation::NSString;

        let (sender, mut receiver) = tauri::async_runtime::channel(1);
        let parent = window.clone();
        window
            .run_on_main_thread(move || {
                let Some(mtm) = MainThreadMarker::new() else {
                    return;
                };
                let Ok(ptr) = parent.ns_window() else {
                    return;
                };
                // Tauri の NSWindow はメインスレッドのコールバック内だけで借用する。
                let Some(parent) = (unsafe { ptr.cast::<NSWindow>().as_ref() }) else {
                    return;
                };

                let panel = NSOpenPanel::openPanel(mtm);
                panel.setCanChooseFiles(false);
                panel.setCanChooseDirectories(true);
                panel.setAllowsMultipleSelection(false);
                panel.setMessage(Some(&NSString::from_str(&message)));

                let weak_panel = Weak::from_retained(&panel);
                let completion = RcBlock::new(move |response| {
                    let result = match response {
                        value if value == NSModalResponseOK => weak_panel
                            .load()
                            .and_then(|panel| panel.URL())
                            .and_then(|url| url.to_file_path())
                            .and_then(|path| path.into_os_string().into_string().ok())
                            .map(Some)
                            .ok_or("選択したフォルダのパスを取得できなかった"),
                        value if value == NSModalResponseCancel => Ok(None),
                        _ => Err("フォルダ選択ダイアログを表示できなかった"),
                    };
                    let _ = sender.try_send(result);
                });
                panel.beginSheetModalForWindow_completionHandler(parent, &completion);
            })
            .map_err(|error| error.to_string())?;

        receiver
            .recv()
            .await
            .ok_or("フォルダ選択ダイアログを表示できなかった")?
            .map_err(str::to_owned)
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (window, message);
        Err("この環境ではフォルダ選択に対応していない".into())
    }
}
