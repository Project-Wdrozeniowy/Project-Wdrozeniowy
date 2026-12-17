import { MarkdownAction } from '@/shared/lib/markdownFormat';

export const MARKDOWN_TOOLBAR_LABEL = 'Text formatting';

export const MARKDOWN_TOOLS = [
  { action: MarkdownAction.Bold, label: 'Bold', text: 'B', style: 'font-bold' },
  { action: MarkdownAction.Italic, label: 'Italic', text: 'I', style: 'italic' },
  {
    action: MarkdownAction.Strikethrough,
    label: 'Strikethrough',
    text: 'S',
    style: 'line-through',
  },
  { action: MarkdownAction.Heading, label: 'Heading', text: 'H', style: 'font-semibold' },
  { action: MarkdownAction.List, label: 'List', text: 'List', style: '' },
  { action: MarkdownAction.Link, label: 'Link', text: 'Link', style: '' },
  { action: MarkdownAction.Image, label: 'Image link', text: 'Image', style: '' },
] as const;
