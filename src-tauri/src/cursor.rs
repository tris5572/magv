#[cfg(target_os = "macos")]
use {
    objc2::MainThreadMarker,
    objc2_app_kit::{NSCursor, NSWindow},
    objc2_foundation::NSPointInRect,
    std::sync::atomic::{AtomicBool, Ordering},
};

#[cfg(target_os = "macos")]
static CURSOR_HIDDEN: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub fn set_native_cursor_hidden(window: tauri::Window, hidden: bool) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    {
        let app_window = window.clone();
        return window.run_on_main_thread(move || {
            if !hidden {
                release();
                return;
            }

            let Ok(ptr) = app_window.ns_window() else {
                return;
            };
            // メインスレッドのコールバック内で Tauri の NSWindow を借用する。
            let Some(window) = (unsafe { ptr.cast::<NSWindow>().as_ref() }) else {
                return;
            };
            let Some(mtm) = MainThreadMarker::new() else {
                return;
            };
            let point = window.mouseLocationOutsideOfEventStream();
            if window.isKeyWindow()
                && NSPointInRect(point, window.contentLayoutRect())
                && NSWindow::windowNumberAtPoint_belowWindowWithWindowNumber(
                    window.convertPointToScreen(point),
                    0,
                    mtm,
                ) == window.windowNumber()
            {
                NSCursor::setHiddenUntilMouseMoves(true);
                CURSOR_HIDDEN.store(true, Ordering::Relaxed);
            }
        });
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (window, hidden);
        Ok(())
    }
}

#[cfg(target_os = "macos")]
pub fn release() {
    if CURSOR_HIDDEN.swap(false, Ordering::Relaxed) {
        NSCursor::setHiddenUntilMouseMoves(false);
    }
}
