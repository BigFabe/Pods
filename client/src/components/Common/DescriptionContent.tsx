import { memo } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';

const components: Components = {
    a({ node, ...props }) {
        const first = node?.children.length === 1 ? node.children[0] : undefined;
        const label = first?.type === 'element' && first.children.length === 1 ? first.children[0] : first;
        const timestamp = props.href && label?.type === 'text' && /^(?:\d+:)?\d{1,2}:\d{2}$/.test(label.value.trim());
        return <a {...props} className={timestamp ? 'description-time' : undefined} />;
    },
};

// Feed HTML is untrusted, including descriptions already stored in the database.
// Memoization avoids reparsing it on every player timeupdate.
export default memo(function Description({ children }: { children: string }) {
    return (
        <ReactMarkdown components={components} remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw, rehypeSanitize]}>
            {/* Markdown interprets four spaces before feed HTML as a code block. */}
            {children.replace(/^[ \t]+(?=<(?:p|div|h[1-6]|ul|ol|li|blockquote|section|br)\b)/gim, '')}
        </ReactMarkdown>
    );
});
