import { STORAGE_NEEDED_TITLE, STORAGE_OPTIONAL_TITLE } from '@/pages/privacy/config/myData.const';
import { OPTIONAL_ITEMS, STORAGE_ITEMS } from '@/widgets/consent-banner';

/** The same list and words as the storage dialog, so the two cannot disagree. */
export default function BrowserStorageItems() {
  return (
    <>
      {[
        { title: STORAGE_NEEDED_TITLE, items: STORAGE_ITEMS },
        { title: STORAGE_OPTIONAL_TITLE, items: OPTIONAL_ITEMS },
      ].map(({ title, items }) => (
        <div key={title}>
          <h3 className="text-fg font-semibold">{title}</h3>
          <ul className="list-disc pl-5 text-fg-muted">
            {items.map((item) => (
              <li key={item.id}>
                {item.name}: {item.purpose}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}
