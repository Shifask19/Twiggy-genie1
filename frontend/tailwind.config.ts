import type { Config } from 'tailwindcss';
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: { extend: {
    colors: {
      twiggy: { orange: '#FF6B2C', dark: '#1A1A2E', card: '#16213E', accent: '#E94560' }
    }
  }},
  plugins: [],
};
export default config;
