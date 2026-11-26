import './style.css';
import { Game } from './game/game';

// Let the loading screen paint before the (synchronous) city build starts.
requestAnimationFrame(() => requestAnimationFrame(() => new Game().start()));
