import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useAuth } from "../app/AuthContext";
import { api } from "../lib/api";
import { Modal } from "./Modal";
import { ErrorMessage } from "./Feedback";

const messages = {
  issues: [
    "Görevi sil",
    "Görev yalnızca ScopeGuard’dan silinecek. Eşitleme sırasında tekrar gelebilir.",
  ],
  sprints: [
    "Sprinti sil",
    "Sprint, analizleri ve raporları silinecek. Görevler sprint dışında kalacak.",
  ],
  reports: [
    "Raporu sil",
    "Kayıtlı PDF ve rapor verileri kalıcı olarak silinecek.",
  ],
};

export function DeleteButton({
  resource,
  id,
  name,
  onDeleted,
  disabled,
}: {
  resource: keyof typeof messages;
  id: string;
  name: string;
  onDeleted: () => void;
  disabled?: boolean;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (user?.role !== "admin" && user?.role !== "manager") return null;
  const [title, message] = messages[resource];
  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api(`/${resource}/${id}`, { method: "DELETE" });
      setOpen(false);
      onDeleted();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="icon-button danger"
        aria-label={`${name} sil`}
        title={title}
        disabled={disabled}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        <Trash2 size={16} />
      </button>
      {open && (
        <Modal
          title={title}
          onClose={() => {
            if (!busy) setOpen(false);
          }}
        >
          <div className="dialog-form">
            <p>
              <strong>{name}</strong>
            </p>
            <p>{message}</p>
            <ErrorMessage message={error} />
            <div className="dialog-actions">
              <button
                className="button button-secondary"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Vazgeç
              </button>
              <button
                className="button button-danger"
                disabled={busy}
                onClick={remove}
              >
                {busy ? "Siliniyor…" : title}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
