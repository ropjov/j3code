import { THREAD_FOLDER_NAME_MAX_LENGTH } from "@t3tools/contracts";
import { T, useGT, Var } from "gt-react";
import { useId, useState } from "react";

import { useThreadFolderActions } from "../hooks/useThreadFolderActions";
import { ProjectColorSwatches } from "./ProjectColorSwatches";
import {
  closeThreadFolderDialog as close,
  type ThreadFolderDialogRequest,
  useThreadFolderDialogRequest,
} from "./threadFolderDialogState";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

/** The menus that open it close as they run, so the root renders the dialog once. */
export function ThreadFolderDialogHost() {
  const request = useThreadFolderDialogRequest();
  return (
    <Dialog open={request !== null} onOpenChange={(open) => (open ? undefined : close())}>
      <DialogPopup className="w-full sm:w-96">
        {request === null ? null : <ThreadFolderForm request={request} />}
      </DialogPopup>
    </Dialog>
  );
}

function ThreadFolderForm({ request }: { readonly request: ThreadFolderDialogRequest }) {
  const gt = useGT();
  const nameId = useId();
  const { createFolder, editFolder, fileThreads } = useThreadFolderActions();
  const [name, setName] = useState(request.folder?.name ?? "");
  const [color, setColor] = useState(request.folder?.color ?? request.color);
  const [saving, setSaving] = useState(false);
  const trimmed = name.trim();
  const { folder, members, projectName, threads } = request;
  const save = async () => {
    if (trimmed === "" || saving) return;
    setSaving(true);
    const fields = { name: trimmed, color };
    if (folder !== null) {
      if (await editFolder(members, folder, fields)) return close();
    } else {
      const created = await createFolder(members, fields);
      if (created !== null) {
        close();
        if (threads.length > 0) await fileThreads(threads, created.id);
        return;
      }
    }
    setSaving(false);
  };
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>{folder === null ? <T>New folder</T> : <T>Edit folder</T>}</DialogTitle>
        <DialogDescription>
          <T>
            For threads in <Var>{projectName}</Var>.
          </T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={nameId}>
              <T context="label for a folder's name">Name</T>
            </Label>
            <Input
              id={nameId}
              autoFocus
              autoComplete="off"
              maxLength={THREAD_FOLDER_NAME_MAX_LENGTH}
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label render={<span />}>
              <T>Color</T>
            </Label>
            <ProjectColorSwatches label={gt`Folder color`} value={color} onChange={setColor} />
          </div>
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          <T>Cancel</T>
        </Button>
        <Button type="submit" disabled={trimmed === "" || saving}>
          {folder === null ? <T>Create folder</T> : <T>Save folder</T>}
        </Button>
      </DialogFooter>
    </form>
  );
}
