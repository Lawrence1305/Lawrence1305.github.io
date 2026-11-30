/** @type {import('tailwindcss').Config} */
import colors from './src/styles/tokens.mjs';

export default {
  content: ['./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}'],
  theme: {
    extend: {
      colors: {
        night: {
          DEFAULT: colors.night,
          deep: colors.nightDeep,
          steel: colors.nightSteel,
        },
        moon: {
          steel: colors.moonSteel,
          light: colors.moonlight,
        },
        champagne: colors.champagne,
        glass: {
          DEFAULT: colors.glassFill,
          raised: colors.glassRaised,
          soft: colors.glassSoft,
          border: colors.glassBorder,
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'SF Pro Display',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'PingFang SC',
          'Microsoft YaHei',
          'sans-serif',
        ],
      },
      fontSize: {
        display: ['64px', { lineHeight: '1.05', letterSpacing: '-0.02em', fontWeight: '600' }],
        heading: ['40px', { lineHeight: '1.15', letterSpacing: '-0.01em', fontWeight: '600' }],
        subheading: ['24px', { lineHeight: '1.3', fontWeight: '500' }],
        'body-lg': ['16px', { lineHeight: '1.6' }],
        body: ['14px', { lineHeight: '1.6' }],
        label: ['12px', { lineHeight: '1.4', letterSpacing: '0.14em' }],
      },
      borderRadius: {
        card: '24px',
        panel: '32px',
        btn: '16px',
        input: '14px',
        pill: '999px',
      },
      maxWidth: {
        page: '1280px',
      },
      spacing: {
        section: '128px',
        gutter: '96px',
      },
      transitionDuration: {
        glass: '500ms',
      },
      transitionTimingFunction: {
        glass: 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      boxShadow: {
        glass:
          '0 16px 40px rgba(3,7,18,0.5), inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -1px 0 rgba(2,6,16,0.35)',
        'glass-raised':
          '0 24px 64px rgba(3,7,18,0.6), inset 0 1px 0 rgba(255,255,255,0.32), inset 0 -1px 0 rgba(2,6,16,0.35)',
        'glass-soft':
          '0 8px 24px rgba(3,7,18,0.4), inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -1px 0 rgba(2,6,16,0.3)',
        champagne: '0 12px 32px rgba(228,184,99,0.25)',
      },
      keyframes: {
        drift: {
          '0%, 100%': { transform: 'translate3d(0,0,0) scale(1)' },
          '50%': { transform: 'translate3d(2%, -3%, 0) scale(1.06)' },
        },
        rise: {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        drift: 'drift 24s ease-in-out infinite',
        rise: 'rise 500ms cubic-bezier(0.16, 1, 0.3, 1) both',
      },
    },
  },
  plugins: [],
};
