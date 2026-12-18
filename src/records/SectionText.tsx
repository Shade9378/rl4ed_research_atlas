import Markdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";

export default function SectionText({ text }: { text: string }) {
  return (
    <Markdown
      remarkPlugins={[remarkMath]}
      rehypePlugins={[
        [rehypeKatex, { trust: false, maxSize: 10, maxExpand: 500 }],
      ]}
      components={{ img: ({ alt }) => alt ?? "" }}
    >
      {text}
    </Markdown>
  );
}
