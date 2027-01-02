// Same-origin thumbnail proxy so snap cards can show the source image under CSP img-src 'self'.
// Only public image CDNs are fetched. Challenged HTML pages and model-file hosts are not used.
const ALLOWED = [/^https:\/\/media\.printables\.com\//i, /^https:\/\/cdn\.thingiverse\.com\//i];

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const target = url.searchParams.get("u") || "";
  if (!ALLOWED.some((re) => re.test(target))) {
    return new Response("Bad thumbnail.", { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const res = await fetch(target, { headers: { Accept: "image/*" }, signal: AbortSignal.timeout(6000) });
    const type = res.headers.get("content-type") || "";
    if (!res.ok || !/^image\//i.test(type)) return new Response("No image.", { status: 404 });
    return new Response(res.body, {
      status: 200,
      headers: { "Content-Type": type, "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" }
    });
  } catch (e) {
    return new Response("No image.", { status: 404 });
  }
}
