import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import CourtsScreen from './CourtsScreen.svelte';
import { isCourtsScreen } from './lib/courts-screen.svelte';
import { registerPwa } from './lib/pwa';

mount(isCourtsScreen() ? CourtsScreen : App, { target: document.getElementById('app')! });
if (!isCourtsScreen()) void registerPwa();
