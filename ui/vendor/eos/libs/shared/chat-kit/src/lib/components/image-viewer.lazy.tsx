import { lazy } from 'react';

/**
 * Client-deferred entry point for the image viewer, like `video-viewer.lazy`:
 * keeps the viewer out of the main bundle.
 *
 * Consumers must render it inside a `<Suspense>` boundary.
 */
export default lazy(() => import('./image-viewer'));
