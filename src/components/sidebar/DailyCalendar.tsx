import { useMemo, useState } from "react";
import type { VaultNode } from "../../types/contracts.ts";
import { UiIcon } from "../icons/UiIcon.tsx";
import {
  extractDailyNoteDates,
  formatLocalDateIso,
  toDailyNotePath,
} from "./sidebarModel.ts";

export interface DailyCalendarProps {
  vaultTree: VaultNode | null;
  dailyNotesFolder: string;
  activePath: string | null;
  onOpenOrCreateDailyNote: (dateIso: string) => Promise<void> | void;
}

const WEEKDAYS = ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"];
const MONTHS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

/** Compact monthly calendar for daily notes mounted in the right rail below BacklinksPanel. */
export function DailyCalendar({
  vaultTree,
  dailyNotesFolder,
  activePath,
  onOpenOrCreateDailyNote,
}: DailyCalendarProps) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(() => now.getFullYear());
  const [viewMonth, setViewMonth] = useState(() => now.getMonth());
  const todayIso = formatLocalDateIso(now);

  const existingDates = useMemo(
    () => extractDailyNoteDates(vaultTree, dailyNotesFolder),
    [vaultTree, dailyNotesFolder],
  );

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    // Monday-first offset (0..6)
    const offset = (first.getDay() + 6) % 7;
    const grid: (number | null)[] = Array(offset).fill(null);
    for (let day = 1; day <= daysInMonth; day++) grid.push(day);
    return grid;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  return (
    <section className="mm-daily-calendar" aria-label="Calendario de notas diarias">
      <div className="mm-calendar-inner">
        <header className="mm-calendar-header">
          <button
            type="button"
            className="mm-calendar-nav"
            onClick={() => shiftMonth(-1)}
            aria-label="Mes anterior"
            title="Mes anterior"
          >
            <UiIcon name="chevron-left" size={14} />
          </button>
          <span className="mm-calendar-title">
            {MONTHS[viewMonth]} {viewYear}
          </span>
          <button
            type="button"
            className="mm-calendar-nav"
            onClick={() => shiftMonth(1)}
            aria-label="Mes siguiente"
            title="Mes siguiente"
          >
            <UiIcon name="chevron-right" size={14} />
          </button>
        </header>

        <div className="mm-calendar-grid mm-calendar-weekdays" aria-hidden="true">
          {WEEKDAYS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>

        <div className="mm-calendar-grid">
        {cells.map((day, idx) => {
          if (day === null) {
            return <span key={`pad-${idx}`} className="mm-calendar-pad" />;
          }
          const dateIso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const hasNote = existingDates.has(dateIso);
          const expectedPath = toDailyNotePath(dailyNotesFolder, dateIso);
          const isActive = activePath === expectedPath;
          const isToday = dateIso === todayIso;
          return (
            <button
              key={dateIso}
              type="button"
              disabled={!vaultTree}
              className={[
                "mm-calendar-day",
                hasNote ? "has-note" : "",
                isActive ? "is-active" : "",
                isToday ? "is-today" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => void onOpenOrCreateDailyNote(dateIso)}
              title={
                hasNote
                  ? `Abrir nota diaria ${dateIso}`
                  : `Crear y abrir nota diaria ${dateIso}`
              }
              aria-label={`Nota diaria ${dateIso}`}
            >
              {day}
            </button>
          );
        })}
        </div>
      </div>
    </section>
  );
}
