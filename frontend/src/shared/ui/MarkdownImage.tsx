import { useState } from 'react';
import {
  MARKDOWN_IMAGE_LABEL,
  MARKDOWN_IMAGE_UNAVAILABLE_LABEL,
  MARKDOWN_LINK_REL,
} from '@/shared/ui/markdown.const';

interface MarkdownImageProps {
  /** An HTTPS address. */
  src: string;
  alt: string;
  /** Inside a link the fallback must not become a second, nested link. */
  insideLink: boolean;
}

/**
 * A linked image of user text. The browser loads it straight from its host, without a referrer.
 * One that cannot be shown says so, keeps its description and can still be opened.
 */
export default function MarkdownImage({ src, alt, insideLink }: MarkdownImageProps) {
  const [failed, setFailed] = useState(false);

  if (!failed) {
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="inline-block h-auto max-h-96 max-w-full rounded-lg object-contain"
      />
    );
  }

  const description = alt || MARKDOWN_IMAGE_LABEL;
  return (
    <span className="inline-block max-w-full break-words rounded-lg border border-line bg-raised px-3 py-2 text-sm text-fg-muted">
      {MARKDOWN_IMAGE_UNAVAILABLE_LABEL}: {description}
      {!insideLink && (
        <>
          {' '}
          <a
            href={src}
            target="_blank"
            rel={MARKDOWN_LINK_REL}
            className="text-accent hover:underline focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            Open image address
          </a>
        </>
      )}
    </span>
  );
}
