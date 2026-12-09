//! Pure Rust domain core for `markman.md`.
//!
//! Enforces strict Core vs. UI separation and Zero-Collision module isolation:
//! sibling modules (`storage`, `renderer`, `parser`, `graph`, `search`) depend
//! exclusively on `domain`; only `service` coordinates them.

pub mod domain;
pub mod graph;
pub mod parser;
pub mod renderer;
pub mod search;
pub mod service;
pub mod storage;
