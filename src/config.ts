import type {
    SiteConfig,
    ProfileConfig,
    LicenseConfig,
} from "./types/config"
import type { FriendLink } from "./types/friend"
import type { I18nConfig } from "./types/i18n"

export const siteConfig: SiteConfig = {
    title: "Maqa Blog", // Site title, used in the browser tab and in SEO
    subTitle: "maqa的小屋",
    // Fallback meta description / og:description; a per-language map keeps English pages from inheriting the Chinese text.
    description: {
        "zh-cn": "愿公平与博爱永世不灭，用冰冷的理性温暖世界。",
        en: "Let justice and empathy prevail; let cold logic warm the world.",
    },
    rootSiteUrl: "https://www.maqa.top", // Root URL, used for absolute URLs in SEO and social sharing

    favicon: "/favicon/favicon.svg", // Favicon path, relative to the /public directory

    // Top-left logo. Off by default: the site title is shown instead.
    // When on, the image replaces the title; set `text: true` to show both side by side.
    // `image` is relative to /public when it starts with '/', otherwise relative to /src (e.g. assets/logo.svg);
    // png / jpg / webp / gif / ico / svg all work, and an SVG is inlined so `fill="currentColor"` follows the theme.
    logo: {
        enable: true,
        image: "/favicon/favicon.svg",
        text: false,
    },

    pageSize: 6, // Number of posts per page
    toc: {
        enable: true,
        depth: 3 // Max TOC depth (1 - 4)
    },
    blogNavi: {
        enable: true // Enable blog navigation in the article footer
    },
    externalLink: {
        // Show a confirmation dialog before leaving the site through an external link.
        // Links to subdomains of this site's own root domain (e.g. www.motues.top for momo.motues.top) are not intercepted.
        enable: true
    },
    comments: {
        enable: true,
        platform: "default", // Comment platform: "default" (Momo-backend) or "twikoo"
        backendUrl: "https://api.maqa.top" // Backend URL for comments
    },
    analytics: {
        enable: false, // Site analytics; false outputs no script and no preconnect
        // The complete <script> tags to put in <head> (several are allowed). Replace the whole
        // value to switch to Plausible / Google Analytics / Baidu Tongji / another Umami instance.
        script: '',
        spaPageView: false // Report one pageview after swup navigation (Umami only: window.umami.track)
    },
    memos: {
        enable: false, // Show the Memos page and its header link; kept off by default
        // Data source: "local" reads src/content/memos at build time (one Markdown file per memo);
        // "memos-api" fetches your self-hosted Memos instance in the browser at runtime.
        provider: "local",
        // memos-api options, e.g. { apiUrl: "https://memos.example.com", filter: 'visibility == "PUBLIC"', pageSize: 50 }
        // The token can also come from the MEMOS_TOKEN environment variable (it wins over options.token).
        // options: {},
    },
    theme: {
        AOS: true, // Enable entrance animations (built in; key name kept for compatibility)
        LQIP: true, // Enable LQIP image placeholders
        PhotoSwipe: true, // Enable the image lightbox
        readingProgress: true, // Show the reading progress bar (2px) at the top of article pages
        themeReveal: {
            enable: false // Animate light/dark switches as a circle expanding from the toggle button (View Transitions; browsers without it switch instantly)
        },
        imageCollage: {
            enable: true, // Fold 3 or more consecutive images into one group
            style: "collage", // "collage" = original grid collage; "stack" = stacked image carousel
            maxColumns: 4, // Max images per row in a grid collage (2 - 6); ignored by the stack style
            stack: {
                ratio: "4 / 3", // Card aspect ratio (CSS aspect-ratio), e.g. "4 / 3" or "16 / 9"
                desktopSides: 2, // Visible images on each side on desktop (0 - 3)
                mobileSides: 1, // Visible images on each side on mobile (0 - 2)
                cardWidth: "clamp(190px, 52%, 380px)", // Center card width on desktop
                mobileCardWidth: "clamp(190px, 64%, 340px)" // Center card width on mobile
            }
        },
        postCard: {
            imageMode: "top" // Cover mode of article cards: "top" = image above the content; "background" = image as the card background, fading out from right to left
        },
        photoCover: {
            enable: false, // Full-screen photo background on the home page; the title/subtitle return to the normal style on scroll
            image: "/cover.jpg", // Photo path: '/'-prefixed = /public, otherwise /src (e.g. assets/cover.jpg); the blurred placeholder is generated at build time
            mask: 0.5 // Black mask opacity over the photo (0 - 1), fading out on scroll
        },
        overlayScrollbars: {
            enable: true, // Replace the browser's scrollbar with OverlayScrollbars
            autoHide: "leave", // When to hide: "never"; "scroll" = unless scrolling; "move" = unless the pointer moves; "leave" = pointer leaves or idle
            size: 8 // Scrollbar thickness in pixels
        }
    },
    expressiveCode: {
        enable: true, // Enable Expressive Code; false falls back to plain code blocks (also in the CMS preview)
        theme: "one-dark-pro" // Shiki theme of code blocks, used for both light and dark mode
    }
}

export const profileConfig: ProfileConfig = {
    avatar: "assets/tianyi.jpeg", // Relative to /src; '/'-prefixed = /public
    name: "Spencer Maqa", // Author name, used in the footer
    description: "Stay Hungry, Stay Foolish", // Used in SEO
    indexPage: "https://www.maqa.top", // Homepage, used in the footer and SEO
    startYear: 2014, // Year the site was created, used in the footer
}

export const licenseConfig: LicenseConfig = {
	enable: true,
	name: "CC BY-NC-SA 4.0",
	url: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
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
                    memos: "碎碎念",
                    strophe: "Strophe 活字",
                },
                subTitle: {
                    home: "愿公平与博爱永世不灭，用冰冷的理性温暖世界。",
                    archive: "共 {count} 篇文章", // {count} will be replaced with the total number of articles
                    about: "关于博主与本站",
                    friends: "有趣的灵魂",
                    memos: "记录生活的点点滴滴",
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
                    memos: "Memos",
                    strophe: "Strophe",
                },
                subTitle: {
                    home: "Let justice and empathy prevail; let cold logic warm the world.",
                    archive: "Total of {count} articles",
                    about: "About the Author & This Site",
                    friends: "Interesting Souls",
                    memos: "Capturing the little moments of life",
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
