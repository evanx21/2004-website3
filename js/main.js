import { startRouter } from './router.js';
import { setupRemote } from './remote.js';
import { powerOnAnimation } from './tv.js';

powerOnAnimation();
startRouter();
setupRemote();
