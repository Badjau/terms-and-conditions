# tooless.pokes consent forms

- Form at https://toolesspokes.pages.dev/
- Records and Gmail settings at https://toolesspokes.pages.dev/admin

## Administration

Sign in with ADMIN_PASSWORD from the private .env file. Keep it in a password manager. The browser keeps the admin token in memory until sign-out or reload.

Enable Google 2-Step Verification and create an app password at https://myaccount.google.com/apppasswords. In /admin enter the Gmail address, 16-character app password and admin recipient. Use the same address twice to receive admin copies in the sending mailbox. Saving first checks SMTP authentication. Send a test form using non-sensitive data to check both inboxes.

The server checks the configured questions and saves the signed record in D1 before sending separate PDF attachments via smtp.gmail.com on port 465. Only the admin email links to the protected record. Sent means Gmail accepted the message. Retry failed messages from the records list. For interrupted requests, pending messages can be retried after two minutes. Check Gmail Sent first to avoid duplicates. PDF uses Helvetica and represents unsupported characters as Unicode codes. The record view preserves original text.

Health answers and signatures are sensitive. Verify recipients, protect both inboxes and restrict access to Cloudflare and the local .env file. Records remain in D1 until removed. Old browser histories and the previous Google Apps Script are separate. Retire the previous script deployment if it is no longer needed.

## Development and deployment

Use Node 24 and npm ci. For a new checkout copy .env.example to .env and restore the existing secrets from private storage. For an independent installation generate two separate random 32-byte hex strings for ADMIN_PASSWORD and SETTINGS_KEY. Never commit .env or place it under public/. Keep SETTINGS_KEY stable because it encrypts the Gmail settings in D1.

Optional GMAIL_ACCOUNT, GMAIL_APP_PASSWORD and ADMIN_EMAIL initialize mail. The admin recipient defaults to the sender. Encrypted changes from /admin take precedence over these defaults and do not edit .env. Use a dedicated .env containing only these five keys.

    npm test
    npx wrangler d1 migrations apply DB --local
    npm run dev

Use a separate local database and leave Gmail blank during local tests. To update the existing Pages site, sign in with wrangler login, then run

    npx wrangler d1 migrations apply DB --remote
    npm run deploy

Only when setting or changing production secrets, run the following before deploying

    npx wrangler pages secret bulk .env --project-name toolesspokes

Cloudflare Pages serves public/ and routes /api/* to functions/api/[[path]].js. The project uses the toolesspokes-consent D1 binding in wrangler.jsonc. Deploy to Pages to preserve the short hostname. There is no Git-based automatic deployment.

Edit public/terms.txt and update the terms version in public/app.js and worker.js together. Update public/questions.json and its version when changing questions. Preserve the fullName, email and signature fields used by the backend.
