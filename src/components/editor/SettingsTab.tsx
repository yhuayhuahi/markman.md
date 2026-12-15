import { useEffect, useState } from "react";
import { ipcClient, type VaultIpcClient } from "../../services/ipc.ts";
import type { ThemeDefinition, VaultConfig } from "../../types/contracts.ts";
import { applyThemeAndConfig } from "./themeRuntime.ts";

export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 24;

export interface SettingsTabProps {
  ipc?: VaultIpcClient;
  onConfigChange?: (config: VaultConfig) => void;
}

export function clampFontSize(raw: number): number {
  if (!Number.isFinite(raw)) return 16;
  return Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, Math.round(raw)));
}

export function SettingsTab({ ipc = ipcClient, onConfigChange }: SettingsTabProps) {
  const [config, setConfig] = useState<VaultConfig | null>(null);
  const [themes, setThemes] = useState<ThemeDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all([ipc.leer_config(), ipc.listar_temas()])
      .then(([loadedConfig, loadedThemes]) => {
        if (!active) return;
        setConfig(loadedConfig);
        setThemes(loadedThemes);
        applyThemeAndConfig(loadedConfig, loadedThemes);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMessage(err instanceof Error ? err.message : String(err));
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [ipc]);

  const updateDraftConfig = (patch: Partial<VaultConfig>) => {
    setConfig((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      applyThemeAndConfig(next, themes);
      return next;
    });
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const handleSave = async () => {
    if (!config) return;
    const normalized: VaultConfig = {
      ...config,
      font_size: clampFontSize(config.font_size),
    };
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const saved = await ipc.guardar_config(normalized);
      setConfig(saved);
      applyThemeAndConfig(saved, themes);
      onConfigChange?.(saved);
      setStatusMessage("Configuración guardada");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mm-settings-tab" data-testid="settings-tab">
        <div className="mm-settings-container">
          <p>Cargando configuraciones…</p>
        </div>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="mm-settings-tab" data-testid="settings-tab">
        <div className="mm-settings-container">
          <p>No se pudo cargar la configuración: {errorMessage ?? "Error desconocido"}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mm-settings-tab" data-testid="settings-tab">
      <div className="mm-settings-container">
        <h2>Configuración de la bóveda</h2>

        <section className="mm-settings-section">
          <h3>Tema visual</h3>
          <div className="mm-theme-grid" role="radiogroup" aria-label="Temas disponibles">
            {themes.map((theme) => {
              const isSelected = config.theme_id === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`mm-theme-card${isSelected ? " mm-theme-card--active" : ""}`}
                  onClick={() => updateDraftConfig({ theme_id: theme.id })}
                >
                  <strong>{theme.name}</strong>
                  <span style={{ fontSize: "11px", color: "var(--mm-text-secondary)" }}>
                    {theme.mode === "dark" ? "Oscuro" : "Claro"}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="mm-settings-section">
          <h3>Tipografía</h3>
          <label className="mm-settings-field">
            <span>Familia tipográfica</span>
            <input
              type="text"
              className="mm-settings-input"
              value={config.font_family}
              onChange={(e) => updateDraftConfig({ font_family: e.target.value })}
            />
          </label>
          <label className="mm-settings-field">
            <span>Tamaño de fuente ({MIN_FONT_SIZE}–{MAX_FONT_SIZE} px)</span>
            <input
              type="number"
              min={MIN_FONT_SIZE}
              max={MAX_FONT_SIZE}
              className="mm-settings-input"
              value={config.font_size}
              onChange={(e) =>
                updateDraftConfig({ font_size: clampFontSize(Number(e.target.value)) })
              }
            />
          </label>
        </section>

        <section className="mm-settings-section">
          <h3>Carpetas de la bóveda</h3>
          <label className="mm-settings-field">
            <span>Carpeta de notas diarias</span>
            <input
              type="text"
              className="mm-settings-input"
              value={config.daily_notes_folder}
              onChange={(e) => updateDraftConfig({ daily_notes_folder: e.target.value })}
            />
          </label>
          <label className="mm-settings-field">
            <span>Carpeta de plantillas</span>
            <input
              type="text"
              className="mm-settings-input"
              value={config.templates_folder}
              onChange={(e) => updateDraftConfig({ templates_folder: e.target.value })}
            />
          </label>
        </section>

        <div className="mm-settings-actions">
          <button
            type="button"
            className="mm-settings-save-btn"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? "Guardando…" : "Guardar configuración"}
          </button>
          {statusMessage ? (
            <span style={{ fontSize: "12px", color: "var(--mm-status-saved)" }}>
              {statusMessage}
            </span>
          ) : null}
          {errorMessage ? (
            <span style={{ fontSize: "12px", color: "var(--mm-status-error)" }}>
              {errorMessage}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
