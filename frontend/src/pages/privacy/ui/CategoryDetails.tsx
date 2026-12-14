import { useId } from 'react';
import type { ReactNode } from 'react';
import { CATEGORY_TERMS, CATEGORY_TITLES } from '@/pages/privacy/config/myData.const';
import type { Category } from '@/shared/api/generated/models/category.dto';

interface CategoryDetailsProps {
  category: Category;
  /** What this page knows beyond the server's text. */
  children?: ReactNode;
}

/** One topic: its purpose is always readable, the rest opens. */
export default function CategoryDetails({ category, children }: CategoryDetailsProps) {
  const titleId = useId();

  return (
    <details aria-labelledby={titleId} className="rounded-lg border border-line">
      <summary className="cursor-pointer rounded-lg px-4 py-3 hover:bg-raised focus-visible:outline-2 focus-visible:outline-blue-500">
        <span id={titleId} className="text-fg font-semibold text-sm">
          {CATEGORY_TITLES[category.id] ?? category.id}
        </span>
        <span className="block text-fg-subtle text-sm">{category.purpose}</span>
      </summary>
      <div className="flex flex-col gap-3 border-t border-line px-4 py-3 text-sm break-words">
        <dl className="flex flex-col gap-3">
          {(Object.keys(CATEGORY_TERMS) as Array<keyof typeof CATEGORY_TERMS>)
            .filter((key) => category[key].length > 0)
            .map((key) => (
              <div key={key}>
                <dt className="text-fg font-semibold">{CATEGORY_TERMS[key]}</dt>
                {category[key].map((text) => (
                  <dd key={text} className="text-fg-muted">
                    {text}
                  </dd>
                ))}
              </div>
            ))}
        </dl>
        {children}
      </div>
    </details>
  );
}
