// Precarga de prueba (012 T005): avisa en stderr el pid de `engine` cuando su vigía está en línea y bloquea su bucle de
// eventos para siempre. Ver engine-watch.ts.
import { reportWhenWatched } from './engine-watch.ts';

reportWhenWatched(true);
