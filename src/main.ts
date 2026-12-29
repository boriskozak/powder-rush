import '@fontsource/shrikhand/latin-400.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-700.css';
import './ui/style.css';
import { Game } from './game/game';
import type { Tier } from './core/quality';

const fail = (m: string) => { document.body.dataset.screen = 'load'; document.getElementById('loadmsg')!.textContent = m; };
try {
  const game = new Game(document.getElementById('view') as HTMLCanvasElement);
  (window as unknown as { powder: Game }).powder = game;
  game.boot((new URLSearchParams(location.search).get('detail') as Tier) ?? undefined).then(() => { (window as unknown as { powderReady: boolean }).powderReady = true; }).catch((e) => { console.error(e); fail('The mountain didn’t load. Check your connection and reload the page.'); });
} catch (e) { console.error(e); fail('This browser can’t show 3D graphics. Try a current version of Safari, Chrome, Edge or Firefox.'); }
