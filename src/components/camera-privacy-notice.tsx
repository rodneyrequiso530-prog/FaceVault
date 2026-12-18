import { Camera } from "lucide-react";

/** Small visible notice shown on every classroom camera screen. */
export function CameraPrivacyNotice() {
  return (
    <p className="flex items-center justify-center gap-1.5 text-center text-xs leading-snug text-muted-foreground">
      <Camera className="h-4 w-4 shrink-0" />
      For classroom safety, this camera saves a photo of anyone it doesn't recognize. Only the
      teacher can see it.
    </p>
  );
}
