import { Download, ArchiveRestore } from "lucide-react";
import { useRef } from "react";
import { fail, refresh, request, reset, set } from "../store";

async function download() {
  const data = await request("export");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(data)], { type: "application/json" }),
  );
  link.download = "review.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

async function restore(file: File) {
  if (
    !confirm(
      "Replace this browser’s library and history with the selected backup? Export your current library first to keep a copy.",
    )
  )
    return;
  const form = new FormData();
  form.append("file", file);
  await request("restore", { method: "POST", body: form });
  reset();
  await refresh();
  set({ notice: "Database restored in this browser" });
}

export function LibraryActions() {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button onClick={() => download().catch(fail)}>
        <Download />
        Export database
      </button>
      <input
        type="file"
        hidden
        ref={input}
        accept=".json"
        aria-label="Select backup"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) restore(file).catch(fail);
          event.target.value = "";
        }}
      />
      <button onClick={() => input.current?.click()}>
        <ArchiveRestore />
        Restore backup
      </button>
      <small className="storage-note">
        Edits stay in this browser. Export a backup before clearing site data or
        changing devices.
      </small>
    </>
  );
}
