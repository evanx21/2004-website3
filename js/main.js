import { startRouter } from './router.js';
import { setupRemote } from './remote.js';
import { powerOnAnimation } from './tv.js';
import { loadData } from './data.js';
import { setupBoard } from './board.js';
import { setupPoster } from './poster.js';
import { setupWings } from './wings.js';
import { setupDesk } from './desk.js';
import { setupNewsreel } from './newsreel.js';
import { setupMoments } from './moments.js';

powerOnAnimation();
try {
  await loadData();
} catch (error) {
  console.error('Could not load data/*.json', error);
}
setupBoard();
setupPoster();
setupDesk();
setupNewsreel();
setupMoments();
setupWings();
startRouter();
setupRemote();
