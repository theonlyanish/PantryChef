/**
 * Optional API token authentication.
 * When API_TOKEN is set in the environment, /api requests must carry
 * `Authorization: Bearer <token>` or `x-api-token: <token>`.
 * When API_TOKEN is unset, the middleware is a no-op (current behavior).
 */
export function apiTokenMiddleware(req, res, next) {
  const token = process.env.API_TOKEN;
  if (!token) return next();

  const authHeader = String(req.headers['authorization'] || '');
  const bearer = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : null;
  const headerToken = req.headers['x-api-token'];

  if (bearer === token || headerToken === token) {
    return next();
  }

  return res.status(401).json({ error: 'unauthorized' });
}
