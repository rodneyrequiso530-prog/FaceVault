import { forwardRef } from "react";
import type { CameraStatus } from "@/hooks/use-camera";
import { Camera, CameraOff, Loader2, AlertTriangle } from "lucide-react";

export type OverlayTone = "match" | "unknown" | "neutral";

interface CameraViewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  status: CameraStatus;
  error: string | null;
  onStart: () => void;
  onStop: () => void;
  /** Optional overlay boxes drawn over the feed. */
  overlays?:
    | Array<{
        x: number;
        y: number;
        width: number;
        height: number;
        label?: string;
        tone: OverlayTone;
      }>
    | undefined;
}

const toneColor: Record<OverlayTone, string> = {
  match: "var(--color-success)",
  unknown: "var(--color-destructive)",
  neutral: "var(--color-primary)",
};

export const CameraView = forwardRef<HTMLDivElement, CameraViewProps>(function CameraView(
  { videoRef, status, error, onStart, onStop, overlays },
  _ref,
) {
  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-border bg-secondary shadow-inner">
      {/* soft dotted backdrop */}
      <div className="scan-grid pointer-events-none absolute inset-0 opacity-50" />

      <video
        ref={videoRef}
        playsInline
        muted
        className="absolute inset-0 h-full w-full -scale-x-100 object-cover"
      />

      {/* overlays */}
      {status === "live" && overlays && overlays.length > 0 && (
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 640 480"
          preserveAspectRatio="none"
        >
          {overlays.map((o, i) => (
            <g key={i}>
              <rect
                x={o.x}
                y={o.y}
                width={o.width}
                height={o.height}
                fill="none"
                stroke={toneColor[o.tone]}
                strokeWidth={3}
                rx={10}
              />
              {o.label && (
                <text
                  x={o.x + 6}
                  y={Math.max(o.y - 8, 14)}
                  fill={toneColor[o.tone]}
                  fontSize={15}
                  fontFamily="var(--font-sans)"
                  fontWeight={700}
                >
                  {o.label}
                </text>
              )}
            </g>
          ))}
        </svg>
      )}

      {/* scan line */}
      {status === "live" && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-primary scanline opacity-70" />
      )}

      {/* status overlays */}
      {status !== "live" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
          {status === "idle" && (
            <>
              <div className="flex h-16 w-16 items-center justify-center rounded-full border border-border bg-card shadow-sm">
                <CameraOff className="h-7 w-7 text-muted-foreground" />
              </div>
              <p className="text-sm text-muted-foreground">Camera is off</p>
              <button
                onClick={onStart}
                className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow transition-colors hover:bg-primary/90"
              >
                <Camera className="h-4 w-4" /> Start camera
              </button>
            </>
          )}
          {status === "loading" && (
            <>
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Starting camera…</p>
            </>
          )}
          {status === "error" && (
            <>
              <div className="flex h-16 w-16 items-center justify-center rounded-full border border-destructive/40 bg-destructive/10">
                <AlertTriangle className="h-7 w-7 text-destructive" />
              </div>
              <p className="max-w-xs text-sm text-destructive">{error}</p>
              <button
                onClick={onStart}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-accent"
              >
                <Camera className="h-4 w-4" /> Retry
              </button>
            </>
          )}
        </div>
      )}

      {/* live badge + stop */}
      {status === "live" && (
        <div className="absolute left-3 top-3 flex items-center gap-2">
          <span className="flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-xs font-semibold uppercase tracking-wider text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary blink" /> Live
          </span>
        </div>
      )}
      {status === "live" && (
        <button
          onClick={onStop}
          className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
        >
          <CameraOff className="h-3.5 w-3.5" /> Stop
        </button>
      )}
    </div>
  );
});
