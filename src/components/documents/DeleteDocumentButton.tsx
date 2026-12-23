"use client";

type Props = {
  action: (formData: FormData) => Promise<void>;
};

export function DeleteDocumentButton({ action }: Props) {
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (!window.confirm("Delete this draft? This cannot be undone.")) {
          event.preventDefault();
        }
      }}
    >
      <button type="submit" className="text-sm text-slate hover:text-red-700">
        Delete
      </button>
    </form>
  );
}
