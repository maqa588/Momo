#!/usr/bin/env node
// 将 Lite 正文图片转成基线 JPEG，为个人头像生成带圆形边框的 PNG。
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, serializeOuter } from 'parse5';
import sharp from 'sharp';
import { siteConfig } from '../../src/config.ts';
import { formatBytes, log } from '../momo/lib.js';
import { msg } from '../momo/i18n.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const distArg = process.argv.indexOf('--dist');
const DIST = distArg > -1 && process.argv[distArg + 1]
    ? resolve(process.argv[distArg + 1])
    : join(ROOT, 'dist');
const POSTS = join(DIST, 'lite', 'blog');
const OUTPUT = join(DIST, 'lite', 'img', 'posts');
const AVATARS = join(DIST, 'lite', 'img', 'profile');
const SITE = new URL(siteConfig.rootSiteUrl || 'https://momo.motues.top');
const BASE = SITE.pathname.replace(/\/+$/, '');
const QUALITY = 55;
const MAX_SIDE = 1200;
const indent = process.env.MOMO_BUILD_STEP ? 4 : 2;
const converted = new Map();
const imagesByPath = new Map();
const avatars = new Map();

function urlPath(path) {
    return path.split(sep).map(encodeURIComponent).join('/');
}

function* elements(node) {
    if (node.tagName) yield node;
    for (const child of node.childNodes ?? []) yield* elements(child);
}

function imageInput(src, pageUrl, output) {
    const inline = /^data:image\/[\w.+-]+;base64,(.*)$/is.exec(src);
    if (inline) return Buffer.from(inline[1], 'base64');

    const url = new URL(src, pageUrl);
    if (url.origin !== SITE.origin) return;
    const pathname = BASE && url.pathname.startsWith(BASE + '/')
        ? url.pathname.slice(BASE.length)
        : url.pathname;
    const file = resolve(DIST, '.' + decodeURIComponent(pathname));
    if (file.startsWith(DIST + sep) && !file.startsWith(output + sep)) return file;
}

async function convert(input) {
    if (imagesByPath.has(input)) return imagesByPath.get(input);
    const source = typeof input === 'string' ? await readFile(input) : input;
    const key = createHash('sha256').update(source).digest('hex');
    if (!converted.has(key)) {
        const jpeg = await sharp(source)
            .autoOrient()
            .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
            .flatten({ background: '#fff' })
            .jpeg({ quality: QUALITY, progressive: false })
            .toBuffer();
        const file = join(OUTPUT, key + '.jpg');
        await mkdir(OUTPUT, { recursive: true });
        await writeFile(file, jpeg);
        converted.set(key, { file, size: jpeg.length });
    }
    const { file } = converted.get(key);
    if (typeof input === 'string') imagesByPath.set(input, file);
    return file;
}

async function convertAvatar(input) {
    const source = typeof input === 'string' ? await readFile(input) : input;
    const key = createHash('sha256').update(source).digest('hex');
    if (avatars.has(key)) return avatars.get(key);
    // 按两倍像素绘制边框和透明圆角，IE8 也能直接显示。
    const mask = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><circle cx="80" cy="80" r="80" fill="white"/></svg>');
    const frame = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><circle cx="90" cy="90" r="89" fill="white" stroke="#ccc" stroke-width="2"/></svg>');
    const portrait = await sharp(source).autoOrient().resize(160, 160, { fit: 'cover' }).png().toBuffer();
    const circle = await sharp(portrait).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
    const file = join(AVATARS, key + '.png');
    await mkdir(AVATARS, { recursive: true });
    await sharp(frame).composite([{ input: circle, gravity: 'centre' }]).png().toFile(file);
    avatars.set(key, file);
    return file;
}

async function rewritePage(page, { profile = false } = {}) {
    const original = await readFile(page, 'utf8').catch((error) => {
        if (profile && error.code === 'ENOENT') return '';
        throw error;
    });
    if (!original) return;
    const document = parse(original, { sourceCodeLocationInfo: true });
    const body = profile ? document : [...elements(document)].find((node) => node.attrs.some(
        ({ name, value }) => name === 'class' && value.split(/\s+/).includes('post-content'),
    ));
    if (!body) return;
    const pageUrl = new URL(BASE + '/' + urlPath(relative(DIST, page)), SITE);
    const edits = [];
    for (const img of elements(body)) {
        if (img.tagName !== 'img' || !img.sourceCodeLocation) continue;
        if (profile && !img.attrs.some(({ name }) => name === 'data-lite-avatar')) continue;
        const src = img.attrs.find(({ name }) => name === 'src');
        if (!src?.value.trim()) continue;
        let file;
        try {
            const input = imageInput(src.value.trim(), pageUrl, profile ? AVATARS : OUTPUT);
            if (!input) continue;
            file = await (profile ? convertAvatar(input) : convert(input));
        } catch (error) {
            const image = src.value.startsWith('data:') ? '(data URL)' : src.value;
            log.warn(msg('保留无法转换的图片 {image}：{error}', 'Keeping unconverted image {image}: {error}', {
                image, error: error.message,
            }), { indent });
            continue;
        }

        src.value = urlPath(relative(dirname(page), file));
        // Astro 的尺寸来自原图。让 Lite 正文按 JPEG 的固有比例缩放。
        const remove = profile ? ['srcset', 'sizes'] : ['srcset', 'sizes', 'width', 'height'];
        img.attrs = img.attrs.filter(({ name }) => !remove.includes(name));
        edits.push({ ...img.sourceCodeLocation, html: serializeOuter(img) });
        // 让支持 picture 的浏览器也使用同一张 JPEG。
        if (img.parentNode.tagName === 'picture') {
            for (const source of img.parentNode.childNodes) {
                if (source.tagName !== 'source' || !source.sourceCodeLocation) continue;
                edits.push({ ...source.sourceCodeLocation, html: '' });
            }
        }
    }
    if (edits.length === 0) return;
    let html = original;
    for (const { startOffset, endOffset, html: replacement } of edits.sort((a, b) => b.startOffset - a.startOffset)) {
        html = html.slice(0, startOffset) + replacement + html.slice(endOffset);
    }
    await writeFile(page, html);
}

if (!process.env.MOMO_BUILD_STEP) log.title(msg('转换 Lite 文章图片', 'Convert Lite post images'));
const entries = await readdir(POSTS, { recursive: true, withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
});
for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.html')) await rewritePage(join(entry.parentPath, entry.name));
}
for (const page of ['index.html', 'about/index.html']) {
    await rewritePage(join(DIST, 'lite', page), { profile: true });
}
const bytes = [...converted.values()].reduce((total, image) => total + image.size, 0);
log.ok(msg('已生成 {count} 张 Lite JPEG，共 {size}', 'Generated {count} Lite JPEGs, {size} total', {
    count: converted.size, size: formatBytes(bytes),
}), { indent });
if (avatars.size) {
    log.ok(msg('已生成 {count} 张 Lite 圆形头像', 'Generated {count} circular Lite avatars', {
        count: avatars.size,
    }), { indent });
}
