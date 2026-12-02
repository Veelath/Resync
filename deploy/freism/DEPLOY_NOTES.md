# FREISM EC2 deployment notes (frontend only)

Branch: `feat/freism-ec2`. Owner pushes and runs the AWS steps; these notes only describe them.

## Instance

- Ubuntu 24.04 LTS, t3.small (2 GB). On t3.micro (1 GB) add a 2 GB swap file before `npm run build`, or build on another machine.
- Key pair: keep the `.pem` private; never commit it.
- Elastic IP: allocate and associate with the instance.
- Security group: SSH 22 from the owner's own IP only; HTTP 80 from anywhere; nothing else.

## Install and build (on the instance)

```
sudo apt update && sudo apt install -y git nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
git clone https://github.com/Veelath/Resync.git && cd Resync
git fetch origin && git switch feat/freism-ec2 && git branch -v
npm ci && npm run build
sudo mkdir -p /var/www/freism && sudo rsync -a --delete dist/ /var/www/freism/
```

`VITE_` variables are baked in at build time. They are not stored in the repo; set them in the build environment only if login or scans must work (see the handoff's open questions).

## Nginx

Copy `deploy/freism/freism.nginx.conf` to `/etc/nginx/sites-available/freism`, then:

```
sudo ln -sf /etc/nginx/sites-available/freism /etc/nginx/sites-enabled/freism
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
```

## systemd

Nginx already runs as a systemd service, and its workers run as the non-root user `www-data`. The site is served by that service, so no extra unit is needed:

```
sudo systemctl daemon-reload
sudo systemctl enable --now nginx
sudo systemctl restart nginx
sudo systemctl status nginx
sudo systemctl is-enabled nginx
```

Expected: `active (running)` and `enabled`.

## Check

- `http://ELASTIC_IP` on a phone on mobile data (a different network).
- Close the SSH window and open the URL again.

## Cleanup after grading

Stop and terminate the instance and release the Elastic IP (it costs money while unattached).
