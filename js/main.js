import { startRouter } from './router.js';
import { setupRemote } from './remote.js';
import { powerOnAnimation } from './tv.js';
import { loadData } from './data.js';
import { setupBoard } from './board.js';
import { setupPoster } from './poster.js';
import { setupWings } from './wings.js';
import { setupDesk } from './desk.js';
import { setupManager } from './manager.js';
import { setupNewsreel } from './newsreel.js';
import { setupMoments } from './moments.js';
import { setupMatchDesk } from './touchline.js';
import { setupCabinet } from './cabinet.js';
import { setupPaper } from './paper.js';
import { setupSky } from './sky.js';
import { prepareScouting } from './scouting.js';
import { setupAudio } from './sound.js';

powerOnAnimation();
try {
  await loadData();
  prepareScouting();
} catch (error) {
  console.error('Could not load data/*.json', error);
}
setupAudio();
setupBoard();
setupPoster();
setupDesk();
setupNewsreel();
setupMoments();
setupPaper();
setupCabinet();
setupMatchDesk();
setupSky();
setupWings();
setupManager();
startRouter();
setupRemote();
