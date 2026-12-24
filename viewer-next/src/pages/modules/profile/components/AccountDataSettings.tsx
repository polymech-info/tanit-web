import React, { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { T, translate } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CardContent } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { deleteMyAccount, downloadMyData } from "@/modules/user/client-user";

const CONFIRM = "DELETE";

export const AccountDataSettings: React.FC<{ onDeleted: () => void }> = ({ onDeleted }) => {
  const [downloading, setDownloading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  const onDownload = async () => {
    setDownloading(true);
    try {
      await downloadMyData();
      toast.success(translate("Your data download has started"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : translate("Could not download your data"));
    } finally {
      setDownloading(false);
    }
  };

  const onConfirmDelete = async () => {
    if (confirmText !== CONFIRM) return;
    setDeleting(true);
    try {
      const result = await deleteMyAccount();
      setDialogOpen(false);
      if (result.identityDeleted) {
        toast.success(translate("Your account has been deleted"));
      } else {
        toast.message(translate("Your data was deleted. The sign-in account could not be removed, so signing in again may create an empty profile."));
      }
      onDeleted();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : translate("Could not delete your account"));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <CardContent className="space-y-8">
      <section className="space-y-2">
        <h2 className="text-base font-medium"><T>Download your data</T></h2>
        <p className="text-sm text-muted-foreground">
          <T>Save a JSON file of the profile, settings, and other records stored for this account. The file includes saved secrets such as API keys.</T>
        </p>
        <Button variant="outline" onClick={() => void onDownload()} disabled={downloading}>
          <Download className="mr-2 h-4 w-4" />
          <T>{downloading ? "Preparing..." : "Download my data"}</T>
        </Button>
      </section>

      <section className="space-y-2 border-t pt-6">
        <h2 className="text-base font-medium"><T>Delete account</T></h2>
        <p className="text-sm text-muted-foreground">
          <T>Permanently remove this account and the records tied to it. This cannot be undone.</T>
        </p>
        <Button variant="destructive" onClick={() => { setConfirmText(""); setDialogOpen(true); }}>
          <Trash2 className="mr-2 h-4 w-4" />
          <T>Delete my account</T>
        </Button>
      </section>

      <AlertDialog open={dialogOpen} onOpenChange={(open) => { if (!deleting) setDialogOpen(open); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle><T>Delete your account?</T></AlertDialogTitle>
            <AlertDialogDescription>
              <T>Type DELETE to confirm. Posts, settings, and the profile will be removed.</T>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="delete-confirm"><T>Confirmation</T></Label>
            <Input
              id="delete-confirm"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              autoComplete="off"
              placeholder={CONFIRM}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}><T>Cancel</T></AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={confirmText !== CONFIRM || deleting}
              onClick={() => void onConfirmDelete()}
            >
              <T>{deleting ? "Deleting..." : "Delete account"}</T>
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </CardContent>
  );
};
