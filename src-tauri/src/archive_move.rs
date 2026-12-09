#[tauri::command]
pub async fn get_archive_identity(path: String) -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        tauri::async_runtime::spawn_blocking(move || macos::archive_identity(path.as_ref()))
            .await
            .ok()
            .flatten()
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = path;
        None
    }
}

#[tauri::command]
pub async fn move_archive(
    source: String,
    destination: String,
    add_suffix: bool,
    expected_identity: String,
) -> Result<(String, String), String> {
    #[cfg(target_os = "macos")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            macos::move_file(
                source.as_ref(),
                destination.as_ref(),
                add_suffix,
                &expected_identity,
            )
        })
        .await
        .map_err(|error| error.to_string())?
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (source, destination, add_suffix, expected_identity);
        Err("この環境ではアーカイブの振り分けに対応していない".into())
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use std::{
        ffi::CString,
        fs::{self, File, Metadata},
        io::{self, ErrorKind},
        os::{
            fd::AsRawFd,
            unix::{ffi::OsStrExt, fs::MetadataExt},
        },
        path::{Path, PathBuf},
    };

    pub(super) fn move_file(
        source: &Path,
        destination: &Path,
        add_suffix: bool,
        expected_identity: &str,
    ) -> Result<(String, String), String> {
        if !source.is_absolute() || !destination.is_absolute() {
            return Err("絶対パスが必要".into());
        }
        if archive_name_parts(source).is_none() || archive_name_parts(destination).is_none() {
            return Err("移動に対応しているのは ZIP と RAR のみ".into());
        }
        let metadata = fs::symlink_metadata(source).map_err(|error| error.to_string())?;
        if !metadata.is_file() {
            return Err("移動元が通常のファイルではない".into());
        }
        let identity = file_identity(&metadata);
        if expected_identity != identity {
            return Err("閲覧時から移動元のファイルが変更されている".into());
        }

        let parent = destination.parent().ok_or("移動先フォルダを取得できない")?;
        let destination_folder = fs::metadata(parent).map_err(|error| error.to_string())?;
        let source_folder = source
            .parent()
            .and_then(|path| fs::metadata(path).ok())
            .ok_or("移動元フォルダを取得できない")?;
        if add_suffix && same_file(&source_folder, &destination_folder) {
            return Err("移動先は現在のフォルダと同じ".into());
        }

        let mut candidate = destination.to_path_buf();
        // 別ボリュームでは隠し一時ファイルに完全なコピーを作り、コピー完了後に公開する。
        let copied = if metadata.dev() != destination_folder.dev() {
            let file = File::open(source).map_err(|error| error.to_string())?;
            if !same_file(
                &metadata,
                &file.metadata().map_err(|error| error.to_string())?,
            ) {
                return Err("移動元のファイルが入れ替わっている".into());
            }
            let temporary = tempfile::Builder::new()
                .prefix(".magv-move-")
                .tempfile_in(parent)
                .map_err(|error| error.to_string())?;
            // 有効なファイル記述子からデータとメタデータをコピーする。状態は OS に任せる。
            let result = unsafe {
                libc::fcopyfile(
                    file.as_raw_fd(),
                    temporary.as_file().as_raw_fd(),
                    std::ptr::null_mut(),
                    libc::COPYFILE_DATA | libc::COPYFILE_METADATA,
                )
            };
            if result != 0 {
                return Err(io::Error::last_os_error().to_string());
            }
            temporary
                .as_file()
                .sync_all()
                .map_err(|error| error.to_string())?;
            Some(temporary)
        } else {
            None
        };
        let staged = copied.as_ref().map_or(source, |file| file.path());
        let moved_identity = match &copied {
            Some(file) => file_identity(
                &file
                    .as_file()
                    .metadata()
                    .map_err(|error| error.to_string())?,
            ),
            None => identity.clone(),
        };

        loop {
            verify_source(source, &identity)?;
            match rename_exclusive(staged, &candidate) {
                Ok(()) => break,
                Err(error) if error.kind() == ErrorKind::AlreadyExists && add_suffix => {
                    candidate = suffixed_path(&candidate)?;
                }
                Err(error) if error.kind() == ErrorKind::AlreadyExists => {
                    return Err(format!(
                        "復元先に同名の項目がある。\n{}",
                        candidate.display()
                    ));
                }
                Err(error) => return Err(error.to_string()),
            }
        }

        if let Some(temporary) = copied {
            // 名前が既に変わっているので、一時パスを Drop で削除しない。
            let _ = temporary.into_parts().1.keep();
            // 別ボリュームの原本を削除する前に、公開した名前も同期する。
            let completed = File::open(parent)
                .and_then(|directory| directory.sync_all())
                .map_err(|error| format!("移動先を同期できなかった ({error})"))
                .and_then(|()| {
                    remove_original_after_copy(source, &identity, &candidate, &moved_identity)
                });
            if let Err(error) = completed {
                // 両方のファイルを確認できる場合に限り、今回のコピーを片付ける。
                if verify_source(source, &identity).is_ok()
                    && archive_identity(&candidate).as_deref() == Some(moved_identity.as_str())
                    && fs::remove_file(&candidate).is_ok()
                {
                    return Err(error);
                }
                return Err(format!("{error}。\n移動先のパス {}", candidate.display()));
            }
        }

        Ok((candidate.to_string_lossy().into_owned(), moved_identity))
    }

    pub(super) fn archive_identity(path: &Path) -> Option<String> {
        archive_name_parts(path)?;
        let metadata = fs::symlink_metadata(path).ok()?;
        metadata.is_file().then(|| file_identity(&metadata))
    }

    fn same_file(left: &Metadata, right: &Metadata) -> bool {
        left.dev() == right.dev()
            && left.ino() == right.ino()
            && left.created().ok() == right.created().ok()
    }

    fn file_identity(metadata: &Metadata) -> String {
        format!(
            "{}:{}:{}:{}:{}:{:?}",
            metadata.dev(),
            metadata.ino(),
            metadata.len(),
            metadata.mtime(),
            metadata.mtime_nsec(),
            metadata.created().ok()
        )
    }

    fn verify_source(path: &Path, identity: &str) -> Result<(), String> {
        if archive_identity(path).as_deref() != Some(identity) {
            return Err("移動中に移動元のファイルが変更された".into());
        }
        Ok(())
    }

    fn remove_original_after_copy(
        source: &Path,
        source_identity: &str,
        destination: &Path,
        copied_identity: &str,
    ) -> Result<(), String> {
        verify_source(source, source_identity)?;
        if archive_identity(destination).as_deref() != Some(copied_identity) {
            return Err("移動先のコピーが削除されたか変更された".into());
        }
        fs::remove_file(source).map_err(|error| format!("移動元を削除できなかった ({error})"))
    }

    fn suffixed_path(path: &Path) -> Result<PathBuf, String> {
        let (name, extension) = archive_name_parts(path).ok_or("ファイル名を取得できない")?;
        Ok(path.with_file_name(format!("{name}_.{extension}")))
    }

    fn archive_name_parts(path: &Path) -> Option<(&str, &str)> {
        let (name, extension) = path.file_name()?.to_str()?.rsplit_once('.')?;
        (extension.eq_ignore_ascii_case("zip") || extension.eq_ignore_ascii_case("rar"))
            .then_some((name, extension))
    }

    fn rename_exclusive(source: &Path, destination: &Path) -> io::Result<()> {
        let source = CString::new(source.as_os_str().as_bytes())?;
        let destination = CString::new(destination.as_os_str().as_bytes())?;
        // NUL 終端のパスを渡し、移動先が存在する場合は OS に上書きを拒否させる。
        let result =
            unsafe { libc::renamex_np(source.as_ptr(), destination.as_ptr(), libc::RENAME_EXCL) };
        if result == 0 {
            Ok(())
        } else {
            Err(io::Error::last_os_error())
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        use std::os::unix::fs::PermissionsExt;

        #[test]
        fn keeps_existing_entries_and_restores_to_the_exact_original_path() {
            let root = tempfile::tempdir().unwrap();
            let inbox = root.path().join("inbox");
            let sorted = root.path().join("sorted");
            fs::create_dir(&inbox).unwrap();
            fs::create_dir(&sorted).unwrap();
            let source = inbox.join("vol.1.ZIP");
            let destination = sorted.join("vol.1.ZIP");
            let blocked = sorted.join("vol.1_.ZIP");
            fs::write(&source, b"archive").unwrap();
            fs::write(&destination, b"existing").unwrap();
            std::os::unix::fs::symlink("missing", &blocked).unwrap();

            let source_id = archive_identity(&source).unwrap();
            let (moved, identity) = move_file(&source, &destination, true, &source_id).unwrap();
            let moved = Path::new(&moved);
            assert_eq!(moved, sorted.join("vol.1__.ZIP"));
            assert_eq!(fs::read(moved).unwrap(), b"archive");
            assert_eq!(fs::read(&destination).unwrap(), b"existing");
            assert!(fs::symlink_metadata(&blocked).unwrap().is_symlink());
            assert!(!source.exists());

            fs::write(&source, b"new occupant").unwrap();
            assert!(move_file(moved, &source, false, &identity).is_err());
            assert_eq!(fs::read(&source).unwrap(), b"new occupant");
            assert_eq!(fs::read(moved).unwrap(), b"archive");
            fs::remove_file(&source).unwrap();
            assert!(move_file(moved, &source, false, "wrong file").is_err());

            move_file(moved, &source, false, &identity).unwrap();
            assert_eq!(fs::read(&source).unwrap(), b"archive");
            assert!(!moved.exists());
        }

        #[test]
        fn moves_between_the_workspace_and_system_temp_folder() {
            let inbox = tempfile::tempdir_in(std::env::current_dir().unwrap()).unwrap();
            let sorted = tempfile::tempdir().unwrap();
            let source = inbox.path().join("book.rar");
            let destination = sorted.path().join("book.rar");
            fs::write(&source, b"archive").unwrap();

            let source_id = archive_identity(&source).unwrap();
            let (moved, identity) = move_file(&source, &destination, true, &source_id).unwrap();
            assert!(!source.exists());
            assert_eq!(fs::read(&destination).unwrap(), b"archive");
            assert_eq!(sorted.path().read_dir().unwrap().count(), 1);

            move_file(Path::new(&moved), &source, false, &identity).unwrap();
            assert_eq!(fs::read(&source).unwrap(), b"archive");
            assert!(!destination.exists());
            assert_eq!(inbox.path().read_dir().unwrap().count(), 1);
        }

        #[test]
        fn removes_the_copy_if_the_original_cannot_be_deleted() {
            let inbox = tempfile::tempdir_in(std::env::current_dir().unwrap()).unwrap();
            let sorted = tempfile::tempdir().unwrap();
            let inbox_info = fs::metadata(inbox.path()).unwrap();
            // 同一ボリュームや root では、コピー完了後の権限エラーを再現できない。
            if inbox_info.dev() == fs::metadata(sorted.path()).unwrap().dev()
                || unsafe { libc::geteuid() } == 0
            {
                return;
            }
            let source = inbox.path().join("book.zip");
            let destination = sorted.path().join("book.zip");
            fs::write(&source, b"archive").unwrap();
            let identity = archive_identity(&source).unwrap();
            fs::set_permissions(inbox.path(), fs::Permissions::from_mode(0o500)).unwrap();

            let result = move_file(&source, &destination, true, &identity);
            fs::set_permissions(inbox.path(), inbox_info.permissions()).unwrap();

            assert!(result.unwrap_err().contains("移動元を削除できなかった"));
            assert_eq!(fs::read(&source).unwrap(), b"archive");
            assert_eq!(sorted.path().read_dir().unwrap().count(), 0);
        }

        #[test]
        fn refuses_to_move_an_archive_changed_after_opening() {
            let root = tempfile::tempdir().unwrap();
            let source = root.path().join("book.zip");
            let destination = root.path().join("other.zip");
            fs::write(&source, b"archive").unwrap();
            let identity = archive_identity(&source).unwrap();
            fs::write(&source, b"other archive").unwrap();

            assert!(move_file(&source, &destination, true, &identity).is_err());
            assert_eq!(fs::read(&source).unwrap(), b"other archive");
            assert!(!destination.exists());
        }

        #[test]
        fn keeps_the_original_if_the_published_copy_is_changed() {
            let root = tempfile::tempdir().unwrap();
            let source = root.path().join("book.zip");
            let destination = root.path().join("copy.zip");
            fs::write(&source, b"archive").unwrap();
            fs::copy(&source, &destination).unwrap();
            let source_identity = archive_identity(&source).unwrap();
            let copied_identity = archive_identity(&destination).unwrap();
            fs::write(&destination, b"other archive").unwrap();

            let result = remove_original_after_copy(
                &source,
                &source_identity,
                &destination,
                &copied_identity,
            );
            assert!(result.is_err());
            assert_eq!(fs::read(source).unwrap(), b"archive");
            assert_eq!(fs::read(destination).unwrap(), b"other archive");
        }
    }
}
