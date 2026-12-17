import { SITE_CREDIT_TEXT } from '@/shared/constants/siteCredit.const';

/** The project credit of the footers. */
export default function SiteCredit() {
  return <p className="text-sm text-fg-muted">{SITE_CREDIT_TEXT}</p>;
}
