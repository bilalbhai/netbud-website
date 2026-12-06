import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { netbudEmailSignature, netbudEmailSignatureStyles } from './src/netbud-email-signature.mjs';

const output = new URL('../output/netbud-email-signature/', import.meta.url);
const logo = await readFile(new URL('./public/netbud-email-logo.png', import.meta.url));
const previewSignature = netbudEmailSignature({ logoSource: 'data:image/png;base64,' + logo.toString('base64') });
await mkdir(output, { recursive: true });

for (const mailbox of ['Sales', 'Orders']) {
  const page = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>NetBud ${mailbox} email signature</title>
  <style>
    body { margin:0; padding:24px 16px; background:#f3eeeb; color:#231f21; font:16px/1.5 Arial,sans-serif; }
    main { max-width:720px; margin:auto; }
    h1,p,.actions { text-align:center; }
    h1 { font-size:24px; margin:0 0 20px; }
    button { font:700 15px Arial,sans-serif; border:0; border-radius:8px; padding:12px 16px; color:white; background:#292024; cursor:pointer; }
    output { display:block; min-height:24px; margin-top:10px; }
    #signature { padding:10px 0; }
  </style>
  ${netbudEmailSignatureStyles}
</head>
<body><main>
  <h1>NetBud ${mailbox} signature</h1>
  <div id="signature">${previewSignature}</div>
  <template id="copy-markup">${netbudEmailSignature()}</template>
  <p>Paste the signature into Gmail under Settings → General → Signature.</p>
  <div class="actions"><button type="button" id="copy">Copy signature</button><output id="result" aria-live="polite"></output></div>
</main>
<script>
  const signature = document.getElementById('signature');
  const copyMarkup = document.getElementById('copy-markup').innerHTML;
  const result = document.getElementById('result');

  function writeSignature(event) {
    if (!event.clipboardData) return false;

    // Chrome's default selection copy serializes computed widths as pixels.
    event.clipboardData.setData('text/html', copyMarkup);
    event.clipboardData.setData('text/plain', signature.innerText.trim());
    event.preventDefault();
    return true;
  }

  document.getElementById('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([copyMarkup], { type:'text/html' }),
        'text/plain': new Blob([signature.innerText.trim()], { type:'text/plain' })
      })]);
      result.textContent = 'Copied. Paste it into Gmail’s signature box.';
      return;
    } catch {
      let copied = false;
      const onCopy = event => { copied = writeSignature(event); };
      document.addEventListener('copy', onCopy, { once:true });
      try {
        document.execCommand('copy');
      } catch {
        // Keep the page available even when a browser blocks clipboard access.
      } finally {
        document.removeEventListener('copy', onCopy);
      }
      result.textContent = copied
        ? 'Copied. Paste it into Gmail’s signature box.'
        : 'Clipboard access is blocked. Allow clipboard access in your browser and try again.';
    }
  });
</script>
</body>
</html>`;

  await writeFile(new URL('netbud-' + mailbox.toLowerCase() + '-gmail.html', output), page);
}
