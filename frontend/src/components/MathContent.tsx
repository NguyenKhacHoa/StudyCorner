"use client";

import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";

export interface MathContentProps {
  content: string;
  className?: string;
}

/**
 * Component render nội dung Markdown + công thức toán KaTeX an toàn XSS.
 * - Cô lập CSS hoàn toàn trong `.quiz-math-content` (docs/RULES.md #6).
 * - Tuyệt đối KHÔNG sử dụng `dangerouslySetInnerHTML`.
 */
export function MathContent({ content, className }: MathContentProps) {
  const wrapperClass = className
    ? `quiz-math-content ${className}`
    : "quiz-math-content";

  return (
    <div className={wrapperClass}>
      <ReactMarkdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[
          [rehypeKatex, { trust: false, strict: false, throwOnError: false }],
        ]}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
