import { mount } from 'svelte';
import App from './App.svelte';
import { requestPersistentStorage } from './data/persistence';
import './app.css';

const target = document.getElementById('app');
if (!target) throw new Error('No se encontró el contenedor #app');

mount(App, { target });
void requestPersistentStorage();
