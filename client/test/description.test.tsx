import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Description from '../src/components/Common/DescriptionContent';

describe('untrusted feed descriptions', () => {
    it('removes active HTML, handlers, dangerous links and SVG', () => {
        const html = renderToStaticMarkup(<Description>{'<script>alert(1)</script><img src="x" onerror="alert(1)"><a href="javascript:alert(1)">bad</a><iframe srcdoc="attack"></iframe><svg onload="alert(1)"></svg>'}</Description>);
        expect(html).not.toMatch(/<script|onerror|onload|javascript:|<iframe|<svg/i);
    });
    it('keeps ordinary HTML, links and Markdown formatting', () => {
        const html = renderToStaticMarkup(<Description>{'**Hello**\n\n<p>Podcast <a href="https://example.com">link</a></p>'}</Description>);
        expect(html).toContain('<strong>Hello</strong>');
        expect(html).toContain('href="https://example.com"');
        expect(html).toContain('Podcast');
    });
});

it('renders indented feed HTML as prose and identifies chapter links', () => {
    const feed = '    <p>Intro</p>\n\n    <ul><li><a href="/chapter"><strong>01:23</strong></a> Title</li></ul>';
    const html = renderToStaticMarkup(<Description>{feed}</Description>);
    expect(html).toContain('<p>Intro</p>');
    expect(html).toContain('class="description-time"');
    expect(html).toContain('href="/chapter"');
    expect(html).not.toContain('<pre>');
});
