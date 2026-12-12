import { Link } from 'react-router';

interface SectionLinksProps {
  links: ReadonlyArray<{ label: string; to: string }>;
}

export default function SectionLinks({ links }: SectionLinksProps) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 list-none m-0 p-0 text-sm font-semibold">
      {links.map(({ label, to }) => (
        <li key={to}>
          <Link
            to={to}
            className="text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
