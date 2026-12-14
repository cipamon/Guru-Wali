import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { PrintTableId, TableStyleConfig, WcPrintConfig } from '../types/waliconnect';
import {
  getPrintTableMeta,
  isTableStyleCustomized,
  normalizeColWidthsSum,
  resolveTableStyle,
} from '../lib/tableStyles';

interface ResizablePrintTableProps {
  tableId: PrintTableId;
  config: WcPrintConfig;
  zoom: number;
  expectedCols: number;
  isSelected: boolean;
  showAllGuides?: boolean;
  onSelect: (id: PrintTableId) => void;
  onChangeStyle: (id: PrintTableId, next: TableStyleConfig) => void;
  onResetStyle: (id: PrintTableId) => void;
  onOpenManualSidebar: (id: PrintTableId) => void;
  tableClassName?: string;
  wrapperClassName?: string;
  children: React.ReactNode;
}

type DragSession =
  | {
      kind: 'col';
      colIndex: number;
      startClientX: number;
      origCols: number[];
      visualTableW: number;
    }
  | {
      kind: 'width';
      startClientX: number;
      origWidthPct: number;
      visualParentW: number;
    }
  | {
      kind: 'row';
      startClientY: number;
      origRowH: number;
      rowCount: number;
      scaleFactor: number;
    }
  | {
      kind: 'corner';
      startClientX: number;
      startClientY: number;
      origWidthPct: number;
      visualParentW: number;
      origRowH: number;
      rowCount: number;
      scaleFactor: number;
    };

