@echo off
title Orca Agent Office
cd /d "%~dp0"
if not defined PORT set "PORT=4789"
start "" "http://127.0.0.1:%PORT%/"
node server.mjs
