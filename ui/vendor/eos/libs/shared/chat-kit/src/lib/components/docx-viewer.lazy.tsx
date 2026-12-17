import { lazy } from 'react';

/**
 * Client-deferred entry point for the Word document viewer.
 *
 * Like `video-viewer.lazy`, this keeps docx-preview (and the jszip it pulls
 * in) out of the main bundle until a document is actually opened.
 *
 * Consumers must render it inside a `<Suspense>` boundary.
 */
export default lazy(() => import('./docx-viewer'));
