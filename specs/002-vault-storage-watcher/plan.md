# Implementation Plan: Almacenamiento y observador de la bóveda

**Branch**: `002-vault-storage-watcher` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

## Technical Context
- Rust 1.100.1; `notify` para eventos nativos; `tempfile` para pruebas.
- `domain.rs` sin cambios. Todo en `crates/vault_core/src/storage/`.

## Diseño
- `paths.rs`: validación de rutas y contención (incluye enlaces simbólicos).
- `scan.rs`: instantánea (ruta → tamaño y fecha) y árbol `VaultNode`.
- `watcher.rs`: los eventos nativos solo avisan; se reescanea y compara con la instantánea. Las escrituras propias actualizan esa instantánea bajo el mismo candado, así que no generan eco (sin ventanas de tiempo). Un borrado y una creación con igual tamaño y fecha se reportan como `Renamed`.
- `mod.rs`: `VaultStorage` con escritura atómica (temporal, `sync`, `rename`).

## Constitution Check
Cumple I, II (solo importa `domain`), IV (atomicidad, rutas, sin `panic!`), V y VI. Sin desviaciones.

## Limitaciones conocidas
- Cada cambio externo reescanea los metadatos de toda la bóveda.
- La prueba de enlaces simbólicos se omite en Windows sin permiso para crearlos.
