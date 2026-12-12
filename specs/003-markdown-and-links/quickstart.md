# Quickstart: 003-markdown-and-links

```bash
cargo test -p vault_core                              # todo
cargo test -p vault_core --release --lib -- renderer  # incluye el límite de 50 ms
cargo clippy -p vault_core --all-targets -- -D warnings
```

Resultado esperado: 0 fallos y 0 avisos. El formato del HTML está en [contracts/html-output.md](./contracts/html-output.md).
