import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';

// Feed HTML is untrusted, including descriptions already stored in the database.
// Memoization avoids reparsing it on every player timeupdate.
export default memo(function Description({ children }: { children: string }) {
    return (
        <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw, rehypeSanitize]}>
            {children}
        </ReactMarkdown>
    );
});
