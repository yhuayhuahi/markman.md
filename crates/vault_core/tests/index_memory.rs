//! Live heap retained by the link graph and search index for the 004 fixture.
//! Execute this test binary on its own so it has a single test allocation workload.

use std::alloc::{GlobalAlloc, Layout, System};
use std::collections::BTreeMap;
use std::hint::black_box;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Instant;

use vault_core::domain::{GraphQuery, LinkGraph, PropertyValue, SearchIndex};
use vault_core::graph::MemoryLinkGraph;
use vault_core::search::MemorySearchIndex;

struct CountingAllocator;
static LIVE_BYTES: AtomicUsize = AtomicUsize::new(0);

#[global_allocator]
static ALLOCATOR: CountingAllocator = CountingAllocator;

// SAFETY: allocation and deallocation use the same allocator and layout.
// The instrumentation only updates a counter and never allocates.
unsafe impl GlobalAlloc for CountingAllocator {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let ptr = unsafe { System.alloc(layout) };
        if !ptr.is_null() {
            LIVE_BYTES.fetch_add(layout.size(), Ordering::Relaxed);
        }
        ptr
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        LIVE_BYTES.fetch_sub(layout.size(), Ordering::Relaxed);
        unsafe { System.dealloc(ptr, layout) };
    }
}

fn hydrate_indexes() -> (MemoryLinkGraph, MemorySearchIndex) {
    let paths: Vec<_> = (0..1000)
        .map(|i| format!("d{}/n{i}.md", i % 20))
        .collect();
    let body = "canción árbol palabra texto nota ".repeat(100);
    let links = paths
        .iter()
        .enumerate()
        .map(|(i, path)| {
            let targets = (1..=5)
                .map(|offset| format!("n{}", (i + offset) % 1000))
                .collect();
            (path.clone(), targets)
        })
        .collect();
    let notes = paths
        .iter()
        .map(|path| (path.clone(), path.clone(), body.clone()))
        .collect();
    let mut graph = MemoryLinkGraph::default();
    graph.hydrate(links, &paths);
    let mut search = MemorySearchIndex::default();
    search.hydrate(notes);

    let mut props = BTreeMap::new();
    props.insert("estado".into(), PropertyValue::String("activo".into()));
    props.insert("prioridad".into(), PropertyValue::Number(1.0));
    for (i, path) in paths.iter().enumerate() {
        let tags = vec![format!("tema{}", i % 10), "arquitectura".into()];
        graph.upsert_note_tags(path, &tags);
        search.upsert_note_metadata(path, &tags, &props);
    }
    (graph, search)
}

#[test]
fn indexes_retain_under_25_mb_of_live_heap() {
    let before = LIVE_BYTES.load(Ordering::Relaxed);
    let t_hydrate = Instant::now();
    let (mut graph, mut search) = hydrate_indexes();
    let hydrate_elapsed = t_hydrate.elapsed();
    let after = LIVE_BYTES.load(Ordering::Relaxed);

    let t_snap = Instant::now();
    let snap = graph.snapshot(&GraphQuery {
        center_path: None,
        depth: 2,
        include_tags: true,
    });
    let snap_elapsed = t_snap.elapsed();

    let t_search = Instant::now();
    let hits = search.search("#arquitectura estado:activo arbol");
    let search_elapsed = t_search.elapsed();
    assert!(!snap.nodes.is_empty());
    assert!(!hits.is_empty());

    let t_update = Instant::now();
    graph.upsert_note("d0/n0.md", &["n1".into()], &[]);
    graph.upsert_note_tags("d0/n0.md", &["arquitectura".into()]);
    search.upsert_note("d0/n0.md", "n0", "nuevo contenido arbol");
    let update_elapsed = t_update.elapsed();

    black_box((&graph, &search));
    let retained = after.checked_sub(before).expect("live heap decreased");
    println!(
        "index live heap: {retained} bytes | hydrate: {hydrate_elapsed:?} | snapshot: {snap_elapsed:?} | search: {search_elapsed:?} | update: {update_elapsed:?}"
    );
    assert!(retained < 25_000_000, "index heap: {retained} bytes");

    #[cfg(not(debug_assertions))]
    {
        assert!(
            hydrate_elapsed.as_millis() < 250,
            "hydration took {hydrate_elapsed:?}"
        );
        assert!(
            snap_elapsed.as_millis() < 15,
            "snapshot took {snap_elapsed:?}"
        );
        assert!(
            search_elapsed.as_millis() < 15,
            "search took {search_elapsed:?}"
        );
        assert!(
            update_elapsed.as_millis() < 5,
            "incremental update took {update_elapsed:?}"
        );
    }
}
