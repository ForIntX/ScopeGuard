import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function usePagination<T>(items: T[], resetKey: string) {
  const [requested, setRequested] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / 10));
  const page = Math.min(requested, pages);
  useEffect(() => {
    setRequested(1);
  }, [resetKey]);
  return {
    items: items.slice((page - 1) * 10, page * 10),
    total: items.length,
    page,
    pages,
    previous: () => setRequested(Math.max(1, page - 1)),
    next: () => setRequested(Math.min(pages, page + 1)),
  };
}

export function Pagination({
  total,
  page,
  pages,
  previous,
  next,
}: {
  total: number;
  page: number;
  pages: number;
  previous: () => void;
  next: () => void;
}) {
  if (total <= 10) return null;
  return (
    <div className="pagination">
      <span>
        {(page - 1) * 10 + 1}–{Math.min(page * 10, total)} / {total} kayıt
      </span>
      <div>
        <button
          className="icon-button"
          onClick={previous}
          disabled={page === 1}
          aria-label="Önceki sayfa"
        >
          <ChevronLeft size={17} />
        </button>
        <span>
          {page} / {pages}
        </span>
        <button
          className="icon-button"
          onClick={next}
          disabled={page === pages}
          aria-label="Sonraki sayfa"
        >
          <ChevronRight size={17} />
        </button>
      </div>
    </div>
  );
}
