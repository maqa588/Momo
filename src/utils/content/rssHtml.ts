/**
 * RSS 正文 HTML 转换器（基于 parse5 AST）：
 * 把 Momo 站点特有的交互组件 / 卡片 / 样式壳降级为各家 RSS 阅读器都能良好渲染的语义 HTML。
 */
import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
type ParentNode = DefaultTreeAdapterMap['parentNode'];
type TextNode = DefaultTreeAdapterMap['textNode'];
type Attribute = DefaultTreeAdapterMap['attribute'];

export interface RssTransformOptions {
    pageUrl: string;
    lang: string;
}

const ADMONITION_META: Record<string, { icon: string; zh: string; en: string }> = {
    note: { icon: '📝', zh: '提示', en: 'NOTE' },
    tip: { icon: '💡', zh: '技巧', en: 'TIP' },
    important: { icon: '❗', zh: '重要', en: 'IMPORTANT' },
    warning: { icon: '⚠️', zh: '警告', en: 'WARNING' },
    caution: { icon: '🚨', zh: '注意', en: 'CAUTION' },
};

const SPOILER_LABEL: Record<string, string> = {
    'zh-cn': '剧透 / 隐藏内容（点击展开）',
    en: 'Spoiler / Hidden content (click to expand)',
};

function isElement(node: Node): node is Element {
    return 'tagName' in node;
}

function isText(node: Node): node is TextNode {
    return node.nodeName === '#text';
}

function getAttr(el: Element, name: string): string | undefined {
    return el.attrs.find((a) => a.name === name)?.value;
}

function setAttr(el: Element, name: string, value: string): void {
    const existing = el.attrs.find((a) => a.name === name);
    if (existing) existing.value = value;
    else el.attrs.push({ name, value });
}

function removeAttr(el: Element, name: string): void {
    el.attrs = el.attrs.filter((a) => a.name !== name);
}

function getClasses(el: Element): string[] {
    const raw = getAttr(el, 'class') ?? '';
    return raw.split(/\s+/).filter(Boolean);
}

function hasClass(el: Element, className: string): boolean {
    return getClasses(el).includes(className);
}

function makeText(value: string): TextNode {
    return { nodeName: '#text', value };
}

function makeEl(
    tagName: string,
    attrs: Attribute[] = [],
    childNodes: Node[] = [],
    parentNode: ParentNode | null = null,
): Element {
    const el: Element = {
        nodeName: tagName,
        tagName,
        attrs,
        namespaceURI: 'http://www.w3.org/1999/xhtml' as Element['namespaceURI'],
        childNodes,
        parentNode,
    };
    for (const child of childNodes) {
        child.parentNode = el;
    }
    return el;
}

function textOf(node: Node): string {
    if (isText(node)) return node.value;
    if (!('childNodes' in node)) return '';
    if (isElement(node) && node.tagName === 'br') return '\n';
    return node.childNodes.map(textOf).join('');
}

function findFirst(root: Node, pred: (el: Element) => boolean): Element | null {
    if (isElement(root)) {
        if (pred(root)) return root;
        for (const child of root.childNodes) {
            const hit = findFirst(child, pred);
            if (hit) return hit;
        }
    } else if ('childNodes' in root) {
        for (const child of root.childNodes) {
            const hit = findFirst(child, pred);
            if (hit) return hit;
        }
    }
    return null;
}

function findAll(root: Node, pred: (el: Element) => boolean, out: Element[] = []): Element[] {
    if (isElement(root) && pred(root)) out.push(root);
    if ('childNodes' in root) {
        for (const child of root.childNodes) findAll(child, pred, out);
    }
    return out;
}

