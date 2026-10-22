FROM nodered/node-red:4.1.15-22
# Dashboard 2.0 (week 6): installed in the image, not in /data, so a fresh clone
# gets the same pinned version.
RUN cd /usr/src/node-red && npm install --no-fund --no-audit @flowfuse/node-red-dashboard@1.31.0 pg@8.23.1 qrcode@1.5.4
ENV NODE_PATH=/usr/src/node-red/node_modules
