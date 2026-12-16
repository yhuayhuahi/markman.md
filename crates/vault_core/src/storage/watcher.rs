//! External change detection.
//!
//! Native notifications only say that something happened. The vault is then
//! rescanned and compared with the last known snapshot, which internal writes keep
//! up to date under the same lock, so the app's own writes never produce events.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};

use super::scan::{Snapshot, Stamp, snapshot};
use crate::domain::{ExternalChangeEvent, VaultError};

const QUIET: Duration = Duration::from_millis(100);
const MAX_WAIT: Duration = Duration::from_millis(500);

pub(super) fn start(
    root: PathBuf,
    known: Arc<Mutex<Snapshot>>,
) -> Result<(RecommendedWatcher, Receiver<ExternalChangeEvent>), VaultError> {
    let markman_dir = root.join(".markman");
    let (signal, signals) = channel::<()>();
    let first = signal.clone();
    let mut watcher = notify::recommended_watcher(move |result: notify::Result<notify::Event>| {
        // Reading folders raises access events, and `.markman/` is internal config/themes.
        let is_access = matches!(&result, Ok(event) if matches!(event.kind, EventKind::Access(_)));
        let only_markman = matches!(
            &result,
            Ok(event) if !event.paths.is_empty() && event.paths.iter().all(|p| p.starts_with(&markman_dir))
        );
        if !is_access && !only_markman {
            let _ = signal.send(());
        }
    })
    .map_err(|e| VaultError::IoError(e.to_string()))?;
    watcher
        .watch(&root, RecursiveMode::Recursive)
        .map_err(|e| VaultError::IoError(e.to_string()))?;
    // Catches changes made between opening the vault and starting to watch.
    let _ = first.send(());
    drop(first);

    let (sender, receiver) = channel();
    thread::spawn(move || run(&root, &known, &signals, &sender));
    Ok((watcher, receiver))
}

fn run(
    root: &std::path::Path,
    known: &Mutex<Snapshot>,
    signals: &Receiver<()>,
    sender: &Sender<ExternalChangeEvent>,
) {
    // Ends when the watcher (the only signal sender) is dropped.
    while signals.recv().is_ok() {
        let start = Instant::now();
        while start.elapsed() < MAX_WAIT && signals.recv_timeout(QUIET).is_ok() {}
        let events = {
            let mut known = known.lock().unwrap_or_else(PoisonError::into_inner);
            let Ok(current) = snapshot(root) else { continue };
            let events = diff(&known, &current);
            *known = current;
            events
        };
        for event in events {
            if sender.send(event).is_err() {
                return;
            }
        }
    }
}

/// A removed and an added note with the same size and timestamp are one rename.
fn diff(before: &Snapshot, after: &Snapshot) -> Vec<ExternalChangeEvent> {
    let removed: Vec<&String> = before.keys().filter(|p| !after.contains_key(*p)).collect();
    let added: Vec<&String> = after.keys().filter(|p| !before.contains_key(*p)).collect();

    let mut candidates: HashMap<(u64, _), (Vec<&String>, Vec<&String>)> = HashMap::new();
    let key = |stamp: &Stamp| (stamp.len, stamp.modified);
    for &path in &removed {
        if let Some(Some(stamp)) = before.get(path) {
            candidates.entry(key(stamp)).or_default().0.push(path);
        }
    }
    for &path in &added {
        if let Some(Some(stamp)) = after.get(path) {
            candidates.entry(key(stamp)).or_default().1.push(path);
        }
    }
    let renames: HashMap<&String, &String> = candidates
        .values()
        .filter(|(old, new)| old.len() == 1 && new.len() == 1)
        .map(|(old, new)| (old[0], new[0]))
        .collect();
    let renamed_to: Vec<&String> = renames.values().copied().collect();

    let mut events = Vec::new();
    for path in removed {
        events.push(match renames.get(path) {
            Some(new_path) => ExternalChangeEvent::Renamed {
                old_path: path.clone(),
                new_path: (*new_path).clone(),
            },
            None => ExternalChangeEvent::Deleted { path: path.clone() },
        });
    }
    for path in added {
        if !renamed_to.contains(&path) {
            events.push(ExternalChangeEvent::Created { path: path.clone() });
        }
    }
    for (path, stamp) in after {
        if stamp.is_some() && before.get(path).is_some_and(|old| old != stamp) {
            events.push(ExternalChangeEvent::Modified { path: path.clone() });
        }
    }
    events
}
