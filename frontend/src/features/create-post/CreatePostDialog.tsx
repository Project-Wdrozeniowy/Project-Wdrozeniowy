import { useIsMutating } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { CreatePostForm } from '@/features/create-post/CreatePostForm';
import { POST_PUBLISHED_TOAST } from '@/features/create-post/createPost.const';
import { getCreatePostMutationKey } from '@/shared/api/generated/orbita.api';
import { toast } from '@/shared/lib/toast';
import { postHref } from '@/shared/lib/searchUrl';
import PostDialog from '@/shared/ui/PostDialog';
interface CreatePostDialogProps {
  open: boolean;
  onClose: () => void;
}
export function CreatePostDialog({ open, onClose }: CreatePostDialogProps) {
  const navigate = useNavigate();
  const publishing = useIsMutating({ mutationKey: getCreatePostMutationKey() }) > 0;
  const [formKey, setFormKey] = useState(0);
  const [everOpened, setEverOpened] = useState(open);
  if (open && !everOpened) setEverOpened(true);
  function close() {
    if (publishing) return;
    onClose();
  }
  // The post is published: the dialog has nothing more to show, so it closes by itself, and a notice
  // says it worked and offers the post. The next opening gets a new form: the dialog only hides its
  // content, and the form's own reset does not reach what a field keeps for itself (the tag field's
  // typed text and error).
  function handlePublished(slug: string) {
    setFormKey((key) => key + 1);
    onClose();
    toast.success(POST_PUBLISHED_TOAST.title, {
      description: POST_PUBLISHED_TOAST.description,
      duration: POST_PUBLISHED_TOAST.durationMs,
      action: { label: POST_PUBLISHED_TOAST.actionLabel, onClick: () => navigate(postHref(slug)) },
    });
  }
  if (!everOpened) return null;
  return (
    <PostDialog
      open={open}
      busy={publishing}
      title="Create a post"
      description="Share your thoughts with the community"
      onClose={close}
    >
      <CreatePostForm key={formKey} onCancel={close} onPublished={handlePublished} />
    </PostDialog>
  );
}
