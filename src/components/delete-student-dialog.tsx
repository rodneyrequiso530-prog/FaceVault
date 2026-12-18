import type { Student } from "@/lib/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Trash2 } from "lucide-react";

export function DeleteStudentDialog({
  student,
  onClose,
  onDeleted,
}: {
  student: Student;
  onClose: () => void;
  onDeleted: () => void;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-destructive">
            <AlertTriangle className="h-5 w-5" /> Delete student account
          </DialogTitle>
          <DialogDescription>
            This will permanently delete this student's account, photos and face data.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
          <div className="flex items-center gap-3">
            <img
              src={student.profilePhoto}
              alt={student.fullName}
              className="h-12 w-12 rounded-full border border-border object-cover"
            />
            <div>
              <p className="font-bold">{student.fullName}</p>
              <p className="font-mono text-xs text-muted-foreground">
                {student.id} · {student.classSection}
              </p>
            </div>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            Their check-in history will also be removed. This cannot be undone.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onDeleted} className="gap-2">
            <Trash2 className="h-4 w-4" /> Delete permanently
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
