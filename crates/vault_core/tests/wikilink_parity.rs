//! `parser/` and `renderer/` may not import each other, so the wikilink rules are
//! duplicated. This keeps the two copies from drifting apart.

#[test]
fn wikilink_syntax_copies_are_identical() {
    let parser = include_str!("../src/parser/syntax.rs");
    let renderer = include_str!("../src/renderer/syntax.rs");
    assert!(
        parser == renderer,
        "parser/syntax.rs and renderer/syntax.rs differ"
    );
}
