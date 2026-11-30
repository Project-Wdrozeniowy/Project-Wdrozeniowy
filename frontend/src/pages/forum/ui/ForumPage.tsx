import { CreatePostButton } from '@/features/create-post/CreatePostButton';
import FilterMenu from './FilterMenu';
import ForumFeed from './ForumFeed';
import SortTabs from './SortTabs';

/**
 * The main page of the app: the forum feed with its title, the "Create Post" button, the filters
 * and the order (Hot / New / Top) under the title, and the posts with their pages.
 */
export default function ForumPage() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-fg font-bold text-2xl">Forum</h1>
        <CreatePostButton />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <FilterMenu />
        <SortTabs />
      </div>
      <ForumFeed />
    </div>
  );
}
