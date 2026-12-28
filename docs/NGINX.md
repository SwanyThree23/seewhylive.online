# Updating nginx on the server

The automatic deploy updates the app, not nginx. When a change edits
`nginx/nginx.conf`, the deploy run shows a warning, and someone installs it by
hand on the server.

The server's certificate lives in `/etc/letsencrypt/live/seewhylive.online-0001/`,
while the repo file names `seewhylive.online/`. The steps below keep the
server's path. They take the file from `main` without switching the branch the
server's checkout is on.

```
cd /opt/seewhy
git fetch origin main
git show origin/main:nginx/nginx.conf > /tmp/nginx.new
sed -i 's#/live/seewhylive.online/#/live/seewhylive.online-0001/#' /tmp/nginx.new
grep -n "letsencrypt/live" /tmp/nginx.new        # both lines end in -0001/...
cp /etc/nginx/nginx.conf /etc/nginx/nginx.conf.bak
mkdir -p /var/cache/nginx/hls_auth
cp /tmp/nginx.new /etc/nginx/nginx.conf
nginx -t && systemctl reload nginx
```

If `nginx -t` fails, put the old file back and nothing changes:

```
cp /etc/nginx/nginx.conf.bak /etc/nginx/nginx.conf && nginx -t
```

Check afterwards: `curl -sI https://seewhylive.online/ | grep -i strict` prints
the HSTS line.

## Why some locations repeat headers

In nginx, a `location` with its own `add_header` drops every `add_header` from
the server block. The HTML, service-worker and asset locations set their own
`Cache-Control`, so they repeat the security headers.
`server/test/nginxHeaders.test.js` checks this.

## Release links (`/l/<name>`)

`location /l/` sends release-link pages to the backend. Without it (an older
`/etc/nginx/nginx.conf`), the site's own page forwards `/l/<name>` to
`/api/l/<name>`, so links keep working, but link previews (cover picture,
title) don't show when the link is shared. After installing, check:
`curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://seewhylive.online/l/site-check-none`
prints `404 text/plain`.
