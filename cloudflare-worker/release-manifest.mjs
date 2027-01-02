// Use only the release actually configured in the deployed Worker.
export function releaseResponse(method, cid) {
  const noCache = { 'cache-control': 'no-store' };
  if (!['GET', 'HEAD'].includes(method)) return new Response(null, { status: 405, headers: { ...noCache, Allow: 'GET, HEAD' } });
  if (typeof cid !== 'string' || !/^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|bafybei[a-h][a-z2-7]{50}[aeimquy4])$/.test(cid)) {
    return new Response(method === 'HEAD' ? null : 'No valid deployed release', { status: 503, headers: noCache });
  }
  return new Response(method === 'HEAD' ? null : JSON.stringify({ version: 1, cid }), {
    headers: { ...noCache, 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' },
  });
}
