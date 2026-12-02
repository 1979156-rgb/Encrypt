# Local Encrypted Vault Demo

This is a static browser demo. It uses WebAuthn user verification and the
authenticator's PRF extension to derive an AES-256-GCM key. It sends no
requests and saves only encrypted vault data in browser local storage.

## Important: demo only

Do not enter real passwords or sensitive information. GitHub Pages project
sites share an origin with other pages under the same account, so another page
on that origin could access browser storage and interact with WebAuthn. Use a
separately hosted, unique-origin site for any real data.

Biometric-only verification is not guaranteed; the device may use a PIN. The
browser and authenticator must support WebAuthn's PRF extension. Clearing this
browser's site data or losing the authenticator credential can make the vault
unrecoverable.

## Run locally

The WebAuthn API requires a secure context. Use an HTTPS web host to test it;
opening the HTML file directly may not work.

The app source is in `index.html`, `app.js`, and `style.css`.
