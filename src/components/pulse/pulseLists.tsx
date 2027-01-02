import type { Components } from 'react-markdown';

const spacing = 'mb-3 list-outside space-y-3 ps-6 last:mb-0 [&_li>ol]:mt-2 [&_li>ul]:mt-2';

export const pulseLists = {
  ul: ({ children }) => <ul className={`list-disc ${spacing}`}>{children}</ul>,
  ol: ({ children, start }) => <ol start={start} className={`list-decimal ${spacing}`}>{children}</ol>,
} satisfies Components;
