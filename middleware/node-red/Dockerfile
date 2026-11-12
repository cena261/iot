FROM nodered/node-red:4.1.15-22
# Dashboard 2.0 and the PostgreSQL client are installed in the image, not in
# /data, so a fresh clone gets the same pinned versions.
RUN cd /usr/src/node-red && npm install --no-fund --no-audit @flowfuse/node-red-dashboard@1.31.0 pg@8.23.1
