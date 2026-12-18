import { useEffect, useRef } from "react";
import { detectFaces } from "@/lib/face-engine";
import { loadStudents } from "@/lib/db";
import { matchAnyKnown, addSecurityAlert, cropFaceToJpeg } from "@/lib/security-alerts";

/*
 * Watches a live camera for faces that don't match any registered student or
 * known person. A face must stay unmatched for ~2 seconds (to avoid blur /
 * turned-head false alarms) before a snapshot is taken, and each unrecognized
 * person is snapshotted at most once per 60 seconds.
 *
 * Runs its own lightweight detection loop, independent of the check-in /
 * check-out scan loops, so it works whenever the camera is live — including
 * before a scan is started.
 */

const HOLD_MS = 2000;
const COOLDOWN_MS = 60_000;
const TICK_MS = 1000;

interface RegionTrack {
  firstSeen: number;
  lastSnapshot: number;
}

/** Bucket a face into a coarse screen grid so small movements don't reset the
 *  2-second hold timer. */
function regionKey(
  box: { x: number; y: number; width: number; height: number },
  vw: number,
  vh: number,
): string {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const cell = Math.max(64, Math.round(Math.min(vw, vh) / 8));
  return `${Math.round(cx / cell)}:${Math.round(cy / cell)}`;
}

export function useUnrecognizedWatcher(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  active: boolean,
  source: string,
): void {
  const regionsRef = useRef<Map<string, RegionTrack>>(new Map());

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timer: number | null = null;

    const tick = async () => {
      if (cancelled) return;
      const video = videoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        try {
          const detected = await detectFaces(video);
          const students = loadStudents();
          const now = Date.now();
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          const seen = new Set<string>();
          for (const f of detected) {
            if (matchAnyKnown(f.descriptor, students)) continue;
            const key = regionKey(f.box, vw, vh);
            seen.add(key);
            const prev = regionsRef.current.get(key);
            const firstSeen = prev ? prev.firstSeen : now;
            const lastSnapshot = prev ? prev.lastSnapshot : 0;
            if (now - firstSeen >= HOLD_MS && now - lastSnapshot >= COOLDOWN_MS) {
              const photo = cropFaceToJpeg(video, f.box);
              if (photo) {
                addSecurityAlert(photo, source);
                regionsRef.current.set(key, { firstSeen, lastSnapshot: now });
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new CustomEvent("nurseryguard:security-alert"));
                }
              }
            } else {
              regionsRef.current.set(key, { firstSeen, lastSnapshot });
            }
          }
          // drop tracks that haven't been seen for a while
          for (const [k, r] of regionsRef.current) {
            if (!seen.has(k) && now - r.firstSeen > 10_000) regionsRef.current.delete(k);
          }
        } catch {
          /* skip frame */
        }
      }
      if (!cancelled) timer = window.setTimeout(tick, TICK_MS);
    };

    timer = window.setTimeout(tick, TICK_MS);
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [active, source, videoRef]);
}
