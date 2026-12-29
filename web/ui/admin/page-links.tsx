import Link from "next/link";
import type { JSX } from "react";

interface PageLinksProperties {
  readonly page: number;
  readonly pages: number;
  readonly hrefOf: (target: number) => string;
}

export function PageLinks({ page, pages, hrefOf }: PageLinksProperties): JSX.Element | null {
  if (pages <= 1) return null;
  return (
    <nav className="ad-actions pd-pages" aria-label="Страницы">
      {page > 1 && (
        <Link className="btn" href={hrefOf(page - 1)}>
          Назад
        </Link>
      )}
      <span className="sub small">
        Страница {String(page)} из {String(pages)}
      </span>
      {page < pages && (
        <Link className="btn" href={hrefOf(page + 1)}>
          Вперёд
        </Link>
      )}
    </nav>
  );
}
