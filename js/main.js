import { startRouter } from './router.js';
import { setupRemote } from './remote.js';
import { powerOnAnimation } from './tv.js';
import { loadData } from './data.js';
import { setupBoard } from './board.js';
import { setupWings } from './wings.js';

powerOnAnimation();
try {
  await loadData();
} catch (error) {
  console.error('Could not load data/*.json', error);
}
startRouter();
setupRemote();
setupBoard();
setupWings();
