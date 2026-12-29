import { defineConfig } from 'vite';

// Every address is relative: Bite runs at jaypengx.com/bite or anywhere else.
export default defineConfig({ base: './', build: { target: 'es2022', modulePreload: false } });
