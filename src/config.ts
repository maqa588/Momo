import type {
    SiteConfig,
    ProfileConfig,
    LicenseConfig,
} from "./types/config"
import type { FriendLink } from "./types/friend"
import type { I18nConfig } from "./types/i18n"

export const siteConfig: SiteConfig = {
    title: "Maqa Blog", // Title of the site, used in the tab in the browser and in SEO
    subTitle: "maqa的小屋", // Subtitle of the site
    rootSiteUrl: "https://www.maqa.top", // Root URL of the site, used for generating absolute URLs for SEO and social sharing

    favicon: "/favicon/favicon.ico", // Path of the favicon, relative to the /public directory

    pageSize: 6, // Number of posts per page
    toc: {
        enable: true,
        depth: 3 // Max depth of the table of contents, between 1 and 4
    },
    blogNavi: {
        enable: true // Whether to enable blog navigation in the blog footer
    },
    comments: {
        enable: true, // Whether to enable comments
        platform: "default", // Comment platform, set "default" to use Momo-backend, also supports "twikoo"
        backendUrl: "https://api.maqa.top" // Backend URL for comments
    },
    theme: {
        AOS: true, // Whether to enable AOS (Animate On Scroll) for animations
        LQIP: true, // Whether to enable LQIP (Low-Quality Image Placeholder) for image placeholders
        PhotoSwipe: true, // Whether to enable PhotoSwipe for image viewer
        imageCollage: {
            enable: true, // Whether to automatically arrange consecutive images into a grid (collage)
            maxColumns: 4 // Max images per row in a collage (2 - 6); the actual number is chosen automatically
        },
        postCard: {
            imageMode: "top" // Cover image mode for article cards: "top" shows the image above the content; "background" uses the image as the card background, fading to transparent from right to left
        },
        photoCover: {
            enable: false, // Whether to use a full-screen photo as the background of the home page; the title and subtitle are centered, and everything smoothly returns to the normal style as you scroll down
            image: "/cover.jpg", // Photo path: relative to the /public directory if it starts with '/', otherwise relative to the /src directory (e.g. assets/cover.jpg). The blurred placeholder is generated at build time, so there is no small image to prepare by hand
            mask: 0.5 // Opacity (0 - 1) of the black mask over the photo, fading away as you scroll down
        },
        overlayScrollbars: {
            enable: true, // Whether to replace the browser's default scrollbar with OverlayScrollbars (overlay style, can auto-hide)
            autoHide: "leave", // When to hide the scrollbar: "never" always visible; "scroll" hidden unless scrolling; "move" hidden unless the pointer moves over the page or the user scrolls; "leave" hidden when the pointer leaves the page or the user isn't scrolling
            size: 8 // Scrollbar thickness in pixels
        }
    },
    expressiveCode: {
        enable: true, // Whether to enable Expressive Code for code blocks; when false, code blocks fall back to plain text without highlighting (same in the CMS preview)
        theme: "one-dark-pro" // Shiki theme of code blocks, e.g. "one-dark-pro", "github-dark", "vitesse-dark"; one theme is used for both light and dark mode
    }
}

export const profileConfig: ProfileConfig = {
    avatar: "assets/Motues.jpg", // Relative to the /src directory. Relative to the /public directory if it starts with '/'
    name: "Spencer Maqa", // Used in the footer of the blog
    description: "Stay Hungry, Stay Foolish", // Used in SEO
    indexPage: "https://www.maqa.top", // The homepage, used in footer and SEO
    startYear: 2014, // The year the site was created, used in the footer
}

export const licenseConfig: LicenseConfig = {
	enable: true, // Whether to enable license information
	name: "CC BY-NC-SA 4.0", // License name
	url: "https://creativecommons.org/licenses/by-nc-sa/4.0/", // License URL
};

export const i18nConfig: I18nConfig = {
    defaultLanguage: "zh-cn", // Default language of the site
    supportedLanguages: ["zh-cn", "en"], // List of supported languages
    translations: { // Translation content for each supported language
        "zh-cn": {
            Cover: {
                title: {
                    home: "欢迎来到Maqa的博客",
                    archive: "文章归档",
                    about: "关于",
                    friends: "友链",
                    strophe: "Strophe 活字",
                },
                subTitle: {
                    home: "愿公平与博爱永世不灭，用冰冷的理性温暖世界。",
                    archive: "共 {count} 篇文章", // {count} will be replaced with the total number of articles
                    about: "一个极简的Blog模板",
                    friends: "有趣的灵魂",
                    strophe: "专为 Apple 平台打造的高性能、专业级字幕制作工具。",
                }
            }
        },
        "en": {
            Cover: {
                title: {
                    home: "Welcome to Maqa's Blog",
                    archive: "Archive",
                    about: "About",
                    friends: "Friends",
                    strophe: "Strophe",
                },
                subTitle: {
                    home: "Let justice and empathy prevail; let cold logic warm the world.",
                    archive: "Total of {count} articles",
                    about: "A minimalist blog template",
                    friends: "Interesting Souls",
                    strophe: "A high-performance, professional-grade subtitle authoring tool built natively for Apple platforms.",
                }
            }
        }
    }
};

export const friendLinkConfig: FriendLink[] = [
    {
        name: 'MirrorTree', // Name of the friend link
        avatar: 'https://wiki.mirror.bearcabbage.top/images/logo.png', // Avatar image of the friend link
        url: 'https://wiki.mirror.bearcabbage.top', // URL of the friend link
        description: '棱镜树的小屋' // Description of the friend link, set to an empty string if not needed
    },
    {
        name: 'Astro',
        avatar: 'https://avatars.githubusercontent.com/u/44914786',
        url: 'https://astro.build',
        description: 'Build fast websites, faster.'
    },
    {
        name: "Nerf",
        avatar: "",
        url: "https://nerf.org.cn",
        description: "Nerf 发射器"
    }
    // Add more friend links here
]