function absolutizeUrl(value: string, base: string): string {
    if (!value || /^(https?:|data:|mailto:|tel:|#)/i.test(value)) return value;
    try {
        return new URL(value, base).href;
    } catch {
        return value;
    }
}

function absolutizeSrcset(srcset: string, base: string): string {
    return srcset
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map((entry) => {
            const parts = entry.split(/\s+/);
            const url = parts[0];
            const rest = parts.slice(1);
            return [absolutizeUrl(url, base), ...rest].join(' ');
        })
        .join(', ');
}

function makeQuoteNotice(label: string, icon: string, bodyNodes: Node[]): Element {
    return makeEl('blockquote', [], [
        makeEl('p', [], [
            makeText(`${icon} `),
            makeEl('strong', [], [makeText(label)]),
            ...bodyNodes,
        ]),
    ]);
}

function transformCodeBlock(el: Element): Node[] {
    const titleEl = findFirst(el, (c) => hasClass(c, 'title') && c.tagName === 'span');
    const titleText = titleEl ? textOf(titleEl).trim() : '';

    const preEl = findFirst(el, (c) => c.tagName === 'pre');
    const lang = preEl ? (getAttr(preEl, 'data-language') ?? '').trim() : '';

    const ecLines = findAll(el, (c) => hasClass(c, 'ec-line'));
    let codeText = '';
    if (ecLines.length > 0) {
        codeText = ecLines
            .map((line) => {
                const codeDiv = findFirst(line, (c) => hasClass(c, 'code'));
                const raw = textOf(codeDiv ?? line);
                // Expressive Code 空行常用单一换行或 U+00A0 占位
                return raw.replace(/\r?\n$/, '');
            })
            .join('\n');
    } else if (preEl) {
        const codeEl = findFirst(preEl, (c) => c.tagName === 'code');
        codeText = textOf(codeEl ?? preEl);
    }

    const codeAttrs: Attribute[] = [];
    if (lang && lang !== 'plaintext' && lang !== 'text') {
        codeAttrs.push({ name: 'class', value: `language-${lang}` });
    }
    const preNode = makeEl('pre', [], [makeEl('code', codeAttrs, [makeText(codeText)])]);

    if (titleText) {
        return [makeEl('p', [], [makeEl('strong', [], [makeText(titleText)])]), preNode];
    }
    return [preNode];
}

function transformRuby(el: Element): Node {
    const out: Node[] = [];
    const hasRp = el.childNodes.some((c) => isElement(c) && c.tagName === 'rp');
    for (const child of el.childNodes) {
        if (isElement(child) && child.tagName === 'rt' && !hasRp) {
            out.push(makeEl('rp', [], [makeText('(')]));
            out.push(child);
            out.push(makeEl('rp', [], [makeText(')')]));
        } else {
            out.push(child);
        }
    }
    return makeEl('ruby', [], out);
}

function transformChildren(
    parent: ParentNode,
    opts: RssTransformOptions,
    inSvg: boolean,
): void {
    const isEn = opts.lang === 'en';
    const next: Node[] = [];

    for (const node of parent.childNodes) {
        if (isText(node)) {
            // 清除 rehype-link-target 在 newtab-icon SVG 前插入的 Word Joiner (U+2060)
            const cleaned = node.value.replace(/\u2060/g, '');
            if (cleaned) next.push(makeText(cleaned));
            continue;
        }

        if (!isElement(node)) {
            continue;
        }

        const tag = node.tagName.toLowerCase();

        // 1. 移除不适用于 RSS 阅读器的标签
        if (
            tag === 'script' ||
            tag === 'style' ||
            tag === 'noscript' ||
            tag === 'template'
        ) {
            continue;
        }
        if (tag === 'link' && (getAttr(node, 'rel') ?? '').toLowerCase() === 'stylesheet') {
            continue;
        }
        if (hasClass(node, 'hidden') || hasClass(node, 'copy') || hasClass(node, 'mermaid-diagram-canvas')) {
            continue;
        }
        if (tag === 'svg' && hasClass(node, 'newtab-icon')) {
            continue;
        }

        // 2. 动态卡片与加密块降级为带链接的 blockquote
        if (tag === 'momo-encrypt') {
            next.push(
                makeEl('blockquote', [], [
                    makeEl('p', [], isEn
                        ? [
                            makeText('🔒 This section is encrypted. '),
                            makeEl('a', [{ name: 'href', value: opts.pageUrl }], [makeText('Open the post to unlock it')]),
                            makeText('.'),
                        ]
                        : [
                            makeText('🔒 此处内容已加密，'),
                            makeEl('a', [{ name: 'href', value: opts.pageUrl }], [makeText('请前往原文解锁查看')]),
                            makeText('。'),
                        ]),
                ]),
            );
            continue;
        }

        if (tag === 'a' && hasClass(node, 'card-music')) {
            const songId = (getAttr(node, 'data-song-id') ?? '').trim();
            const href = songId
                ? `https://music.163.com/#/song?id=${songId}`
                : absolutizeUrl(getAttr(node, 'href') ?? opts.pageUrl, opts.pageUrl);
            const label = isEn ? 'NetEase Cloud Music' : '网易云音乐';
            const linkText = isEn
                ? (songId ? `Listen on NetEase Cloud Music (ID: ${songId})` : 'Listen on NetEase Cloud Music')
                : (songId ? `前往网易云音乐收听（曲目 ID: ${songId}）` : '前往网易云音乐收听');
            next.push(
                makeQuoteNotice(label, '🎵', [
                    makeText(isEn ? ': ' : '：'),
                    makeEl('a', [{ name: 'href', value: href }], [makeText(linkText)]),
                ]),
            );
            continue;
        }

        if (tag === 'a' && hasClass(node, 'card-github')) {
            const repo = (getAttr(node, 'data-repo') ?? '').trim();
            const href = repo
                ? `https://github.com/${repo}`
                : absolutizeUrl(getAttr(node, 'href') ?? opts.pageUrl, opts.pageUrl);
            const label = isEn ? 'GitHub Repository' : 'GitHub 仓库';
            const linkText = repo || href;
            next.push(
                makeQuoteNotice(label, '📦', [
                    makeText(isEn ? ': ' : '：'),
                    makeEl('a', [{ name: 'href', value: href }], [makeText(linkText)]),
                ]),
            );
            continue;
        }

        // 3. Expressive Code 转为干净的 <pre><code>
        if (hasClass(node, 'expressive-code')) {
            const replaced = transformCodeBlock(node);
            for (const r of replaced) {
                r.parentNode = parent;
                next.push(r);
            }
            continue;
        }

        // 4. Mermaid 图表降级为源码 + 原文链接
        if (tag === 'figure' && hasClass(node, 'mermaid-diagram')) {
            const srcPre = findFirst(
                node,
                (c) => c.tagName === 'pre' && (hasClass(c, 'mermaid-diagram-source') || getAttr(c, 'data-mermaid-source') !== undefined),
            );
            const code = srcPre ? textOf(srcPre).trim() : '';
            const captionNodes: Node[] = isEn
                ? [
                    makeText('Mermaid diagram source · '),
                    makeEl('a', [{ name: 'href', value: opts.pageUrl }], [makeText('View rendered chart in original post')]),
                ]
                : [
                    makeText('Mermaid 图表源码 · '),
                    makeEl('a', [{ name: 'href', value: opts.pageUrl }], [makeText('前往原文查看渲染后的图表')]),
                ];
            next.push(
                makeEl('figure', [], [
                    makeEl('pre', [], [makeEl('code', [{ name: 'class', value: 'language-mermaid' }], [makeText(code)])]),
                    makeEl('figcaption', [], captionNodes),
                ]),
            );
            continue;
        }

        // 5. KaTeX 公式降级为 TeX 源码（避免无 CSS 时重复/乱码）
        if (hasClass(node, 'katex-display') || hasClass(node, 'katex')) {
            const isDisplay = hasClass(node, 'katex-display');
            const annotation = findFirst(
                node,
                (c) => c.tagName === 'annotation' && (getAttr(c, 'encoding') ?? '').includes('tex'),
            );
            if (annotation) {
                const tex = textOf(annotation).trim();
                next.push(
                    isDisplay
                        ? makeEl('pre', [], [makeEl('code', [{ name: 'class', value: 'language-latex' }], [makeText(tex)])])
                        : makeEl('code', [], [makeText(tex)]),
                );
                continue;
            }
            // 无 annotation 时去掉 .katex-html，仅保留 MathML
            node.childNodes = node.childNodes.filter(
                (c) => !(isElement(c) && hasClass(c, 'katex-html')),
            );
        }

        // 6. 居中引用 / 歌词块转为语义 <blockquote>
        if (tag === 'div' && hasClass(node, 'quote')) {
            const bq = makeEl('blockquote', [], node.childNodes, parent);
            transformChildren(bq, opts, false);
            next.push(bq);
            continue;
        }

        // 7. 提示块（:::note / :::tip / :::important / :::warning / :::caution）转为 <blockquote>
        const classes = getClasses(node);
        const admType = tag === 'div' ? classes.find((c) => c in ADMONITION_META) : undefined;
        if (admType) {
            const meta = ADMONITION_META[admType];
            let titleText = isEn ? meta.en : meta.zh;
            const body: Node[] = [];
            for (const child of node.childNodes) {
                if (isElement(child) && hasClass(child, 'admonition-title')) {
                    const custom = textOf(child).trim();
                    if (custom) titleText = custom;
                } else {
                    body.push(child);
                }
            }
            const titleP = makeEl('p', [], [makeEl('strong', [], [makeText(`${meta.icon} ${titleText}`)])]);
            const bq = makeEl('blockquote', [], [titleP, ...body], parent);
            transformChildren(bq, opts, false);
            next.push(bq);
            continue;
        }

        // 8. 展开图片拼图壳（.image-collage / .collage-item / .collage-media），保留内部 <figure>/<img>
        if (
            tag === 'div' &&
            (hasClass(node, 'image-collage') ||
                hasClass(node, 'collage-item') ||
                hasClass(node, 'collage-media'))
        ) {
            transformChildren(node, opts, false);
            for (const child of node.childNodes) {
                child.parentNode = parent;
                next.push(child);
            }
            continue;
        }

        // 9. 行内特殊语法降级
        if (tag === 'span' && hasClass(node, 'spoiler')) {
            transformChildren(node, opts, false);
            next.push(
                makeEl('details', [], [
                    makeEl('summary', [], [makeText(SPOILER_LABEL[opts.lang] ?? SPOILER_LABEL['zh-cn'])]),
                    ...node.childNodes,
                ]),
            );
            continue;
        }
        if (tag === 'span' && hasClass(node, 'underline-text')) {
            transformChildren(node, opts, false);
            next.push(makeEl('u', [], node.childNodes));
            continue;
        }
        if (tag === 'span' && hasClass(node, 'rainbow-text')) {
            transformChildren(node, opts, false);
            next.push(makeEl('strong', [], node.childNodes));
            continue;
        }
        if (tag === 'ruby') {
            transformChildren(node, opts, false);
            next.push(transformRuby(node));
            continue;
        }

        // 10. 递归处理子节点并清理属性
        const enteringSvg = inSvg || tag === 'svg';
        transformChildren(node, opts, enteringSvg);

        // 移除空 <p>（不含任何子元素且文本全为空白）
        if (tag === 'p') {
            const hasContent = node.childNodes.some((c) => {
                if (isElement(c)) return true;
                return isText(c) && c.value.trim().length > 0;
            });
            if (!hasContent) continue;
        }

        // 地址绝对化
        for (const attr of node.attrs) {
            if (attr.name === 'href' || attr.name === 'src' || attr.name === 'poster') {
                attr.value = absolutizeUrl(attr.value, opts.pageUrl);
            } else if (attr.name === 'srcset') {
                attr.value = absolutizeSrcset(attr.value, opts.pageUrl);
            }
        }

        // 清理站点私有属性与无意义 class / style
        if (!enteringSvg) {
            removeAttr(node, 'style');
            removeAttr(node, 'id');
            removeAttr(node, 'tabindex');

            if (tag === 'img') {
                removeAttr(node, 'class');
                removeAttr(node, 'loading');
                removeAttr(node, 'decoding');
            } else if (tag === 'code') {
                const langClass = getClasses(node).find((c) => c.startsWith('language-'));
                if (langClass) setAttr(node, 'class', langClass);
                else removeAttr(node, 'class');
            } else {
                removeAttr(node, 'class');
            }
        }

        node.attrs = node.attrs.filter((a) => {
            if (a.name.startsWith('data-search-')) return false;
            if (a.name.startsWith('data-astro-')) return false;
            if (tag === 'img' && a.name.startsWith('data-')) return false;
            return true;
        });

        // 清除多余的 target="_blank" 属性（大多数阅读器会自动在新窗口打开）
        if (tag === 'a') {
            removeAttr(node, 'target');
            removeAttr(node, 'rel');
        }

        node.parentNode = parent;
        next.push(node);
    }

    parent.childNodes = next;
}

/** 把渲染后的文章正文 HTML 转换为 RSS 阅读器友好的干净 HTML */
export function transformRssHtml(rawHtml: string, opts: RssTransformOptions): string {
    const fragment = parseFragment(rawHtml);
    transformChildren(fragment, opts, false);
    return serialize(fragment).trim();
}

/** 从转换后的 HTML 里提取纯文本摘要（跳过代码块） */
export function extractPlainExcerpt(html: string, maxLen = 160): string {
    const fragment = parseFragment(html);
    const parts: string[] = [];

    function walk(node: Node): void {
        if (isText(node)) {
            parts.push(node.value);
            return;
        }
        if (isElement(node)) {
            const tag = node.tagName.toLowerCase();
            if (tag === 'pre' || tag === 'svg' || tag === 'script' || tag === 'style' || tag === 'figcaption') {
                return;
            }
            if (tag === 'br' || tag === 'p' || tag === 'div' || tag === 'blockquote' || tag === 'li') {
                parts.push(' ');
            }
        }
        if ('childNodes' in node) {
            for (const child of node.childNodes) walk(child);
        }
    }

    walk(fragment);
    const clean = parts.join(' ').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    return clean.length > maxLen ? `${clean.slice(0, maxLen).trim()}…` : clean;
}
