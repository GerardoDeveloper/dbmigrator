// Enmarcado de bytes con prefijo de longitud (012 FR-005, NC-012.6; 015 FR-042). Ver README.md para el formato.
export { FrameDecoder } from './decoder';
export { FrameFormat, LENGTH_PREFIX_BYTES } from './format';
export { readFrames } from './reader';
export type { FrameConsumer } from './reader';
export { FrameWriter } from './writer';
export type { FrameSink, FrameWriteError } from './writer';
