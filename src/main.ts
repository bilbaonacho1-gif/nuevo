import './ui/styles.css';
import { Game } from './Game';

const container = document.getElementById('app')!;
const game = new Game(container);
void game.boot();

// acceso desde la consola para depurar
(window as unknown as { game: Game }).game = game;
