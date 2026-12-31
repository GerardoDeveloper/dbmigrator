// Precarga de prueba (012 T005): avisa en stderr el pid de `engine` cuando su vigía está en línea. Ver engine-watch.ts.
import { reportWhenWatched } from './engine-watch.ts';

reportWhenWatched(false);
