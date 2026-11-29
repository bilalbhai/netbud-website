// Temporary, compile-time opt-in only. Never consult a runtime activation flag.
import {describeFlag} from './flag-shape.mjs';
const build = typeof __NETBUD_DIAGNOSTIC_BUILD__ === 'string' ? __NETBUD_DIAGNOSTIC_BUILD__ : null;
const primary = 'https://netbud-staging.pages.dev';
function scoped(request) {
 if (!build) return false;
 const url = new URL(request.url);
 return url.protocol === 'https:' && !url.port && (url.origin === primary
  || /^[a-f0-9]{8}\.netbud-staging\.pages\.dev$/.test(url.hostname));
}

export function markRevolutDiagnostic(request, response) {
 if (!scoped(request) || new URL(request.url).pathname !== '/api/revolut/events') return response;
 const marked = new Response(response.body, response);
 marked.headers.set('X-NetBud-Webhook-Diagnostic', 'revolut-handler');
 return marked;
}

export async function annotateStagingDiagnostic(request, env, response) {
 const url = new URL(request.url);
 if (!scoped(request) || !url.pathname.startsWith('/api/')) return response;
 let marked = new Response(response.body, response);
 // Preserve existing HTTP statuses and origin denial. Only extend an existing
 // JSON config/error response on the intended primary staging hostname.
 if (url.origin === primary && url.pathname === '/api/staging/config' && request.method === 'GET'
   && marked.headers.get('content-type')?.includes('application/json')) {
  let body;
  try { body = await marked.clone().json(); } catch { /* Keep malformed responses unchanged. */ }
  if (body && typeof body === 'object' && !Array.isArray(body)) {
   marked = Response.json({...body, diagnostics: {
    build,
    environmentMatchesStaging: env.ENVIRONMENT === 'staging', environmentType: typeof env.ENVIRONMENT,
    sandboxFlagMatchesTrue: env.REVOLUT_SANDBOX_APPROVED === 'true', sandboxFlagType: typeof env.REVOLUT_SANDBOX_APPROVED,
    sandboxFlagShape: describeFlag(env.REVOLUT_SANDBOX_APPROVED),
    webhookFlagMatchesTrue: env.REVOLUT_WEBHOOK_APPROVED === 'true', webhookFlagType: typeof env.REVOLUT_WEBHOOK_APPROVED
   }}, {status: marked.status, statusText: marked.statusText, headers: marked.headers});
   marked.headers.delete('content-length');
   marked.headers.delete('etag');
  }
 }
 marked.headers.set('X-NetBud-Worker-Build', build);
 marked.headers.set('Cache-Control', 'no-store');
 if (url.pathname === '/api/revolut/events' && !marked.headers.has('X-NetBud-Webhook-Diagnostic')) {
  marked.headers.set('X-NetBud-Webhook-Diagnostic', 'worker-entry');
 }
 return marked;
}
