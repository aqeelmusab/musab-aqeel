export function GET() {
  return new Response('did:plc:lshced2rdhziptpcdqdttujk', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
