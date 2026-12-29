import { defineConfig } from 'vitepress';
import { withMermaid } from 'vitepress-mermaid-viewer';

const repo = 'https://github.com/tvcsantos/kumi';

// Served from GitHub Pages at https://tiago.santos.com.pt/kumi/ (tvcsantos.github.io/kumi/ redirects there).
// Override with DOCS_BASE for another host. The published site also serves Kumi's OAuth client ID
// (public/oauth/client-metadata.json), so its URL must not change.
const base = process.env.DOCS_BASE ?? '/kumi/';

export default withMermaid(defineConfig({
  title: 'Kumi',
  description: 'A desktop marketplace for MCP servers and Agent Skills: browse them and install them into Claude, VS Code, Grok Build (Cursor), Codex, Copilot, OpenCode and Pi.',
  lang: 'en-US',
  base,
  cleanUrls: true,
  lastUpdated: true,

  // ```mermaid blocks become diagrams that open fullscreen on click (vitepress-mermaid-viewer).
  mermaid: { theme: 'neutral', look: 'classic', securityLevel: 'strict' },

  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}logo.svg` }],
    ['meta', { name: 'theme-color', content: '#1A2240' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:title', content: 'Kumi: a desktop marketplace for MCP servers and skills' }],
    ['meta', { property: 'og:description', content: 'Browse MCP servers and skills, and install them into every AI tool you use.' }],
  ],

  themeConfig: {
    logo: '/logo.svg',

    nav: [
      { text: 'Guide', link: '/guide/what-is-kumi', activeMatch: '/guide/' },
      { text: 'Reference', link: '/reference/apps', activeMatch: '/reference/' },
      { text: 'Contributing', link: '/contributing/development', activeMatch: '/contributing/' },
      { text: 'Changelog', link: '/changelog' },
      { text: 'Download', link: '/guide/installation#download' },
    ],

    sidebar: {
      '/guide/': [
        {
          text: 'Introduction',
          items: [
            { text: 'What is Kumi?', link: '/guide/what-is-kumi' },
            { text: 'Installation', link: '/guide/installation' },
            { text: 'First run', link: '/guide/first-run' },
          ],
        },
        {
          text: 'Using Kumi',
          items: [
            { text: 'Discover servers', link: '/guide/discover' },
            { text: 'Install a server', link: '/guide/install' },
            { text: 'Custom servers', link: '/guide/custom-servers' },
            { text: 'Manage installed servers', link: '/guide/installed' },
            { text: 'Test a connection', link: '/guide/test-connection' },
            { text: 'Skills', link: '/guide/skills' },
          ],
        },
        {
          text: 'Configuration',
          items: [
            { text: 'MCP registries', link: '/guide/registries' },
            { text: 'Secrets', link: '/guide/secrets' },
            { text: 'Settings', link: '/guide/settings' },
          ],
        },
        {
          text: 'Trust',
          items: [
            { text: 'How Kumi edits configs', link: '/guide/safe-edits' },
            { text: 'Security', link: '/guide/security' },
            { text: 'Troubleshooting', link: '/guide/troubleshooting' },
          ],
        },
      ],
      '/reference/': [
        {
          text: 'Reference',
          items: [
            { text: 'Supported apps', link: '/reference/apps' },
            { text: 'Registry file format', link: '/reference/registry-format' },
            { text: 'Data directory', link: '/reference/data-directory' },
            { text: 'Environment variables', link: '/reference/environment' },
          ],
        },
      ],
      '/contributing/': [
        {
          text: 'Contributing',
          items: [
            { text: 'Development', link: '/contributing/development' },
            { text: 'Architecture', link: '/contributing/architecture' },
            { text: 'Adding an app', link: '/contributing/adding-an-app' },
            { text: 'Releasing', link: '/contributing/releasing' },
          ],
        },
      ],
    },

    socialLinks: [{ icon: 'github', link: repo }],

    editLink: {
      pattern: `${repo}/edit/main/docs/:path`,
      text: 'Edit this page on GitHub',
    },

    search: { provider: 'local' },

    outline: { level: [2, 3] },

    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © Tiago Santos',
    },
  },
}));
