/**
 * RSS 订阅源的共用生成逻辑：每个语言一个 feed（`/rss.xml`、`/<lang>/rss.xml`）。
 * 条目用 `content:encoded` 输出经过降级与清理的全文，提升各家 RSS 阅读器的兼容性。
 * 浏览器里用 XML + CSS 展示（public/rss.css）。
 */
import { getRssString } from '@astrojs/rss';
import { render } from 'astro:content';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import type { APIContext } from 'astro';
import { getBlogEntrySort } from './contentUtils';
import { extractPlainExcerpt, transformRssHtml } from './rssHtml';
import { parseDateInput } from './time';
import { profileConfig, siteConfig } from '@/config';
import { getSiteTitle } from '@utils/site/siteTitle';
import { absoluteUrl, bcp47, coverShareImage, siteDescription } from '@utils/site/seo';
import { blogPostUrl } from '@utils/site/urlUtils';

/** 单个 feed 最多收录多少篇（只影响 XML 体积，全文很长） */
const MAX_ITEMS = 20;

/** 订阅源在浏览器里打开时的样式表：public/rss.css（跟站点一起部署） */
const STYLESHEET = `${import.meta.env.BASE_URL.replace(/\/+$/, '')}/rss.css`;

function withStylesheet(xml: string): string {
    const pi = `<?xml-stylesheet type="text/css" href="${STYLESHEET}"?>`;
    return /^<\?xml[^>]*\?>/.test(xml) ? xml.replace(/^<\?xml[^>]*\?>/, (decl) => decl + pi) : pi + xml;
}

function escapeAttr(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function escapeXml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

/** 抽出封面原图文件名 stem（用于判断正文里是否已包含同一张图，避免重复前置封面） */
function imageStem(imagePath: string): string {
    if (!imagePath) return '';
    const base = imagePath.split('?')[0].split('#')[0].split('/').pop() ?? '';
    return base.replace(/\.[^.]+$/, '').toLowerCase();
}

function bodyAlreadyHasCover(html: string, imagePath: string): boolean {
    const stem = imageStem(imagePath);
    if (!stem) return false;
    // Astro 产物文件名通常是 `<stem>.<hash>.<ext>` 或 `<stem>.<hash>_<id>.<ext>`
    const imgTags = html.match(/<img\b[^>]*\bsrc="([^"]+)"[^>]*>/gi) ?? [];
    for (const tag of imgTags) {
        const m = tag.match(/\bsrc="([^"]+)"/i);
        const src = (m?.[1] ?? '').toLowerCase();
        if (!src) continue;
        const file = src.split('?')[0].split('#')[0].split('/').pop() ?? '';
        if (file === `${stem}.` || file.startsWith(`${stem}.`) || file.startsWith(`${stem}_`)) {
            return true;
        }
    }
    return false;
}

export async function buildFeed(context: APIContext, lang: string) {
    // 私密文章不进 RSS：全文渲染会绕过构建期加密，标题/摘要也不该出现在订阅里
    const posts = (await getBlogEntrySort(lang))
        .filter((post) => !post.data.password)
        .slice(0, MAX_ITEMS);
    const container = await AstroContainer.create();
    const isEn = lang === 'en';

    const items = [];
    for (const post of posts) {
        const link = blogPostUrl(lang, post.id);
        const pageUrl = absoluteUrl(link);
        const liteUrl = absoluteUrl(`/lite/blog/${post.id}/`);
        const coverUrl = post.data.image ? await coverShareImage(post.data.image, post.id) : '';

        let bodyHtml = '';
        try {
            const { Content } = await render(post);
            const rawHtml = await container.renderToString(Content);
            bodyHtml = transformRssHtml(rawHtml, { pageUrl, lang });
        } catch (error) {
            // 单篇渲染失败不影响整个 feed：退化成摘要（description）
            console.warn(`[rss] 正文渲染失败，仅输出摘要：${post.id}`, error);
        }

        // 无 frontmatter description 时自动从正文提取纯文本摘要
        const description =
            post.data.description?.trim() ||
            extractPlainExcerpt(bodyHtml, 160) ||
            post.data.title;

        // 拼接完整 RSS 内容：按需前置封面图 + 清理后的正文 + 原文/Lite 页脚
        const chunks: string[] = [];
        if (coverUrl && !bodyAlreadyHasCover(bodyHtml, post.data.image)) {
            chunks.push(`<figure><img src="${escapeAttr(coverUrl)}" alt="${escapeAttr(post.data.title)}" /></figure>`);
        }
        if (bodyHtml) {
            chunks.push(bodyHtml);
        }
        chunks.push(
            isEn
                ? `<hr /><p><a href="${escapeAttr(pageUrl)}">Read full post &amp; comments</a> · <a href="${escapeAttr(liteUrl)}">Lite Mode</a></p>`
                : `<hr /><p><a href="${escapeAttr(pageUrl)}">在原站阅读全文与评论</a> · <a href="${escapeAttr(liteUrl)}">极简兼容版（Lite）</a></p>`,
        );
        const content = chunks.join('\n');

        const itemCustomData = [
            `<dc:creator>${escapeXml(profileConfig.name)}</dc:creator>`,
            coverUrl ? `<media:content url="${escapeXml(coverUrl)}" medium="image" />` : '',
        ]
            .filter(Boolean)
            .join('');

        items.push({
            title: post.data.title,
            pubDate: post.data.pubDate,
            description,
            content,
            categories: post.data.category ? [post.data.category] : undefined,
            link,
            customData: itemCustomData,
        });
    }

    const site = context.site ?? siteConfig.rootSiteUrl ?? 'https://momo.motues.top';
    const selfUrl = new URL(context.url.pathname, site).href;
    // 站点最近一次更新的时间：优先最后修改时间，没有文章时退回构建时间
    const lastBuild = posts.reduce<Date | undefined>((latest, post) => {
        for (const value of [post.data.updatedDate, post.data.pubDate]) {
            if (!value) continue;
            const time = value instanceof Date ? value : parseDateInput(value);
            if (!Number.isNaN(time.valueOf()) && (!latest || time > latest)) latest = time;
        }
        return latest;
    }, undefined) ?? new Date();

    const xml = await getRssString({
        title: getSiteTitle(),
        description: siteDescription(lang) || profileConfig.description,
        site,
        items,
        xmlns: {
            atom: 'http://www.w3.org/2005/Atom',
            dc: 'http://purl.org/dc/elements/1.1/',
            media: 'http://search.yahoo.com/mrss/',
        },
        customData: [
            `<language>${bcp47(lang)}</language>`,
            `<lastBuildDate>${new Date(lastBuild).toUTCString()}</lastBuildDate>`,
            `<atom:link href="${selfUrl}" rel="self" type="application/rss+xml"/>`,
        ].join(''),
        trailingSlash: true,
    });

    return new Response(withStylesheet(xml), {
        headers: { 'Content-Type': 'application/xml' },
    });
}
