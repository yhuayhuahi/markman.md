//! Live heap retained by the link graph and search index for the 004 fixture.
//! Execute this test binary on its own so it has a single test allocation workload.

use std::alloc::{GlobalAlloc, Layout, System};
use std::hint::black_box;
use std::sync::atomic::{AtomicUsize, Ordering};

use vault_core::domain::{LinkGraph, SearchIndex};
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
    (graph, search)
}

#[test]
fn indexes_retain_under_25_mb_of_live_heap() {
    let before = LIVE_BYTES.load(Ordering::Relaxed);
    let indexes = hydrate_indexes();
    let after = LIVE_BYTES.load(Ordering::Relaxed);
    black_box(&indexes);
    let retained = after.checked_sub(before).expect("live heap decreased");
    println!("index live heap: {retained} bytes");
    assert!(retained < 25_000_000, "index heap: {retained} bytes");
}