export const ResizablePrintTable: React.FC<ResizablePrintTableProps> = ({
  tableId,
  config,
  zoom,
  expectedCols,
  isSelected,
  showAllGuides = false,
  onSelect,
  onChangeStyle,
  onResetStyle,
  onOpenManualSidebar,
  tableClassName = '',
  wrapperClassName = '',
  children,
}) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);

  const meta = getPrintTableMeta(tableId);
  const style = resolveTableStyle(config, tableId, expectedCols);
  const customized = isTableStyleCustomized(config, tableId);

  const [dragSession, setDragSession] = useState<DragSession | null>(null);
  const [dragLabel, setDragLabel] = useState<string>('');
  const latestStyleRef = useRef(style);
  latestStyleRef.current = style;
  const onChangeStyleRef = useRef(onChangeStyle);
  onChangeStyleRef.current = onChangeStyle;

  const getVisualScaleAndRect = (el: HTMLElement | null) => {
    if (!el) return { visualW: 600, scaleFactor: Math.max(0.25, zoom) };
    const rect = el.getBoundingClientRect();
    const offW = el.offsetWidth || 1;
    const isRectZoomed = Math.abs(rect.width / offW - zoom) < 0.18;
    const scaleFactor = isRectZoomed ? Math.max(0.25, rect.width / offW) : Math.max(0.25, zoom);
    const visualW = isRectZoomed ? Math.max(40, rect.width) : Math.max(40, offW * scaleFactor);
    return { visualW, scaleFactor };
  };

  useEffect(() => {
    if (!dragSession) return;

    const handleMove = (ev: PointerEvent) => {
      ev.preventDefault();
      const cur = latestStyleRef.current;

      if (dragSession.kind === 'col') {
        const dx = ev.clientX - dragSession.startClientX;
        const deltaPct = (dx / dragSession.visualTableW) * 100;
        const idx = dragSession.colIndex;
        const pairSum = dragSession.origCols[idx] + dragSession.origCols[idx + 1];
        const minW = Math.min(3.5, pairSum / 3);
        const nextLeft = Math.min(
          pairSum - minW,
          Math.max(minW, dragSession.origCols[idx] + deltaPct)
        );
        const nextRight = pairSum - nextLeft;
        const updated = [...dragSession.origCols];
        updated[idx] = Number(nextLeft.toFixed(1));
        updated[idx + 1] = Number(nextRight.toFixed(1));
        const cleanCols = normalizeColWidthsSum(updated, 2.5);
        onChangeStyleRef.current(tableId, {
          ...cur,
          colWidths: cleanCols,
        });
        setDragLabel(
          `Kol ${idx + 1}: ${cleanCols[idx].toFixed(1)}% · Kol ${idx + 2}: ${cleanCols[idx + 1].toFixed(1)}%`
        );
      } else if (dragSession.kind === 'width') {
        const dx = ev.clientX - dragSession.startClientX;
        // Centered table expands/shrinks symmetrically, so moving right border dx shifts width by 2*dx
        const deltaPct = ((dx * 2) / dragSession.visualParentW) * 100;
        const nextWidth = Math.min(100, Math.max(45, Math.round(dragSession.origWidthPct + deltaPct)));
        onChangeStyleRef.current(tableId, {
          ...cur,
          widthPct: nextWidth,
        });
        setDragLabel(`Lebar Tabel: ${nextWidth}%`);
      } else if (dragSession.kind === 'row') {
        const dy = (ev.clientY - dragSession.startClientY) / dragSession.scaleFactor;
        const perRowDelta = dy / Math.max(1, dragSession.rowCount);
        const rawNext = Math.round(dragSession.origRowH + perRowDelta);
        const nextRowH = rawNext <= 14 ? 0 : Math.min(120, rawNext);
        onChangeStyleRef.current(tableId, {
          ...cur,
          minRowHeightPx: nextRowH,
        });
        setDragLabel(nextRowH === 0 ? 'Tinggi Baris: Otomatis' : `Tinggi Min. Baris: ${nextRowH} px`);
      } else if (dragSession.kind === 'corner') {
        const dx = ev.clientX - dragSession.startClientX;
        const dy = (ev.clientY - dragSession.startClientY) / dragSession.scaleFactor;
        const deltaW = ((dx * 2) / dragSession.visualParentW) * 100;
        const nextWidth = Math.min(100, Math.max(45, Math.round(dragSession.origWidthPct + deltaW)));
        const perRowDelta = dy / Math.max(1, dragSession.rowCount);
        const rawRowH = Math.round(dragSession.origRowH + perRowDelta);
        const nextRowH = rawRowH <= 14 ? 0 : Math.min(120, rawRowH);
        onChangeStyleRef.current(tableId, {
          ...cur,
          widthPct: nextWidth,
          minRowHeightPx: nextRowH,
        });
        setDragLabel(
          `Lebar ${nextWidth}% · Baris ${nextRowH === 0 ? 'Auto' : `${nextRowH}px`}`
        );
      }
    };

    const handleUp = () => {
      setDragSession(null);
      setDragLabel('');
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [dragSession, tableId]);

  const startColDrag = (colIndex: number, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSelect(tableId);
    const { visualW } = getVisualScaleAndRect(tableRef.current);
    setDragSession({
      kind: 'col',
      colIndex,
      startClientX: e.clientX,
      origCols: [...style.colWidths],
      visualTableW: visualW,
    });
  };

  const startWidthDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSelect(tableId);
    const { visualW } = getVisualScaleAndRect(outerRef.current);
    setDragSession({
      kind: 'width',
      startClientX: e.clientX,
      origWidthPct: style.widthPct,
      visualParentW: visualW,
    });
  };

  const measureCurrentRowMetrics = () => {
    const tbodyRows = tableRef.current?.querySelectorAll('tbody tr');
    const rowCount = Math.max(1, tbodyRows?.length || 1);
    const { scaleFactor } = getVisualScaleAndRect(tableRef.current);
    let avgNaturalRowH = 26;
    if (tbodyRows && tbodyRows.length > 0) {
      let totalH = 0;
      tbodyRows.forEach((tr) => {
        totalH += (tr as HTMLElement).offsetHeight || 24;
      });
      avgNaturalRowH = Math.max(18, Math.round(totalH / tbodyRows.length));
    }
    const origRowH = style.minRowHeightPx > 0 ? style.minRowHeightPx : avgNaturalRowH;
    return { rowCount, origRowH, scaleFactor };
  };

  const startRowDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSelect(tableId);
    const { rowCount, origRowH, scaleFactor } = measureCurrentRowMetrics();
    setDragSession({
      kind: 'row',
      startClientY: e.clientY,
      origRowH,
      rowCount,
      scaleFactor,
    });
  };

  const startCornerDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSelect(tableId);
    const { visualW } = getVisualScaleAndRect(outerRef.current);
    const { rowCount, origRowH, scaleFactor } = measureCurrentRowMetrics();
    setDragSession({
      kind: 'corner',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origWidthPct: style.widthPct,
      visualParentW: visualW,
      origRowH,
      rowCount,
      scaleFactor,
    });
  };

  const cumulativeBoundaries: number[] = [];
  let running = 0;
  for (let i = 0; i < style.colWidths.length - 1; i++) {
    running += style.colWidths[i];
    cumulativeBoundaries.push(running);
  }

  const padY = style.cellPadPx;
  const padX = Math.max(4, Math.round(style.cellPadPx * 1.25));

  return (
    <div
      ref={outerRef}
      data-resizable-table={tableId}
      className={`w-full relative ${wrapperClassName}`}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(tableId);
      }}
    >
      <div
        ref={boxRef}
        className={`resizable-report-table relative mx-auto group/table transition-shadow ${
          isSelected || dragSession
            ? 'ring-2 ring-blue-500/80 ring-offset-1'
            : showAllGuides
              ? 'ring-1 ring-dashed ring-blue-400/75'
              : 'hover:ring-1 hover:ring-blue-400/60'
        }`}
        style={
          {
            width: `${style.widthPct}%`,
            '--rt-pad-y': `${padY}px`,
            '--rt-pad-x': `${padX}px`,
            '--rt-row-h': style.minRowHeightPx > 0 ? `${style.minRowHeightPx}px` : 'auto',
          } as React.CSSProperties
        }
      >
        {/* Floating Quick Toolbar (screen only) */}
        {(isSelected || dragSession) && (
          <div
            className="no-print absolute -top-9 left-0 z-30 flex flex-wrap items-center gap-1 px-2 py-1 rounded-lg bg-slate-900/95 text-white text-[10px] shadow-lg whitespace-nowrap"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="font-bold text-blue-300 pr-1 border-r border-slate-700">
              {meta.shortLabel}
            </span>
            <div className="inline-flex items-center gap-0.5 px-1 border-r border-slate-700">
              <span className="text-slate-300 mr-0.5">Huruf:</span>
              <button
                type="button"
                onClick={() =>
                  onChangeStyle(tableId, {
                    ...style,
                    fontSizePt: Number(Math.max(6, style.fontSizePt - 0.3).toFixed(1)),
                  })
                }
                className="px-1 py-0.2 rounded bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                title="Perkecil huruf tabel"
              >
                -
              </button>
              <span className="px-1 font-mono tabular-nums">{style.fontSizePt}pt</span>
              <button
                type="button"
                onClick={() =>
                  onChangeStyle(tableId, {
                    ...style,
                    fontSizePt: Number(Math.min(14, style.fontSizePt + 0.3).toFixed(1)),
                  })
                }
                className="px-1 py-0.2 rounded bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                title="Perbesar huruf tabel"
              >
                +
              </button>
            </div>
            <div className="inline-flex items-center gap-0.5 px-1 border-r border-slate-700">
              <span className="text-slate-300 mr-0.5">Lebar:</span>
              <button
                type="button"
                onClick={() =>
                  onChangeStyle(tableId, {
                    ...style,
                    widthPct: Math.max(45, style.widthPct - 5),
                  })
                }
                className="px-1 rounded bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                title="Perkecil lebar tabel"
              >
                -
              </button>
              <span className="px-1 font-mono tabular-nums">{style.widthPct}%</span>
              <button
                type="button"
                onClick={() =>
                  onChangeStyle(tableId, {
                    ...style,
                    widthPct: Math.min(100, style.widthPct + 5),
                  })
                }
                className="px-1 rounded bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                title="Perbesar lebar tabel"
              >
                +
              </button>
            </div>
            <div className="inline-flex items-center gap-0.5 px-1 border-r border-slate-700">
              <span className="text-slate-300 mr-0.5">Spasi:</span>
              <button
                type="button"
                onClick={() =>
                  onChangeStyle(tableId, {
                    ...style,
                    cellPadPx: Math.max(1, style.cellPadPx - 1),
                  })
                }
                className="px-1 rounded bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                title="Kurangi padding sel"
              >
                -
              </button>
              <span className="px-1 font-mono tabular-nums">{style.cellPadPx}px</span>
              <button
                type="button"
                onClick={() =>
                  onChangeStyle(tableId, {
                    ...style,
                    cellPadPx: Math.min(18, style.cellPadPx + 1),
                  })
                }
                className="px-1 rounded bg-slate-800 hover:bg-slate-700 font-bold cursor-pointer"
                title="Tambah padding sel"
              >
                +
              </button>
            </div>
            <button
              type="button"
              onClick={() => onOpenManualSidebar(tableId)}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-600 hover:bg-blue-500 font-semibold cursor-pointer"
              title="Atur angka kolom & ukuran secara manual di panel kiri"
            >
              <SlidersHorizontal className="w-2.5 h-2.5" />
              <span>Atur Manual</span>
            </button>
            {customized && (
              <button
                type="button"
                onClick={() => onResetStyle(tableId)}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-500 font-semibold cursor-pointer"
                title="Kembalikan ukuran tabel ini ke standar awal"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        )}

        {/* Live Drag Dimension Tooltip */}
        {dragSession && dragLabel && (
          <div className="no-print absolute -top-9 right-0 z-40 px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[10.5px] font-bold shadow-lg pointer-events-none">
            {dragLabel}
          </div>
        )}

        <table
          ref={tableRef}
          className={`w-full border-collapse ${tableClassName}`}
          style={{ fontSize: `${style.fontSizePt}pt` }}
        >
          <colgroup>
            {style.colWidths.map((w, idx) => (
              <col key={idx} style={{ width: `${w}%` }} />
            ))}
          </colgroup>
          {children}
        </table>

        {/* Column Boundary Drag Handles (screen only) */}
        {cumulativeBoundaries.map((pct, idx) => (
          <div
            key={idx}
            role="separator"
            aria-orientation="vertical"
            title={`Tarik kiri/kanan untuk ubah lebar Kolom ${idx + 1} & Kolom ${idx + 2}`}
            onPointerDown={(e) => startColDrag(idx, e)}
            style={{ left: `${pct}%` }}
            className={`no-print absolute top-0 bottom-0 w-2.5 -translate-x-1/2 z-20 cursor-col-resize flex flex-col items-center justify-start group/col ${
              dragSession?.kind === 'col' && dragSession.colIndex === idx
                ? 'opacity-100'
                : isSelected || showAllGuides
                  ? 'opacity-85'
                  : 'opacity-0 group-hover/table:opacity-80'
            }`}
          >
            <span
              className={`w-2.5 h-3.5 -mt-1.5 rounded-sm border border-white shadow-xs transition-colors ${
                dragSession?.kind === 'col' && dragSession.colIndex === idx
                  ? 'bg-blue-600'
                  : 'bg-blue-500 group-hover/col:bg-blue-600'
              }`}
            />
            <span
              className={`w-[2px] flex-1 transition-colors ${
                dragSession?.kind === 'col' && dragSession.colIndex === idx
                  ? 'bg-blue-600'
                  : 'bg-blue-500/45 group-hover/col:bg-blue-600'
              }`}
            />
          </div>
        ))}

        {/* Right Edge Drag Handle (Table Width %) */}
        <div
          title="Tarik kiri/kanan untuk mengatur lebar total tabel (%)"
          onPointerDown={startWidthDrag}
          className={`no-print absolute top-0 bottom-0 -right-1.5 w-3 z-20 cursor-ew-resize flex items-center justify-center group/rw ${
            isSelected || showAllGuides || dragSession?.kind === 'width'
              ? 'opacity-100'
              : 'opacity-0 group-hover/table:opacity-80'
          }`}
        >
          <span className="w-1.5 h-7 rounded-full bg-blue-600 border border-white shadow-xs group-hover/rw:scale-y-110 transition-transform" />
        </div>

        {/* Bottom Edge Drag Handle (Row Height) */}
        <div
          title="Tarik atas/bawah untuk mengatur tinggi minimal baris tabel"
          onPointerDown={startRowDrag}
          className={`no-print absolute left-0 right-0 -bottom-1.5 h-3 z-20 cursor-ns-resize flex items-center justify-center group/rh ${
            isSelected || showAllGuides || dragSession?.kind === 'row'
              ? 'opacity-100'
              : 'opacity-0 group-hover/table:opacity-80'
          }`}
        >
          <span className="h-1.5 w-8 rounded-full bg-blue-600 border border-white shadow-xs group-hover/rh:scale-x-110 transition-transform" />
        </div>

        {/* Bottom-Right Corner Drag Handle (Width + Row Height) */}
        <div
          title="Tarik pojok untuk mengatur lebar tabel & tinggi baris sekaligus"
          onPointerDown={startCornerDrag}
          className={`no-print absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 z-30 cursor-nwse-resize rounded-sm bg-blue-600 border-2 border-white shadow-sm ${
            isSelected || showAllGuides || dragSession?.kind === 'corner'
              ? 'opacity-100'
              : 'opacity-0 group-hover/table:opacity-90'
          }`}
        />
      </div>
    </div>
  );
};
